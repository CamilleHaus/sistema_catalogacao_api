import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { AppConfig } from '../config/app.config';

/** Extensões aceitas por tipo MIME — a extensão do arquivo enviado não é confiável. */
const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/tiff': 'tif',
  'application/pdf': 'pdf',
  // Documentos, planilhas e apresentações: os anexos da obra e o relatório de
  // restauro aceitam esses formatos, então o upload precisa aceitá-los também.
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/rtf': 'rtf',
  'text/plain': 'txt',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'text/csv': 'csv',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    'pptx',
  'application/vnd.oasis.opendocument.presentation': 'odp',
  // Áudio e vídeo dos anexos.
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'application/zip': 'zip',
};

export const ACCEPTED_MIME_TYPES = Object.keys(EXTENSION_BY_MIME);

export type StorageFile = Pick<
  Express.Multer.File,
  'buffer' | 'mimetype' | 'originalname'
>;

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicUrl: string;

  constructor(private readonly config: ConfigService<AppConfig, true>) {
    const storage = this.config.get('storage', { infer: true });
    this.bucket = storage.bucket;
    this.publicUrl = storage.publicUrl;
    this.client = new S3Client({
      endpoint: storage.endpoint,
      region: storage.region,
      // O RustFS local não resolve bucket por subdomínio.
      forcePathStyle: true,
      credentials: {
        accessKeyId: storage.accessKey,
        secretAccessKey: storage.secretKey,
      },
    });
  }

  /** Sobe o arquivo e devolve a URL pública de leitura. */
  upload(file: Express.Multer.File, prefix: string) {
    return this.uploadBuffer(file, prefix);
  }

  /** Mesmo envio de `upload`, para arquivos que não vieram de um formulário. */
  async uploadBuffer(file: StorageFile, prefix: string) {
    const key = `${prefix}/${randomUUID()}.${this.extensionFor(file)}`;

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
          ContentLength: file.buffer.length,
        }),
      );
    } catch (caught: unknown) {
      this.logger.error(`Falha ao enviar ${key} para o storage.`, caught);
      throw new ServiceUnavailableException(
        'Não foi possível enviar o arquivo agora.',
      );
    }

    return {
      key,
      url: `${this.publicUrl}/${this.bucket}/${key}`,
      tamanho: file.buffer.length,
      tipo: file.mimetype,
      nomeOriginal: file.originalname,
    };
  }

  /**
   * Remove o objeto apontado pela URL. Ignora URLs de outra origem — a base
   * ainda guarda imagens externas cadastradas antes do storage existir.
   */
  async removeByUrl(url: string) {
    const key = this.keyFromUrl(url);
    if (!key) return false;

    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return true;
    } catch (caught: unknown) {
      // Apagar o arquivo é secundário: o registro já saiu do banco.
      this.logger.warn(`Falha ao remover ${key} do storage.`, caught);
      return false;
    }
  }

  /**
   * Bytes do arquivo pela URL salva. Arquivo nosso vem direto do bucket;
   * URL externa (cadastros antigos) é baixada com limite de tempo e tamanho.
   * Devolve null se não der — quem chama decide como seguir sem ele.
   */
  async read(url: string, maxBytes = 25 * 1024 * 1024): Promise<Buffer | null> {
    try {
      const key = this.keyFromUrl(url);
      if (key) {
        const object = await this.client.send(
          new GetObjectCommand({ Bucket: this.bucket, Key: key }),
        );
        if ((object.ContentLength ?? 0) > maxBytes) return null;
        const bytes = await object.Body?.transformToByteArray();
        return bytes ? Buffer.from(bytes) : null;
      }
      if (!/^https?:\/\//i.test(url)) return null;
      const response = await fetch(url, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return null;
      const body = Buffer.from(await response.arrayBuffer());
      return body.length > maxBytes ? null : body;
    } catch (caught: unknown) {
      this.logger.warn(`Falha ao ler ${url} do storage.`, caught);
      return null;
    }
  }

  private keyFromUrl(url: string) {
    const prefix = `${this.publicUrl}/${this.bucket}/`;
    if (!url.startsWith(prefix)) return null;
    const key = decodeURIComponent(url.slice(prefix.length));
    return key || null;
  }

  private extensionFor(file: StorageFile) {
    return (
      EXTENSION_BY_MIME[file.mimetype] ||
      extname(file.originalname).slice(1).toLowerCase() ||
      'bin'
    );
  }
}
