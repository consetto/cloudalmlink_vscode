import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { getErrorMessage } from '../../utils';
import { htmlToMarkdown } from '../htmlToMarkdown';

interface GetFeatureDetailsInput {
    featureId: string;
}

export class GetFeatureDetailsTool implements vscode.LanguageModelTool<GetFeatureDetailsInput> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        options: vscode.LanguageModelToolInvocationOptions<GetFeatureDetailsInput>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        if (!this.authService.isAuthenticated()) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.'),
            ]);
        }

        try {
            let uuid = options.input.featureId;

            // If displayId format (e.g. "6-42"), search to resolve UUID
            if (/^\d+-\d+$/.test(uuid)) {
                const results = await this.apiClient.searchFeatures(uuid);
                const match = results.find(f => f.displayId === uuid);
                if (!match) {
                    return new vscode.LanguageModelToolResult([
                        new vscode.LanguageModelTextPart(`Error: Feature with displayId "${uuid}" not found.`),
                    ]);
                }
                uuid = match.uuid;
            }

            const feature = await this.apiClient.getFeature(uuid);
            const lines = [
                `Title: ${feature.title}`,
                `Display ID: ${feature.displayId}`,
                `Status: ${feature.statusCode ?? 'N/A'}`,
                `Priority: ${feature.priorityCode ?? 'N/A'}`,
                `Project ID: ${feature.projectId}`,
                ...(feature.modifiedAt ? [`Modified: ${feature.modifiedAt}`] : []),
                '',
                '---',
                '',
                feature.description ? htmlToMarkdown(feature.description) : '(no description)',
            ];

            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(lines.join('\n')),
            ]);
        } catch (error) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error fetching feature: ${getErrorMessage(error)}`),
            ]);
        }
    }
}
