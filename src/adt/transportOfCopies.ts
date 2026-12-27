import { TRANSPORT_SOURCE } from './transportNumber';

/** Title Cloud ALM gives a transport of copies: "ToC from DEVK900042: ..." */
const TOC_TITLE = new RegExp(`\\bToC from (${TRANSPORT_SOURCE})\\s*:`, 'g');

const MAX_DEPTH = 3;

/** Leads to other rows, whose titles must not be mistaken for that of this row. */
const OTHER_ROWS = /parent|child|sibling|previous|next/i;

/**
 * Returns the original transport of a row that is a transport of copies, otherwise undefined.
 *
 * Cloud ALM assigns features to the original, not to its copies. The rows of SAP's ADT extension
 * have no documented structure, so every text in the row is searched for the title. If the texts
 * name different originals, none is returned rather than a wrong one.
 */
export function findOriginalTransport(row: unknown): string | undefined {
    const originals = new Set<string>();
    visit(row, '', 0, new Set(), (_path, value) => {
        if (typeof value === 'string') {
            for (const match of value.matchAll(TOC_TITLE)) {
                originals.add(match[1]);
            }
        }
    });
    return originals.size === 1 ? [...originals][0] : undefined;
}

/** Lists the names and types of a row's fields for the log, never their values. */
export function describeRow(row: unknown): string {
    const fields: string[] = [];
    visit(row, '', 0, new Set(), (path, value) => {
        if (path) {
            fields.push(`${path}: ${Array.isArray(value) ? 'array' : typeof value}`);
        }
    });
    return fields.slice(0, 60).join(', ') || typeof row;
}

function visit(
    value: unknown,
    path: string,
    depth: number,
    seen: Set<unknown>,
    onValue: (path: string, value: unknown) => void,
): void {
    onValue(path, value);
    if (typeof value !== 'object' || value === null || Array.isArray(value) || depth >= MAX_DEPTH || seen.has(value)) {
        return;
    }
    seen.add(value);
    for (const key of Object.keys(value)) {
        if (OTHER_ROWS.test(key)) {
            continue;
        }
        let child: unknown;
        try {
            child = (value as Record<string, unknown>)[key];
        } catch {
            continue; // a getter of SAP's object may throw
        }
        visit(child, path ? `${path}.${key}` : key, depth + 1, seen, onValue);
    }
}
