import { resetUi, ui, vscode } from './vscodeStub';
import { beforeEach, mock, test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as httpClient from '../api/httpClient';
import { activate } from '../extension';
import { CalmFileSystemProvider } from '../views/calmFileSystemProvider';
import { CalmTreeDataProvider, CalmTreeItem } from '../views/calmTreeDataProvider';

const UUID = '00000000-1111-2222-3333-444444444444';
const DOCUMENT = { uuid: UUID, displayId: '7-12', title: 'Spec', projectId: 'p1', content: '<b>Hi</b>', modifiedAt: '2026-01-02T03:04:05Z' };
const FEATURE = { uuid: UUID, displayId: '6-42', title: 'Price', projectId: 'p1', statusCode: 'IN_TESTING', priorityCode: 20 };
const DEVELOPMENT = { uuid: UUID, displayId: '15-9', title: 'Class', developmentTypeCode: 'CLAS', url: 'https://example.com/x' };

/** Answers by the end of the path; a function may look at the full address. */
type Reply = { statusCode: number; body: string };
let replies: Record<string, unknown> = {};
let requested: string[] = [];
let tokenRequests = 0;
const secrets = new Map<string, string>();
const json = (value: unknown): Reply => ({ statusCode: 200, body: JSON.stringify(value) });

mock.method(httpClient, 'request', async ({ url }: { url: string }): Promise<Reply> => {
    if (url.endsWith('/oauth/token')) {
        tokenRequests++;
        return json({ access_token: `token${tokenRequests}`, expires_in: 3600 });
    }
    requested.push(decodeURIComponent(url.replace('https://mycompany.eu10.alm.cloud.sap/api/calm-', '')));
    const path = new URL(url).pathname.replace(/^.*\/v1\//, '');
    const reply = replies[path];
    return reply === undefined ? { statusCode: 404, body: '' } : reply instanceof Error
        ? { statusCode: 500, body: reply.message }
        : json(reply);
});

const subscriptions: { dispose(): void }[] = [];
resetUi();
activate({
    subscriptions,
    secrets: {
        get: async (key: string) => secrets.get(key),
        store: async (key: string, value: string) => { secrets.set(key, value); },
        delete: async (key: string) => { secrets.delete(key); },
    },
} as never);

const run = (command: string, ...args: unknown[]) => vscode.commands.executeCommand(`cloudAlmLink.${command}`, ...args);
const last = () => ui.messages[ui.messages.length - 1];

beforeEach(async () => {
    await run('disconnect');
    resetUi();
    secrets.set('cloudAlmLink.clientId', 'id').set('cloudAlmLink.clientSecret', 'secret');
    replies = {
        'Documents': { value: [DOCUMENT] }, [`Documents/${UUID}`]: DOCUMENT,
        'Features': { value: [FEATURE] }, [`Features/${UUID}`]: FEATURE,
        'Developments': { value: [DEVELOPMENT] }, [`Developments/${UUID}`]: DEVELOPMENT,
        'Transports/A4HK900020/parent': FEATURE,
        'projects': [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }],
    };
    requested = [];
    tokenRequests = 0;
});

test('opens the page of each type of item', async () => {
    for (const id of ['6-42', '3-7', '15-9', '7-12']) {
        await run('openItem', id);
    }
    assert.deepEqual(ui.opened.map(url => url.replace(/^.*#/, '')), [
        'feature-display?sap-ui-app-id-hint=com.sap.calm.imp.cdm.features.ui&/details/6-42',
        'task-management?sap-app-origin-hint=&/taskDetail/3-7',
        "library-management?sap-ui-app-id-hint=com.sap.calm.imp.lib.ui&/LibraryElement('15-9')",
        `DocumentationObject-manage?sap-ui-app-id-hint=com.sap.calm.imp.sd.docu.ui&/Documents(${UUID})?layout=TwoColumnsMidExpanded`,
    ]);
    await run('openItem', '6-42/../x');
    assert.equal(ui.opened.length, 4);
});

test('tells why an item cannot be opened', async () => {
    replies['Documents'] = { value: [] };
    await run('openItem', '7-12');
    assert.match(last(), /No Cloud ALM document found for 7-12/);
    replies['Documents'] = new Error('down');
    await run('openItem', '7-12');
    assert.match(last(), /Failed to open 7-12: .*HTTP 500/);
    secrets.clear();
    ui.answers = ['Open Settings'];
    await run('openItem', '7-12');
    assert.match(last(), /credentials to open documents/);
    assert.deepEqual(ui.opened, []);
});

test('connects, stores credentials and disconnects', async () => {
    secrets.clear();
    ui.answers = ['Set Credentials', 'new id', 'new secret'];
    await run('connect');
    assert.equal(secrets.get('cloudAlmLink.clientSecret'), 'new secret');
    await run('connect');
    assert.equal(last(), 'Connected to Cloud ALM.');
    await run('clearCredentials');
    assert.equal(secrets.size, 0);
    await run('searchFeature');
    assert.equal(last(), 'Please connect to Cloud ALM first.');
});

test('searches and opens items', async () => {
    await run('connect');
    for (const command of ['searchDocument', 'searchFeature', 'searchDevelopment']) {
        ui.answers = ['term', 0];
        await run(command);
    }
    assert.deepEqual(ui.executed.find(([name]) => name === 'vscode.open'), ['vscode.open', `cloudAlm:/documents/${UUID}/7-12.md`]);
    assert.match(ui.opened[0], /6-42$/);
    assert.equal(ui.opened[1], 'https://example.com/x');
});

test('opens only web pages from the address of a development', async () => {
    await run('connect');
    replies['Developments'] = { value: [{ ...DEVELOPMENT, url: 'file:///etc/passwd' }] };
    ui.answers = ['term', 0];
    await run('searchDevelopment');
    assert.match(ui.opened[0], /LibraryElement/);
});

test('saves single items by display ID', async () => {
    await run('connect');
    for (const [command, id] of [['saveDocumentLocal', '7-12'], ['saveFeatureLocal', '6-42'], ['saveDevelopmentLocal', '15-9']]) {
        ui.answers = [id, 'Add to .gitignore'];
        await run(command);
    }
    assert.equal(ui.files.get('/work/.calm-docs/documents/7-12.txt'),
        'Title: Spec\nDisplay ID: 7-12\nModified: 2026-01-02\n\n---\n\n**Hi**');
    assert.match(ui.files.get('/work/.calm-docs/features/6-42.txt')!, /Status: In Testing\nPriority: High\n/);
    assert.match(ui.files.get('/work/.calm-docs/developments/15-9.txt')!, /Type: CLAS\n/);
    assert.equal(ui.files.get('/work/.gitignore'), '.calm-docs/\n');
});

test('does not save an error as a document', async () => {
    await run('connect');
    replies[`Documents/${UUID}`] = new Error('down');
    ui.answers = ['7-12'];
    await run('saveDocumentLocal');
    assert.match(last(), /Failed to save document: .*HTTP 500/);
    assert.equal(ui.files.size, 0);
});

test('saves all items and counts failures', async () => {
    await run('connect');
    const project = Object.assign(new CalmTreeItem('One', 'project'), { projectId: 'p1' });
    replies['Documents'] = { value: [DOCUMENT, { ...DOCUMENT, uuid: 'missing', displayId: '7-13' }] };
    await run('saveProjectDocumentsLocal', project);
    assert.ok(ui.messages.some(message => /^Saved 1 of 2 documents .*First error: 7-13/.test(message)));
    await run('saveProjectFeaturesLocal', project);
    await run('saveAllDevelopmentsLocal');
    assert.equal(ui.files.size, 3);
    await run('saveProjectFeaturesLocal');
    assert.match(last(), /right-click a project/);
});

test('refuses file names outside the folder and needs a workspace', async () => {
    await run('connect');
    replies[`Documents/${UUID}`] = { ...DOCUMENT, displayId: '../../x' };
    ui.answers = ['7-12'];
    await run('saveDocumentLocal');
    assert.match(last(), /cannot be used as a file name/);
    ui.hasFolder = false;
    ui.answers = ['7-12'];
    await run('saveDocumentLocal');
    assert.match(last(), /No workspace folder/);
    assert.equal(ui.files.size, 0);
});

test('opens the feature of a transport from ADT rows and by number', async () => {
    ui.commands.set('adt-vscode.transportOrganizer.copyRequestNumber', () => { ui.copied = 'A4HK900020'; });
    ui.commands.set('adt-vscode.copyRequestNumber', () => { throw new Error('not used'); });
    await run('openOrganizerTransport', {});
    await run('openTimelineTransport', { tooltip: 'ToC from A4HK900020: copy' });
    ui.answers = ['a4hk900020'];
    await run('openFeatureForTransport');
    assert.equal(ui.opened.length, 3);
    ui.answers = ['A4HK900099'];
    await run('openTimelineTransport', {});
    assert.match(last(), /No Cloud ALM feature found for transport A4HK900099.*task/);
    replies['Transports/A4HK900020/parent'] = new Error('down');
    await run('openOrganizerTransport', {});
    assert.match(last(), /could not be retrieved: .*HTTP 500/);
});

test('answers the language model', async () => {
    const ask = async (tool: string, input = {}) => (await ui.tools.get(tool)!.invoke({ input })).content[0].value;
    assert.match(await ask('list_calm_projects'), /Not connected/);
    await run('connect');
    assert.match(await ask('search_calm_documents', { searchTerm: 'x' }), /"7-12"/);
    assert.match(await ask('search_calm_features', { searchTerm: 'x' }), /"6-42"/);
    assert.match(await ask('search_calm_developments', { searchTerm: 'x' }), /"15-9"/);
    assert.match(await ask('get_calm_document_content', { documentId: '7-12' }), /\*\*Hi\*\*/);
    assert.match(await ask('get_calm_feature_details', { featureId: UUID }), /Display ID: 6-42/);
    assert.match(await ask('get_calm_development_details', { developmentId: '15-9' }), /Type: CLAS/);
    assert.match(await ask('get_calm_feature_details', { featureId: '6-1' }), /^Error: Feature 6-1 not found/);
    assert.match(await ask('list_calm_projects'), /"Two"/);
    assert.match(await ask('list_calm_project_documents', { projectId: 'p1' }), /modifiedAt/);
    replies['Features'] = new Error('down');
    const all = JSON.parse(await ask('search_calm_all', { searchTerm: 'x' }));
    assert.equal(all.documents.length, 1);
    assert.match(all.features.error, /HTTP 500/);
});

test('registers a tool and a command for each declared in package.json', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { contributes } = require('../../package.json');
    assert.deepEqual([...ui.tools.keys()].sort(), contributes.languageModelTools.map((t: { name: string }) => t.name).sort());
    for (const { command } of contributes.commands) {
        assert.ok(ui.commands.has(command), command);
    }
});

test('requests a new token after the tenant changed, and only then', async () => {
    const change = (key: string) => ui.listeners.get('configuration')!({
        affectsConfiguration: (section: string) => section === 'cloudAlmLink' || section === `cloudAlmLink.${key}`,
    } as never);
    await run('connect');
    change('highlightStyle');
    await run('openItem', '7-12');
    assert.equal(tokenRequests, 1);
    change('region');
    await run('openItem', '7-12');
    assert.equal(tokenRequests, 2);
});

test('builds the tree and offers a retry', async () => {
    const api = {
        getProjects: async () => [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }],
        getDocuments: async () => [DOCUMENT, { ...DOCUMENT, displayId: '7-100' }],
        getFeatures: async () => { throw new Error('down'); },
        getDevelopments: async () => [DEVELOPMENT],
    };
    let filter = ['p1'];
    const tree = new CalmTreeDataProvider(api as never, { getProjectFilter: () => filter } as never);
    const labels = (items: CalmTreeItem[]) => items.map(item => item.label);
    const root = await tree.getChildren();
    assert.deepEqual(labels(root), ['One', 'Developments (Library)']);
    assert.equal(root[1].contextValue, 'developments');
    const [documents, features] = await tree.getChildren(root[0]);
    assert.deepEqual(labels(await tree.getChildren(documents)), ['7-100 — Spec', '7-12 — Spec']);
    const [failed] = await tree.getChildren(features);
    assert.equal(failed.command?.command, 'cloudAlmLink.refreshTree');
    assert.deepEqual(labels(await tree.getChildren(root[1])), ['15-9 — Class [CLAS]']);
    assert.deepEqual(await tree.getChildren(failed), []);
    filter = [];
    assert.equal((await tree.getChildren()).length, 2);
    tree.refresh();
    assert.equal((await tree.getChildren()).length, 3);
});

test('shows items as read-only files', async () => {
    const files = new CalmFileSystemProvider({
        getDocument: async () => DOCUMENT, getFeature: async () => FEATURE, getDevelopment: async () => DEVELOPMENT,
    } as never);
    const read = async (path: string) => Buffer.from(await files.readFile(vscode.Uri.parse(`cloudAlm:${path}`) as never)).toString();
    assert.equal(await read('/documents/u/7-12.md'),
        '# 7-12 — Spec\n\n| Field | Value |\n|-------|-------|\n| Modified | 2026-01-02 |\n\n**Hi**');
    assert.match(await read('/features/u/6-42.md'), /^# 6-42 — Price[\s\S]*\| Status \| In Testing \|/);
    assert.match(await read('/developments/u/15-9.md'), /\| URL \| https:\/\/example.com\/x \|/);
    await assert.rejects(read('/tasks/u/3-1.md'));
    assert.throws(() => files.writeFile(), /read-only/);
});

test('finds links in ABAP comments only and tracks the cursor', async () => {
    const lines = ['* 6-42', 'x = 6-42.', '  y = 1. " 7-12'];
    const document = { languageId: 'abap', lineCount: lines.length, lineAt: (line: number) => ({ text: lines[line] }) };
    const editor = (line: number, character: number) => ({
        document, selection: { active: new vscode.Position(line, character) }, setDecorations: () => { ui.decorated++; },
    });
    vscode.window.visibleTextEditors = [editor(0, 0)];
    ui.listeners.get('text')!({ document } as never);
    assert.equal(ui.decorated, 1);
    vscode.window.visibleTextEditors = [];

    const move = (line: number, character: number) =>
        ui.listeners.get('selection')!({ textEditor: editor(line, character) } as never);
    ui.executed = [];
    move(0, 3);
    move(0, 4);
    move(1, 5);
    assert.deepEqual(ui.executed.map(([, , value]) => value), [true, false]);

    ui.activeTextEditor = editor(2, 12);
    await run('navigateToItem');
    assert.match(ui.opened[0], /Documents\(/);
    ui.activeTextEditor = editor(1, 5);
    await run('navigateToItem');
    assert.match(last(), /No Cloud ALM pattern/);
});
