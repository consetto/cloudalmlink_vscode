import * as vscode from 'vscode';
import { AuthService } from '../auth/authService';
import { ensureApiConfigured } from '../ui';
import { getErrorMessage } from '../utils';
import { CalmTreeDataProvider } from '../views/calmTreeDataProvider';

export function registerConnectionCommands(
    context: vscode.ExtensionContext,
    authService: AuthService,
    treeProvider: CalmTreeDataProvider,
): void {
    /** Shows or hides the Cloud ALM view. */
    async function setConnected(isConnected: boolean): Promise<void> {
        await vscode.commands.executeCommand('setContext', 'cloudAlmLink.connected', isConnected);
        treeProvider.refresh();
    }

    async function connect(): Promise<void> {
        if (!(await ensureApiConfigured(authService, 'connect to Cloud ALM'))) {
            return;
        }
        try {
            await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: 'Connecting to Cloud ALM...' },
                () => authService.authenticate(),
            );
            await setConnected(true);
            vscode.window.showInformationMessage('Connected to Cloud ALM.');
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to connect to Cloud ALM: ${getErrorMessage(error)}`);
        }
    }

    async function setCredentials(): Promise<void> {
        const clientId = await vscode.window.showInputBox({
            prompt: 'Enter OAuth2 Client ID',
            placeHolder: 'Client ID',
            ignoreFocusOut: true,
        });
        const clientSecret = clientId && await vscode.window.showInputBox({
            prompt: 'Enter OAuth2 Client Secret',
            placeHolder: 'Client Secret',
            password: true,
            ignoreFocusOut: true,
        });
        if (clientId && clientSecret) {
            await authService.setCredentials(clientId, clientSecret);
            vscode.window.showInformationMessage('Cloud ALM credentials stored securely.');
        }
    }

    context.subscriptions.push(
        vscode.commands.registerCommand('cloudAlmLink.connect', connect),
        vscode.commands.registerCommand('cloudAlmLink.disconnect', async () => {
            authService.clearToken();
            await setConnected(false);
            vscode.window.showInformationMessage('Disconnected from Cloud ALM.');
        }),
        vscode.commands.registerCommand('cloudAlmLink.refreshTree', () => treeProvider.refresh()),
        vscode.commands.registerCommand('cloudAlmLink.setCredentials', setCredentials),
        vscode.commands.registerCommand('cloudAlmLink.clearCredentials', async () => {
            await authService.clearCredentials();
            await setConnected(false);
            vscode.window.showInformationMessage('Cloud ALM credentials cleared.');
        }),
    );
}
