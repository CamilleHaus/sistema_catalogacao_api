import { readFileSync } from 'node:fs';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { auth, drive, type drive_v3 } from '@googleapis/drive';
import type { AppConfig } from '../config/app.config';
import { FOLDER_MIME, type DriveItem } from './google-drive.rules';

/** Acesso ao Drive que a sincronização usa; os testes trocam por um falso. */
export abstract class DriveGateway {
  /** E-mail com que as pastas precisam ser compartilhadas; null = desligada. */
  abstract readonly accountEmail: string | null;
  abstract getFolder(id: string): Promise<DriveItem | null>;
  abstract listChildren(folderId: string): Promise<DriveItem[]>;
  abstract download(fileId: string): Promise<Buffer>;
}

@Injectable()
export class GoogleDriveGateway extends DriveGateway {
  private readonly logger = new Logger(GoogleDriveGateway.name);
  private readonly client: drive_v3.Drive | null = null;
  readonly accountEmail: string | null = null;

  constructor(config: ConfigService<AppConfig, true>) {
    super();
    const keyFile = config.get('googleDrive.credentialsFile', { infer: true });
    if (!keyFile) return;
    try {
      const key = JSON.parse(readFileSync(keyFile, 'utf8')) as {
        client_email?: string;
        private_key?: string;
      };
      this.accountEmail = key.client_email ?? null;
      this.client = drive({
        version: 'v3',
        auth: new auth.JWT({
          email: key.client_email,
          key: key.private_key,
          scopes: ['https://www.googleapis.com/auth/drive.readonly'],
        }),
      });
    } catch (caught: unknown) {
      // Chave ausente ou inválida desliga só a integração, não a API.
      this.logger.error(
        `Não foi possível ler a chave do Google Drive em ${keyFile}.`,
        caught,
      );
    }
  }

  async getFolder(id: string) {
    try {
      const { data } = await this.api.files.get({
        fileId: id,
        fields: 'id, name, mimeType, trashed',
        supportsAllDrives: true,
      });
      if (data.trashed || data.mimeType !== FOLDER_MIME) return null;
      return this.item(data);
    } catch (caught: unknown) {
      if (this.status(caught) === 404) return null;
      throw caught;
    }
  }

  async listChildren(folderId: string) {
    const items: DriveItem[] = [];
    let pageToken: string | undefined;
    do {
      const { data } = await this.api.files.list({
        q: `'${folderId}' in parents and trashed = false`,
        fields:
          'nextPageToken, files(id, name, mimeType, md5Checksum, modifiedTime, size)',
        pageSize: 1000,
        pageToken,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      for (const file of data.files ?? []) items.push(this.item(file));
      pageToken = data.nextPageToken ?? undefined;
    } while (pageToken);
    return items;
  }

  async download(fileId: string) {
    const { data } = await this.api.files.get(
      { fileId, alt: 'media', supportsAllDrives: true },
      { responseType: 'arraybuffer' },
    );
    return Buffer.from(data as unknown as ArrayBuffer);
  }

  private get api() {
    if (!this.client)
      throw new Error('Integração com o Google Drive não configurada.');
    return this.client;
  }

  private item(file: drive_v3.Schema$File): DriveItem {
    return {
      id: file.id ?? '',
      name: file.name ?? '',
      mimeType: file.mimeType ?? '',
      md5Checksum: file.md5Checksum,
      modifiedTime: file.modifiedTime,
      size: file.size,
    };
  }

  private status(caught: unknown) {
    return (caught as { code?: unknown })?.code;
  }
}
