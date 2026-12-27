// Runs within VS Code: the packaged extension starts, and everything it declares is there.

const assert = require('node:assert/strict');
const vscode = require('vscode');

exports.run = async () => {
    const extension = vscode.extensions.getExtension('consetto.cloud-alm-link');
    assert.ok(extension, 'The extension is not installed');
    await extension.activate();

    const { commands, languageModelTools } = extension.packageJSON.contributes;
    const registered = new Set(await vscode.commands.getCommands(true));
    assert.deepEqual(commands.map(({ command }) => command).filter(command => !registered.has(command)), []);
    const tools = new Set(vscode.lm.tools.map(({ name }) => name));
    assert.deepEqual(languageModelTools.map(({ name }) => name).filter(name => !tools.has(name)), []);

    const content = '* See 6-1234 from 2023-6-15\nx = 6-1234.\ny = 1. " 7-12';
    const document = await vscode.workspace.openTextDocument({ language: 'abap', content });
    const links = await vscode.commands.executeCommand('vscode.executeLinkProvider', document.uri);
    const texts = links.map(({ range }) => document.getText(range));
    // Without ADT there is no ABAP language, so that all lines are searched
    const expected = document.languageId === 'abap' ? ['6-1234', '7-12'] : ['6-1234', '6-1234', '7-12'];
    assert.deepEqual(texts, expected);
    console.log(`Smoke test passed in VS Code ${vscode.version}`);
};
