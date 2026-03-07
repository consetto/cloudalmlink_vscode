import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { getErrorMessage } from '../../utils';
import { htmlToMarkdown } from '../htmlToMarkdown';

interface GetDevelopmentDetailsInput {
    developmentId: string;
}

export class GetDevelopmentDetailsTool implements vscode.LanguageModelTool<GetDevelopmentDetailsInput> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        options: vscode.LanguageModelToolInvocationOptions<GetDevelopmentDetailsInput>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        if (!this.authService.isAuthenticated()) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart('Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.'),
            ]);
        }

        try {
            let uuid = options.input.developmentId;

            // If displayId format (e.g. "15-19"), search to resolve UUID
            if (/^\d+-\d+$/.test(uuid)) {
                const results = await this.apiClient.searchDevelopments(uuid);
                const match = results.find(d => d.displayId === uuid);
                if (!match) {
                    return new vscode.LanguageModelToolResult([
                        new vscode.LanguageModelTextPart(`Error: Development with displayId "${uuid}" not found.`),
                    ]);
                }
                uuid = match.uuid;
            }

            const dev = await this.apiClient.getDevelopment(uuid);
            const lines = [
                `Title: ${dev.title}`,
                `Display ID: ${dev.displayId}`,
                `Type: ${dev.developmentTypeCode ?? 'N/A'}`,
                `Development ID: ${dev.developmentId ?? 'N/A'}`,
                ...(dev.url ? [`URL: ${dev.url}`] : []),
                ...(dev.ownerId ? [`Owner: ${dev.ownerId}`] : []),
                ...(dev.modifiedAt ? [`Modified: ${dev.modifiedAt}`] : []),
                '',
                '---',
                '',
                dev.description ? htmlToMarkdown(dev.description) : '(no description)',
            ];

            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(lines.join('\n')),
            ]);
        } catch (error) {
            return new vscode.LanguageModelToolResult([
                new vscode.LanguageModelTextPart(`Error fetching development: ${getErrorMessage(error)}`),
            ]);
        }
    }
}
