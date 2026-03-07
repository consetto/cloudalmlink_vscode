export function htmlToText(html: string): string {
    let text = html;

    // Replace <br> / <br/> with newline
    text = text.replace(/<br\s*\/?>/gi, '\n');

    // Replace block-level closing tags with newline
    text = text.replace(/<\/(p|h[1-6]|li|div|tr)>/gi, '\n');

    // Replace table cell boundaries with tab
    text = text.replace(/<\/(td|th)>/gi, '\t');

    // Replace <li> with list marker
    text = text.replace(/<li[^>]*>/gi, '- ');

    // Strip all remaining tags
    text = text.replace(/<[^>]+>/g, '');

    // Decode HTML entities
    text = text.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    text = text.replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
    text = text.replace(/&amp;/g, '&');
    text = text.replace(/&lt;/g, '<');
    text = text.replace(/&gt;/g, '>');
    text = text.replace(/&quot;/g, '"');
    text = text.replace(/&apos;/g, "'");
    text = text.replace(/&nbsp;/g, ' ');

    // Collapse multiple blank lines into one
    text = text.replace(/\n{3,}/g, '\n\n');

    return text.trim();
}
