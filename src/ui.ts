import * as vscode from 'vscode';
import { AuthService } from './auth/authService';

/** Checks tenant and credentials; if they are missing, tells the user what they are needed for. */
export async function ensureApiConfigured(authService: AuthService, purpose: string): Promise<boolean> {
    if (await authService.isApiConfigured()) {
        return true;
    }
    const action = await vscode.window.showWarningMessage(
        `Cloud ALM Link: Configure tenant, region and credentials to ${purpose}.`,
        'Open Settings',
        'Set Credentials',
    );
    if (action === 'Open Settings') {
        await vscode.commands.executeCommand('workbench.action.openSettings', 'cloudAlmLink');
    } else if (action === 'Set Credentials') {
        await vscode.commands.executeCommand('cloudAlmLink.setCredentials');
    }
    return false;
}

export function ensureConnected(authService: AuthService): boolean {
    if (!authService.isAuthenticated()) {
        vscode.window.showWarningMessage('Please connect to Cloud ALM first.');
        return false;
    }
    return true;
}
