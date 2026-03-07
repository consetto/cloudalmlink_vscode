import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { getErrorMessage } from '../../utils';

interface SearchDocumentsInput {
    searchTerm: string;
}

export async function searchDocumentsCore(
    apiClient: CalmApiClient,
    authService: AuthService,
    searchTerm: string,
): Promise<string> {
    if (!authService.isAuthenticated()) {
        return 'Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.';
    }

    try {
        const documents = await apiClient.searchDocuments(searchTerm);
        const results = documents.map(d => ({
            displayId: d.displayId,
            title: d.title,
            uuid: d.uuid,
            projectId: d.projectId,
        }));
        return JSON.stringify(results, null, 2);
    } catch (error) {
        const message = getErrorMessage(error);
        return `Error searching documents: ${message}`;
    }
}

export class SearchDocumentsTool implements vscode.LanguageModelTool<SearchDocumentsInput> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        options: vscode.LanguageModelToolInvocationOptions<SearchDocumentsInput>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        const result = await searchDocumentsCore(this.apiClient, this.authService, options.input.searchTerm);
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(result)]);
    }
}
