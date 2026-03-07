import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { getErrorMessage } from '../../utils';

interface SearchAllInput {
    searchTerm: string;
}

export class SearchAllTool implements vscode.LanguageModelTool<SearchAllInput> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        options: vscode.LanguageModelToolInvocationOptions<SearchAllInput>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        if (!this.authService.isAuthenticated()) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.'),
            ]);
        }

        const term = options.input.searchTerm;

        try {
            const [documents, features, developments] = await Promise.all([
                this.apiClient.searchDocuments(term).catch(() => []),
                this.apiClient.searchFeatures(term).catch(() => []),
                this.apiClient.searchDevelopments(term).catch(() => []),
            ]);

            const result = {
                documents: documents.map(d => ({
                    displayId: d.displayId,
                    title: d.title,
                    uuid: d.uuid,
                    projectId: d.projectId,
                })),
                features: features.map(f => ({
                    displayId: f.displayId,
                    title: f.title,
                    uuid: f.uuid,
                    projectId: f.projectId,
                    statusCode: f.statusCode,
                    priorityCode: f.priorityCode,
                })),
                developments: developments.map(d => ({
                    displayId: d.displayId,
                    title: d.title,
                    uuid: d.uuid,
                    developmentTypeCode: d.developmentTypeCode,
                    developmentId: d.developmentId,
                    url: d.url,
                })),
            };

            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2)),
            ]);
        } catch (error) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error searching Cloud ALM: ${getErrorMessage(error)}`),
            ]);
        }
    }
}
