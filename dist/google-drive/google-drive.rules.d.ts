import { TipoArquivoAnexo } from '@prisma/client';
export declare const FOLDER_MIME = "application/vnd.google-apps.folder";
export interface DriveItem {
    id: string;
    name: string;
    mimeType: string;
    md5Checksum?: string | null;
    modifiedTime?: string | null;
    size?: string | null;
}
export declare function parseFolderId(input: string): string | null;
export declare function folderUrl(id: string): string;
export declare function fileVersion(item: DriveItem): string;
export type FileDecision = {
    action: 'imagem';
} | {
    action: 'anexo';
    tipo: TipoArquivoAnexo;
} | {
    action: 'ignorar';
    motivo: string;
};
export declare function classifyFile(item: DriveItem, maxBytes: number): FileDecision;
export declare function findWorksFolder(items: DriveItem[]): DriveItem | null;
export declare function parseWorkFolder(name: string, codigoCliente: string): {
    numero: string;
    artista: string | null;
    erro?: never;
} | {
    erro: string;
    numero?: never;
    artista?: never;
};
export type FileRole = 'FRENTE' | 'VERSO' | 'ETIQUETA' | 'ASSINATURA' | 'CERTIFICADO';
export declare const ROLE_LABEL: Record<FileRole, string>;
export declare function fileRole(name: string): FileRole | null;
export declare function matchArtist(name: string, artists: {
    id: string;
    nome: string;
}[]): {
    id: string;
    erro?: never;
} | {
    erro: string;
    id?: never;
};
