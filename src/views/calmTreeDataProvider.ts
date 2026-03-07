import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { ConfigurationManager } from '../configurationManager';
import { CalmProject, CalmDocument, CalmFeature, CalmDevelopment } from '../api/types';
import { getErrorMessage } from '../utils';

type CalmTreeItemType = 'project' | 'category' | 'document' | 'feature' | 'development' | 'error';

export class CalmTreeItem extends vscode.TreeItem {
    public readonly categoryKey?: string;

    constructor(
        public readonly label: string,
        public readonly itemType: CalmTreeItemType,
        public readonly projectId?: string,
        public readonly itemUuid?: string,
        public readonly itemDisplayId?: string,
        categoryKey?: string,
    ) {
        const collapsible = (itemType === 'project' || itemType === 'category')
            ? vscode.TreeItemCollapsibleState.Collapsed
            : vscode.TreeItemCollapsibleState.None;
        super(label, collapsible);
        this.categoryKey = categoryKey;

        switch (itemType) {
            case 'project':
                this.iconPath = new vscode.ThemeIcon('project');
                this.contextValue = 'project';
                break;
            case 'category':
                this.iconPath = new vscode.ThemeIcon('folder');
                this.contextValue = 'category';
                break;
            case 'error':
                this.iconPath = new vscode.ThemeIcon('error');
                this.contextValue = 'error';
                this.command = { command: 'cloudAlmLink.refreshTree', title: 'Retry' };
                break;
            case 'document':
                this.iconPath = new vscode.ThemeIcon('file');
                this.contextValue = 'document';
                if (itemUuid && itemDisplayId) {
                    this.command = {
                        command: 'vscode.open',
                        title: 'Open Document',
                        arguments: [vscode.Uri.parse(`cloudAlm:/documents/${itemUuid}/${itemDisplayId}.html`)],
                    };
                }
                break;
            case 'feature':
                this.iconPath = new vscode.ThemeIcon('lightbulb');
                this.contextValue = 'feature';
                if (itemUuid && itemDisplayId) {
                    this.command = {
                        command: 'vscode.open',
                        title: 'Open Feature',
                        arguments: [vscode.Uri.parse(`cloudAlm:/features/${itemUuid}/${itemDisplayId}.md`)],
                    };
                }
                break;
            case 'development':
                this.iconPath = new vscode.ThemeIcon('code');
                this.contextValue = 'development';
                if (itemUuid && itemDisplayId) {
                    this.command = {
                        command: 'vscode.open',
                        title: 'Open Development',
                        arguments: [vscode.Uri.parse(`cloudAlm:/developments/${itemUuid}/${itemDisplayId}.md`)],
                    };
                }
                break;
        }
    }
}

export class CalmTreeDataProvider implements vscode.TreeDataProvider<CalmTreeItem> {
    private readonly _onDidChangeTreeData = new vscode.EventEmitter<CalmTreeItem | undefined | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private readonly apiClient: CalmApiClient;
    private readonly configManager: ConfigurationManager;
    private projectsCache: CalmProject[] | null = null;
    private documentsCache: Map<string, CalmDocument[]> = new Map();
    private featuresCache: Map<string, CalmFeature[]> = new Map();
    private developmentsCache: CalmDevelopment[] | null = null;

    constructor(apiClient: CalmApiClient, configManager: ConfigurationManager) {
        this.apiClient = apiClient;
        this.configManager = configManager;
    }

    refresh(): void {
        this.projectsCache = null;
        this.documentsCache.clear();
        this.featuresCache.clear();
        this.developmentsCache = null;
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: CalmTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: CalmTreeItem): Promise<CalmTreeItem[]> {
        if (!element) {
            return this.getRootItems();
        }

        if (element.itemType === 'project' && element.projectId) {
            return this.getCategoryNodes(element.projectId);
        }

        if (element.itemType === 'category') {
            switch (element.categoryKey) {
                case 'documents': return this.getDocumentItems(element.projectId!);
                case 'features': return this.getFeatureItems(element.projectId!);
                case 'developments': return this.getDevelopmentItems();
            }
        }

        return [];
    }

    private async getRootItems(): Promise<CalmTreeItem[]> {
        const items: CalmTreeItem[] = [];

        try {
            if (!this.projectsCache) {
                let projects = await this.apiClient.getProjects();
                const filter = this.configManager.getProjectFilter();
                if (filter.length > 0) {
                    projects = projects.filter(p => filter.includes(p.id));
                }
                this.projectsCache = projects;
            }
            for (const p of this.projectsCache) {
                items.push(new CalmTreeItem(p.name, 'project', p.id));
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to load projects: ${getErrorMessage(error)}`);
            items.push(new CalmTreeItem('Failed to load projects — click to retry', 'error'));
        }

        items.push(new CalmTreeItem('Developments (Library)', 'category', undefined, undefined, undefined, 'developments'));

        return items;
    }

    private getCategoryNodes(projectId: string): CalmTreeItem[] {
        return [
            new CalmTreeItem('Documents', 'category', projectId, undefined, undefined, 'documents'),
            new CalmTreeItem('Features', 'category', projectId, undefined, undefined, 'features'),
        ];
    }

    private async getDocumentItems(projectId: string): Promise<CalmTreeItem[]> {
        try {
            let docs = this.documentsCache.get(projectId);
            if (!docs) {
                docs = await this.apiClient.getDocuments(projectId);
                docs.sort((a, b) => b.displayId.localeCompare(a.displayId, undefined, { numeric: true }));
                this.documentsCache.set(projectId, docs);
            }
            return docs.map(
                (d) => new CalmTreeItem(`${d.displayId} — ${d.title}`, 'document', projectId, d.uuid, d.displayId),
            );
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to load documents: ${getErrorMessage(error)}`);
            return [new CalmTreeItem('Failed to load documents — click to retry', 'error')];
        }
    }

    private async getFeatureItems(projectId: string): Promise<CalmTreeItem[]> {
        try {
            let features = this.featuresCache.get(projectId);
            if (!features) {
                features = await this.apiClient.getFeatures(projectId);
                features.sort((a, b) => b.displayId.localeCompare(a.displayId, undefined, { numeric: true }));
                this.featuresCache.set(projectId, features);
            }
            return features.map(
                (f) => {
                    const status = f.statusCode ? ` [${f.statusCode}]` : '';
                    return new CalmTreeItem(`${f.displayId} — ${f.title}${status}`, 'feature', projectId, f.uuid, f.displayId);
                },
            );
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to load features: ${getErrorMessage(error)}`);
            return [new CalmTreeItem('Failed to load features — click to retry', 'error')];
        }
    }

    private async getDevelopmentItems(): Promise<CalmTreeItem[]> {
        try {
            if (!this.developmentsCache) {
                this.developmentsCache = await this.apiClient.getDevelopments();
                this.developmentsCache.sort((a, b) => b.displayId.localeCompare(a.displayId, undefined, { numeric: true }));
            }
            return this.developmentsCache.map(
                (d) => {
                    const type = d.developmentTypeCode ? ` [${d.developmentTypeCode}]` : '';
                    return new CalmTreeItem(`${d.displayId} — ${d.title}${type}`, 'development', undefined, d.uuid, d.displayId);
                },
            );
        } catch (error) {
            vscode.window.showErrorMessage(`Failed to load developments: ${getErrorMessage(error)}`);
            return [new CalmTreeItem('Failed to load developments — click to retry', 'error')];
        }
    }

    dispose(): void {
        this._onDidChangeTreeData.dispose();
    }
}
