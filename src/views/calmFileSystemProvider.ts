import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { CalmFeature, CalmDevelopment } from '../api/types';
import { htmlToMarkdown } from '../ai/htmlToMarkdown';
import { STATUS_LABELS, PRIORITY_LABELS } from '../constants';

export class CalmFileSystemProvider implements vscode.FileSystemProvider {
    private readonly _onDidChangeFile = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
    readonly onDidChangeFile = this._onDidChangeFile.event;

    private readonly apiClient: CalmApiClient;

    constructor(apiClient: CalmApiClient) {
        this.apiClient = apiClient;
    }

    watch(): vscode.Disposable {
        return new vscode.Disposable(() => {});
    }

    async stat(_uri: vscode.Uri): Promise<vscode.FileStat> {
        return {
            type: vscode.FileType.File,
            ctime: 0,
            mtime: Date.now(),
            size: 0,
        };
    }

    readDirectory(): Thenable<[string, vscode.FileType][]> {
        throw vscode.FileSystemError.NoPermissions('Read directory not supported');
    }

    createDirectory(): void {
        throw vscode.FileSystemError.NoPermissions('Create directory not supported');
    }

    async readFile(uri: vscode.Uri): Promise<Uint8Array> {
        const { kind, uuid } = this.parseUri(uri);

        switch (kind) {
            case 'documents': {
                const doc = await this.apiClient.getDocument(uuid);
                return new TextEncoder().encode(doc.content || '');
            }
            case 'features': {
                const feature = await this.apiClient.getFeature(uuid);
                return new TextEncoder().encode(this.renderFeature(feature));
            }
            case 'developments': {
                const dev = await this.apiClient.getDevelopment(uuid);
                return new TextEncoder().encode(this.renderDevelopment(dev));
            }
            default:
                throw vscode.FileSystemError.FileNotFound(uri);
        }
    }

    async writeFile(): Promise<void> {
        throw vscode.FileSystemError.NoPermissions('Cloud ALM items are read-only.');
    }

    delete(): void {
        throw vscode.FileSystemError.NoPermissions('Delete not supported');
    }

    rename(): void {
        throw vscode.FileSystemError.NoPermissions('Rename not supported');
    }

    private parseUri(uri: vscode.Uri): { kind: string; uuid: string } {
        // URI format: cloudAlm:/{kind}/{uuid}/{displayId}.ext
        const segments = uri.path.split('/');
        if (segments.length >= 3) {
            const kind = segments[1];
            if (kind === 'documents' || kind === 'features' || kind === 'developments') {
                return { kind, uuid: segments[2] };
            }
        }
        throw new Error(`Invalid Cloud ALM URI: ${uri.toString()}`);
    }

    private renderFeature(f: CalmFeature): string {
        const status = f.statusCode ? (STATUS_LABELS[f.statusCode] ?? f.statusCode) : 'N/A';
        const priority = f.priorityCode ? (PRIORITY_LABELS[f.priorityCode] ?? String(f.priorityCode)) : 'N/A';
        const lines = [
            `# ${f.displayId} — ${f.title}`,
            '',
            `| Field | Value |`,
            `|-------|-------|`,
            `| Status | ${status} |`,
            `| Priority | ${priority} |`,
            `| Project ID | ${f.projectId} |`,
            ...(f.modifiedAt ? [`| Modified | ${f.modifiedAt.substring(0, 10)} |`] : []),
            '',
            '## Description',
            '',
            f.description ? htmlToMarkdown(f.description) : '_(no description)_',
        ];
        return lines.join('\n');
    }

    private renderDevelopment(d: CalmDevelopment): string {
        const lines = [
            `# ${d.displayId} — ${d.title}`,
            '',
            `| Field | Value |`,
            `|-------|-------|`,
            `| Type | ${d.developmentTypeCode ?? 'N/A'} |`,
            `| Development ID | ${d.developmentId ?? 'N/A'} |`,
            ...(d.url ? [`| URL | ${d.url} |`] : []),
            ...(d.ownerId ? [`| Owner | ${d.ownerId} |`] : []),
            ...(d.modifiedAt ? [`| Modified | ${d.modifiedAt.substring(0, 10)} |`] : []),
            '',
            '## Description',
            '',
            d.description ? htmlToMarkdown(d.description) : '_(no description)_',
        ];
        return lines.join('\n');
    }

    dispose(): void {
        this._onDidChangeFile.dispose();
    }
}
