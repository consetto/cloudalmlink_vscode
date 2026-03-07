import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { AuthService } from '../auth/authService';
import { CalmTreeItem } from '../views/calmTreeDataProvider';
import { CalmFeature, CalmDevelopment } from '../api/types';
import { getDocumentContentCore } from '../ai/tools/getDocumentContent';
import { getErrorMessage } from '../utils';
import { htmlToMarkdown } from '../ai/htmlToMarkdown';
import { STATUS_LABELS, PRIORITY_LABELS } from '../constants';

export function registerSaveLocalCommands(
    context: vscode.ExtensionContext,
    apiClient: CalmApiClient,
    authService: AuthService,
): void {
    context.subscriptions.push(
        // Save single document
        vscode.commands.registerCommand('cloudAlmLink.saveDocumentLocal', async (treeItem?: CalmTreeItem) => {
            if (!requireAuth(authService)) { return; }

            let documentId: string | undefined;
            if (treeItem && treeItem.itemType === 'document' && treeItem.itemDisplayId) {
                documentId = treeItem.itemDisplayId;
            } else {
                documentId = await vscode.window.showInputBox({
                    prompt: 'Enter document display ID (e.g. 7-425)',
                    placeHolder: '7-425',
                });
            }
            if (!documentId) { return; }

            try {
                const content = await getDocumentContentCore(apiClient, authService, documentId);
                if (content.startsWith('Error:')) {
                    vscode.window.showErrorMessage(content);
                    return;
                }
                await saveFile('documents', documentId, content);
                vscode.window.showInformationMessage(`Document saved to .calm-docs/documents/${documentId}.txt`);
                await suggestGitignore();
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to save document: ${getErrorMessage(error)}`);
            }
        }),

        // Save all project documents
        vscode.commands.registerCommand('cloudAlmLink.saveProjectDocumentsLocal', async (treeItem?: CalmTreeItem) => {
            if (!requireAuth(authService)) { return; }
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
                                await saveFile('documents', doc.displayId, content);
                            }
                        }
                    },
                );

                vscode.window.showInformationMessage(`Saved ${documents.length} documents to .calm-docs/documents/`);
                await suggestGitignore();
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to save documents: ${getErrorMessage(error)}`);
            }
        }),

        // Save single feature
        vscode.commands.registerCommand('cloudAlmLink.saveFeatureLocal', async (treeItem?: CalmTreeItem) => {
            if (!requireAuth(authService)) { return; }

            let featureUuid: string | undefined;
            let featureDisplayId: string | undefined;

            if (treeItem && treeItem.itemType === 'feature' && treeItem.itemUuid) {
                featureUuid = treeItem.itemUuid;
                featureDisplayId = treeItem.itemDisplayId;
            } else {
                featureDisplayId = await vscode.window.showInputBox({
                    prompt: 'Enter feature display ID (e.g. 6-42)',
                    placeHolder: '6-42',
                });
                if (!featureDisplayId) { return; }
                // Resolve UUID via search
                const results = await apiClient.searchFeatures(featureDisplayId);
                const match = results.find(f => f.displayId === featureDisplayId);
                if (!match) {
                    vscode.window.showErrorMessage(`Feature "${featureDisplayId}" not found.`);
                    return;
                }
                featureUuid = match.uuid;
            }

            if (!featureUuid || !featureDisplayId) { return; }

            try {
                const feature = await apiClient.getFeature(featureUuid);
                const content = renderFeatureText(feature);
                await saveFile('features', featureDisplayId, content);
                vscode.window.showInformationMessage(`Feature saved to .calm-docs/features/${featureDisplayId}.txt`);
                await suggestGitignore();
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to save feature: ${getErrorMessage(error)}`);
            }
        }),

        // Save all project features
        vscode.commands.registerCommand('cloudAlmLink.saveProjectFeaturesLocal', async (treeItem?: CalmTreeItem) => {
            if (!requireAuth(authService)) { return; }
            if (!treeItem || !treeItem.projectId) {
                vscode.window.showWarningMessage('Please right-click a project or category in the Cloud ALM explorer.');
                return;
            }

            try {
                const features = await apiClient.getFeatures(treeItem.projectId);
                if (features.length === 0) {
                    vscode.window.showInformationMessage('No features found in this project.');
                    return;
                }

                await vscode.window.withProgress(
                    { location: vscode.ProgressLocation.Notification, title: 'Saving features...' },
                    async (progress) => {
                        for (let i = 0; i < features.length; i++) {
                            const f = features[i];
                            progress.report({ message: `${f.displayId} (${i + 1}/${features.length})` });
                            const detail = await apiClient.getFeature(f.uuid);
                            await saveFile('features', f.displayId, renderFeatureText(detail));
                        }
                    },
                );

                vscode.window.showInformationMessage(`Saved ${features.length} features to .calm-docs/features/`);
                await suggestGitignore();
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to save features: ${getErrorMessage(error)}`);
            }
        }),

        // Save single development
        vscode.commands.registerCommand('cloudAlmLink.saveDevelopmentLocal', async (treeItem?: CalmTreeItem) => {
            if (!requireAuth(authService)) { return; }

            let devUuid: string | undefined;
            let devDisplayId: string | undefined;

            if (treeItem && treeItem.itemType === 'development' && treeItem.itemUuid) {
                devUuid = treeItem.itemUuid;
                devDisplayId = treeItem.itemDisplayId;
            } else {
                devDisplayId = await vscode.window.showInputBox({
                    prompt: 'Enter development display ID (e.g. 15-19)',
                    placeHolder: '15-19',
                });
                if (!devDisplayId) { return; }
                const results = await apiClient.searchDevelopments(devDisplayId);
                const match = results.find(d => d.displayId === devDisplayId);
                if (!match) {
                    vscode.window.showErrorMessage(`Development "${devDisplayId}" not found.`);
                    return;
                }
                devUuid = match.uuid;
            }

            if (!devUuid || !devDisplayId) { return; }

            try {
                const dev = await apiClient.getDevelopment(devUuid);
                const content = renderDevelopmentText(dev);
                await saveFile('developments', devDisplayId, content);
                vscode.window.showInformationMessage(`Development saved to .calm-docs/developments/${devDisplayId}.txt`);
                await suggestGitignore();
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to save development: ${getErrorMessage(error)}`);
            }
        }),

        // Save all developments
        vscode.commands.registerCommand('cloudAlmLink.saveAllDevelopmentsLocal', async () => {
            if (!requireAuth(authService)) { return; }

            try {
                const developments = await apiClient.getDevelopments();
                if (developments.length === 0) {
                    vscode.window.showInformationMessage('No developments found.');
                    return;
                }

                await vscode.window.withProgress(
                    { location: vscode.ProgressLocation.Notification, title: 'Saving developments...' },
                    async (progress) => {
                        for (let i = 0; i < developments.length; i++) {
                            const d = developments[i];
                            progress.report({ message: `${d.displayId} (${i + 1}/${developments.length})` });
                            const detail = await apiClient.getDevelopment(d.uuid);
                            await saveFile('developments', d.displayId, renderDevelopmentText(detail));
                        }
                    },
                );

                vscode.window.showInformationMessage(`Saved ${developments.length} developments to .calm-docs/developments/`);
                await suggestGitignore();
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to save developments: ${getErrorMessage(error)}`);
            }
        }),
    );
}

function requireAuth(authService: AuthService): boolean {
    if (!authService.isAuthenticated()) {
        vscode.window.showWarningMessage('Please connect to Cloud ALM first.');
        return false;
    }
    return true;
}

function renderFeatureText(f: CalmFeature): string {
    const status = f.statusCode ? (STATUS_LABELS[f.statusCode] ?? f.statusCode) : 'N/A';
    const priority = f.priorityCode ? (PRIORITY_LABELS[f.priorityCode] ?? String(f.priorityCode)) : 'N/A';
    return [
        `Title: ${f.title}`,
        `Display ID: ${f.displayId}`,
        `Status: ${status}`,
        `Priority: ${priority}`,
        `Project ID: ${f.projectId}`,
        ...(f.modifiedAt ? [`Modified: ${f.modifiedAt.substring(0, 10)}`] : []),
        '',
        '---',
        '',
        f.description ? htmlToMarkdown(f.description) : '(no description)',
    ].join('\n');
}

function renderDevelopmentText(d: CalmDevelopment): string {
    return [
        `Title: ${d.title}`,
        `Display ID: ${d.displayId}`,
        `Type: ${d.developmentTypeCode ?? 'N/A'}`,
        `Development ID: ${d.developmentId ?? 'N/A'}`,
        ...(d.url ? [`URL: ${d.url}`] : []),
        ...(d.ownerId ? [`Owner: ${d.ownerId}`] : []),
        ...(d.modifiedAt ? [`Modified: ${d.modifiedAt.substring(0, 10)}`] : []),
        '',
        '---',
        '',
        d.description ? htmlToMarkdown(d.description) : '(no description)',
    ].join('\n');
}

async function saveFile(subfolder: string, displayId: string, content: string): Promise<void> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        throw new Error('No workspace folder open. Please open a folder first.');
    }

    const dir = vscode.Uri.joinPath(workspaceFolders[0].uri, '.calm-docs', subfolder);
    await vscode.workspace.fs.createDirectory(dir);

    const filePath = vscode.Uri.joinPath(dir, `${displayId}.txt`);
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
        'Add .calm-docs to .gitignore to avoid committing saved Cloud ALM data?',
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
