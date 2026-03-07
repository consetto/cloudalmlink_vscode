/**
 * Cloud ALM Link for VS Code
 *
 * Main extension entry point that orchestrates pattern detection,
 * visual highlighting, and navigation to Cloud ALM items.
 *
 * This extension detects Cloud ALM item IDs in source code:
 * - Features: 6-XXXXX (e.g., 6-12345)
 * - Tasks: 3-XXXXX (e.g., 3-67890)
 *
 * And provides:
 * - Visual highlighting of detected patterns
 * - Hover tooltips with clickable links
 * - Context menu navigation to Cloud ALM
 *
 * @module extension
 */

import * as vscode from 'vscode';
import { ConfigurationManager } from './configurationManager';
import { PatternDetector } from './patternDetector';
import { AuthService } from './auth/authService';
import { CalmApiClient } from './api/calmApiClient';
import { CalmTreeDataProvider } from './views/calmTreeDataProvider';
import { CalmFileSystemProvider } from './views/calmFileSystemProvider';
import { registerLmTools } from './ai/lmToolRegistry';
import { getDocumentContentCore } from './ai/tools/getDocumentContent';
import { CalmTreeItem } from './views/calmTreeDataProvider';

/** Global configuration manager instance */
let configManager: ConfigurationManager;

/** Global pattern detector instance */
let patternDetector: PatternDetector;

let authService: AuthService;
let apiClient: CalmApiClient;
let treeProvider: CalmTreeDataProvider;
let fsProvider: CalmFileSystemProvider;

/**
 * Activates the extension.
 *
 * Called by VS Code when the extension is first activated.
 * Initializes managers, registers commands, and sets up event listeners.
 *
 * @param context - The extension context provided by VS Code
 */
export function activate(context: vscode.ExtensionContext): void {
    console.log('Cloud ALM Link extension is now active');

    // Initialize core components
    configManager = new ConfigurationManager();
    patternDetector = new PatternDetector(configManager);
    authService = new AuthService(configManager);
    apiClient = new CalmApiClient(configManager, authService);
    treeProvider = new CalmTreeDataProvider(apiClient);
    fsProvider = new CalmFileSystemProvider(apiClient);

    // Register tree view and file system provider
    const treeView = vscode.window.createTreeView('cloudAlmExplorer', {
        treeDataProvider: treeProvider,
    });
    const fsRegistration = vscode.workspace.registerFileSystemProvider('cloudAlm', fsProvider, {
        isCaseSensitive: true,
        isReadonly: true,
    });

    context.subscriptions.push(treeView, fsRegistration);

    // Register LM tools for AI integration
    const lmDisposables = registerLmTools(apiClient, authService);
    context.subscriptions.push(...lmDisposables);

    // Register commands and event listeners
    registerCommand(context);
    registerCloudAlmCommands(context);
    registerSaveLocalCommands(context);
    registerEventListeners(context);

    // Apply initial decorations to the active editor
    updateActiveEditor();
}

/**
 * Registers the navigation command.
 *
 * The command 'cloudAlmLink.navigateToItem' is triggered from
 * the context menu when the cursor is on a Cloud ALM pattern.
 *
 * @param context - The extension context for subscription management
 */
function registerCommand(context: vscode.ExtensionContext): void {
    const navigateCommand = vscode.commands.registerCommand(
        'cloudAlmLink.navigateToItem',
        navigateToItem
    );

    context.subscriptions.push(navigateCommand);
}

/**
 * Registers all event listeners for the extension.
 *
 * Listeners handle:
 * - Text document changes (update decorations)
 * - Active editor changes (update decorations)
 * - Selection changes (update context menu visibility)
 * - Configuration changes (reload settings)
 *
 * @param context - The extension context for subscription management
 */
function registerEventListeners(context: vscode.ExtensionContext): void {
    // Update decorations when document content changes
    const textChangeListener = vscode.workspace.onDidChangeTextDocument(event => {
        const editor = vscode.window.activeTextEditor;
        if (editor && event.document === editor.document) {
            patternDetector.updateDecorations(editor);
        }
    });

    // Update decorations when switching editors
    const editorChangeListener = vscode.window.onDidChangeActiveTextEditor(editor => {
        if (editor) {
            patternDetector.updateDecorations(editor);
            updateContextForCursor(editor);
        }
    });

    // Update context menu visibility when cursor moves
    const selectionChangeListener = vscode.window.onDidChangeTextEditorSelection(event => {
        updateContextForCursor(event.textEditor);
    });

    // Reload configuration and refresh decorations when settings change
    const configChangeListener = vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('cloudAlmLink')) {
            configManager.reload();
            patternDetector.updateDecorationType();
            updateAllEditors();
        }
    });

    // Register all listeners for cleanup on deactivation
    context.subscriptions.push(
        textChangeListener,
        editorChangeListener,
        selectionChangeListener,
        configChangeListener,
        patternDetector
    );
}

/**
 * Updates decorations in the currently active editor.
 */
function updateActiveEditor(): void {
    const editor = vscode.window.activeTextEditor;
    if (editor) {
        patternDetector.updateDecorations(editor);
        updateContextForCursor(editor);
    }
}

/**
 * Updates decorations in all visible editors.
 * Called when configuration changes affect the display.
 */
function updateAllEditors(): void {
    vscode.window.visibleTextEditors.forEach(editor => {
        patternDetector.updateDecorations(editor);
    });
}

/**
 * Updates the context for the cursor position.
 *
 * Sets the 'cloudAlmLink.patternUnderCursor' context variable
 * which controls whether the context menu item is visible.
 *
 * @param editor - The text editor to check
 */
function updateContextForCursor(editor: vscode.TextEditor): void {
    const pattern = patternDetector.getPatternAtPosition(
        editor.document,
        editor.selection.active
    );

    // Set context for the 'when' clause in package.json
    vscode.commands.executeCommand(
        'setContext',
        'cloudAlmLink.patternUnderCursor',
        pattern !== null
    );
}

/**
 * Navigates to the Cloud ALM item under the cursor.
 *
 * Opens the Cloud ALM URL in the default browser for the
 * pattern at the current cursor position.
 *
 * Handles error cases:
 * - No pattern at cursor position
 * - Extension not configured (missing tenant)
 * - Failed to open URL
 */
async function navigateToItem(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        return;
    }

    // Get the pattern at the current cursor position
    const pattern = patternDetector.getPatternAtPosition(
        editor.document,
        editor.selection.active
    );

    if (!pattern) {
        vscode.window.showInformationMessage('No Cloud ALM pattern found at cursor position');
        return;
    }

    // Check if the extension is configured
    if (!configManager.isConfigured()) {
        const action = await vscode.window.showWarningMessage(
            'Cloud ALM Link is not configured. Please set the tenant in settings.',
            'Open Settings'
        );

        if (action === 'Open Settings') {
            vscode.commands.executeCommand(
                'workbench.action.openSettings',
                'cloudAlmLink.tenant'
            );
        }
        return;
    }

    // Build and open the URL
    const url = configManager.buildItemUrl(pattern);

    if (!url) {
        vscode.window.showErrorMessage(`Unable to build URL for pattern: ${pattern}`);
        return;
    }

    try {
        await vscode.env.openExternal(vscode.Uri.parse(url));
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        vscode.window.showErrorMessage(`Failed to open URL: ${message}`);
    }
}

/**
 * Registers Cloud ALM connectivity commands.
 */
function registerCloudAlmCommands(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('cloudAlmLink.connect', async () => {
            if (!configManager.isApiConfigured()) {
                const action = await vscode.window.showWarningMessage(
                    'Cloud ALM Link: Please configure tenant, region, clientId, and clientSecret in settings.',
                    'Open Settings'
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
                    }
                );
                await vscode.commands.executeCommand('setContext', 'cloudAlmLink.connected', true);
                treeProvider.refresh();
                vscode.window.showInformationMessage('Connected to Cloud ALM.');
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                vscode.window.showErrorMessage(`Failed to connect to Cloud ALM: ${message}`);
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
                        `cloudAlm:/documents/${selected.uuid}/${selected.displayId}.html`
                    );
                    await vscode.commands.executeCommand('vscode.open', uri);
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                vscode.window.showErrorMessage(`Search failed: ${message}`);
            }
        }),
    );
}

/**
 * Registers commands for saving Cloud ALM documents as local files.
 */
function registerSaveLocalCommands(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('cloudAlmLink.saveDocumentLocal', async (treeItem?: CalmTreeItem) => {
            if (!authService.isAuthenticated()) {
                vscode.window.showWarningMessage('Please connect to Cloud ALM first.');
                return;
            }

            let documentId: string | undefined;

            if (treeItem && treeItem.itemType === 'document' && treeItem.documentDisplayId) {
                documentId = treeItem.documentDisplayId;
            } else {
                documentId = await vscode.window.showInputBox({
                    prompt: 'Enter document display ID (e.g. 7-425)',
                    placeHolder: '7-425',
                });
            }

            if (!documentId) {
                return;
            }

            try {
                const content = await getDocumentContentCore(apiClient, authService, documentId);
                if (content.startsWith('Error:')) {
                    vscode.window.showErrorMessage(content);
                    return;
                }
                await saveDocumentFile(documentId, content);
                vscode.window.showInformationMessage(`Document saved to .calm-docs/${documentId}.txt`);
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                vscode.window.showErrorMessage(`Failed to save document: ${message}`);
            }
        }),

        vscode.commands.registerCommand('cloudAlmLink.saveProjectDocumentsLocal', async (treeItem?: CalmTreeItem) => {
            if (!authService.isAuthenticated()) {
                vscode.window.showWarningMessage('Please connect to Cloud ALM first.');
                return;
            }

            if (!treeItem || treeItem.itemType !== 'project' || !treeItem.projectId) {
                vscode.window.showWarningMessage('Please right-click a project in the Cloud ALM explorer.');
                return;
            }

            try {
                const documents = await apiClient.getDocuments(treeItem.projectId);
                if (documents.length === 0) {
                    vscode.window.showInformationMessage('No documents found in this project.');
                    return;
                }

                await vscode.window.withProgress(
                    { location: vscode.ProgressLocation.Notification, title: 'Saving documents...' },
                    async (progress) => {
                        for (let i = 0; i < documents.length; i++) {
                            const doc = documents[i];
                            progress.report({ message: `${doc.displayId} (${i + 1}/${documents.length})` });
                            const content = await getDocumentContentCore(apiClient, authService, doc.uuid);
                            if (!content.startsWith('Error:')) {
                                await saveDocumentFile(doc.displayId, content);
                            }
                        }
                    },
                );

                vscode.window.showInformationMessage(`Saved ${documents.length} documents to .calm-docs/`);
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                vscode.window.showErrorMessage(`Failed to save documents: ${message}`);
            }
        }),
    );
}

async function saveDocumentFile(displayId: string, content: string): Promise<void> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        throw new Error('No workspace folder open. Please open a folder first.');
    }

    const docsDir = vscode.Uri.joinPath(workspaceFolders[0].uri, '.calm-docs');
    await vscode.workspace.fs.createDirectory(docsDir);

    const filePath = vscode.Uri.joinPath(docsDir, `${displayId}.txt`);
    await vscode.workspace.fs.writeFile(filePath, Buffer.from(content, 'utf-8'));
}

/**
 * Deactivates the extension.
 *
 * Called by VS Code when the extension is deactivated.
 * Cleanup is handled automatically through subscriptions.
 */
export function deactivate(): void {
    console.log('Cloud ALM Link extension is now deactivated');
}
