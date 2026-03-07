import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { CalmProject, CalmDocument } from '../api/types';
import { getErrorMessage } from '../utils';

type CalmTreeItemType = 'project' | 'document' | 'error';

export class CalmTreeItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly itemType: CalmTreeItemType,
        public readonly projectId?: string,
        public readonly documentUuid?: string,
        public readonly documentDisplayId?: string,
    ) {
        super(
            label,
            itemType === 'project'
                ? vscode.TreeItemCollapsibleState.Collapsed
                : vscode.TreeItemCollapsibleState.None,
        );

        if (itemType === 'project') {
            this.iconPath = new vscode.ThemeIcon('folder');
            this.contextValue = 'project';
        } else if (itemType === 'error') {
            this.iconPath = new vscode.ThemeIcon('error');
            this.contextValue = 'error';
            this.command = {
                command: 'cloudAlmLink.refreshTree',
                title: 'Retry',
            };
        } else {
            this.iconPath = new vscode.ThemeIcon('file');
            this.contextValue = 'document';
            if (documentUuid && documentDisplayId) {
                this.command = {
                    command: 'vscode.open',
                    title: 'Open Document',
                    arguments: [
                        vscode.Uri.parse(`cloudAlm:/documents/${documentUuid}/${documentDisplayId}.html`),
                    ],
                };
            }
        }
    }
}

export class CalmTreeDataProvider implements vscode.TreeDataProvider<CalmTreeItem> {
    private readonly _onDidChangeTreeData = new vscode.EventEmitter<CalmTreeItem | undefined | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private readonly apiClient: CalmApiClient;
    private projectsCache: CalmProject[] | null = null;
    private documentsCache: Map<string, CalmDocument[]> = new Map();

    constructor(apiClient: CalmApiClient) {
        this.apiClient = apiClient;
    }

    refresh(): void {
        this.projectsCache = null;
        this.documentsCache.clear();
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: CalmTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: CalmTreeItem): Promise<CalmTreeItem[]> {
        if (!element) {
            return this.getProjects();
        }

        if (element.itemType === 'project' && element.projectId) {
            return this.getDocuments(element.projectId);
        }

        return [];
    }

    private async getProjects(): Promise<CalmTreeItem[]> {
        try {
            if (!this.projectsCache) {
                this.projectsCache = await this.apiClient.getProjects();
            }
            return this.projectsCache.map(
                (p) => new CalmTreeItem(p.name, 'project', p.id),
            );
        } catch (error) {
            const message = getErrorMessage(error);
            vscode.window.showErrorMessage(`Failed to load projects: ${message}`);
            return [new CalmTreeItem('Failed to load projects — click to retry', 'error')];
        }
    }

    private async getDocuments(projectId: string): Promise<CalmTreeItem[]> {
        try {
            let docs = this.documentsCache.get(projectId);
            if (!docs) {
                docs = await this.apiClient.getDocuments(projectId);
                docs.sort((a, b) => b.displayId.localeCompare(a.displayId, undefined, { numeric: true }));
                this.documentsCache.set(projectId, docs);
            }
            return docs.map(
                (d) => new CalmTreeItem(
                    `${d.displayId} — ${d.title}`,
                    'document',
                    projectId,
                    d.uuid,
                    d.displayId,
                ),
            );
        } catch (error) {
            const message = getErrorMessage(error);
            vscode.window.showErrorMessage(`Failed to load documents: ${message}`);
            return [new CalmTreeItem('Failed to load documents — click to retry', 'error')];
        }
    }

    dispose(): void {
        this._onDidChangeTreeData.dispose();
    }
}
