// Packs the extension and unpacks it again, so that the smoke test runs exactly what users install.
// Usage: node scripts/package.mjs [folder for the unpacked extension]

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';

const { name, version } = JSON.parse(readFileSync('package.json', 'utf-8'));
const file = `${name}-${version}.vsix`;
const target = process.argv[2] ?? '.vscode-test/packaged';

execFileSync(process.execPath, ['node_modules/@vscode/vsce/vsce', 'package', '--out', file], { stdio: 'inherit' });

const files = execFileSync('unzip', ['-Z1', file], { encoding: 'utf-8' }).split('\n');
const unwanted = files.filter(path => /^extension\/(src|scripts|\.github|out\/test)\/|\.vsix$|\.env/.test(path));
if (unwanted.length > 0) {
    throw new Error(`These files do not belong into the package: ${unwanted.join(', ')}`);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
execFileSync('unzip', ['-q', file, '-d', target]);
console.log(`Unpacked to ${target}`);
