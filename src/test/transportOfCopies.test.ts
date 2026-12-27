import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { describeRow, findOriginalTransport } from '../adt/transportOfCopies';

test('finds the original of a transport of copies in the texts of a row', () => {
    assert.equal(findOriginalTransport({ title: 'ToC from A4HK900042: Fix' }), 'A4HK900042');
    assert.equal(findOriginalTransport({ tooltip: { value: '**2**\n\nToC from A4HK900042: Fix' } }), 'A4HK900042');
});

test('finds no original in other rows', () => {
    assert.equal(findOriginalTransport({ title: '6-123: Fix', request: 'A4HK900042' }), undefined);
    assert.equal(findOriginalTransport({ title: 'Undo ToC from last week' }), undefined);
    assert.equal(findOriginalTransport(undefined), undefined);
});

test('does not take the original from another row', () => {
    const other = { title: 'ToC from A4HK900001: Other' };
    assert.equal(findOriginalTransport({ title: 'Fix', parent: other, children: [other], versions: [other] }), undefined);
    assert.equal(findOriginalTransport({ a: 'ToC from A4HK900001: x', b: 'ToC from A4HK900002: y' }), undefined);
});

test('survives cycles and throwing getters', () => {
    const row: Record<string, unknown> = { title: 'ToC from A4HK900042: Fix' };
    row.self = row;
    Object.defineProperty(row, 'bad', { enumerable: true, get() { throw new Error('no'); } });
    assert.equal(findOriginalTransport(row), 'A4HK900042');
});

test('describes a row without its values', () => {
    const text = describeRow({ title: 'secret', data: { id: 1 } });
    assert.equal(text, 'title: string, data: object, data.id: number');
});
