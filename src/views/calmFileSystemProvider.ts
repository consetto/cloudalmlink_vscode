import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';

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
        const uuid = this.extractUuid(uri);
        const doc = await this.apiClient.getDocument(uuid);
        const content = doc.content || '';
        return new TextEncoder().encode(content);
    }

    async writeFile(): Promise<void> {
        throw vscode.FileSystemError.NoPermissions(
            'Cloud ALM documents are read-only. The Documents API does not support updating HTML content.'
        );
    }

    delete(): void {
        throw vscode.FileSystemError.NoPermissions('Delete not supported');
    }

    rename(): void {
        throw vscode.FileSystemError.NoPermissions('Rename not supported');
    }

    private extractUuid(uri: vscode.Uri): string {
        // URI format: cloudAlm:/documents/{uuid}/{displayId}.html
        const segments = uri.path.split('/');
        // segments: ['', 'documents', '{uuid}', '{displayId}.html']
        if (segments.length >= 3) {
            return segments[2];
        }
        throw new Error(`Invalid Cloud ALM URI: ${uri.toString()}`);
    }

    dispose(): void {
        this._onDidChangeFile.dispose();
    }
}
