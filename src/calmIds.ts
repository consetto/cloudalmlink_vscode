/** Finds Cloud ALM IDs in text. Free of VS Code dependencies so that it is unit-tested directly. */

export interface CalmIdMatch {
    /** The ID, e.g. "6-1234" */
    id: string;
    /** Offset of the first character within the line */
    start: number;
    /** Offset after the last character within the line */
    end: number;
}

/** An ID must stand on its own: "2023-6-15" must not yield "6-15", and "6-12-1" not "6-12". */
const CALM_ID_SOURCE = '(?<![\\w-])(?:3|6|7|15)-\\d+(?![\\w-])';
const CALM_ID_EXACT = new RegExp(`^${CALM_ID_SOURCE}$`);

const TYPE_LABELS: Record<string, string> = {
    '3': 'Task',
    '6': 'Feature',
    '7': 'Document',
    '15': 'Library Element',
};

export function isCalmId(value: unknown): value is string {
    return typeof value === 'string' && CALM_ID_EXACT.test(value);
}

export function getCalmIdLabel(id: string): string {
    return TYPE_LABELS[id.split('-')[0]] ?? 'Item';
}

export function findCalmIds(line: string): CalmIdMatch[] {
    return Array.from(line.matchAll(new RegExp(CALM_ID_SOURCE, 'g')), match => ({
        id: match[0],
        start: match.index,
        end: match.index + match[0].length,
    }));
}

/** IDs within an ABAP comment: a line starting with "*", or anything after a double quote. */
export function findCalmIdsInAbapComments(line: string): CalmIdMatch[] {
    const commentStart = line.trimStart().startsWith('*') ? 0 : line.indexOf('"');
    return commentStart < 0 ? [] : findCalmIds(line).filter(match => match.start >= commentStart);
}
