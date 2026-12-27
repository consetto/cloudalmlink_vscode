import * as vscode from 'vscode';
import { ConfigurationManager } from './configurationManager';
import { OPEN_ITEM_COMMAND, PatternDetector } from './patternDetector';
import { isCalmId } from './calmIds';
import { AuthService } from './auth/authService';
import { CalmApiClient } from './api/calmApiClient';
import { CalmTreeDataProvider } from './views/calmTreeDataProvider';
import { CalmFileSystemProvider } from './views/calmFileSystemProvider';
import { registerLmTools } from './ai/lmToolRegistry';
import { registerSaveLocalCommands } from './commands/saveLocal';
import { registerOpenTransportCommands } from './commands/openTransport';
import { getErrorMessage } from './utils';

let configManager: ConfigurationManager;
let patternDetector: PatternDetector;
let authService: AuthService;
let apiClient: CalmApiClient;
let treeProvider: CalmTreeDataProvider;
let fsProvider: CalmFileSystemProvider;
let outputChannel: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext): void {
    outputChannel = vscode.window.createOutputChannel('Cloud ALM Link');
    context.subscriptions.push(outputChannel);

    configManager = new ConfigurationManager();
    patternDetector = new PatternDetector(configManager);
    authService = new AuthService(configManager, context.secrets, outputChannel);
    apiClient = new CalmApiClient(configManager, authService, outputChannel);
    treeProvider = new CalmTreeDataProvider(apiClient, configManager);
    fsProvider = new CalmFileSystemProvider(apiClient);

    const treeView = vscode.window.createTreeView('cloudAlmExplorer', {
        treeDataProvider: treeProvider,
    });
    const fsRegistration = vscode.workspace.registerFileSystemProvider('cloudAlm', fsProvider, {
        isCaseSensitive: true,
        isReadonly: true,
    });

    context.subscriptions.push(treeView, fsRegistration);

    const lmDisposables = registerLmTools(apiClient, authService);
    context.subscriptions.push(...lmDisposables);

    registerNavigateCommand(context);
    registerCloudAlmCommands(context);
    registerCredentialCommands(context);
    registerSaveLocalCommands(context, apiClient, authService);
    registerOpenTransportCommands(context, apiClient, authService, outputChannel, openItem);
    registerEventListeners(context);

    updateActiveEditor();
}

function registerNavigateCommand(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('cloudAlmLink.navigateToItem', navigateToItem),
        vscode.commands.registerCommand(OPEN_ITEM_COMMAND, openItem),
        vscode.languages.registerDocumentLinkProvider('*', patternDetector),
    );
}

function registerEventListeners(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument(event => {
            const editor = vscode.window.activeTextEditor;
            if (editor && event.document === editor.document) {
                patternDetector.updateDecorations(editor);
            }
        }),
        vscode.window.onDidChangeActiveTextEditor(editor => {
            if (editor) {
                patternDetector.updateDecorations(editor);
                updateContextForCursor(editor);
            }
        }),
        vscode.window.onDidChangeTextEditorSelection(event => {
            updateContextForCursor(event.textEditor);
        }),
        vscode.workspace.onDidChangeConfiguration(event => {
            if (event.affectsConfiguration('cloudAlmLink')) {
                configManager.reload();
                if (['tenant', 'region', 'tokenUrl'].some(key => event.affectsConfiguration(`cloudAlmLink.${key}`))) {
                    // The token belongs to the previous tenant
                    authService.clearToken();
                }
                patternDetector.updateDecorationType();
                updateAllEditors();
            }
        }),
        patternDetector,
    );
}

function updateActiveEditor(): void {
    const editor = vscode.window.activeTextEditor;
    if (editor) {
        patternDetector.updateDecorations(editor);
        updateContextForCursor(editor);
    }
}

function updateAllEditors(): void {
    vscode.window.visibleTextEditors.forEach(editor => {
        patternDetector.updateDecorations(editor);
    });
}

function updateContextForCursor(editor: vscode.TextEditor): void {
    const pattern = patternDetector.getPatternAtPosition(
        editor.document,
        editor.selection.active,
    );
    vscode.commands.executeCommand(
        'setContext',
        'cloudAlmLink.patternUnderCursor',
        pattern !== null,
    );
}

async function navigateToItem(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        return;
    }

    const pattern = patternDetector.getPatternAtPosition(
        editor.document,
        editor.selection.active,
    );

    if (!pattern) {
        vscode.window.showInformationMessage('No Cloud ALM pattern found at cursor position');
        return;
    }

    await openItem(pattern);
}

/** Opens a Cloud ALM item in the browser. The ID may come from a link, so it is checked. */
async function openItem(itemId: unknown): Promise<void> {
    if (!isCalmId(itemId)) {
        return;
    }

    if (!configManager.isConfigured()) {
        const action = await vscode.window.showWarningMessage(
            'Cloud ALM Link is not configured. Please set the tenant in settings.',
            'Open Settings',
        );
        if (action === 'Open Settings') {
            vscode.commands.executeCommand('workbench.action.openSettings', 'cloudAlmLink.tenant');
        }
        return;
    }

    try {
        const url = itemId.startsWith('7-') ? await getDocumentUrl(itemId) : configManager.buildItemUrl(itemId);
        if (url) {
            await vscode.env.openExternal(vscode.Uri.parse(url));
        }
    } catch (error) {
        vscode.window.showErrorMessage(`Failed to open URL: ${getErrorMessage(error)}`);
    }
}

/** Looks up the document's page; tells the user and returns undefined if that is not possible. */
async function getDocumentUrl(displayId: string): Promise<string | undefined> {
    if (!(await authService.isApiConfigured())) {
        const action = await vscode.window.showWarningMessage(
            'Cloud ALM Link: Opening a document needs API credentials, because its page is not addressed by the document ID.',
            'Set Credentials',
        );
        if (action === 'Set Credentials') {
            await vscode.commands.executeCommand('cloudAlmLink.setCredentials');
        }
        return undefined;
    }

    const uuid = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: `Looking up document ${displayId}...` },
        () => apiClient.getDocumentUuid(displayId),
    );
    if (!uuid) {
        vscode.window.showInformationMessage(`No Cloud ALM document found for ${displayId}.`);
        return undefined;
    }
    return configManager.buildDocumentUrl(uuid);
}

function registerCloudAlmCommands(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('cloudAlmLink.connect', async () => {
            if (!(await authService.isApiConfigured())) {
                const action = await vscode.window.showWarningMessage(
                    'Cloud ALM Link: Please configure tenant and region in settings, then run "Set Credentials" to store clientId and clientSecret.',
                    'Open Settings',
                );
                if (action === 'Open Settings') {
                    vscode.commands.executeCommand('workbench.action.openSettings', 'cloudAlmLink');
                }
                return;
            }

            try {
                await vscode.window.withProgress(
                    { location: vscode.ProgressLocation.Notification, title: 'Connecting to Cloud ALM...' },
                    async () => {
                        await authService.authenticate();
                    },
                );
                await vscode.commands.executeCommand('setContext', 'cloudAlmLink.connected', true);
                treeProvider.refresh();
                vscode.window.showInformationMessage('Connected to Cloud ALM.');
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to connect to Cloud ALM: ${getErrorMessage(error)}`);
            }
        }),

        vscode.commands.registerCommand('cloudAlmLink.disconnect', () => {
            authService.clearToken();
            vscode.commands.executeCommand('setContext', 'cloudAlmLink.connected', false);
            treeProvider.refresh();
            vscode.window.showInformationMessage('Disconnected from Cloud ALM.');
        }),

        vscode.commands.registerCommand('cloudAlmLink.refreshTree', () => {
            treeProvider.refresh();
        }),

        vscode.commands.registerCommand('cloudAlmLink.searchDocument', async () => {
            if (!authService.isAuthenticated()) {
                vscode.window.showWarningMessage('Please connect to Cloud ALM first.');
                return;
            }

            const term = await vscode.window.showInputBox({
                prompt: 'Search for Cloud ALM documents',
                placeHolder: 'Enter search term...',
            });

            if (!term) {
                return;
            }

            try {
                const documents = await apiClient.searchDocuments(term);

                if (documents.length === 0) {
                    vscode.window.showInformationMessage('No documents found.');
                    return;
                }

                const items = documents.map((d) => ({
                    label: d.displayId,
                    description: d.title,
                    uuid: d.uuid,
                    displayId: d.displayId,
                }));

                const selected = await vscode.window.showQuickPick(items, {
                    placeHolder: 'Select a document to open',
                });

                if (selected) {
                    const uri = vscode.Uri.parse(
                        `cloudAlm:/documents/${selected.uuid}/${selected.displayId}.html`,
                    );
                    await vscode.commands.executeCommand('vscode.open', uri);
                }
            } catch (error) {
                vscode.window.showErrorMessage(`Search failed: ${getErrorMessage(error)}`);
            }
        }),

        vscode.commands.registerCommand('cloudAlmLink.searchFeature', async () => {
            if (!authService.isAuthenticated()) {
                vscode.window.showWarningMessage('Please connect to Cloud ALM first.');
                return;
            }

            const term = await vscode.window.showInputBox({
                prompt: 'Search for Cloud ALM features',
                placeHolder: 'Enter search term...',
            });

            if (!term) {
                return;
            }

            try {
                const features = await apiClient.searchFeatures(term);

                if (features.length === 0) {
                    vscode.window.showInformationMessage('No features found.');
                    return;
                }

                const items = features.map((f) => ({
                    label: f.displayId,
                    description: `${f.title}${f.statusCode ? ` [${f.statusCode}]` : ''}`,
                    uuid: f.uuid,
                    displayId: f.displayId,
                }));

                const selected = await vscode.window.showQuickPick(items, {
                    placeHolder: 'Select a feature',
                });

                if (selected) {
                    const url = configManager.buildItemUrl(selected.displayId);
                    if (url) {
                        await vscode.env.openExternal(vscode.Uri.parse(url));
                    }
                }
            } catch (error) {
                vscode.window.showErrorMessage(`Search failed: ${getErrorMessage(error)}`);
            }
        }),

        vscode.commands.registerCommand('cloudAlmLink.searchDevelopment', async () => {
            if (!authService.isAuthenticated()) {
                vscode.window.showWarningMessage('Please connect to Cloud ALM first.');
                return;
            }

            const term = await vscode.window.showInputBox({
                prompt: 'Search for Cloud ALM developments',
                placeHolder: 'Enter search term...',
            });

            if (!term) {
                return;
            }

            try {
                const developments = await apiClient.searchDevelopments(term);

                if (developments.length === 0) {
                    vscode.window.showInformationMessage('No developments found.');
                    return;
                }

                const items = developments.map((d) => ({
                    label: d.displayId,
                    description: `${d.title}${d.developmentTypeCode ? ` [${d.developmentTypeCode}]` : ''}`,
                    uuid: d.uuid,
                    url: d.url,
                }));

                const selected = await vscode.window.showQuickPick(items, {
                    placeHolder: 'Select a development',
                });

                if (selected?.url) {
                    await vscode.env.openExternal(vscode.Uri.parse(selected.url));
                }
            } catch (error) {
                vscode.window.showErrorMessage(`Search failed: ${getErrorMessage(error)}`);
            }
        }),
    );
}

function registerCredentialCommands(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('cloudAlmLink.setCredentials', async () => {
            const clientId = await vscode.window.showInputBox({
                prompt: 'Enter OAuth2 Client ID',
                placeHolder: 'Client ID',
                ignoreFocusOut: true,
            });
            if (!clientId) {
                return;
            }

            const clientSecret = await vscode.window.showInputBox({
                prompt: 'Enter OAuth2 Client Secret',
                placeHolder: 'Client Secret',
                password: true,
                ignoreFocusOut: true,
            });
            if (!clientSecret) {
                return;
            }

            await authService.setCredentials(clientId, clientSecret);
            vscode.window.showInformationMessage('Cloud ALM credentials stored securely.');
        }),

        vscode.commands.registerCommand('cloudAlmLink.clearCredentials', async () => {
            await authService.clearCredentials();
            vscode.window.showInformationMessage('Cloud ALM credentials cleared.');
        }),
    );
}

export function deactivate(): void {
    // Cleanup handled by subscriptions
}
