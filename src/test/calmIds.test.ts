import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { findCalmIds, findCalmIdsInAbapComments, getCalmIdLabel, isCalmId } from '../calmIds';

const ids = (line: string) => findCalmIds(line).map(m => m.id);

test('finds no ID inside dates or longer tokens', () => {
    for (const line of ['changed 2023-06-15', 'changed 2023-6-15', 'ticket 13-45', 'v1-6-12', '6-12a', '6-12-1']) {
        assert.deepEqual(ids(line), [], line);
    }
});

test('finds IDs of all types next to punctuation', () => {
    assert.deepEqual(ids('* see (7-5678), 15-9012 and 3-144444. 6-1'), ['7-5678', '15-9012', '3-144444', '6-1']);
});

test('reports positions', () => {
    assert.deepEqual(findCalmIds('" fix 6-1234'), [{ id: '6-1234', start: 6, end: 12 }]);
});

test('keeps only IDs in ABAP comments', () => {
    const inComments = (line: string) => findCalmIdsInAbapComments(line).map(m => m.id);
    assert.deepEqual(inComments(`lv_id = '6-111'. " belongs to 6-222`), ['6-222']);
    assert.deepEqual(inComments('  * 6-1 and 3-2'), ['6-1', '3-2']);
    assert.deepEqual(inComments(`lv_id = '6-111'.`), []);
});

test('checks and labels single IDs', () => {
    assert.equal(isCalmId('6-1234'), true);
    for (const value of ['6-', '16-1', ' 6-1', `6-1')`, undefined, null, 6]) {
        assert.equal(isCalmId(value), false, String(value));
    }
    assert.equal(getCalmIdLabel('15-1'), 'Library Element');
    assert.equal(getCalmIdLabel('6-1'), 'Feature');
});
