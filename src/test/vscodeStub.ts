/** A stand-in for the VS Code API, so that commands and views are tested without VS Code. Import it first. */

import Module = require('node:module');

type Handler = (...args: never[]) => unknown;

/** What the extension did, and how the "user" answers. Reset before each test. */
export const ui = {
    settings: {} as Record<string, unknown>,
    messages: [] as string[],
    opened: [] as string[],
    executed: [] as unknown[][],
    copied: '',
    /** Answers to input boxes, quick picks (index) and buttons, in order */
    answers: [] as unknown[],
    files: new Map<string, string>(),
    commands: new Map<string, Handler>(),
    tools: new Map<string, { invoke(options: unknown): Promise<{ content: { value: string }[] }> }>(),
    listeners: new Map<string, Handler>(),
    hasFolder: true,
    activeTextEditor: undefined as unknown,
    decorated: 0,
};

export function resetUi(): void {
    Object.assign(ui, {
        settings: { tenant: 'mycompany', region: 'eu10' },
        messages: [], opened: [], executed: [], copied: '', answers: [], hasFolder: true, activeTextEditor: undefined, decorated: 0,
    });
    ui.files.clear();
}

class Uri {
    constructor(readonly scheme: string, readonly path: string, private readonly text: string) {}
    static parse(text: string) {
        const scheme = text.slice(0, text.indexOf(':'));
        return new Uri(scheme, text.slice(scheme.length + 1), text);
    }
    static from({ scheme, path }: { scheme: string; path: string }) { return new Uri(scheme, path, `${scheme}:${path}`); }
    static joinPath(base: Uri, ...parts: string[]) { return Uri.from({ scheme: base.scheme, path: [base.path, ...parts].join('/') }); }
    toString() { return this.text; }
}

class FileSystemError extends Error {
    code = 'Unknown';
    static create(code: string, message: unknown) { return Object.assign(new FileSystemError(String(message)), { code }); }
    static FileNotFound(uri: unknown) { return FileSystemError.create('FileNotFound', uri); }
    static NoPermissions(message: string) { return FileSystemError.create('NoPermissions', message); }
}

class Position { constructor(readonly line: number, readonly character: number) {} }

class Range {
    constructor(readonly line: number, readonly from: number, _endLine: number, readonly to: number) {}
    contains(position: Position) {
        return position.line === this.line && position.character >= this.from && position.character <= this.to;
    }
}

const disposable = { dispose: () => undefined };
const listen = (name: string) => (handler: Handler) => {
    ui.listeners.set(name, handler);
    return disposable;
};
const say = async (message: string, ...buttons: string[]) => {
    ui.messages.push(message);
    return buttons.length > 0 ? ui.answers.shift() : undefined;
};

export const vscode = {
    Uri, FileSystemError, Position, Range,
    EventEmitter: class { event = () => disposable; fire() { ui.executed.push(['fire']); } dispose() { /* nothing to do */ } },
    Disposable: class { dispose() { /* nothing to do */ } },
    TreeItem: class { constructor(readonly label: string, readonly collapsibleState: number) {} },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    ThemeIcon: class { constructor(readonly id: string) {} },
    ThemeColor: class { constructor(readonly id: string) {} },
    DocumentLink: class { constructor(readonly range: Range, readonly target: Uri) {} },
    LanguageModelTextPart: class { constructor(readonly value: string) {} },
    LanguageModelToolResult: class { constructor(readonly content: unknown[]) {} },
    ProgressLocation: { Window: 10, Notification: 15 },
    FileType: { File: 1 },
    env: {
        openExternal: async (uri: Uri) => { ui.opened.push(uri.toString()); return true; },
        clipboard: { readText: async () => ui.copied, writeText: async (text: string) => { ui.copied = text; } },
    },
    languages: { registerDocumentLinkProvider: () => disposable },
    lm: { registerTool: (name: string, tool: never) => { ui.tools.set(name, tool); return disposable; } },
    commands: {
        registerCommand: (name: string, handler: Handler) => { ui.commands.set(name, handler); return disposable; },
        executeCommand: async (name: string, ...args: unknown[]) => {
            ui.executed.push([name, ...args.map(arg => arg instanceof Uri ? arg.toString() : arg)]);
            return ui.commands.get(name)?.(...args as never[]);
        },
    },
    window: {
        visibleTextEditors: [] as unknown[],
        get activeTextEditor() { return ui.activeTextEditor; },
        createOutputChannel: () => ({ appendLine: () => undefined, dispose: () => undefined }),
        createTreeView: () => disposable,
        createTextEditorDecorationType: () => disposable,
        withProgress: (_options: unknown, task: (progress: unknown) => unknown) => task({ report: () => undefined }),
        showInformationMessage: say,
        showWarningMessage: say,
        showErrorMessage: say,
        showInputBox: async () => ui.answers.shift(),
        showQuickPick: async (items: unknown[]) => items[ui.answers.shift() as number],
        onDidChangeVisibleTextEditors: listen('visibleEditors'),
        onDidChangeActiveTextEditor: listen('activeEditor'),
        onDidChangeTextEditorSelection: listen('selection'),
    },
    workspace: {
        get workspaceFolders() { return ui.hasFolder ? [{ uri: Uri.from({ scheme: 'file', path: '/work' }) }] : undefined; },
        getConfiguration: () => ({ get: (key: string, fallback: unknown) => ui.settings[key] ?? fallback }),
        registerFileSystemProvider: () => disposable,
        onDidChangeTextDocument: listen('text'),
        onDidChangeConfiguration: listen('configuration'),
        fs: {
            writeFile: async (uri: Uri, content: Uint8Array) => { ui.files.set(uri.path, Buffer.from(content).toString()); },
            readFile: async (uri: Uri) => {
                const text = ui.files.get(uri.path);
                if (text === undefined) { throw FileSystemError.FileNotFound(uri); }
                return Buffer.from(text);
            },
        },
    },
};

const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const load = loader._load;
loader._load = (request, ...rest) => request === 'vscode' ? vscode : load(request, ...rest);
