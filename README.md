<p align="center">
  <img src="icon.png" alt="Cloud ALM Link" width="96">
</p>

# Cloud ALM Link for VS Code

**From your code to the feature behind it.**

Cloud ALM Link connects Visual Studio Code with SAP Cloud ALM. Click an ID in your code or an ABAP transport, and the feature, task or document opens. Browse and search Cloud ALM next to your code, and let GitHub Copilot read the specification before it writes the implementation.

[Website](https://cloudalmlink.consetto.com/vscode/) · [Get started](#get-started) · [What it does](#what-it-does) · [Security](#security) · [Contributing](#contributing)

Working in Eclipse? See [Cloud ALM Link for ADT](https://github.com/consetto/cloudalmlink).

## Why

The code is in one tool, and the reason for it is in another. When you look at a change, the questions are always the same:

- Which feature does this transport belong to?
- What was required, and where is the specification?
- What does the AI need to know before it changes this code?

Cloud ALM has the answers. This extension brings them to where you work.

## What it does

### Open Cloud ALM items from your code

Cloud ALM IDs in your code become links. **Ctrl+click** (**Cmd+click** on macOS) opens the item.

| ID | Item |
| --- | --- |
| `6-1234` | Feature |
| `3-1234` | Task or requirement |
| `7-1234` | Document (needs [API credentials](#2-set-the-api-credentials)) |
| `15-1234` | Library element |

In ABAP code, only IDs in comments are links. Dates such as `2023-6-15` are not taken for IDs.

### Open the feature of an ABAP transport

With SAP's [ABAP development tools for VS Code](https://marketplace.visualstudio.com/items?itemName=SAPSE.adt-vscode) installed, right-click and select **Open in Cloud ALM** on:

- a transport request in the **ABAP Transport Organizer**
- a version of the open object in the **ABAP Timeline**

For a transport of copies, the feature of the original request opens. Without SAP's extension, run **Open Feature for Transport...** and enter the number.

### Browse, search and save

After connecting, the **Cloud ALM** view in the Explorer shows your projects with their documents and features, and the developments of the library. Items open read-only as Markdown; **Ctrl+Shift+V** (**Cmd+Shift+V** on macOS) shows the formatted preview.

You can search by keyword, and save items as text files to the folder `.calm-docs/` of your workspace, for example as context for AI tools.

### Use Cloud ALM in GitHub Copilot Chat

Reference these tools in chat, for example: *"Read #calmGetFeature 6-1234 and suggest unit tests."*

| Tool | What it does |
| --- | --- |
| `#calmSearch` | Searches all types of items |
| `#calmSearchDocuments`, `#calmSearchFeatures`, `#calmSearchDevs` | Searches one type |
| `#calmGetDocument`, `#calmGetFeature`, `#calmGetDev` | Reads an item with its full text |
| `#calmListProjects`, `#calmListDocuments` | Lists projects, or the documents of a project |

For other AI agents, see [calmcp](https://github.com/consetto/calmcp), our MCP server for Cloud ALM.

## Get started

You need Visual Studio Code 1.95 or newer and access to SAP Cloud ALM.

Install **Cloud ALM Link** from the Extensions view or from the [Marketplace](https://marketplace.visualstudio.com/items?itemName=consetto.cloud-alm-link).

### 1. Set tenant and region

Take both from the address of your Cloud ALM, `https://<tenant>.<region>.alm.cloud.sap`, and enter them in the settings under **Cloud ALM Link**. For `https://mycompany.eu10-004.alm.cloud.sap`, that is `mycompany` and `eu10-004`.

Links to features, tasks and library elements work now.

### 2. Set the API credentials

Everything else reads from the Cloud ALM API and needs a service key with these scopes. SAP describes how to create one in [Enabling SAP Cloud ALM APIs](https://help.sap.com/docs/cloud-alm/apis/enabling-sap-cloud-alm-apis?locale=en-US).

| Scope | Needed for |
| --- | --- |
| `$XSMASTERAPPNAME.calm-api.projects.read` | Projects |
| `$XSMASTERAPPNAME.calm-api.documents.read` | Documents |
| `$XSMASTERAPPNAME.calm-api.features.read` | Features and transports |
| `$XSMASTERAPPNAME.calm-api.lib.read` | Developments of the library |

Run **Cloud ALM Link: Set Credentials** from the Command Palette and enter the client ID and client secret.

### 3. Connect

Run **Cloud ALM Link: Connect to Cloud ALM**. The **Cloud ALM** view appears in the Explorer.

If something does not work, the output channel **Cloud ALM Link** shows the details.

## Settings

| Setting | Description | Default |
| --- | --- | --- |
| `cloudAlmLink.tenant` | Cloud ALM tenant | |
| `cloudAlmLink.region` | Region, as in the address of your Cloud ALM | `eu10` |
| `cloudAlmLink.projectFilter` | IDs of the projects to show, separated by commas; empty shows all | |
| `cloudAlmLink.enableHighlighting` | Highlight IDs and make them clickable | `true` |
| `cloudAlmLink.highlightStyle` | `underline`, `background` or `border` | `underline` |
| `cloudAlmLink.tokenUrl` | Address of the token service, if it is not the standard one; user settings only | |

## Security

- **Read-only.** The extension changes nothing in Cloud ALM or in your SAP system.
- **Credentials stay in the secret storage** of VS Code. They are not in any settings file, and are sent only to the token service of your tenant, over HTTPS.
- **No connection of its own to your SAP system.** Transport numbers come from SAP's extension, through its command *Copy Request Number*. Text in your clipboard is restored afterwards; other content, such as an image, is not.
- **Saved files are yours to protect.** The extension offers to add `.calm-docs/` to `.gitignore`, so that project data does not get into git by accident.

## Good to know

- Cloud ALM assigns features to transport requests, not to tasks. If a version names a task, open its request in the Transport Organizer.
- SAP's extension has no public interface yet. If an update changes its commands, Cloud ALM Link asks for the transport number instead.

## Contributing

If something is unclear or does not work, please open an [issue](https://github.com/consetto/cloudalmlink_vscode/issues). Leave out names of customers, tenants and systems.

To work on the code, you need Node.js 22 or newer:

    git clone https://github.com/consetto/cloudalmlink_vscode.git
    cd cloudalmlink_vscode
    npm install
    npm test

Press **F5** in VS Code to start a window with your version of the extension.

| Command | What it does |
| --- | --- |
| `npm run lint` | Checks the style of the code |
| `npm run test:coverage` | Runs the tests and checks the coverage |
| `npm run package` | Builds the `.vsix` file |
| `npm run test:smoke` | Starts the built package in a real VS Code |

Every pull request runs these checks. Pushing a version tag such as `v0.3.0` builds the package and attaches it to a draft release.

## License

Apache-2.0, see [LICENSE](LICENSE).

Copyright (c) Consetto GmbH. Cloud ALM Link is not an SAP product. SAP, SAP Cloud ALM and ABAP are trademarks of SAP SE.
