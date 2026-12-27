import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { AuthService } from '../auth/authService';
import { ensureConnected } from '../ui';
import { getErrorMessage } from '../utils';
import { toItemUri } from '../views/calmFileSystemProvider';

interface SearchItem {
    displayId: string;
    title: string;
}

export function registerSearchCommands(
    context: vscode.ExtensionContext,
    apiClient: CalmApiClient,
    authService: AuthService,
    openItem: (itemId: string) => Promise<void>,
): void {
    function register<T extends SearchItem>(
        command: string,
        noun: string,
        search: (term: string) => Promise<T[]>,
        getCode: (item: T) => string | undefined,
        open: (item: T) => Thenable<unknown>,
    ): void {
        context.subscriptions.push(vscode.commands.registerCommand(command, async () => {
            if (!ensureConnected(authService)) {
                return;
            }
            const term = await vscode.window.showInputBox({
                prompt: `Search for Cloud ALM ${noun}s`,
                placeHolder: 'Enter search term...',
            });
            if (!term) {
                return;
            }

            try {
                const items = await search(term);
                if (items.length === 0) {
                    vscode.window.showInformationMessage(`No ${noun}s found.`);
                    return;
                }
                const selected = await vscode.window.showQuickPick(
                    items.map(item => {
                        const code = getCode(item);
                        return { label: item.displayId, description: `${item.title}${code ? ` [${code}]` : ''}`, item };
                    }),
                    { placeHolder: `Select a ${noun} to open`, matchOnDescription: true },
                );
                if (selected) {
                    await open(selected.item);
                }
            } catch (error) {
                vscode.window.showErrorMessage(`Search failed: ${getErrorMessage(error)}`);
            }
        }));
    }

    register(
        'cloudAlmLink.searchDocument', 'document',
        term => apiClient.searchDocuments(term),
        () => undefined,
        item => vscode.commands.executeCommand('vscode.open', toItemUri('documents', item)),
    );
    register(
        'cloudAlmLink.searchFeature', 'feature',
        term => apiClient.searchFeatures(term),
        item => item.statusCode,
        item => openItem(item.displayId),
    );
    register(
        'cloudAlmLink.searchDevelopment', 'development',
        term => apiClient.searchDevelopments(term),
        item => item.developmentTypeCode,
        // The address is free text in Cloud ALM; only web pages are opened
        item => item.url && /^https?:\/\//i.test(item.url)
            ? vscode.env.openExternal(vscode.Uri.parse(item.url))
            : openItem(item.displayId),
    );
}
