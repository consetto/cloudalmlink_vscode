import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { AuthService } from '../auth/authService';
import { CalmTreeItem } from '../views/calmTreeDataProvider';
import { getDocumentContentCore } from '../ai/tools/getDocumentContent';
import { getErrorMessage } from '../utils';

export function registerSaveLocalCommands(
    context: vscode.ExtensionContext,
    apiClient: CalmApiClient,
    authService: AuthService,
): void {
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
                await suggestGitignore();
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to save document: ${getErrorMessage(error)}`);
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
                await suggestGitignore();
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to save documents: ${getErrorMessage(error)}`);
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

async function suggestGitignore(): Promise<void> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        return;
    }

    const gitignorePath = vscode.Uri.joinPath(workspaceFolders[0].uri, '.gitignore');

    try {
        const content = await vscode.workspace.fs.readFile(gitignorePath);
        const text = Buffer.from(content).toString('utf-8');
        if (text.includes('.calm-docs')) {
            return;
        }
    } catch {
        // .gitignore doesn't exist — still suggest
    }

    const action = await vscode.window.showInformationMessage(
        'Add .calm-docs to .gitignore to avoid committing saved documents?',
        'Add to .gitignore',
        'Dismiss',
    );

    if (action === 'Add to .gitignore') {
        try {
            let existing = '';
            try {
                const content = await vscode.workspace.fs.readFile(gitignorePath);
                existing = Buffer.from(content).toString('utf-8');
            } catch {
                // File doesn't exist yet
            }
            const newContent = existing ? `${existing.trimEnd()}\n.calm-docs/\n` : '.calm-docs/\n';
            await vscode.workspace.fs.writeFile(gitignorePath, Buffer.from(newContent, 'utf-8'));
        } catch {
            vscode.window.showErrorMessage('Failed to update .gitignore');
        }
    }
}
