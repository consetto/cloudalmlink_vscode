// Starts the packaged extension (see package.mjs) in a real VS Code.
// Usage: node scripts/smoke.mjs [VS Code version]; default: the oldest supported one

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runTests } from '@vscode/test-electron';

const oldest = JSON.parse(readFileSync('package.json', 'utf-8')).engines.vscode.replace('^', '');

// VS Code creates a socket in this folder, and the path of a socket must be short
const userData = mkdtempSync(join(tmpdir(), 'calm-'));

try {
    await runTests({
        version: process.argv[2] ?? oldest,
        extensionDevelopmentPath: resolve('.vscode-test/packaged/extension'),
        extensionTestsPath: resolve('scripts/smoke/index.cjs'),
        launchArgs: ['--disable-extensions', '--disable-workspace-trust', `--user-data-dir=${userData}`],
    });
} finally {
    rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
