import * as vscode from 'vscode';
import { ConfigurationManager } from '../configurationManager';
import { AuthService } from '../auth/authService';
import { request } from './httpClient';
import { CalmProject, CalmDocument, CalmFeature, CalmDevelopment } from './types';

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
        const token = await this.authService.getAccessToken();

        const response = await request({
            url,
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json',
            },
        });

        if (response.statusCode === 401) {
            this.authService.clearToken();
            const newToken = await this.authService.getAccessToken();
            const retryResponse = await request({
                url,
                headers: {
                    'Authorization': `Bearer ${newToken}`,
                    'Accept': 'application/json',
                },
            });
            if (retryResponse.statusCode >= 400) {
                this.outputChannel.appendLine(`API error (retry) ${retryResponse.statusCode}: ${retryResponse.body}`);
                throw new Error(`API request failed (HTTP ${retryResponse.statusCode})`);
            }
            return this.parseResponseBody<T>(retryResponse.body);
        }

        if (response.statusCode >= 400) {
            this.outputChannel.appendLine(`API error ${response.statusCode}: ${response.body}`);
            throw new Error(`API request failed (HTTP ${response.statusCode})`);
        }

        return this.parseResponseBody<T>(response.body);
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
