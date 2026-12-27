import * as https from 'https';
import * as http from 'http';

export interface HttpResponse {
    statusCode: number;
    body: string;
}

export interface HttpRequestOptions {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 30_000;

export function request(options: HttpRequestOptions): Promise<HttpResponse> {
    return new Promise((resolve, reject) => {
        const url = new URL(options.url);
        const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        const isHttps = url.protocol === 'https:';
        const transport = isHttps ? https : http;

        const reqOptions: https.RequestOptions = {
            hostname: url.hostname,
            port: url.port || (isHttps ? 443 : 80),
            path: url.pathname + url.search,
            method: options.method || 'GET',
            headers: {
                ...options.headers,
                // Without a length Node sends the body chunked, which not every gateway accepts
                ...(options.body ? { 'Content-Length': String(Buffer.byteLength(options.body)) } : {}),
            },
        };

        /** What the request is waiting for; named in the error if that takes too long. */
        let waitingFor = 'a connection';

        const req = transport.request(reqOptions, (res) => {
            waitingFor = 'the rest of the response';
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => chunks.push(chunk));
            // Once the response has started, a lost connection is reported here, not on the request
            res.on('error', () => reject(new Error('Connection was interrupted during the response')));
            res.on('end', () => {
                resolve({
                    statusCode: res.statusCode || 0,
                    body: Buffer.concat(chunks).toString('utf-8'),
                });
            });
        });

        // Limits the whole request. The timeout option of Node only limits the idle time of a
        // connected socket, so a stalled connection setup or a trickling response would never end.
        const deadline = setTimeout(() => {
            reject(new Error(`Request timed out after ${timeoutMs}ms while waiting for ${waitingFor}`));
            req.destroy();
        }, timeoutMs);
        req.on('socket', socket => {
            if (req.reusedSocket) {
                waitingFor = 'a response';
            } else {
                socket.once(isHttps ? 'secureConnect' : 'connect', () => { waitingFor = 'a response'; });
            }
        });
        req.on('close', () => clearTimeout(deadline));

        req.on('error', (err) => {
            if (err.message.includes('ENOTFOUND')) {
                reject(new Error(`Could not resolve hostname: ${url.hostname}`));
            } else if (err.message.includes('ECONNREFUSED')) {
                reject(new Error(`Connection refused: ${url.hostname}:${url.port || (isHttps ? 443 : 80)}`));
            } else if (err.message.includes('ECONNRESET')) {
                reject(new Error('Connection was reset by the server'));
            } else {
                reject(err);
            }
        });

        if (options.body) {
            req.write(options.body);
        }

        req.end();
    });
}
