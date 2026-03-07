export interface CalmProject {
    id: string;
    name: string;
    status?: string;
}

export interface CalmDocument {
    uuid: string;
    displayId: string;
    title: string;
    projectId: string;
    content?: string;
    modifiedAt?: string;
}

export interface CalmFeature {
    uuid: string;
    displayId: string;
    title: string;
    projectId: string;
    description?: string;
    statusCode?: string;
    priorityCode?: number;
    modifiedAt?: string;
}

export interface CalmDevelopment {
    uuid: string;
    displayId: string;
    title: string;
    description?: string;
    developmentTypeCode?: string;
    developmentId?: string;
    url?: string;
    ownerId?: string;
    modifiedAt?: string;
}
