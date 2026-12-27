// Starts the packaged extension (see package.mjs) in a real VS Code.
// Usage: node scripts/smoke.mjs [VS Code version]; default: the oldest supported one

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runTests } from '@vscode/test-electron';

const oldest = JSON.parse(readFileSync('package.json', 'utf-8')).engines.vscode.replace('^', '');

await runTests({
    version: process.argv[2] ?? oldest,
    extensionDevelopmentPath: resolve('.vscode-test/packaged/extension'),
    extensionTestsPath: resolve('scripts/smoke/index.cjs'),
    launchArgs: ['--disable-extensions', '--disable-workspace-trust'],
});
