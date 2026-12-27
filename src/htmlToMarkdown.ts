import { NodeHtmlMarkdown } from 'node-html-markdown';

const nhm = new NodeHtmlMarkdown();

export function htmlToMarkdown(html: string): string {
    if (!html) { return ''; }
    return nhm.translate(html).trim();
}
