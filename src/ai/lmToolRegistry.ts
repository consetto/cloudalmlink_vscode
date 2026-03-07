import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { AuthService } from '../auth/authService';
import { SearchDocumentsTool } from './tools/searchDocuments';
import { GetDocumentContentTool } from './tools/getDocumentContent';
import { ListProjectsTool } from './tools/listProjects';
import { ListProjectDocumentsTool } from './tools/listProjectDocuments';

export function registerLmTools(
    apiClient: CalmApiClient,
    authService: AuthService,
): vscode.Disposable[] {
    return [
        vscode.lm.registerTool(
            'search_calm_documents',
            new SearchDocumentsTool(apiClient, authService),
        ),
        vscode.lm.registerTool(
            'get_calm_document_content',
            new GetDocumentContentTool(apiClient, authService),
        ),
        vscode.lm.registerTool(
            'list_calm_projects',
            new ListProjectsTool(apiClient, authService),
        ),
        vscode.lm.registerTool(
            'list_calm_project_documents',
            new ListProjectDocumentsTool(apiClient, authService),
        ),
    ];
}
