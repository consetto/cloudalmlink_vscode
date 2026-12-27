import { beforeEach, mock, test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as httpClient from '../api/httpClient';
import { AuthService } from '../auth/authService';

let count = 0;
let answer: () => Promise<{ statusCode: number; body: string }>;
let tokenUrl = '';
mock.method(httpClient, 'request', () => { count++; return answer(); });
const token = (name: string, expires_in = 3600) => ({ statusCode: 200, body: JSON.stringify({ access_token: name, expires_in }) });

let auth: AuthService;
beforeEach(() => {
    count = 0;
    tokenUrl = 'https://auth.example.com/oauth/token';
    answer = async () => token(`t${count}`);
    auth = new AuthService(
        { getAuthTokenUrl: () => tokenUrl } as never,
        { get: async () => 'secret' } as never,
        { appendLine: () => undefined } as never,
    );
});

test('shares one request and keeps the token', async () => {
    assert.deepEqual(await Promise.all([auth.getAccessToken(), auth.getAccessToken()]), ['t1', 't1']);
    assert.equal(await auth.getAccessToken(), 't1');
    assert.equal(count, 1);
});

test('stays connected while the token expires and renews it', async () => {
    mock.timers.enable({ apis: ['Date'] });
    try {
        await auth.authenticate();
        mock.timers.tick(3_600_000);
        assert.equal(auth.isAuthenticated(), true);
        assert.equal(await auth.getAccessToken(), 't2');
    } finally {
        mock.timers.reset();
    }
});

test('renews a rejected token once for parallel requests', async () => {
    const rejected = await auth.getAccessToken();
    auth.rejectToken(rejected);
    assert.equal(await auth.getAccessToken(), 't2');
    auth.rejectToken(rejected);
    assert.equal(await auth.getAccessToken(), 't2');
});

test('drops a token requested for the previous tenant', async () => {
    let finish = (_: unknown) => { /* set below */ };
    answer = () => new Promise(resolve => { finish = resolve as never; });
    const old = auth.authenticate();
    await new Promise(resolve => setImmediate(resolve));
    auth.clearToken();
    finish(token('old'));
    await old;
    assert.equal(auth.isAuthenticated(), false);
});

test('fails on bad answers and plain HTTP', async () => {
    answer = async () => ({ statusCode: 401, body: '' });
    await assert.rejects(auth.authenticate(), /HTTP 401/);
    answer = async () => ({ statusCode: 200, body: '{}' });
    await assert.rejects(auth.authenticate(), /Invalid response/);
    count = 0;
    tokenUrl = 'http://auth.example.com';
    await assert.rejects(auth.authenticate(), /HTTPS/);
    assert.equal(count, 0);
});
