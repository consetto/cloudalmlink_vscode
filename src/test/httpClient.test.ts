import { after, before, test } from 'node:test';
import * as assert from 'node:assert/strict';
import { once } from 'node:events';
import * as http from 'node:http';
import { AddressInfo } from 'node:net';
import { request } from '../api/httpClient';

let server: http.Server;
let baseUrl: string;

before(async () => {
    server = http.createServer((req, res) => {
        if (req.url === '/silent') {
            return;
        }
        if (req.url === '/headers') {
            res.end(JSON.stringify(req.headers));
            return;
        }
        res.writeHead(200, { 'Content-Length': '1000' });
        res.write('partial');
        if (req.url === '/dropped') {
            setTimeout(() => res.destroy(), 20);
        } else {
            // Never silent, never finished: an idle timeout alone does not end this
            const drip = setInterval(() => res.write('.'), 20);
            res.on('close', () => clearInterval(drip));
        }
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
    server.closeAllConnections();
    server.close();
});

test('fails when the connection drops during the response', { timeout: 3000 }, async () => {
    await assert.rejects(request({ url: `${baseUrl}/dropped`, timeoutMs: 1000 }), /interrupted/);
});

test('fails when the whole request takes too long', { timeout: 3000 }, async () => {
    await assert.rejects(request({ url: `${baseUrl}/drip`, timeoutMs: 200 }), /timed out after 200ms while waiting for the rest of the response/);
});

test('says when the server does not answer', { timeout: 3000 }, async () => {
    await assert.rejects(request({ url: `${baseUrl}/silent`, timeoutMs: 200 }), /while waiting for a response/);
});

test('sends the length of the body', async () => {
    const response = await request({ url: `${baseUrl}/headers`, method: 'POST', body: 'ü=1' });
    const headers = JSON.parse(response.body);
    assert.equal(headers['content-length'], '4');
    assert.equal(headers['transfer-encoding'], undefined);
});

test('leaves no listeners on reused connections', async () => {
    const warnings: Error[] = [];
    const onWarning = (warning: Error) => warnings.push(warning);
    process.on('warning', onWarning);
    const server = http.createServer((_req, res) => res.end('ok')).listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
        for (let i = 0; i < 15; i++) {
            await request({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
        }
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(warnings, []);
    } finally {
        process.off('warning', onWarning);
        server.close();
    }
});
