import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { getErrorMessage } from '../../utils';

interface ListProjectDocumentsInput {
    projectId: string;
}

export async function listProjectDocumentsCore(
    apiClient: CalmApiClient,
    authService: AuthService,
    projectId: string,
): Promise<string> {
    if (!authService.isAuthenticated()) {
        return 'Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.';
    }

    try {
        const documents = await apiClient.getDocuments(projectId);
        const results = documents.map(d => ({
            displayId: d.displayId,
            title: d.title,
            uuid: d.uuid,
            modifiedAt: d.modifiedAt,
        }));
        return JSON.stringify(results, null, 2);
    } catch (error) {
        const message = getErrorMessage(error);
        return `Error listing documents: ${message}`;
    }
}

export class ListProjectDocumentsTool implements vscode.LanguageModelTool<ListProjectDocumentsInput> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        options: vscode.LanguageModelToolInvocationOptions<ListProjectDocumentsInput>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        const result = await listProjectDocumentsCore(this.apiClient, this.authService, options.input.projectId);
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(result)]);
    }
}
