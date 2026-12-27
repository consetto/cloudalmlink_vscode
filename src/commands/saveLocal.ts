import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { AuthService } from '../auth/authService';
import { developmentToText, documentToText, featureToText } from '../render';
import { ensureConnected } from '../ui';
import { getErrorMessage } from '../utils';
import { CalmTreeItem } from '../views/calmTreeDataProvider';

const ROOT_FOLDER = '.calm-docs';

/** A type of Cloud ALM item that can be saved. */
interface SavableType {
    noun: 'document' | 'feature' | 'development';
    example: string;
    /** Reads an item by UUID or display ID */
    read(id: string): Promise<{ displayId: string; text: string }>;
}

export function registerSaveLocalCommands(
    context: vscode.ExtensionContext,
    apiClient: CalmApiClient,
    authService: AuthService,
): void {
    const documents: SavableType = {
        noun: 'document',
        example: '7-425',
        read: async id => {
            const document = await apiClient.getDocument(id);
            return { displayId: document.displayId, text: documentToText(document) };
        },
    };
    const features: SavableType = {
        noun: 'feature',
        example: '6-42',
        read: async id => {
            const feature = await apiClient.getFeature(id);
            return { displayId: feature.displayId, text: featureToText(feature) };
        },
    };
    const developments: SavableType = {
        noun: 'development',
        example: '15-19',
        read: async id => {
            const development = await apiClient.getDevelopment(id);
            return { displayId: development.displayId, text: developmentToText(development) };
        },
    };

    const register = (command: string, save: (treeItem?: CalmTreeItem) => Promise<void>) =>
        context.subscriptions.push(vscode.commands.registerCommand(command, async (treeItem?: CalmTreeItem) => {
            if (ensureConnected(authService)) {
                await save(treeItem);
            }
        }));
    const registerProject = (
        command: string,
        type: SavableType,
        list: (projectId: string) => Promise<{ uuid: string; displayId: string }[]>,
    ) => register(command, async treeItem => {
        const projectId = treeItem?.projectId;
        if (projectId) {
            await saveAll(type, () => list(projectId));
        } else {
            vscode.window.showWarningMessage('Please right-click a project in the Cloud ALM explorer.');
        }
    });

    register('cloudAlmLink.saveDocumentLocal', treeItem => saveOne(documents, treeItem));
    register('cloudAlmLink.saveFeatureLocal', treeItem => saveOne(features, treeItem));
    register('cloudAlmLink.saveDevelopmentLocal', treeItem => saveOne(developments, treeItem));
    registerProject('cloudAlmLink.saveProjectDocumentsLocal', documents, id => apiClient.getDocuments(id));
    registerProject('cloudAlmLink.saveProjectFeaturesLocal', features, id => apiClient.getFeatures(id));
    register('cloudAlmLink.saveAllDevelopmentsLocal', () => saveAll(developments, () => apiClient.getDevelopments()));
}

async function saveOne(type: SavableType, treeItem: CalmTreeItem | undefined): Promise<void> {
    const id = treeItem?.itemUuid ?? (await vscode.window.showInputBox({
        prompt: `Enter ${type.noun} display ID (e.g. ${type.example})`,
        placeHolder: type.example,
    }))?.trim();
    if (!id) {
        return;
    }
    try {
        const workspace = getWorkspaceFolder();
        const path = await saveItem(workspace, type, id);
        vscode.window.showInformationMessage(`Saved to ${path}`);
        await suggestGitignore(workspace);
    } catch (error) {
        vscode.window.showErrorMessage(`Failed to save ${type.noun}: ${getErrorMessage(error)}`);
    }
}

async function saveAll(
    type: SavableType,
    list: () => Promise<{ uuid: string; displayId: string }[]>,
): Promise<void> {
    try {
        const workspace = getWorkspaceFolder();
        const failures: string[] = [];
        const total = await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: `Saving ${type.noun}s...` },
            async progress => {
                const items = await list();
                for (const [index, item] of items.entries()) {
                    progress.report({ message: `${item.displayId} (${index + 1}/${items.length})` });
                    try {
                        await saveItem(workspace, type, item.uuid);
                    } catch (error) {
                        failures.push(`${item.displayId}: ${getErrorMessage(error)}`);
                    }
                }
                return items.length;
            },
        );

        const saved = `Saved ${total - failures.length} of ${total} ${type.noun}s to ${ROOT_FOLDER}/${type.noun}s/`;
        if (total === 0) {
            vscode.window.showInformationMessage(`No ${type.noun}s found.`);
        } else if (failures.length > 0) {
            vscode.window.showWarningMessage(`${saved}. First error: ${failures[0]}`);
        } else {
            vscode.window.showInformationMessage(saved);
        }
        if (total > failures.length) {
            await suggestGitignore(workspace);
        }
    } catch (error) {
        vscode.window.showErrorMessage(`Failed to save ${type.noun}s: ${getErrorMessage(error)}`);
    }
}

/** Returns the path of the file within the workspace folder. */
async function saveItem(workspace: vscode.Uri, type: SavableType, id: string): Promise<string> {
    const { displayId, text } = await type.read(id);
    if (!/^[\w-]+$/.test(displayId)) {
        throw new Error(`"${displayId}" cannot be used as a file name`);
    }
    const path = `${ROOT_FOLDER}/${type.noun}s/${displayId}.txt`;
    // Creates missing folders
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(workspace, path), Buffer.from(text, 'utf-8'));
    return path;
}

function getWorkspaceFolder(): vscode.Uri {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
        throw new Error('No workspace folder open. Please open a folder first.');
    }
    return folder.uri;
}

async function suggestGitignore(workspace: vscode.Uri): Promise<void> {
    const file = vscode.Uri.joinPath(workspace, '.gitignore');
    if ((await readIfExists(file)).includes(ROOT_FOLDER)) {
        return;
    }
    const action = await vscode.window.showInformationMessage(
        `Add ${ROOT_FOLDER} to .gitignore to avoid committing saved Cloud ALM data?`,
        'Add to .gitignore',
        'Dismiss',
    );
    if (action !== 'Add to .gitignore') {
        return;
    }
    try {
        // Read again: the file may have changed while the message was open
        const content = (await readIfExists(file)).trimEnd();
        await vscode.workspace.fs.writeFile(file, Buffer.from(`${content ? `${content}\n` : ''}${ROOT_FOLDER}/\n`, 'utf-8'));
    } catch (error) {
        vscode.window.showErrorMessage(`Failed to update .gitignore: ${getErrorMessage(error)}`);
    }
}

/** Returns an empty text only if the file does not exist, so that an unreadable one is never replaced. */
async function readIfExists(file: vscode.Uri): Promise<string> {
    try {
        return Buffer.from(await vscode.workspace.fs.readFile(file)).toString('utf-8');
    } catch (error) {
        if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
            return '';
        }
        throw error;
    }
}
