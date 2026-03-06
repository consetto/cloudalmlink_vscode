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
