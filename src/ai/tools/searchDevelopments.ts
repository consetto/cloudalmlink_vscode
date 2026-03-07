import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { getErrorMessage } from '../../utils';

interface SearchDevelopmentsInput {
    searchTerm: string;
}

export class SearchDevelopmentsTool implements vscode.LanguageModelTool<SearchDevelopmentsInput> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        options: vscode.LanguageModelToolInvocationOptions<SearchDevelopmentsInput>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        if (!this.authService.isAuthenticated()) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.'),
            ]);
        }

        try {
            const developments = await this.apiClient.searchDevelopments(options.input.searchTerm);
            const results = developments.map(d => ({
                displayId: d.displayId,
                title: d.title,
                uuid: d.uuid,
                developmentTypeCode: d.developmentTypeCode,
                developmentId: d.developmentId,
                url: d.url,
            }));
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(JSON.stringify(results, null, 2)),
            ]);
        } catch (error) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error searching developments: ${getErrorMessage(error)}`),
            ]);
        }
    }
}
