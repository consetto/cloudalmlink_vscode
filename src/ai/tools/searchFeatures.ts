import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { getErrorMessage } from '../../utils';

interface SearchFeaturesInput {
    searchTerm: string;
}

export class SearchFeaturesTool implements vscode.LanguageModelTool<SearchFeaturesInput> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        options: vscode.LanguageModelToolInvocationOptions<SearchFeaturesInput>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        if (!this.authService.isAuthenticated()) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.'),
            ]);
        }

        try {
            const features = await this.apiClient.searchFeatures(options.input.searchTerm);
            const results = features.map(f => ({
                displayId: f.displayId,
                title: f.title,
                uuid: f.uuid,
                projectId: f.projectId,
                statusCode: f.statusCode,
                priorityCode: f.priorityCode,
            }));
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(JSON.stringify(results, null, 2)),
            ]);
        } catch (error) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error searching features: ${getErrorMessage(error)}`),
            ]);
        }
    }
}
