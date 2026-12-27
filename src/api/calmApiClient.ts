import * as vscode from 'vscode';
import { CalmService, ConfigurationManager } from '../configurationManager';
import { AuthService } from '../auth/authService';
import { request, HttpResponse } from './httpClient';
import { isCalmId } from '../calmIds';
import { CalmProject, CalmDocument, CalmFeature, CalmDevelopment } from './types';

interface CalmCollection<T> {
    value?: T[];
    '@nextLink'?: string;
    '@odata.nextLink'?: string;
}

const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Stops following pages if the server never ends the list. */
const MAX_PAGES = 100;

export class CalmApiClient {
    constructor(
        private readonly configManager: ConfigurationManager,
        private readonly authService: AuthService,
        private readonly outputChannel: vscode.OutputChannel,
    ) {}

    getProjects(): Promise<CalmProject[]> {
        return this.getAll(this.url('projects', 'projects'));
    }

    // Documents

    getDocuments(projectId: string): Promise<CalmDocument[]> {
        return this.getAll(this.url('documents', 'Documents', { $filter: `projectId eq ${projectId}` }));
    }

    searchDocuments(term: string): Promise<CalmDocument[]> {
        return this.getFirstPage(this.url('documents', 'Documents', { $search: term }));
    }

    /** @param id The UUID or display ID, e.g. "7-12" */
    async getDocument(id: string): Promise<CalmDocument> {
        const uuid = isCalmId(id) ? required(await this.getDocumentUuid(id), 'Document', id) : id;
        return this.get(this.entityUrl('documents', 'Documents', uuid));
    }

    /** Returns the UUID of the document with a display ID such as "7-12", or undefined if there is none. */
    getDocumentUuid(displayId: string): Promise<string | undefined> {
        return this.findUuid(displayId, this.getFirstPage(this.displayIdUrl('documents', 'Documents', displayId)));
    }

    // Features

    getFeatures(projectId: string): Promise<CalmFeature[]> {
        return this.getAll(this.url('features', 'Features', { $filter: `projectId eq ${projectId}` }));
    }

    searchFeatures(term: string): Promise<CalmFeature[]> {
        return this.getFirstPage(this.url('features', 'Features', { $search: term }));
    }

    /** @param id The UUID or display ID, e.g. "6-42" */
    async getFeature(id: string): Promise<CalmFeature> {
        const uuid = isCalmId(id)
            ? required(await this.findUuid(id, this.getFirstPage(this.displayIdUrl('features', 'Features', id))), 'Feature', id)
            : id;
        return this.get(this.entityUrl('features', 'Features', uuid));
    }

    /**
     * Returns the feature a transport request is assigned to.
     *
     * @param transportId The request number, e.g. "A4HK900020"; Cloud ALM does not know tasks
     * @returns The feature, or undefined if Cloud ALM has none for the transport
     * @throws If Cloud ALM could not be asked, which must not be shown as "no feature"
     */
    async getFeatureOfTransport(transportId: string): Promise<CalmFeature | undefined> {
        const response = await this.authenticatedRequest(`${this.entityUrl('features', 'Transports', transportId)}/parent`);

        switch (response.statusCode) {
            case 200: {
                const feature = this.parseResponseBody<CalmFeature>(response.body);
                if (!isCalmId(feature.displayId)) {
                    throw new Error('API returned a feature without a valid ID');
                }
                return feature;
            }
            case 204:
            case 404:
                return undefined;
            case 401:
            case 403:
                throw new Error(`Cloud ALM refused access (HTTP ${response.statusCode}). Check the credentials and the calm-api.features.read scope.`);
            default:
                throw this.toError(response);
        }
    }

    // Developments (Library)

    getDevelopments(): Promise<CalmDevelopment[]> {
        return this.getAll(this.url('crosslibrarydevelopments', 'Developments'));
    }

    searchDevelopments(term: string): Promise<CalmDevelopment[]> {
        return this.getFirstPage(this.url('crosslibrarydevelopments', 'Developments', { $search: term }));
    }

    /** @param id The UUID or display ID, e.g. "15-19" */
    async getDevelopment(id: string): Promise<CalmDevelopment> {
        const uuid = isCalmId(id)
            ? required(await this.findUuid(id, this.searchDevelopments(id)), 'Development', id)
            : id;
        return this.get(this.entityUrl('crosslibrarydevelopments', 'Developments', uuid));
    }

    private url(service: CalmService, path: string, query: Record<string, string> = {}): string {
        const parameters = Object.entries(query).map(([name, value]) => `${name}=${encodeURIComponent(value)}`);
        return `${this.configManager.getApiBaseUrl(service)}/${path}${parameters.length > 0 ? `?${parameters.join('&')}` : ''}`;
    }

    private entityUrl(service: CalmService, entitySet: string, key: string): string {
        return this.url(service, `${entitySet}/${encodeURIComponent(key)}`);
    }

    private displayIdUrl(service: CalmService, entitySet: string, displayId: string): string {
        return this.url(service, entitySet, { $filter: `displayId eq '${displayId}'` });
    }

    private async findUuid(
        displayId: string,
        candidates: Promise<{ uuid: string; displayId: string }[]>,
    ): Promise<string | undefined> {
        const uuid = (await candidates).find(candidate => candidate.displayId === displayId)?.uuid;
        if (uuid !== undefined && !UUID_RE.test(uuid)) {
            throw new Error('API returned an item without a valid UUID');
        }
        return uuid;
    }

    private async getFirstPage<T>(url: string): Promise<T[]> {
        const data = await this.get<T[] | CalmCollection<T>>(url);
        return Array.isArray(data) ? data : data.value ?? [];
    }

    /** Reads a list to its end; the services return long lists in pages. */
    private async getAll<T>(firstUrl: string): Promise<T[]> {
        const items: T[] = [];
        let url: string | undefined = firstUrl;
        for (let page = 0; url !== undefined; page++) {
            if (page === MAX_PAGES) {
                throw new Error(`The list has more than ${MAX_PAGES} pages`);
            }
            const data: T[] | CalmCollection<T> = await this.get<T[] | CalmCollection<T>>(url);
            if (Array.isArray(data)) {
                return data;
            }
            for (const item of data.value ?? []) {
                items.push(item);
            }
            url = nextPageUrl(firstUrl, data['@nextLink'] ?? data['@odata.nextLink']);
        }
        return items;
    }

    private async get<T>(url: string): Promise<T> {
        const response = await this.authenticatedRequest(url);
        if (response.statusCode >= 400) {
            throw this.toError(response);
        }
        return this.parseResponseBody<T>(response.body);
    }

    /** Sends a GET request; a rejected token is renewed once. */
    private async authenticatedRequest(url: string): Promise<HttpResponse> {
        const send = (token: string): Promise<HttpResponse> => request({
            url,
            headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' },
        });

        const token = await this.authService.getAccessToken();
        const response = await send(token);
        if (response.statusCode !== 401) {
            return response;
        }
        this.authService.rejectToken(token);
        return send(await this.authService.getAccessToken());
    }

    private toError(response: HttpResponse): Error {
        this.outputChannel.appendLine(`API error ${response.statusCode}: ${response.body}`);
        return new Error(`API request failed (HTTP ${response.statusCode})`);
    }

    private parseResponseBody<T>(body: string): T {
        let parsed: unknown;
        try {
            parsed = JSON.parse(body);
        } catch {
            throw new Error('API returned invalid JSON');
        }
        if (parsed === null || parsed === undefined) {
            throw new Error('API returned an empty response');
        }
        return parsed as T;
    }
}

function required(uuid: string | undefined, noun: string, id: string): string {
    if (uuid === undefined) {
        throw new Error(`${noun} ${id} not found`);
    }
    return uuid;
}

/** The link may be relative. The token must not be sent to another host. */
function nextPageUrl(firstUrl: string, link: string | undefined): string | undefined {
    if (!link) {
        return undefined;
    }
    const url = new URL(link, firstUrl);
    if (url.origin !== new URL(firstUrl).origin) {
        throw new Error('API returned a next page on another host');
    }
    return url.href;
}
