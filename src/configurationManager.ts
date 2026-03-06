/**
 * Configuration Manager for Cloud ALM Link Extension
 *
 * Handles reading and managing user configuration settings from VS Code.
 * Settings include Cloud ALM tenant, region, and display preferences.
 *
 * @module configurationManager
 */

import * as vscode from 'vscode';

/** Available highlight styles for Cloud ALM patterns */
export type HighlightStyle = 'underline' | 'background' | 'border';

/**
 * Manages extension configuration settings.
 *
 * Provides access to user-configurable settings and builds
 * Cloud ALM URLs based on the configured tenant and region.
 *
 * @example
 * ```typescript
 * const config = new ConfigurationManager();
 * const url = config.buildItemUrl('6-12345');
 * ```
 */
export class ConfigurationManager {
    /** Configuration section name in VS Code settings */
    private static readonly SECTION = 'cloudAlmLink';

    /** Cached workspace configuration */
    private config: vscode.WorkspaceConfiguration;

    constructor() {
        this.config = vscode.workspace.getConfiguration(ConfigurationManager.SECTION);
    }

    /**
     * Reloads configuration from VS Code settings.
     * Call this when configuration changes are detected.
     */
    reload(): void {
        this.config = vscode.workspace.getConfiguration(ConfigurationManager.SECTION);
    }

    /**
     * Gets the configured Cloud ALM tenant ID.
     * @returns The tenant ID or empty string if not configured
     */
    getTenant(): string {
        return this.config.get<string>('tenant', '');
    }

    /**
     * Gets the configured Cloud ALM region.
     * @returns The region code (e.g., 'eu10', 'us10')
     */
    getRegion(): string {
        return this.config.get<string>('region', 'eu10');
    }

    /**
     * Checks if pattern highlighting is enabled.
     * @returns True if highlighting is enabled
     */
    isHighlightingEnabled(): boolean {
        return this.config.get<boolean>('enableHighlighting', true);
    }

    /**
     * Gets the configured highlight style for patterns.
     * @returns The highlight style ('underline', 'background', or 'border')
     */
    getHighlightStyle(): HighlightStyle {
        return this.config.get<HighlightStyle>('highlightStyle', 'underline');
    }

    /**
     * Builds the base URL for Cloud ALM based on tenant and region.
     * @returns The base URL or empty string if tenant is not configured
     */
    getBaseUrl(): string {
        const tenant = this.getTenant();
        const region = this.getRegion();

        if (!tenant) {
            return '';
        }

        return `https://${tenant}.${region}.alm.cloud.sap`;
    }

    /**
     * Builds the full URL for a Cloud ALM item.
     *
     * Features (6-XXXXX) and Tasks (3-XXXXX) have different URL structures
     * in Cloud ALM, so this method routes to the appropriate endpoint.
     *
     * @param itemId - The Cloud ALM item ID (e.g., '6-12345' or '3-67890')
     * @returns The full URL to the item, or empty string if not configured
     *
     * @example
     * ```typescript
     * // Feature URL
     * config.buildItemUrl('6-12345');
     * // Returns: https://tenant.eu10.alm.cloud.sap/launchpad#feature-display?...
     *
     * // Task URL
     * config.buildItemUrl('3-67890');
     * // Returns: https://tenant.eu10.alm.cloud.sap/launchpad#task-management?...
     * ```
     */
    buildItemUrl(itemId: string): string {
        const baseUrl = this.getBaseUrl();

        if (!baseUrl) {
            return '';
        }

        // Features use the feature-display route
        if (itemId.startsWith('6-')) {
            return `${baseUrl}/launchpad#feature-display?sap-ui-app-id-hint=com.sap.calm.imp.cdm.features.ui&/details/${itemId}`;
        }

        // Tasks use the task-management route
        if (itemId.startsWith('3-')) {
            return `${baseUrl}/launchpad#task-management?sap-app-origin-hint=&/taskDetail/${itemId}`;
        }

        return '';
    }

    /**
     * Checks if the extension is properly configured.
     * @returns True if tenant is configured
     */
    isConfigured(): boolean {
        return this.getTenant().length > 0;
    }

    getClientId(): string {
        return this.config.get<string>('clientId', '');
    }

    getClientSecret(): string {
        return this.config.get<string>('clientSecret', '');
    }

    getTokenUrl(): string {
        const tenant = this.getTenant();
        const region = this.getRegion();
        return `https://${tenant}.authentication.${region}.hana.ondemand.com/oauth/token`;
    }

    getDocumentsApiBaseUrl(): string {
        const tenant = this.getTenant();
        const region = this.getRegion();
        return `https://${tenant}.${region}.alm.cloud.sap/api/calm-documents/v1`;
    }

    getProjectsApiBaseUrl(): string {
        const tenant = this.getTenant();
        const region = this.getRegion();
        return `https://${tenant}.${region}.alm.cloud.sap/api/calm-projects/v1`;
    }

    isApiConfigured(): boolean {
        return this.isConfigured() && this.getClientId().length > 0 && this.getClientSecret().length > 0;
    }
}
