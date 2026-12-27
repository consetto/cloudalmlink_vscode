/** Cloud ALM regions. Free of VS Code dependencies so that it is unit-tested directly. */

/**
 * A single DNS label, e.g. "eu10" or "eu10-004". The region becomes part of the host name that
 * receives the client credentials, so anything else could redirect them elsewhere.
 */
const REGION_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function isValidRegion(region: string): boolean {
    return REGION_RE.test(region);
}

/**
 * Returns the region of the authentication host. Extension landscapes such as "eu10-004" have
 * their own Cloud ALM host, but log on through the main region "eu10".
 */
export function getAuthRegion(region: string): string {
    return region.replace(/-\d+$/, '');
}
