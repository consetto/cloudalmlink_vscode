import * as vscode from 'vscode';
import { AuthService } from '../auth/authService';
import { CalmApiClient } from '../api/calmApiClient';
import { CalmFeature } from '../api/types';
import { readRequestNumber, RequestNumberHost } from '../adt/requestNumberReader';
import { parseTransportNumber } from '../adt/transportNumber';
import { describeRow, findOriginalTransport } from '../adt/transportOfCopies';
import { getErrorMessage } from '../utils';

/** Commands of SAP's ADT extension (SAPSE.adt-vscode); not a public contract, may change. */
const ADT_COPY_FROM_ORGANIZER = 'adt-vscode.transportOrganizer.copyRequestNumber';
const ADT_COPY_FROM_TIMELINE = 'adt-vscode.copyRequestNumber';

const TASK_HINT = ' If this is a task, open its request from the ABAP Transport Organizer instead.';

const host: RequestNumberHost = {
    readClipboard: () => vscode.env.clipboard.readText(),
    writeClipboard: text => vscode.env.clipboard.writeText(text),
    executeCommand: (command, ...args) => vscode.commands.executeCommand(command, ...args),
};

export function registerOpenTransportCommands(
    context: vscode.ExtensionContext,
    apiClient: CalmApiClient,
    authService: AuthService,
    outputChannel: vscode.OutputChannel,
    openItem: (itemId: string) => Promise<void>,
): void {
    /** Returns whether a feature was opened. */
    async function openFeature(transportId: string, notFoundHint: string): Promise<boolean> {
        if (!(await authService.isApiConfigured())) {
            await showNotConfigured();
            return false;
        }

        let feature: CalmFeature | undefined;
        try {
            feature = await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Window, title: `Looking up feature of ${transportId}...` },
                () => apiClient.getFeatureOfTransport(transportId),
            );
        } catch (error) {
            vscode.window.showErrorMessage(
                `The feature of transport ${transportId} could not be retrieved: ${getErrorMessage(error)}`,
            );
            return false;
        }

        if (!feature) {
            vscode.window.showInformationMessage(
                `No Cloud ALM feature found for transport ${transportId}.${notFoundHint}`,
            );
            return false;
        }
        await openItem(feature.displayId);
        return true;
    }

    async function openFeatureOfRow(copyCommand: string, notFoundHint: string, rowArgs: unknown[]): Promise<void> {
        const original = findOriginalTransport(rowArgs[0]);
        if (original) {
            outputChannel.appendLine(`Transport of copies: looking up its original ${original}`);
            await openFeature(original, '');
            return;
        }

        let transportId: string | undefined;
        if (rowArgs[0]) {
            try {
                transportId = await readRequestNumber(host, copyCommand, rowArgs);
            } catch (error) {
                outputChannel.appendLine(`ADT command ${copyCommand} failed: ${getErrorMessage(error)}`);
            }
        }
        if (!transportId) {
            outputChannel.appendLine(`No request number received from ADT command ${copyCommand}`);
            transportId = await askForTransport('The transport could not be read from ADT. Enter its number');
        }
        if (transportId && !(await openFeature(transportId, notFoundHint)) && rowArgs[0]) {
            outputChannel.appendLine(`No feature opened for ${transportId}. Fields of the ADT row: ${describeRow(rowArgs[0])}`);
        }
    }

    context.subscriptions.push(
        vscode.commands.registerCommand('cloudAlmLink.openFeatureForTransport', async () => {
            const transportId = await askForTransport('Enter the number of a transport request');
            if (transportId) {
                await openFeature(transportId, TASK_HINT);
            }
        }),
        vscode.commands.registerCommand('cloudAlmLink.openOrganizerTransport', (...rowArgs: unknown[]) =>
            openFeatureOfRow(ADT_COPY_FROM_ORGANIZER, '', rowArgs)),
        vscode.commands.registerCommand('cloudAlmLink.openTimelineTransport', (...rowArgs: unknown[]) =>
            openFeatureOfRow(ADT_COPY_FROM_TIMELINE, TASK_HINT, rowArgs)),
    );
}

async function askForTransport(prompt: string): Promise<string | undefined> {
    const input = await vscode.window.showInputBox({
        prompt,
        placeHolder: 'e.g. A4HK900020',
        validateInput: value => parseTransportNumber(value) ? undefined : 'Enter a transport number such as A4HK900020',
    });
    return input === undefined ? undefined : parseTransportNumber(input);
}

async function showNotConfigured(): Promise<void> {
    const action = await vscode.window.showWarningMessage(
        'Cloud ALM Link: Configure tenant, region and credentials to look up the feature of a transport.',
        'Open Settings',
        'Set Credentials',
    );
    if (action === 'Open Settings') {
        await vscode.commands.executeCommand('workbench.action.openSettings', 'cloudAlmLink');
    } else if (action === 'Set Credentials') {
        await vscode.commands.executeCommand('cloudAlmLink.setCredentials');
    }
}
