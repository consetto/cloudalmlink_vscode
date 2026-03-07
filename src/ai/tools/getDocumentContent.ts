import * as vscode from 'vscode';
import { CalmApiClient } from '../../api/calmApiClient';
import { AuthService } from '../../auth/authService';
import { htmlToMarkdown } from '../htmlToMarkdown';
import { getErrorMessage } from '../../utils';

interface GetDocumentContentInput {
    documentId: string;
}

export async function getDocumentContentCore(
    apiClient: CalmApiClient,
    authService: AuthService,
    documentId: string,
): Promise<string> {
    if (!authService.isAuthenticated()) {
        return 'Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.';
    }

    try {
        let uuid = documentId;

        // If displayId format (e.g. "7-425"), search to resolve UUID
        if (/^\d+-\d+$/.test(documentId)) {
            const results = await apiClient.searchDocuments(documentId);
            const match = results.find(d => d.displayId === documentId);
            if (!match) {
                return `Error: Document with displayId "${documentId}" not found.`;
            }
            uuid = match.uuid;
        }

        const doc = await apiClient.getDocument(uuid);
        const plainText = doc.content ? htmlToMarkdown(doc.content) : '(no content)';

        const header = [
            `Title: ${doc.title}`,
            `Display ID: ${doc.displayId}`,
            ...(doc.modifiedAt ? [`Modified: ${doc.modifiedAt}`] : []),
            '',
            '---',
            '',
        ].join('\n');

        return header + plainText;
    } catch (error) {
        const message = getErrorMessage(error);
        return `Error fetching document: ${message}`;
    }
}

export class GetDocumentContentTool implements vscode.LanguageModelTool<GetDocumentContentInput> {
    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly authService: AuthService,
    ) {}

    async invoke(
        options: vscode.LanguageModelToolInvocationOptions<GetDocumentContentInput>,
        _token: vscode.CancellationToken,
    ): Promise<vscode.LanguageModelToolResult> {
        const result = await getDocumentContentCore(this.apiClient, this.authService, options.input.documentId);
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(result)]);
    }
}
