import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { getErrorMessage } from '../../utils';

export async function listProjectsCore(
    apiClient: CalmApiClient,
    authService: AuthService,
): Promise<string> {
    if (!authService.isAuthenticated()) {
        return 'Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.';
    }

    try {
        const projects = await apiClient.getProjects();
        const results = projects.map(p => ({
            id: p.id,
            name: p.name,
            status: p.status,
        }));
        return JSON.stringify(results, null, 2);
    } catch (error) {
        const message = getErrorMessage(error);
        return `Error listing projects: ${message}`;
    }
}

export class ListProjectsTool implements vscode.LanguageModelTool<Record<string, never>> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        _options: vscode.LanguageModelToolInvocationOptions<Record<string, never>>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        const result = await listProjectsCore(this.apiClient, this.authService);
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(result)]);
    }
}
