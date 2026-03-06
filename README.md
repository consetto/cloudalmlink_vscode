# Cloud ALM Link for VS Code

Cloud ALM Link integrates SAP Cloud ALM with Visual Studio Code, allowing you to navigate seamlessly between your development environment and Cloud ALM.

This extension is the VS Code counterpart to [Cloud ALM Link for ADT](http://cloudalmlink.adt.consetto.com/), providing the same Cloud ALM integration experience for VS Code users.

## Prerequisites

- Visual Studio Code 1.85.0 or newer
- Access to SAP Cloud ALM
- For API connectivity: an OAuth2 service key with scopes for the Projects and Documents APIs

## Installation

1. Download the `.vsix` file: [cloud-alm-link-0.1.0.vsix](https://github.com/consetto/cloudalmlink_vscode/raw/main/cloud-alm-link-0.1.0.vsix)
2. Open VS Code and go to the Extensions view (**Ctrl+Shift+X** / **Cmd+Shift+X**)
3. Click the **...** menu and select **Install from VSIX...**
4. Select the downloaded file

## Configuration

Open VS Code Settings (**Ctrl+,** / **Cmd+,**) and search for **Cloud ALM Link**.

### Basic Settings (for code pattern detection)

- **Tenant**: Your Cloud ALM tenant name (e.g., `mycompany`)
- **Region**: Your Cloud ALM region (e.g., `eu10`, `us10`)

### API Settings (for explorer and search)

To browse projects and documents from within VS Code, also configure:

- **Client Id**: OAuth2 client ID from your Cloud ALM service key
- **Client Secret**: OAuth2 client secret from your Cloud ALM service key

## Features

### Cloud ALM Links in Source Code

The extension automatically detects Cloud ALM IDs in your source code and makes them clickable:

- **Features**: IDs starting with `6-` (e.g., `6-1234`)
- **Tasks/Requirements**: IDs starting with `3-` (e.g., `3-144444`)

Detected patterns are highlighted with a subtle underline.

### Navigate via Hover

1. Hover over a Cloud ALM ID in your code
2. Click the **Open in Cloud ALM** link in the tooltip
3. The item opens in your default browser

### Navigate via Context Menu

1. Place your cursor on a Cloud ALM ID
2. Right-click to open the context menu
3. Select **Navigate to Cloud ALM Item**
4. The item opens in your default browser

### Cloud ALM Explorer

Browse your Cloud ALM projects and documents directly in the VS Code sidebar.

1. Configure tenant, region, client ID, and client secret in settings
2. Open the Command Palette (**Ctrl+Shift+P** / **Cmd+Shift+P**)
3. Run **Cloud ALM Link: Connect to Cloud ALM**
4. A **Cloud ALM** section appears in the Explorer sidebar
5. Expand a project to see its documents
6. Click a document to open its HTML content (read-only) in the editor

Use the toolbar icons in the Cloud ALM tree view to refresh or disconnect.

### Search Documents

1. Open the Command Palette and run **Cloud ALM Link: Search for Document**
2. Enter a search term
3. Select a document from the results to open it

### Commands

| Command | Description |
|---------|-------------|
| `Cloud ALM Link: Connect to Cloud ALM` | Authenticate and show the explorer |
| `Cloud ALM Link: Disconnect` | Clear the session and hide the explorer |
| `Cloud ALM Link: Refresh Explorer` | Reload projects and documents |
| `Cloud ALM Link: Search for Document` | Search and open documents by keyword |

### Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `cloudAlmLink.tenant` | Your Cloud ALM tenant name | *(empty)* |
| `cloudAlmLink.region` | Your Cloud ALM region | `eu10` |
| `cloudAlmLink.clientId` | OAuth2 client ID | *(empty)* |
| `cloudAlmLink.clientSecret` | OAuth2 client secret | *(empty)* |
| `cloudAlmLink.enableHighlighting` | Enable visual highlighting of patterns | `true` |
| `cloudAlmLink.highlightStyle` | Highlight style: `underline`, `background`, or `border` | `underline` |

## Example

Add Cloud ALM IDs in your code comments or strings:

```javascript
// Implementation for feature 6-1234
// Fix for task 3-144444
const featureId = "6-1234";
```

The IDs will be highlighted and clickable, allowing you to quickly navigate to the corresponding item in Cloud ALM.

## Related Projects

- [Cloud ALM Link for ADT](http://cloudalmlink.adt.consetto.com/) - Eclipse/ADT integration for SAP ABAP developers

## License

This project is licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

Copyright (c) Consetto GmbH.

## Contributing

Contributions are welcome! Feel free to submit issues and pull requests.
