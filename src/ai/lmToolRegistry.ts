import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { AuthService } from '../auth/authService';
import { SearchAllTool } from './tools/searchAll';
import { SearchDocumentsTool } from './tools/searchDocuments';
import { GetDocumentContentTool } from './tools/getDocumentContent';
import { ListProjectsTool } from './tools/listProjects';
import { ListProjectDocumentsTool } from './tools/listProjectDocuments';
import { SearchFeaturesTool } from './tools/searchFeatures';
import { GetFeatureDetailsTool } from './tools/getFeatureDetails';
import { SearchDevelopmentsTool } from './tools/searchDevelopments';
import { GetDevelopmentDetailsTool } from './tools/getDevelopmentDetails';

export function registerLmTools(
    apiClient: CalmApiClient,
    authService: AuthService,
): vscode.Disposable[] {
    return [
        vscode.lm.registerTool(
            'search_calm_all',
            new SearchAllTool(apiClient, authService),
        ),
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
        vscode.lm.registerTool(
            'search_calm_features',
            new SearchFeaturesTool(apiClient, authService),
        ),
        vscode.lm.registerTool(
            'get_calm_feature_details',
            new GetFeatureDetailsTool(apiClient, authService),
        ),
        vscode.lm.registerTool(
            'search_calm_developments',
            new SearchDevelopmentsTool(apiClient, authService),
        ),
        vscode.lm.registerTool(
            'get_calm_development_details',
            new GetDevelopmentDetailsTool(apiClient, authService),
        ),
    ];
}
