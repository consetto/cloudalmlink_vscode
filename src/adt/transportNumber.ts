/**
 * A transport number: system ID, "K", then six characters. Once a system has used up the numeric
 * range the last five may contain letters, e.g. "A4HK9A00AB".
 */
export const TRANSPORT_SOURCE = '[A-Z][A-Z0-9]{2}K\\d[A-Z0-9]{5}';
const TRANSPORT_EXACT = new RegExp(`^${TRANSPORT_SOURCE}$`);
const TRANSPORT_ANYWHERE = new RegExp(`\\b${TRANSPORT_SOURCE}\\b`);

/** Normalizes a number typed by the user; undefined if it is not a transport number. */
export function parseTransportNumber(input: string): string | undefined {
    const normalized = input.trim().toUpperCase();
    return TRANSPORT_EXACT.test(normalized) ? normalized : undefined;
}

/** Returns the first transport number in a text, or undefined. */
export function extractTransportNumber(text: string): string | undefined {
    return TRANSPORT_ANYWHERE.exec(text)?.[0];
}
