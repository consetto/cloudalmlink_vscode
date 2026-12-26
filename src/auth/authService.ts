import * as vscode from 'vscode';
import { ConfigurationManager } from '../configurationManager';
import { request } from '../api/httpClient';
import { getErrorMessage } from '../utils';

interface TokenResponse {
    access_token: string;
    token_type: string;
    expires_in: number;
}

export class AuthService {
    private accessToken: string | null = null;
    private tokenExpiresAt: number = 0;
    private fetchPromise: Promise<void> | null = null;
    private readonly configManager: ConfigurationManager;
    private readonly secrets: vscode.SecretStorage;
    private readonly outputChannel: vscode.OutputChannel;

    constructor(configManager: ConfigurationManager, secrets: vscode.SecretStorage, outputChannel: vscode.OutputChannel) {
        this.configManager = configManager;
        this.secrets = secrets;
        this.outputChannel = outputChannel;
    }

    async authenticate(): Promise<void> {
        await this.fetchToken();
    }

    async getAccessToken(): Promise<string> {
        if (!this.accessToken || Date.now() >= this.tokenExpiresAt) {
            if (!this.fetchPromise) {
                this.fetchPromise = this.fetchToken().finally(() => { this.fetchPromise = null; });
            }
            await this.fetchPromise;
        }
        if (!this.accessToken) {
            throw new Error('Authentication failed. Please reconnect to Cloud ALM.');
        }
        return this.accessToken;
    }

    clearToken(): void {
        this.accessToken = null;
        this.tokenExpiresAt = 0;
    }

    isAuthenticated(): boolean {
        return this.accessToken !== null && Date.now() < this.tokenExpiresAt;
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

    private async fetchToken(): Promise<void> {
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

            let tokenData: TokenResponse;
            try {
                tokenData = JSON.parse(response.body);
            } catch {
                throw new Error('Invalid response from authentication server');
            }
            this.accessToken = tokenData.access_token;
            this.tokenExpiresAt = Date.now() + Math.max(tokenData.expires_in - 5, 1) * 1000;
        } catch (error) {
            this.outputChannel.appendLine(`Auth error: ${getErrorMessage(error)}`);
            throw error;
        }
    }
}
