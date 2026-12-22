import { extractTransportNumber } from './transportNumber';

/** The parts of the VS Code API needed here, so that this is unit-tested without VS Code. */
export interface RequestNumberHost {
    readClipboard(): Thenable<string>;
    writeClipboard(text: string): Thenable<void>;
    executeCommand(command: string, ...args: unknown[]): Thenable<unknown>;
}

const POLL_INTERVAL_MS = 25;
const DEFAULT_TIMEOUT_MS = 1000;

/**
 * Reads the request number of a row in one of the views of SAP's ADT extension.
 *
 * That extension has no API, and its row objects are private. Its own "Copy Request Number"
 * command is therefore run on the row and the number is taken from the clipboard, whose text is
 * restored afterwards. A marker is written first: if the command copies nothing, a number that
 * was already in the clipboard must not be mistaken for that of the row.
 *
 * @returns The request number, or undefined if the command copied none
 */
export async function readRequestNumber(
    host: RequestNumberHost,
    copyCommand: string,
    rowArgs: unknown[],
    timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<string | undefined> {
    const previous = await host.readClipboard();
    const marker = `cloud-alm-link:${Date.now()}`;
    let current = marker;

    await host.writeClipboard(marker);
    try {
        await host.executeCommand(copyCommand, ...rowArgs);

        // The command may finish before the clipboard is written
        const deadline = Date.now() + timeoutMs;
        current = await host.readClipboard();
        while (current === marker && Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
            current = await host.readClipboard();
        }
        return current === marker ? undefined : extractTransportNumber(current);
    } finally {
        // Leave the clipboard alone if something else was copied in the meantime
        if (await host.readClipboard() === current) {
            await host.writeClipboard(previous);
        }
    }
}
