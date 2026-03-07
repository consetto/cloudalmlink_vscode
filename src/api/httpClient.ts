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
        const isHttps = url.protocol === 'https:';
        const transport = isHttps ? https : http;

        const reqOptions: https.RequestOptions = {
            hostname: url.hostname,
            port: url.port || (isHttps ? 443 : 80),
            path: url.pathname + url.search,
            method: options.method || 'GET',
            headers: options.headers || {},
            timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        };

        const req = transport.request(reqOptions, (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => chunks.push(chunk));
            res.on('end', () => {
                resolve({
                    statusCode: res.statusCode || 0,
                    body: Buffer.concat(chunks).toString('utf-8'),
                });
            });
        });

        req.on('timeout', () => {
            req.destroy();
            reject(new Error(`Request timed out after ${options.timeoutMs ?? DEFAULT_TIMEOUT_MS}ms`));
        });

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
