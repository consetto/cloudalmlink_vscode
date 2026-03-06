import { ConfigurationManager } from '../configurationManager';
import { AuthService } from '../auth/authService';
import { request } from './httpClient';
import { CalmProject, CalmDocument } from './types';

export class CalmApiClient {
    private readonly configManager: ConfigurationManager;
    private readonly authService: AuthService;

    constructor(configManager: ConfigurationManager, authService: AuthService) {
        this.configManager = configManager;
        this.authService = authService;
    }

    async getProjects(): Promise<CalmProject[]> {
        const baseUrl = this.configManager.getProjectsApiBaseUrl();
        const data = await this.authenticatedGet(`${baseUrl}/projects`);
        return Array.isArray(data) ? data : data.value || [];
    }

    async getDocuments(projectId: string): Promise<CalmDocument[]> {
        const baseUrl = this.configManager.getDocumentsApiBaseUrl();
        const filter = encodeURIComponent(`projectId eq ${projectId}`);
        const data = await this.authenticatedGet(`${baseUrl}/Documents?$filter=${filter}`);
        return data.value || data;
    }

    async getDocument(uuid: string): Promise<CalmDocument> {
        const baseUrl = this.configManager.getDocumentsApiBaseUrl();
        return this.authenticatedGet(`${baseUrl}/Documents/${uuid}`);
    }

    async searchDocuments(term: string): Promise<CalmDocument[]> {
        const baseUrl = this.configManager.getDocumentsApiBaseUrl();
        const search = encodeURIComponent(term);
        const data = await this.authenticatedGet(`${baseUrl}/Documents?$search=${search}`);
        return data.value || data;
    }

    private async authenticatedGet(url: string): Promise<any> {
        const token = await this.authService.getAccessToken();

        const response = await request({
            url,
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json',
            },
        });

        if (response.statusCode === 401) {
            // Retry once after token refresh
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
                throw new Error(`API request failed (${retryResponse.statusCode}): ${retryResponse.body}`);
            }
            return JSON.parse(retryResponse.body);
        }

        if (response.statusCode >= 400) {
            throw new Error(`API request failed (${response.statusCode}): ${response.body}`);
        }

        return JSON.parse(response.body);
    }
}
