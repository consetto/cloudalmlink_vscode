/**
 * Pattern Detector for Cloud ALM Link Extension
 *
 * Detects Cloud ALM item patterns (Features: 6-XXXXX, Tasks: 3-XXXXX)
 * in source code and provides visual highlighting with hover information.
 *
 * @module patternDetector
 */

import * as vscode from 'vscode';
import { ConfigurationManager, HighlightStyle } from './configurationManager';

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
 * This class scans documents for Cloud ALM item IDs (Features and Tasks),
 * applies visual decorations to highlight them, and provides hover
 * information with clickable links to Cloud ALM.
 *
 * Pattern format:
 * - Features: 6-XXXXX (e.g., 6-12345)
 * - Tasks: 3-XXXXX (e.g., 3-67890)
 *
 * @implements {vscode.Disposable}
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
export class PatternDetector implements vscode.Disposable {
    /**
     * Regex pattern for Cloud ALM IDs.
     * Matches: 3-XXXXX (Tasks) and 6-XXXXX (Features)
     * Uses word boundaries to avoid partial matches.
     */
    private static readonly CALM_ID_PATTERN = /\b([36]-\d+)\b/g;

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
     * - The item type (Feature or Task)
     * - A clickable link to Cloud ALM (if configured)
     *
     * @param match - The pattern match to create a decoration for
     * @returns Decoration options for the match
     */
    private createDecoration(match: PatternMatch): vscode.DecorationOptions {
        const itemType = match.pattern.startsWith('6-') ? 'Feature' : 'Task';
        const url = this.configManager.buildItemUrl(match.pattern);

        // Create hover message with clickable links
        const hoverMessage = new vscode.MarkdownString();
        hoverMessage.isTrusted = true;
        hoverMessage.supportHtml = true;

        if (url) {
            // Show clickable link when tenant is configured
            hoverMessage.appendMarkdown(
                `**Cloud ALM ${itemType}:** [${match.pattern}](${url})\n\n` +
                `[Open in Cloud ALM](${url})`
            );
        } else {
            // Show configuration hint when tenant is not set
            hoverMessage.appendMarkdown(
                `**Cloud ALM ${itemType}:** ${match.pattern}\n\n` +
                `*Configure tenant in settings to enable navigation*`
            );
        }

        return {
            range: match.range,
            hoverMessage
        };
    }

    /**
     * Finds all Cloud ALM patterns in a document.
     *
     * @param document - The document to search
     * @returns Array of pattern matches with their ranges
     */
    findAllPatterns(document: vscode.TextDocument): PatternMatch[] {
        const text = document.getText();
        const matches: PatternMatch[] = [];

        // Reset regex state for global pattern
        PatternDetector.CALM_ID_PATTERN.lastIndex = 0;

        let match: RegExpExecArray | null;
        while ((match = PatternDetector.CALM_ID_PATTERN.exec(text)) !== null) {
            const startPos = document.positionAt(match.index);
            const endPos = document.positionAt(match.index + match[0].length);

            matches.push({
                pattern: match[1],
                range: new vscode.Range(startPos, endPos)
            });
        }

        return matches;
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
        const line = document.lineAt(position.line).text;

        // Reset regex state for global pattern
        PatternDetector.CALM_ID_PATTERN.lastIndex = 0;

        let match: RegExpExecArray | null;
        while ((match = PatternDetector.CALM_ID_PATTERN.exec(line)) !== null) {
            const startChar = match.index;
            const endChar = match.index + match[0].length;

            // Check if cursor position is within this match
            if (position.character >= startChar && position.character <= endChar) {
                return match[1];
            }
        }

        return null;
    }

    /**
     * Disposes of the decoration type.
     * Called when the extension is deactivated.
     */
    dispose(): void {
        this.decorationType.dispose();
    }
}
