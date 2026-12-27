import * as vscode from 'vscode';
import { CalmApiClient } from '../api/calmApiClient';
import { CalmDevelopment, CalmDocument, CalmFeature } from '../api/types';
import { AuthService } from '../auth/authService';
import { developmentToText, documentToText, featureToText } from '../render';
import { getErrorMessage } from '../utils';

/** Input of the tools; package.json declares which field each one requires. */
interface ToolInput {
    searchTerm: string;
    projectId: string;
    documentId: string;
    featureId: string;
    developmentId: string;
}

/** Runs a query for the language model. Errors are returned as text, so that the model can react to them. */
class CalmTool implements vscode.LanguageModelTool<ToolInput> {
    constructor(
        private readonly authService: AuthService,
        private readonly run: (input: ToolInput) => Promise<string>,
    ) {}

    async invoke(options: vscode.LanguageModelToolInvocationOptions<ToolInput>): Promise<vscode.LanguageModelToolResult> {
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(await this.getText(options.input))]);
    }

    private async getText(input: ToolInput): Promise<string> {
        if (!this.authService.isAuthenticated()) {
            return 'Error: Not connected to Cloud ALM. Please run the "Cloud ALM Link: Connect to Cloud ALM" command first.';
        }
        try {
            return await this.run(input);
        } catch (error) {
            return `Error: ${getErrorMessage(error)}`;
        }
    }
}

const toJson = (value: unknown) => JSON.stringify(value, null, 2);

const summarizeDocument = ({ displayId, title, uuid, projectId }: CalmDocument) =>
    ({ displayId, title, uuid, projectId });
const summarizeFeature = ({ displayId, title, uuid, projectId, statusCode, priorityCode }: CalmFeature) =>
    ({ displayId, title, uuid, projectId, statusCode, priorityCode });
const summarizeDevelopment = ({ displayId, title, uuid, developmentTypeCode, developmentId, url }: CalmDevelopment) =>
    ({ displayId, title, uuid, developmentTypeCode, developmentId, url });

export function registerLmTools(apiClient: CalmApiClient, authService: AuthService): vscode.Disposable[] {
    const searchDocuments = async (term: string) => (await apiClient.searchDocuments(term)).map(summarizeDocument);
    const searchFeatures = async (term: string) => (await apiClient.searchFeatures(term)).map(summarizeFeature);
    const searchDevelopments = async (term: string) =>
        (await apiClient.searchDevelopments(term)).map(summarizeDevelopment);

    /** A failed search must not look like one without results. */
    const orError = (search: Promise<unknown[]>) =>
        search.catch((error: unknown) => ({ error: getErrorMessage(error) }));

    const tools: Record<string, (input: ToolInput) => Promise<string>> = {
        search_calm_all: async ({ searchTerm }) => {
            const [documents, features, developments] = await Promise.all([
                orError(searchDocuments(searchTerm)),
                orError(searchFeatures(searchTerm)),
                orError(searchDevelopments(searchTerm)),
            ]);
            return toJson({ documents, features, developments });
        },
        search_calm_documents: async ({ searchTerm }) => toJson(await searchDocuments(searchTerm)),
        search_calm_features: async ({ searchTerm }) => toJson(await searchFeatures(searchTerm)),
        search_calm_developments: async ({ searchTerm }) => toJson(await searchDevelopments(searchTerm)),
        get_calm_document_content: async ({ documentId }) => documentToText(await apiClient.getDocument(documentId)),
        get_calm_feature_details: async ({ featureId }) => featureToText(await apiClient.getFeature(featureId)),
        get_calm_development_details: async ({ developmentId }) =>
            developmentToText(await apiClient.getDevelopment(developmentId)),
        list_calm_projects: async () =>
            toJson((await apiClient.getProjects()).map(({ id, name, status }) => ({ id, name, status }))),
        list_calm_project_documents: async ({ projectId }) =>
            toJson((await apiClient.getDocuments(projectId)).map(({ displayId, title, uuid, modifiedAt }) =>
                ({ displayId, title, uuid, modifiedAt }))),
    };
    return Object.entries(tools).map(([name, run]) => vscode.lm.registerTool(name, new CalmTool(authService, run)));
}
