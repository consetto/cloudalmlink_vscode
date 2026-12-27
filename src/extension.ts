import * as vscode from 'vscode';
import { registerLmTools } from './ai/lmToolRegistry';
import { CalmApiClient } from './api/calmApiClient';
import { AuthService } from './auth/authService';
import { isCalmId } from './calmIds';
import { registerConnectionCommands } from './commands/connection';
import { registerOpenTransportCommands } from './commands/openTransport';
import { registerSaveLocalCommands } from './commands/saveLocal';
import { registerSearchCommands } from './commands/search';
import { ConfigurationManager } from './configurationManager';
import { OPEN_ITEM_COMMAND, PatternDetector } from './patternDetector';
import { ensureApiConfigured } from './ui';
import { getErrorMessage } from './utils';
import { CalmFileSystemProvider } from './views/calmFileSystemProvider';
import { CalmTreeDataProvider } from './views/calmTreeDataProvider';

export function activate(context: vscode.ExtensionContext): void {
    const outputChannel = vscode.window.createOutputChannel('Cloud ALM Link');
    const configManager = new ConfigurationManager();
    const patternDetector = new PatternDetector(configManager);
    const authService = new AuthService(configManager, context.secrets, outputChannel);
    const apiClient = new CalmApiClient(configManager, authService, outputChannel);
    const treeProvider = new CalmTreeDataProvider(apiClient, configManager);
    const fsProvider = new CalmFileSystemProvider(apiClient);
    const openItem = createOpenItem(configManager, authService, apiClient);

    context.subscriptions.push(
        outputChannel,
        patternDetector,
        treeProvider,
        fsProvider,
        vscode.window.createTreeView('cloudAlmExplorer', { treeDataProvider: treeProvider }),
        vscode.workspace.registerFileSystemProvider('cloudAlm', fsProvider, { isCaseSensitive: true, isReadonly: true }),
        vscode.languages.registerDocumentLinkProvider('*', patternDetector),
        vscode.commands.registerCommand(OPEN_ITEM_COMMAND, openItem),
        vscode.commands.registerCommand('cloudAlmLink.navigateToItem', () => openItemAtCursor(patternDetector, openItem)),
        ...registerLmTools(apiClient, authService),
    );
    registerConnectionCommands(context, authService, treeProvider);
    registerSearchCommands(context, apiClient, authService, openItem);
    registerSaveLocalCommands(context, apiClient, authService);
    registerOpenTransportCommands(context, apiClient, authService, outputChannel, openItem);
    registerEditorListeners(context, patternDetector);

    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
        const isChanged = (key: string) => event.affectsConfiguration(`cloudAlmLink.${key}`);
        if (!event.affectsConfiguration('cloudAlmLink')) {
            return;
        }
        configManager.reload();
        const isOtherTenant = ['tenant', 'region', 'tokenUrl'].some(isChanged);
        if (isOtherTenant) {
            authService.clearToken();
        }
        if (isOtherTenant || isChanged('projectFilter')) {
            treeProvider.refresh();
        }
        patternDetector.updateDecorationType();
        vscode.window.visibleTextEditors.forEach(editor => patternDetector.updateDecorations(editor));
    }));
}

function registerEditorListeners(context: vscode.ExtensionContext, patternDetector: PatternDetector): void {
    let isIdAtCursor = false;
    const updateContext = (editor: vscode.TextEditor | undefined) => {
        const isId = !!editor && patternDetector.getPatternAtPosition(editor.document, editor.selection.active) !== null;
        // Called for every cursor movement
        if (isId !== isIdAtCursor) {
            isIdAtCursor = isId;
            vscode.commands.executeCommand('setContext', 'cloudAlmLink.patternUnderCursor', isId);
        }
    };

    context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument(({ document }) => {
            vscode.window.visibleTextEditors
                .filter(editor => editor.document === document)
                .forEach(editor => patternDetector.updateDecorations(editor));
        }),
        vscode.window.onDidChangeVisibleTextEditors(editors => {
            editors.forEach(editor => patternDetector.updateDecorations(editor));
        }),
        vscode.window.onDidChangeActiveTextEditor(updateContext),
        vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => updateContext(textEditor)),
    );
    vscode.window.visibleTextEditors.forEach(editor => patternDetector.updateDecorations(editor));
    updateContext(vscode.window.activeTextEditor);
}

async function openItemAtCursor(
    patternDetector: PatternDetector,
    openItem: (itemId: string) => Promise<void>,
): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        return;
    }
    const itemId = patternDetector.getPatternAtPosition(editor.document, editor.selection.active);
    if (itemId) {
        await openItem(itemId);
    } else {
        vscode.window.showInformationMessage('No Cloud ALM pattern found at cursor position');
    }
}

/** Returns the function that opens an item in the browser. The ID may come from a link, so it is checked. */
function createOpenItem(configManager: ConfigurationManager, authService: AuthService, apiClient: CalmApiClient) {
    /** Tells the user and returns undefined if the page of the document cannot be determined. */
    async function getDocumentUrl(displayId: string): Promise<string | undefined> {
        if (!(await ensureApiConfigured(authService, 'open documents'))) {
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

    return async (itemId: unknown): Promise<void> => {
        if (!isCalmId(itemId)) {
            return;
        }
        if (!configManager.isConfigured()) {
            const action = await vscode.window.showWarningMessage(
                'Cloud ALM Link is not configured. Please set the tenant in settings.',
                'Open Settings',
            );
            if (action) {
                await vscode.commands.executeCommand('workbench.action.openSettings', 'cloudAlmLink.tenant');
            }
            return;
        }
        try {
            const url = itemId.startsWith('7-') ? await getDocumentUrl(itemId) : configManager.buildItemUrl(itemId);
            if (url) {
                await vscode.env.openExternal(vscode.Uri.parse(url));
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to open ${itemId}: ${getErrorMessage(error)}`);
        }
    };
}
