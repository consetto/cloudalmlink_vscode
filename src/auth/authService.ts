import * as vscode from 'vscode';
import { ConfigurationManager } from '../configurationManager';
import { request } from '../api/httpClient';
import { getErrorMessage } from '../utils';

interface TokenResponse {
    access_token: string;
    expires_in: number;
}

export class AuthService {
    private accessToken: string | null = null;
    private tokenExpiresAt = 0;
    private fetchPromise: Promise<void> | null = null;

    constructor(
        private readonly configManager: ConfigurationManager,
        private readonly secrets: vscode.SecretStorage,
        private readonly outputChannel: vscode.OutputChannel,
    ) {}

    /** Requests a new token, so that wrong credentials are noticed. */
    async authenticate(): Promise<void> {
        await this.renewToken();
    }

    async getAccessToken(): Promise<string> {
        if (!this.accessToken || Date.now() >= this.tokenExpiresAt) {
            await this.renewToken();
        }
        if (!this.accessToken) {
            throw new Error('Authentication failed. Please reconnect to Cloud ALM.');
        }
        return this.accessToken;
    }

    /** Forgets the token; one that is being requested is dropped, as it may belong to another tenant. */
    clearToken(): void {
        this.accessToken = null;
        this.fetchPromise = null;
    }

    /** Has a token renewed that Cloud ALM rejected, unless another request already did so. */
    rejectToken(token: string): void {
        if (this.accessToken === token) {
            this.tokenExpiresAt = 0;
        }
    }

    /** True from connecting to disconnecting; an expired token is renewed when it is needed. */
    isAuthenticated(): boolean {
        return this.accessToken !== null;
    }

    async isApiConfigured(): Promise<boolean> {
        const clientId = await this.secrets.get('cloudAlmLink.clientId');
        const clientSecret = await this.secrets.get('cloudAlmLink.clientSecret');
        return this.configManager.isConfigured()
            && !!clientId
            && !!clientSecret;
    }

    async setCredentials(clientId: string, clientSecret: string): Promise<void> {
        await this.secrets.store('cloudAlmLink.clientId', clientId);
        await this.secrets.store('cloudAlmLink.clientSecret', clientSecret);
        this.clearToken();
    }

    async clearCredentials(): Promise<void> {
        await this.secrets.delete('cloudAlmLink.clientId');
        await this.secrets.delete('cloudAlmLink.clientSecret');
        this.clearToken();
    }

    /** Requests are shared, so that parallel calls do not each fetch a token. */
    private renewToken(): Promise<void> {
        if (!this.fetchPromise) {
            const fetching: Promise<void> = this.fetchToken()
                .then(token => {
                    if (this.fetchPromise === fetching) {
                        this.accessToken = token.access_token;
                        this.tokenExpiresAt = Date.now() + Math.max(token.expires_in - 5, 1) * 1000;
                    }
                })
                .finally(() => {
                    if (this.fetchPromise === fetching) {
                        this.fetchPromise = null;
                    }
                });
            this.fetchPromise = fetching;
        }
        return this.fetchPromise;
    }

    private async fetchToken(): Promise<TokenResponse> {
        const tokenUrl = this.configManager.getAuthTokenUrl();
        if (!tokenUrl.startsWith('https://')) {
            throw new Error('Token URL must use HTTPS');
        }
        this.outputChannel.appendLine('Reading credentials from SecretStorage');
        const clientId = await this.secrets.get('cloudAlmLink.clientId');
        const clientSecret = await this.secrets.get('cloudAlmLink.clientSecret');

        if (!clientId || !clientSecret) {
            throw new Error('OAuth credentials not configured. Run "Cloud ALM Link: Set Credentials" first.');
        }

        const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const body = 'grant_type=client_credentials';

        try {
            this.outputChannel.appendLine(`Requesting token from ${new URL(tokenUrl).host}`);
            const response = await request({
                url: tokenUrl,
                method: 'POST',
                headers: {
                    'Authorization': `Basic ${credentials}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body,
            });

            this.outputChannel.appendLine(`Token endpoint answered HTTP ${response.statusCode}`);

            if (response.statusCode !== 200) {
                this.outputChannel.appendLine(`Auth error response: ${response.body}`);
                throw new Error(`Authentication failed (HTTP ${response.statusCode})`);
            }

            return parseToken(response.body);
        } catch (error) {
            this.outputChannel.appendLine(`Auth error: ${getErrorMessage(error)}`);
            throw error;
        }
    }
}

function parseToken(body: string): TokenResponse {
    try {
        const token = JSON.parse(body) as TokenResponse;
        if (token.access_token && Number.isFinite(token.expires_in)) {
            return token;
        }
    } catch {
        // Reported below
    }
    throw new Error('Invalid response from authentication server');
}
