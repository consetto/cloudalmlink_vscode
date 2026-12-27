import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { ConfigurationManager } from '../configurationManager';
import { getErrorMessage } from '../utils';
import { toItemUri } from './calmFileSystemProvider';

type CalmTreeItemType = 'project' | 'category' | 'document' | 'feature' | 'development' | 'error';
type LoadChildren = () => Promise<CalmTreeItem[]>;

const ICONS: Record<CalmTreeItemType, string> = {
    project: 'project',
    category: 'folder',
    document: 'file',
    feature: 'lightbulb',
    development: 'code',
    error: 'error',
};

export class CalmTreeItem extends vscode.TreeItem {
    projectId?: string;
    itemUuid?: string;

    constructor(label: string, itemType: CalmTreeItemType, readonly loadChildren?: LoadChildren) {
        super(label, loadChildren
            ? vscode.TreeItemCollapsibleState.Collapsed
            : vscode.TreeItemCollapsibleState.None);
        this.iconPath = new vscode.ThemeIcon(ICONS[itemType]);
        this.contextValue = itemType;
    }
}

export class CalmTreeDataProvider implements vscode.TreeDataProvider<CalmTreeItem> {
    private readonly changeEmitter = new vscode.EventEmitter<void>();
    readonly onDidChangeTreeData = this.changeEmitter.event;

    /** Loaded lists by name; replaced on refresh, so that a list still loading cannot get into the new one */
    private cache = new Map<string, CalmTreeItem[]>();

    constructor(
        private readonly apiClient: CalmApiClient,
        private readonly configManager: ConfigurationManager,
    ) {}

    refresh(): void {
        this.cache = new Map();
        this.changeEmitter.fire();
    }

    getTreeItem(element: CalmTreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: CalmTreeItem): Promise<CalmTreeItem[]> {
        return element ? element.loadChildren?.() ?? Promise.resolve([]) : this.getRootItems();
    }

    private async getRootItems(): Promise<CalmTreeItem[]> {
        const projects = await this.load('projects', '', async () => {
            const filter = this.configManager.getProjectFilter();
            return (await this.apiClient.getProjects())
                .filter(project => filter.length === 0 || filter.includes(project.id))
                .map(project => this.createProject(project.name, project.id));
        });
        const developments = new CalmTreeItem('Developments (Library)', 'category', () =>
            this.load('developments', '', async () => sortNewestFirst(await this.apiClient.getDevelopments())
                .map(item => createItem('development', 'developments', item, item.developmentTypeCode))));
        developments.contextValue = 'developments';
        return [...projects, developments];
    }

    private createProject(name: string, projectId: string): CalmTreeItem {
        const project = new CalmTreeItem(name, 'project', async () => [
            new CalmTreeItem('Documents', 'category', () =>
                this.load('documents', projectId, async () => sortNewestFirst(await this.apiClient.getDocuments(projectId))
                    .map(item => createItem('document', 'documents', item)))),
            new CalmTreeItem('Features', 'category', () =>
                this.load('features', projectId, async () => sortNewestFirst(await this.apiClient.getFeatures(projectId))
                    .map(item => createItem('feature', 'features', item, item.statusCode)))),
        ]);
        project.projectId = projectId;
        return project;
    }

    private async load(noun: string, projectId: string, read: LoadChildren): Promise<CalmTreeItem[]> {
        const cache = this.cache;
        const key = `${noun}/${projectId}`;
        const cached = cache.get(key);
        if (cached) {
            return cached;
        }
        try {
            const items = await read();
            cache.set(key, items);
            return items;
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to load ${noun}: ${getErrorMessage(error)}`);
            const item = new CalmTreeItem(`Failed to load ${noun} — click to retry`, 'error');
            item.command = { command: 'cloudAlmLink.refreshTree', title: 'Retry' };
            return [item];
        }
    }

    dispose(): void {
        this.changeEmitter.dispose();
    }
}

function createItem(
    type: 'document' | 'feature' | 'development',
    kind: Parameters<typeof toItemUri>[0],
    item: { uuid: string; displayId: string; title: string },
    code?: string,
): CalmTreeItem {
    const treeItem = new CalmTreeItem(`${item.displayId} — ${item.title}${code ? ` [${code}]` : ''}`, type);
    treeItem.itemUuid = item.uuid;
    treeItem.command = { command: 'vscode.open', title: 'Open', arguments: [toItemUri(kind, item)] };
    return treeItem;
}

function sortNewestFirst<T extends { displayId: string }>(items: T[]): T[] {
    return items.sort((a, b) => b.displayId.localeCompare(a.displayId, undefined, { numeric: true }));
}
