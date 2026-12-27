import { after, before, test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as http from 'node:http';
import { AddressInfo } from 'node:net';
import { CalmApiClient } from '../api/calmApiClient';

let server: http.Server;
let answers: { status: number; body?: string }[] = [];
let paths: string[] = [];
let tokensRejected = 0;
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
        {
            getApiBaseUrl: (service: string) => `http://127.0.0.1:${port}/${service}`,
        } as never,
        { getAccessToken: async () => 'token', rejectToken: () => { tokensRejected++; } } as never,
        { appendLine: () => undefined } as never,
    );
});

after(() => server.close());

function lookup(...next: { status: number; body?: string }[]) {
    answers = next;
    paths = [];
    tokensRejected = 0;
    return client.getFeatureOfTransport('A4HK900020');
}

const FEATURE = { status: 200, body: '{"displayId":"6-42","title":"T"}' };

test('returns the feature of the transport', async () => {
    assert.equal((await lookup(FEATURE))?.displayId, '6-42');
    assert.deepEqual(paths, ['/features/Transports/A4HK900020/parent']);
});

test('returns undefined if there is no feature', async () => {
    assert.equal(await lookup({ status: 204 }), undefined);
    assert.equal(await lookup({ status: 404 }), undefined);
});

test('renews a rejected token once', async () => {
    assert.equal((await lookup({ status: 401 }, FEATURE))?.displayId, '6-42');
    assert.equal(tokensRejected, 1);
    await assert.rejects(lookup({ status: 401 }, { status: 401 }), /refused access \(HTTP 401\)/);
});

test('does not report a failed lookup as no feature', async () => {
    await assert.rejects(lookup({ status: 403 }), /refused access/);
    await assert.rejects(lookup({ status: 500 }), /HTTP 500/);
    await assert.rejects(lookup({ status: 200, body: '{"displayId":"javascript:x"}' }), /valid ID/);
});

test('finds the UUID of a document by its display ID', async () => {
    const uuid = '00000000-1111-2222-3333-444444444444';
    const find = (value: unknown[]) => {
        answers = [{ status: 200, body: JSON.stringify({ value }) }];
        paths = [];
        return client.getDocumentUuid('7-12');
    };
    assert.equal(await find([{ uuid, displayId: '7-12' }]), uuid);
    assert.deepEqual(paths.map(decodeURIComponent), ["/documents/Documents?$filter=displayId eq '7-12'"]);
    assert.equal(await find([]), undefined);
    assert.equal(await find([{ uuid, displayId: '7-120' }]), undefined);
    await assert.rejects(find([{ uuid: "x')", displayId: '7-12' }]), /valid UUID/);
});

test('reads all pages of a list, but not from another host', async () => {
    const page = (id: number, link?: string) =>
        ({ status: 200, body: JSON.stringify({ value: [{ displayId: `6-${id}` }], ...(link ? { '@nextLink': link } : {}) }) });
    answers = [page(1, 'Features?$skiptoken=1'), page(2)];
    paths = [];
    assert.equal((await client.getFeatures('p')).length, 2);
    assert.deepEqual(paths.slice(1), ['/features/Features?$skiptoken=1']);
    answers = [page(1, 'https://example.com/x')];
    await assert.rejects(client.getFeatures('p'), /another host/);
});
