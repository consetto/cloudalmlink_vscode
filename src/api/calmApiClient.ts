import * as vscode from 'vscode';
import { ConfigurationManager } from '../configurationManager';
import { AuthService } from '../auth/authService';
import { request, HttpResponse } from './httpClient';
import { isCalmId } from '../calmIds';
import { CalmProject, CalmDocument, CalmFeature, CalmDevelopment } from './types';

const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export class CalmApiClient {
    private readonly configManager: ConfigurationManager;
    private readonly authService: AuthService;
    private readonly outputChannel: vscode.OutputChannel;

    constructor(configManager: ConfigurationManager, authService: AuthService, outputChannel: vscode.OutputChannel) {
        this.configManager = configManager;
        this.authService = authService;
        this.outputChannel = outputChannel;
    }

    async getProjects(): Promise<CalmProject[]> {
        const baseUrl = this.configManager.getProjectsApiBaseUrl();
        const data = await this.authenticatedGet<CalmProject[] | { value: CalmProject[] }>(`${baseUrl}/projects`);
        return Array.isArray(data) ? data : data.value || [];
    }

    async getDocuments(projectId: string): Promise<CalmDocument[]> {
        const baseUrl = this.configManager.getDocumentsApiBaseUrl();
        const filter = encodeURIComponent(`projectId eq ${projectId}`);
        const data = await this.authenticatedGet<CalmDocument[] | { value: CalmDocument[] }>(`${baseUrl}/Documents?$filter=${filter}`);
        return Array.isArray(data) ? data : data.value || [];
    }

    async getDocument(uuid: string): Promise<CalmDocument> {
        const baseUrl = this.configManager.getDocumentsApiBaseUrl();
        return this.authenticatedGet<CalmDocument>(`${baseUrl}/Documents/${uuid}`);
    }

    /** Returns the UUID of the document with a display ID such as "7-12", or undefined if there is none. */
    async getDocumentUuid(displayId: string): Promise<string | undefined> {
        const baseUrl = this.configManager.getDocumentsApiBaseUrl();
        const filter = encodeURIComponent(`displayId eq '${displayId}'`);
        const data = await this.authenticatedGet<CalmDocument[] | { value: CalmDocument[] }>(`${baseUrl}/Documents?$filter=${filter}`);
        const documents = Array.isArray(data) ? data : data.value || [];
        const uuid = documents.find(document => document.displayId === displayId)?.uuid;
        if (uuid !== undefined && !UUID_RE.test(uuid)) {
            throw new Error('API returned a document without a valid UUID');
        }
        return uuid;
    }

    async searchDocuments(term: string): Promise<CalmDocument[]> {
        const baseUrl = this.configManager.getDocumentsApiBaseUrl();
        const search = encodeURIComponent(term);
        const data = await this.authenticatedGet<CalmDocument[] | { value: CalmDocument[] }>(`${baseUrl}/Documents?$search=${search}`);
        return Array.isArray(data) ? data : data.value || [];
    }

    // Features API

    async getFeatures(projectId: string): Promise<CalmFeature[]> {
        const baseUrl = this.configManager.getFeaturesApiBaseUrl();
        const filter = encodeURIComponent(`projectId eq ${projectId}`);
        const data = await this.authenticatedGet<CalmFeature[] | { value: CalmFeature[] }>(`${baseUrl}/Features?$filter=${filter}`);
        return Array.isArray(data) ? data : data.value || [];
    }

    async getFeature(uuid: string): Promise<CalmFeature> {
        const baseUrl = this.configManager.getFeaturesApiBaseUrl();
        return this.authenticatedGet<CalmFeature>(`${baseUrl}/Features/${uuid}`);
    }

    async searchFeatures(term: string): Promise<CalmFeature[]> {
        const baseUrl = this.configManager.getFeaturesApiBaseUrl();
        const search = encodeURIComponent(term);
        const data = await this.authenticatedGet<CalmFeature[] | { value: CalmFeature[] }>(`${baseUrl}/Features?$search=${search}`);
        return Array.isArray(data) ? data : data.value || [];
    }

    /**
     * Returns the feature a transport request is assigned to.
     *
     * @param transportId The request number, e.g. "A4HK900020"; Cloud ALM does not know tasks
     * @returns The feature, or undefined if Cloud ALM has none for the transport
     * @throws If Cloud ALM could not be asked, which must not be shown as "no feature"
     */
    async getFeatureOfTransport(transportId: string): Promise<CalmFeature | undefined> {
        const baseUrl = this.configManager.getFeaturesApiBaseUrl();
        const response = await this.authenticatedRequest(`${baseUrl}/Transports/${encodeURIComponent(transportId)}/parent`);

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
                this.outputChannel.appendLine(`API error ${response.statusCode}: ${response.body}`);
                throw new Error(`API request failed (HTTP ${response.statusCode})`);
        }
    }

    // Developments (Library) API

    async getDevelopments(): Promise<CalmDevelopment[]> {
        const baseUrl = this.configManager.getDevelopmentsApiBaseUrl();
        const data = await this.authenticatedGet<CalmDevelopment[] | { value: CalmDevelopment[] }>(`${baseUrl}/Developments`);
        return Array.isArray(data) ? data : data.value || [];
    }

    async getDevelopment(uuid: string): Promise<CalmDevelopment> {
        const baseUrl = this.configManager.getDevelopmentsApiBaseUrl();
        return this.authenticatedGet<CalmDevelopment>(`${baseUrl}/Developments/${uuid}`);
    }

    async searchDevelopments(term: string): Promise<CalmDevelopment[]> {
        const baseUrl = this.configManager.getDevelopmentsApiBaseUrl();
        const search = encodeURIComponent(term);
        const data = await this.authenticatedGet<CalmDevelopment[] | { value: CalmDevelopment[] }>(`${baseUrl}/Developments?$search=${search}`);
        return Array.isArray(data) ? data : data.value || [];
    }

    private async authenticatedGet<T>(url: string): Promise<T> {
        const response = await this.authenticatedRequest(url);
        if (response.statusCode >= 400) {
            this.outputChannel.appendLine(`API error ${response.statusCode}: ${response.body}`);
            throw new Error(`API request failed (HTTP ${response.statusCode})`);
        }
        return this.parseResponseBody<T>(response.body);
    }

    /** Sends a GET request; a rejected token is renewed once. */
    private async authenticatedRequest(url: string): Promise<HttpResponse> {
        const send = async (): Promise<HttpResponse> => request({
            url,
            headers: {
                'Authorization': `Bearer ${await this.authService.getAccessToken()}`,
                'Accept': 'application/json',
            },
        });

        const response = await send();
        if (response.statusCode !== 401) {
            return response;
        }
        this.authService.clearToken();
        return send();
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
