import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { extractTransportNumber, parseTransportNumber } from '../adt/transportNumber';
import { readRequestNumber, RequestNumberHost } from '../adt/requestNumberReader';

class FakeHost implements RequestNumberHost {
    calls: unknown[][] = [];
    constructor(public clipboard: string, private readonly command: (host: FakeHost) => void | Promise<void>) {}
    async readClipboard() { return this.clipboard; }
    async writeClipboard(text: string) { this.clipboard = text; }
    async executeCommand(...args: unknown[]) {
        this.calls.push(args);
        await this.command(this);
    }
}

test('parses transport numbers', () => {
    assert.equal(parseTransportNumber(' a4hk900020 '), 'A4HK900020');
    assert.equal(parseTransportNumber('A4HK9A00AB'), 'A4HK9A00AB');
    assert.equal(parseTransportNumber('A4HK900020/x'), undefined);
    assert.equal(extractTransportNumber('Request A4HK900020: fix'), 'A4HK900020');
    assert.equal(extractTransportNumber('nothing'), undefined);
});

test('runs the copy command on the row and restores the clipboard', async () => {
    const row = {};
    const host = new FakeHost('my text', h => { h.clipboard = 'A4HK900020'; });
    assert.equal(await readRequestNumber(host, 'copy', [row, undefined]), 'A4HK900020');
    assert.equal(host.clipboard, 'my text');
    assert.deepEqual(host.calls, [['copy', row, undefined]]);
});

test('waits for a clipboard written after the command finished', async () => {
    const host = new FakeHost('', h => { setTimeout(() => { h.clipboard = 'A4HK900020'; }, 60); });
    assert.equal(await readRequestNumber(host, 'copy', [{}]), 'A4HK900020');
    assert.equal(host.clipboard, '');
});

test('does not mistake an old clipboard number for that of the row', async () => {
    const host = new FakeHost('A4HK900001', () => undefined);
    assert.equal(await readRequestNumber(host, 'copy', [{}], 50), undefined);
    assert.equal(host.clipboard, 'A4HK900001');
});

test('restores the clipboard when the command fails', async () => {
    const host = new FakeHost('my text', () => { throw new Error('command not found'); });
    await assert.rejects(readRequestNumber(host, 'copy', [{}]), /command not found/);
    assert.equal(host.clipboard, 'my text');
});
