import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app.config';
import { type DriveItem } from './google-drive.rules';
export declare abstract class DriveGateway {
    abstract readonly accountEmail: string | null;
    abstract getFolder(id: string): Promise<DriveItem | null>;
    abstract listChildren(folderId: string): Promise<DriveItem[]>;
    abstract download(fileId: string): Promise<Buffer>;
}
export declare class GoogleDriveGateway extends DriveGateway {
    private readonly logger;
    private readonly client;
    readonly accountEmail: string | null;
    constructor(config: ConfigService<AppConfig, true>);
    getFolder(id: string): Promise<DriveItem | null>;
    listChildren(folderId: string): Promise<DriveItem[]>;
    download(fileId: string): Promise<Buffer<ArrayBuffer>>;
    private get api();
    private item;
    private status;
}
