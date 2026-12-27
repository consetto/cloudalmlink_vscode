/**
 * Configuration Manager for Cloud ALM Link Extension
 *
 * Handles reading and managing user configuration settings from VS Code.
 * Settings include Cloud ALM tenant, region, and display preferences.
 *
 * @module configurationManager
 */

import * as vscode from 'vscode';
import { getAuthRegion, isValidRegion } from './region';

/** Available highlight styles for Cloud ALM patterns */
export type HighlightStyle = 'underline' | 'background' | 'border';

const VALID_TENANT_RE = /^[a-zA-Z0-9-]+$/;

export class ConfigurationManager {
    private static readonly SECTION = 'cloudAlmLink';

    private config: vscode.WorkspaceConfiguration;

    constructor() {
        this.config = vscode.workspace.getConfiguration(ConfigurationManager.SECTION);
    }

    reload(): void {
        this.config = vscode.workspace.getConfiguration(ConfigurationManager.SECTION);
    }

    getTenant(): string {
        return this.config.get<string>('tenant', '');
    }

    getRegion(): string {
        return this.config.get<string>('region', 'eu10');
    }

    isHighlightingEnabled(): boolean {
        return this.config.get<boolean>('enableHighlighting', true);
    }

    getHighlightStyle(): HighlightStyle {
        return this.config.get<HighlightStyle>('highlightStyle', 'underline');
    }

    getProjectFilter(): string[] {
        const raw = this.config.get<string>('projectFilter', '');
        if (!raw.trim()) { return []; }
        return raw.split(',').map(s => s.trim()).filter(Boolean);
    }

    getTokenUrl(): string {
        return this.config.get<string>('tokenUrl', '');
    }

    private validateTenant(tenant: string): string {
        if (!VALID_TENANT_RE.test(tenant)) {
            throw new Error(`Invalid tenant "${tenant}": must contain only alphanumeric characters and hyphens`);
        }
        return tenant;
    }

    private validateRegion(region: string): string {
        if (!isValidRegion(region)) {
            throw new Error(`Invalid region "${region}": must be a region such as eu10 or eu10-004`);
        }
        return region;
    }

    getBaseUrl(): string {
        const tenant = this.getTenant();
        const region = this.getRegion();

        if (!tenant) {
            return '';
        }

        this.validateTenant(tenant);
        this.validateRegion(region);

        return `https://${tenant}.${region}.alm.cloud.sap`;
    }

    buildItemUrl(itemId: string): string {
        const baseUrl = this.getBaseUrl();

        if (!baseUrl) {
            return '';
        }

        if (itemId.startsWith('6-')) {
            return `${baseUrl}/launchpad#feature-display?sap-ui-app-id-hint=com.sap.calm.imp.cdm.features.ui&/details/${itemId}`;
        }

        if (itemId.startsWith('3-')) {
            return `${baseUrl}/launchpad#task-management?sap-app-origin-hint=&/taskDetail/${itemId}`;
        }

        if (itemId.startsWith('15-')) {
            return `${baseUrl}/launchpad#library-management?sap-ui-app-id-hint=com.sap.calm.imp.lib.ui&/LibraryElement('${itemId}')`;
        }

        return '';
    }

    /** The document page accepts only the UUID, not the display ID (7-...) as other pages do. */
    buildDocumentUrl(uuid: string): string {
        return `${this.getBaseUrl()}/launchpad#DocumentationObject-manage?sap-ui-app-id-hint=com.sap.calm.imp.sd.docu.ui&/Documents(${uuid})?layout=TwoColumnsMidExpanded`;
    }

    isConfigured(): boolean {
        const tenant = this.getTenant();
        if (!tenant) {
            return false;
        }
        return VALID_TENANT_RE.test(tenant);
    }

    getAuthTokenUrl(): string {
        const tokenUrl = this.getTokenUrl();
        if (tokenUrl) {
            return tokenUrl;
        }
        const tenant = this.validateTenant(this.getTenant());
        const region = this.validateRegion(this.getRegion());
        return `https://${tenant}.authentication.${getAuthRegion(region)}.hana.ondemand.com/oauth/token`;
    }

    getDocumentsApiBaseUrl(): string {
        const tenant = this.validateTenant(this.getTenant());
        const region = this.validateRegion(this.getRegion());
        return `https://${tenant}.${region}.alm.cloud.sap/api/calm-documents/v1`;
    }

    getProjectsApiBaseUrl(): string {
        const tenant = this.validateTenant(this.getTenant());
        const region = this.validateRegion(this.getRegion());
        return `https://${tenant}.${region}.alm.cloud.sap/api/calm-projects/v1`;
    }

    getFeaturesApiBaseUrl(): string {
        const tenant = this.validateTenant(this.getTenant());
        const region = this.validateRegion(this.getRegion());
        return `https://${tenant}.${region}.alm.cloud.sap/api/calm-features/v1`;
    }

    getDevelopmentsApiBaseUrl(): string {
        const tenant = this.validateTenant(this.getTenant());
        const region = this.validateRegion(this.getRegion());
        return `https://${tenant}.${region}.alm.cloud.sap/api/calm-crosslibrarydevelopments/v1`;
    }
}
