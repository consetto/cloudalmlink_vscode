import { ConfigurationManager } from '../configurationManager';
import { request } from '../api/httpClient';

interface TokenResponse {
    access_token: string;
    token_type: string;
    expires_in: number;
}

export class AuthService {
    private accessToken: string | null = null;
    private tokenExpiresAt: number = 0;
    private readonly configManager: ConfigurationManager;

    constructor(configManager: ConfigurationManager) {
        this.configManager = configManager;
    }

    async authenticate(): Promise<void> {
        await this.fetchToken();
    }

    async getAccessToken(): Promise<string> {
        if (!this.accessToken || Date.now() >= this.tokenExpiresAt) {
            await this.fetchToken();
        }
        return this.accessToken!;
    }

    clearToken(): void {
        this.accessToken = null;
        this.tokenExpiresAt = 0;
    }

    isAuthenticated(): boolean {
        return this.accessToken !== null && Date.now() < this.tokenExpiresAt;
    }

    private async fetchToken(): Promise<void> {
        const tokenUrl = this.configManager.getTokenUrl();
        const clientId = this.configManager.getClientId();
        const clientSecret = this.configManager.getClientSecret();

        const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const body = 'grant_type=client_credentials';

        const response = await request({
            url: tokenUrl,
            method: 'POST',
            headers: {
                'Authorization': `Basic ${credentials}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body,
        });

        if (response.statusCode !== 200) {
            throw new Error(`Authentication failed (${response.statusCode}): ${response.body}`);
        }

        const tokenData: TokenResponse = JSON.parse(response.body);
        this.accessToken = tokenData.access_token;
        // Expire 5 seconds early to avoid edge cases
        this.tokenExpiresAt = Date.now() + (tokenData.expires_in - 5) * 1000;
    }
}
