import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { developmentToMarkdown, featureToMarkdown } from '../render';

const EXTENSIONS = { documents: 'html', features: 'md', developments: 'md' };
type ItemKind = keyof typeof EXTENSIONS;

/** Address under which an item can be opened in the editor: cloudAlm:/{kind}/{uuid}/{displayId}.{extension} */
export function toItemUri(kind: ItemKind, item: { uuid: string; displayId: string }): vscode.Uri {
    return vscode.Uri.from({ scheme: 'cloudAlm', path: `/${kind}/${item.uuid}/${item.displayId}.${EXTENSIONS[kind]}` });
}

/** Shows Cloud ALM items as read-only files. */
export class CalmFileSystemProvider implements vscode.FileSystemProvider {
    private readonly changeEmitter = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
    readonly onDidChangeFile = this.changeEmitter.event;

    constructor(private readonly apiClient: CalmApiClient) {}

    watch(): vscode.Disposable {
        return new vscode.Disposable(() => undefined);
    }

    stat(): vscode.FileStat {
        return { type: vscode.FileType.File, ctime: 0, mtime: Date.now(), size: 0 };
    }

    async readFile(uri: vscode.Uri): Promise<Uint8Array> {
        return new TextEncoder().encode(await this.readText(uri));
    }

    private async readText(uri: vscode.Uri): Promise<string> {
        const [, kind, uuid] = uri.path.split('/');
        if (uuid) {
            switch (kind) {
                case 'documents':
                    return (await this.apiClient.getDocument(uuid)).content ?? '';
                case 'features':
                    return featureToMarkdown(await this.apiClient.getFeature(uuid));
                case 'developments':
                    return developmentToMarkdown(await this.apiClient.getDevelopment(uuid));
            }
        }
        throw vscode.FileSystemError.FileNotFound(uri);
    }

    readDirectory(): never {
        throw vscode.FileSystemError.NoPermissions('Cloud ALM items cannot be listed.');
    }

    createDirectory(): never {
        return this.refuseChange();
    }

    writeFile(): never {
        return this.refuseChange();
    }

    delete(): never {
        return this.refuseChange();
    }

    rename(): never {
        return this.refuseChange();
    }

    private refuseChange(): never {
        throw vscode.FileSystemError.NoPermissions('Cloud ALM items are read-only.');
    }

    dispose(): void {
        this.changeEmitter.dispose();
    }
}
