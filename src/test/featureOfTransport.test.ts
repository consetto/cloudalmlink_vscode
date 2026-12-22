import { after, before, test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as http from 'node:http';
import { AddressInfo } from 'node:net';
import { CalmApiClient } from '../api/calmApiClient';

let server: http.Server;
let answers: { status: number; body?: string }[] = [];
let paths: string[] = [];
let tokensCleared = 0;
let client: CalmApiClient;

before(async () => {
    server = http.createServer((req, res) => {
        paths.push(req.url ?? '');
        const answer = answers.shift() ?? { status: 500 };
        res.writeHead(answer.status).end(answer.body);
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    client = new CalmApiClient(
        { getFeaturesApiBaseUrl: () => `http://127.0.0.1:${port}/v1` } as never,
        { getAccessToken: async () => 'token', clearToken: () => { tokensCleared++; } } as never,
        { appendLine: () => undefined } as never,
    );
});

after(() => server.close());

function lookup(...next: { status: number; body?: string }[]) {
    answers = next;
    paths = [];
    tokensCleared = 0;
    return client.getFeatureOfTransport('A4HK900020');
}

const FEATURE = { status: 200, body: '{"displayId":"6-42","title":"T"}' };

test('returns the feature of the transport', async () => {
    assert.equal((await lookup(FEATURE))?.displayId, '6-42');
    assert.deepEqual(paths, ['/v1/Transports/A4HK900020/parent']);
});

test('returns undefined if there is no feature', async () => {
    assert.equal(await lookup({ status: 204 }), undefined);
    assert.equal(await lookup({ status: 404 }), undefined);
});

test('renews a rejected token once', async () => {
    assert.equal((await lookup({ status: 401 }, FEATURE))?.displayId, '6-42');
    assert.equal(tokensCleared, 1);
    await assert.rejects(lookup({ status: 401 }, { status: 401 }), /refused access \(HTTP 401\)/);
});

test('does not report a failed lookup as no feature', async () => {
    await assert.rejects(lookup({ status: 403 }), /refused access/);
    await assert.rejects(lookup({ status: 500 }), /HTTP 500/);
    await assert.rejects(lookup({ status: 200, body: '{"displayId":"javascript:x"}' }), /valid ID/);
});
