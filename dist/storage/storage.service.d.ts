import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app.config';
export declare const ACCEPTED_MIME_TYPES: string[];
export type StorageFile = Pick<Express.Multer.File, 'buffer' | 'mimetype' | 'originalname'>;
export declare class StorageService {
    private readonly config;
    private readonly logger;
    private readonly client;
    private readonly bucket;
    private readonly publicUrl;
    constructor(config: ConfigService<AppConfig, true>);
    upload(file: Express.Multer.File, prefix: string): Promise<{
        key: string;
        url: string;
        tamanho: number;
        tipo: string;
        nomeOriginal: string;
    }>;
    uploadBuffer(file: StorageFile, prefix: string): Promise<{
        key: string;
        url: string;
        tamanho: number;
        tipo: string;
        nomeOriginal: string;
    }>;
    removeByUrl(url: string): Promise<boolean>;
    read(url: string, maxBytes?: number): Promise<Buffer | null>;
    private keyFromUrl;
    private extensionFor;
}
