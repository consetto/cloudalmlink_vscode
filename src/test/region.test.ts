import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { getAuthRegion, isValidRegion } from '../region';

test('accepts regions and extension landscapes', () => {
    for (const region of ['eu10', 'eu20', 'us10', 'eu10-004']) {
        assert.equal(isValidRegion(region), true, region);
    }
});

test('rejects values that could change the host', () => {
    for (const region of ['', 'evil.example', 'eu10#', 'a/b', 'user@evil', '-eu10', 'eu10-', 'eu10\n']) {
        assert.equal(isValidRegion(region), false, JSON.stringify(region));
    }
});

test('logs on through the main region of an extension landscape', () => {
    assert.equal(getAuthRegion('eu10-004'), 'eu10');
    assert.equal(getAuthRegion('eu10'), 'eu10');
});
