/** Texts of Cloud ALM items: plain for saved files and AI tools, Markdown for the editor. */

import { CalmDevelopment, CalmDocument, CalmFeature } from './api/types';
import { htmlToMarkdown } from './htmlToMarkdown';
import { PRIORITY_LABELS, STATUS_LABELS } from './constants';

type Field = [name: string, value: string | undefined];
type Item = CalmDocument | CalmFeature | CalmDevelopment;

const NOT_AVAILABLE = 'N/A';

function modified(item: Item): Field {
    return ['Modified', item.modifiedAt?.substring(0, 10)];
}

function featureFields(feature: CalmFeature): Field[] {
    const { statusCode, priorityCode } = feature;
    return [
        ['Status', statusCode ? STATUS_LABELS[statusCode] ?? statusCode : NOT_AVAILABLE],
        ['Priority', priorityCode ? PRIORITY_LABELS[priorityCode] ?? String(priorityCode) : NOT_AVAILABLE],
        ['Project ID', feature.projectId],
        modified(feature),
    ];
}

function developmentFields(development: CalmDevelopment): Field[] {
    return [
        ['Type', development.developmentTypeCode ?? NOT_AVAILABLE],
        ['Development ID', development.developmentId ?? NOT_AVAILABLE],
        ['URL', development.url],
        ['Owner', development.ownerId],
        modified(development),
    ];
}

function toText(item: Item, fields: Field[], body: string): string {
    const header: Field[] = [['Title', item.title], ['Display ID', item.displayId], ...fields];
    return [
        ...header.filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`),
        '', '---', '',
        body,
    ].join('\n');
}

function toMarkdown(item: Item, fields: Field[], body: string[]): string {
    const rows = fields.filter(([, value]) => value).map(([name, value]) => `| ${name} | ${value} |`);
    return [
        `# ${item.displayId} — ${item.title}`, '',
        ...(rows.length > 0 ? ['| Field | Value |', '|-------|-------|', ...rows, ''] : []),
        ...body,
    ].join('\n');
}

function descriptionSection(item: CalmFeature | CalmDevelopment): string[] {
    return ['## Description', '', item.description ? htmlToMarkdown(item.description) : '_(no description)_'];
}

function describe(item: CalmFeature | CalmDevelopment): string {
    return item.description ? htmlToMarkdown(item.description) : '(no description)';
}

export const documentToText = (document: CalmDocument) =>
    toText(document, [modified(document)], document.content ? htmlToMarkdown(document.content) : '(no content)');
export const featureToText = (feature: CalmFeature) => toText(feature, featureFields(feature), describe(feature));
export const developmentToText = (development: CalmDevelopment) =>
    toText(development, developmentFields(development), describe(development));
export const documentToMarkdown = (document: CalmDocument) =>
    toMarkdown(document, [modified(document)], [document.content ? htmlToMarkdown(document.content) : '_(no content)_']);
export const featureToMarkdown = (feature: CalmFeature) =>
    toMarkdown(feature, featureFields(feature), descriptionSection(feature));
export const developmentToMarkdown = (development: CalmDevelopment) =>
    toMarkdown(development, developmentFields(development), descriptionSection(development));
