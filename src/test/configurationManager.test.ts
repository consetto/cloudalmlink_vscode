import { resetUi, ui } from './vscodeStub';
import { beforeEach, test } from 'node:test';
import * as assert from 'node:assert/strict';
import { ConfigurationManager } from '../configurationManager';
import { PatternDetector } from '../patternDetector';

beforeEach(resetUi);

const configure = (settings: Record<string, unknown>) => {
    ui.settings = settings;
    return new ConfigurationManager();
};

test('derives the addresses of an extension landscape', () => {
    const config = configure({ tenant: 'mycompany', region: 'eu10-004' });
    assert.equal(config.getAuthTokenUrl(), 'https://mycompany.authentication.eu10.hana.ondemand.com/oauth/token');
    assert.equal(config.getApiBaseUrl('features'), 'https://mycompany.eu10-004.alm.cloud.sap/api/calm-features/v1');
    assert.equal(configure({ tokenUrl: 'https://auth.example.com' }).getAuthTokenUrl(), 'https://auth.example.com');
});

test('refuses settings that could change the host', () => {
    for (const settings of [{ tenant: 'evil.com/' }, { tenant: 'a', region: 'eu10.evil.com/' }, { tenant: '' }]) {
        assert.throws(() => configure(settings).getApiBaseUrl('features'), /Invalid/);
        assert.throws(() => configure(settings).getAuthTokenUrl(), /Invalid/);
    }
    assert.equal(configure({}).isConfigured(), false);
    assert.equal(configure({}).buildItemUrl('6-1'), '');
    assert.equal(configure({ tenant: 'a' }).buildItemUrl('9-1'), '');
});

test('reads the project filter', () => {
    assert.deepEqual(configure({ projectFilter: ' a, b ,' }).getProjectFilter(), ['a', 'b']);
    assert.deepEqual(configure({}).getProjectFilter(), []);
});

test('shows no links and highlights when they are switched off', () => {
    const document = { languageId: 'plaintext', lineCount: 1, lineAt: () => ({ text: '6-1' }) } as never;
    const decorations: unknown[][] = [];
    const editor = { document, setDecorations: (_type: unknown, ranges: unknown[]) => { decorations.push(ranges); } } as never;
    for (const highlightStyle of ['underline', 'border', 'background']) {
        const detector = new PatternDetector(configure({ highlightStyle }));
        assert.equal(detector.provideDocumentLinks(document).length, 1);
        detector.updateDecorations(editor);
        detector.dispose();
    }
    const off = new PatternDetector(configure({ enableHighlighting: false }));
    assert.equal(off.provideDocumentLinks(document).length, 0);
    off.updateDecorations(editor);
    assert.deepEqual(decorations.map(ranges => ranges.length), [1, 1, 1, 0]);
});
