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

/** Global configuration manager instance */
let configManager: ConfigurationManager;

/** Global pattern detector instance */
let patternDetector: PatternDetector;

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

    // Register commands and event listeners
    registerCommand(context);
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
 * Deactivates the extension.
 *
 * Called by VS Code when the extension is deactivated.
 * Cleanup is handled automatically through subscriptions.
 */
export function deactivate(): void {
    console.log('Cloud ALM Link extension is now deactivated');
}
