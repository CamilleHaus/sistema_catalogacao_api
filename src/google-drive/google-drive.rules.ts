import { TipoArquivoAnexo } from '@prisma/client';
import { ACCEPTED_MIME_TYPES } from '../storage/storage.service';

export const FOLDER_MIME = 'application/vnd.google-apps.folder';
const GOOGLE_APPS_PREFIX = 'application/vnd.google-apps.';

/** Item de uma pasta do Drive, com os campos que a sincronização usa. */
export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  md5Checksum?: string | null;
  modifiedTime?: string | null;
  size?: string | null;
}

const DRIVE_ID = /^[A-Za-z0-9_-]{10,}$/;

/**
 * Aceita o link da pasta como o Drive mostra
 * (…/drive/folders/<id>, …/drive/u/0/folders/<id>, …?id=<id>) ou só o ID.
 */
export function parseFolderId(input: string): string | null {
  const value = input.trim();
  if (DRIVE_ID.test(value)) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!/(^|\.)google\.com$/.test(url.hostname)) return null;
  const fromPath = /\/folders\/([A-Za-z0-9_-]+)/.exec(url.pathname)?.[1];
  const id = fromPath ?? url.searchParams.get('id');
  return id && DRIVE_ID.test(id) ? id : null;
}

export function folderUrl(id: string) {
  return `https://drive.google.com/drive/folders/${id}`;
}

/** O que o Drive diz sobre o conteúdo: muda quando o arquivo muda. */
export function fileVersion(item: DriveItem) {
  return item.md5Checksum || item.modifiedTime || '';
}

export type FileDecision =
  | { action: 'imagem' }
  | { action: 'anexo'; tipo: TipoArquivoAnexo }
  | { action: 'ignorar'; motivo: string };

export function classifyFile(item: DriveItem, maxBytes: number): FileDecision {
  if (item.mimeType.startsWith(GOOGLE_APPS_PREFIX))
    return {
      action: 'ignorar',
      motivo:
        'Arquivo do Google Docs, Planilhas ou Apresentações não é importado. ' +
        'Baixe como PDF ou Office e coloque o arquivo na pasta.',
    };
  if (!ACCEPTED_MIME_TYPES.includes(item.mimeType))
    return {
      action: 'ignorar',
      motivo: `Formato não aceito pelo sistema (${item.mimeType}).`,
    };
  const size = Number(item.size ?? 0);
  if (size > maxBytes)
    return {
      action: 'ignorar',
      motivo: `Arquivo maior que o limite de ${Math.round(maxBytes / 1024 / 1024)} MB.`,
    };
  if (item.mimeType.startsWith('image/')) return { action: 'imagem' };
  return { action: 'anexo', tipo: attachmentType(item.mimeType) };
}

function attachmentType(mime: string): TipoArquivoAnexo {
  if (mime === 'application/pdf') return TipoArquivoAnexo.PDF;
  if (mime.startsWith('audio/')) return TipoArquivoAnexo.AUDIO;
  if (mime.startsWith('video/')) return TipoArquivoAnexo.VIDEO;
  if (/spreadsheet|ms-excel|text\/csv/.test(mime))
    return TipoArquivoAnexo.PLANILHA;
  if (/presentation|ms-powerpoint/.test(mime))
    return TipoArquivoAnexo.APRESENTACAO;
  if (/word|opendocument\.text|rtf|text\/plain/.test(mime))
    return TipoArquivoAnexo.DOCUMENTO;
  return TipoArquivoAnexo.OUTRO;
}

/**
 * Pasta do cliente que guarda as obras numa subpasta _PASTAS
 * (MM_MARCOS E MARCIA/_PASTAS/001_MM_PALATNIK): devolve essa subpasta, de
 * onde as obras são lidas. Sem ela, as obras ficam direto na pasta ligada.
 */
export function findWorksFolder(items: DriveItem[]): DriveItem | null {
  return (
    items.find(
      (item) =>
        item.mimeType === FOLDER_MIME && /^_PASTAS$/i.test(item.name.trim()),
    ) ?? null
  );
}

/**
 * Pasta da obra no padrão NÚMERO_CLIENTE_ARTISTA (ex.: 001_MM_PALATNIK). O
 * número vira o número manual e, com o código do cliente, o código de acervo
 * (001_MM). O artista é opcional (001_MM também vale).
 */
export function parseWorkFolder(
  name: string,
  codigoCliente: string,
):
  | { numero: string; artista: string | null; erro?: never }
  | { erro: string; numero?: never; artista?: never } {
  const match = /^\s*(\d+)_([A-Za-z0-9]+)(?:_(.*))?$/.exec(name);
  if (!match)
    return {
      erro: 'Nome fora do padrão NÚMERO_CLIENTE_ARTISTA (ex.: 001_MM_PALATNIK).',
    };
  const [, numero, codigo, artista] = match;
  if (codigo.toUpperCase() !== codigoCliente.toUpperCase())
    return {
      erro: `A pasta é do cliente ${codigo}, mas o projeto é do cliente ${codigoCliente}.`,
    };
  return { numero, artista: artista?.trim() || null };
}

export type FileRole =
  'FRENTE' | 'VERSO' | 'ETIQUETA' | 'ASSINATURA' | 'CERTIFICADO';

const ROLE_BY_CODE: Record<string, FileRole> = {
  F: 'FRENTE',
  FRENTE: 'FRENTE',
  V: 'VERSO',
  VERSO: 'VERSO',
  ETQ: 'ETIQUETA',
  ETIQUETA: 'ETIQUETA',
  ASS: 'ASSINATURA',
  ASSINATURA: 'ASSINATURA',
  CA: 'CERTIFICADO',
  CERTIFICADO: 'CERTIFICADO',
};

export const ROLE_LABEL: Record<FileRole, string> = {
  FRENTE: 'Frente',
  VERSO: 'Verso',
  ETIQUETA: 'Etiqueta',
  ASSINATURA: 'Assinatura',
  CERTIFICADO: 'Certificado',
};

/**
 * Papel do arquivo pelo código depois de NÚMERO_CLIENTE_ no nome:
 * 001_MM_F (frente), _V (verso), _ETQ (etiqueta), _ASS (assinatura),
 * _CA (certificado). Número em seguida também vale (001_MM_F2).
 */
export function fileRole(name: string): FileRole | null {
  const base = name.trim().replace(/\.[^.]+$/, '');
  const code = /^\d+_[A-Za-z0-9]+_([A-Za-z]+)(?![A-Za-z])/.exec(base)?.[1];
  return code ? (ROLE_BY_CODE[code.toUpperCase()] ?? null) : null;
}

function normalizeName(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Artista do cadastro que corresponde ao nome da pasta: nome completo igual
 * (sem acento e caixa) ou terminado nele (PALATNIK → Abraham Palatnik).
 */
export function matchArtist(
  name: string,
  artists: { id: string; nome: string }[],
): { id: string; erro?: never } | { erro: string; id?: never } {
  const key = normalizeName(name);
  const exact = artists.filter((artist) => normalizeName(artist.nome) === key);
  const candidates = exact.length
    ? exact
    : artists.filter((artist) =>
        normalizeName(artist.nome).endsWith(` ${key}`),
      );
  if (candidates.length === 1) return { id: candidates[0].id };
  if (candidates.length === 0)
    return {
      erro: `Artista "${name}" não encontrado no cadastro. Cadastre o artista e ele será ligado na próxima sincronização.`,
    };
  return {
    erro: `Mais de um artista combina com "${name}" (${candidates
      .map((artist) => artist.nome)
      .join(', ')}). Escolha o artista na obra.`,
  };
}
