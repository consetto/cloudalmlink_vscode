/**
 * Pattern Detector for Cloud ALM Link Extension
 *
 * Detects Cloud ALM item patterns (Features: 6-XXXXX, Tasks: 3-XXXXX,
 * Documents: 7-XXXXX, Library Elements: 15-XXXXX)
 * in source code and provides visual highlighting with hover information.
 *
 * @module patternDetector
 */

import * as vscode from 'vscode';
import { ConfigurationManager, HighlightStyle } from './configurationManager';
import { findCalmIds, findCalmIdsInAbapComments, getCalmIdLabel } from './calmIds';

/** Internal command that opens the Cloud ALM item whose ID it is given. */
export const OPEN_ITEM_COMMAND = 'cloudAlmLink.openItem';

function openItemUri(itemId: string): vscode.Uri {
    return vscode.Uri.parse(`command:${OPEN_ITEM_COMMAND}?${encodeURIComponent(JSON.stringify([itemId]))}`);
}

/**
 * Represents a matched Cloud ALM pattern in a document.
 */
export interface PatternMatch {
    /** The matched pattern string (e.g., '6-12345') */
    pattern: string;
    /** The range in the document where the pattern was found */
    range: vscode.Range;
}

/**
 * Detects and highlights Cloud ALM patterns in VS Code editors.
 *
 * This class scans documents for Cloud ALM item IDs,
 * applies visual decorations to highlight them, and provides hover
 * information with clickable links to Cloud ALM.
 *
 * Pattern format:
 * - Features: 6-XXXXX (e.g., 6-12345)
 * - Tasks: 3-XXXXX (e.g., 3-67890)
 * - Documents: 7-XXXXX (e.g., 7-5678)
 * - Library Elements: 15-XXXXX (e.g., 15-9012)
 *
 * @implements {vscode.Disposable}
 * @implements {vscode.DocumentLinkProvider}
 *
 * @example
 * ```typescript
 * const detector = new PatternDetector(configManager);
 * detector.updateDecorations(editor);
 *
 * const pattern = detector.getPatternAtPosition(document, position);
 * if (pattern) {
 *     console.log(`Found pattern: ${pattern}`);
 * }
 * ```
 */
export class PatternDetector implements vscode.Disposable, vscode.DocumentLinkProvider {
    /** VS Code decoration type for highlighting patterns */
    private decorationType: vscode.TextEditorDecorationType;

    /** Reference to configuration manager for URL building and settings */
    private readonly configManager: ConfigurationManager;

    /**
     * Creates a new PatternDetector instance.
     * @param configManager - The configuration manager for settings access
     */
    constructor(configManager: ConfigurationManager) {
        this.configManager = configManager;
        this.decorationType = this.createDecorationType();
    }

    /**
     * Creates a VS Code decoration type based on user settings.
     * @returns A new TextEditorDecorationType
     */
    private createDecorationType(): vscode.TextEditorDecorationType {
        const style = this.configManager.getHighlightStyle();
        const options = this.getDecorationOptions(style);
        return vscode.window.createTextEditorDecorationType(options);
    }

    /**
     * Gets decoration render options for the specified style.
     *
     * @param style - The highlight style to use
     * @returns Decoration render options for VS Code
     */
    private getDecorationOptions(style: HighlightStyle): vscode.DecorationRenderOptions {
        switch (style) {
            case 'background':
                return {
                    backgroundColor: new vscode.ThemeColor('editor.hoverHighlightBackground'),
                    borderRadius: '3px',
                    cursor: 'pointer',
                };

            case 'border':
                return {
                    border: '1px solid',
                    borderColor: new vscode.ThemeColor('editorLink.activeForeground'),
                    borderRadius: '3px',
                    cursor: 'pointer',
                };

            case 'underline':
            default:
                return {
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    // Different colors for light and dark themes
                    light: {
                        textDecoration: 'underline rgba(0, 102, 204, 0.6)'
                    },
                    dark: {
                        textDecoration: 'underline rgba(100, 149, 237, 0.6)'
                    }
                };
        }
    }

    /**
     * Recreates the decoration type with current settings.
     * Call this when highlight settings change.
     */
    updateDecorationType(): void {
        this.decorationType.dispose();
        this.decorationType = this.createDecorationType();
    }

    /**
     * Updates decorations for all Cloud ALM patterns in the editor.
     *
     * Scans the document for patterns and applies visual decorations
     * with hover information. If highlighting is disabled in settings,
     * clears all existing decorations.
     *
     * @param editor - The text editor to update decorations for
     */
    updateDecorations(editor: vscode.TextEditor): void {
        // Clear decorations if highlighting is disabled
        if (!this.configManager.isHighlightingEnabled()) {
            editor.setDecorations(this.decorationType, []);
            return;
        }

        // Find all patterns and create decorations
        const matches = this.findAllPatterns(editor.document);
        const decorations = matches.map(match => this.createDecoration(match));

        editor.setDecorations(this.decorationType, decorations);
    }

    /**
     * Creates a decoration for a single pattern match.
     *
     * The decoration includes a hover message with:
     * - The item type, e.g. Feature or Task
     * - A clickable link to Cloud ALM (if configured)
     *
     * @param match - The pattern match to create a decoration for
     * @returns Decoration options for the match
     */
    private createDecoration(match: PatternMatch): vscode.DecorationOptions {
        const label = `**Cloud ALM ${getCalmIdLabel(match.pattern)}:** ${match.pattern}\n\n`;
        const hoverMessage = new vscode.MarkdownString();

        if (this.configManager.isConfigured()) {
            hoverMessage.isTrusted = { enabledCommands: [OPEN_ITEM_COMMAND] };
            hoverMessage.appendMarkdown(`${label}[Open in Cloud ALM](${openItemUri(match.pattern)})`);
        } else {
            hoverMessage.appendMarkdown(`${label}*Configure tenant in settings to enable navigation*`);
        }

        return {
            range: match.range,
            hoverMessage
        };
    }

    /** Makes the IDs clickable with Ctrl/Cmd+click; off when highlighting is, as links are underlined. */
    provideDocumentLinks(document: vscode.TextDocument): vscode.DocumentLink[] {
        if (!this.configManager.isHighlightingEnabled()) {
            return [];
        }
        return this.findAllPatterns(document).map(match => {
            const link = new vscode.DocumentLink(match.range, openItemUri(match.pattern));
            link.tooltip = `Open ${getCalmIdLabel(match.pattern)} ${match.pattern} in Cloud ALM`;
            return link;
        });
    }

    /**
     * Finds all Cloud ALM patterns in a document.
     *
     * @param document - The document to search
     * @returns Array of pattern matches with their ranges
     */
    findAllPatterns(document: vscode.TextDocument): PatternMatch[] {
        const matches: PatternMatch[] = [];
        for (let line = 0; line < document.lineCount; line++) {
            matches.push(...this.findInLine(document, line));
        }
        return matches;
    }

    /** In ABAP only comments are searched, as in Cloud ALM Link for ADT. */
    private findInLine(document: vscode.TextDocument, line: number): PatternMatch[] {
        const text = document.lineAt(line).text;
        const ids = document.languageId === 'abap' ? findCalmIdsInAbapComments(text) : findCalmIds(text);
        return ids.map(({ id, start, end }) => ({
            pattern: id,
            range: new vscode.Range(line, start, line, end),
        }));
    }

    /**
     * Gets the Cloud ALM pattern at a specific position in a document.
     *
     * Used to determine if the cursor is positioned on a pattern,
     * enabling context menu visibility and navigation.
     *
     * @param document - The document to check
     * @param position - The position to check
     * @returns The pattern string if found, null otherwise
     */
    getPatternAtPosition(document: vscode.TextDocument, position: vscode.Position): string | null {
        const match = this.findInLine(document, position.line).find(({ range }) => range.contains(position));
        return match ? match.pattern : null;
    }

    /**
     * Disposes of the decoration type.
     * Called when the extension is deactivated.
     */
    dispose(): void {
        this.decorationType.dispose();
    }
}
