"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLE_LABEL = exports.FOLDER_MIME = void 0;
exports.parseFolderId = parseFolderId;
exports.folderUrl = folderUrl;
exports.fileVersion = fileVersion;
exports.classifyFile = classifyFile;
exports.findWorksFolder = findWorksFolder;
exports.parseWorkFolder = parseWorkFolder;
exports.fileRole = fileRole;
exports.matchArtist = matchArtist;
const client_1 = require("@prisma/client");
const storage_service_1 = require("../storage/storage.service");
exports.FOLDER_MIME = 'application/vnd.google-apps.folder';
const GOOGLE_APPS_PREFIX = 'application/vnd.google-apps.';
const DRIVE_ID = /^[A-Za-z0-9_-]{10,}$/;
function parseFolderId(input) {
    const value = input.trim();
    if (DRIVE_ID.test(value))
        return value;
    let url;
    try {
        url = new URL(value);
    }
    catch {
        return null;
    }
    if (!/(^|\.)google\.com$/.test(url.hostname))
        return null;
    const fromPath = /\/folders\/([A-Za-z0-9_-]+)/.exec(url.pathname)?.[1];
    const id = fromPath ?? url.searchParams.get('id');
    return id && DRIVE_ID.test(id) ? id : null;
}
function folderUrl(id) {
    return `https://drive.google.com/drive/folders/${id}`;
}
function fileVersion(item) {
    return item.md5Checksum || item.modifiedTime || '';
}
function classifyFile(item, maxBytes) {
    if (item.mimeType.startsWith(GOOGLE_APPS_PREFIX))
        return {
            action: 'ignorar',
            motivo: 'Arquivo do Google Docs, Planilhas ou Apresentações não é importado. ' +
                'Baixe como PDF ou Office e coloque o arquivo na pasta.',
        };
    if (!storage_service_1.ACCEPTED_MIME_TYPES.includes(item.mimeType))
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
    if (item.mimeType.startsWith('image/'))
        return { action: 'imagem' };
    return { action: 'anexo', tipo: attachmentType(item.mimeType) };
}
function attachmentType(mime) {
    if (mime === 'application/pdf')
        return client_1.TipoArquivoAnexo.PDF;
    if (mime.startsWith('audio/'))
        return client_1.TipoArquivoAnexo.AUDIO;
    if (mime.startsWith('video/'))
        return client_1.TipoArquivoAnexo.VIDEO;
    if (/spreadsheet|ms-excel|text\/csv/.test(mime))
        return client_1.TipoArquivoAnexo.PLANILHA;
    if (/presentation|ms-powerpoint/.test(mime))
        return client_1.TipoArquivoAnexo.APRESENTACAO;
    if (/word|opendocument\.text|rtf|text\/plain/.test(mime))
        return client_1.TipoArquivoAnexo.DOCUMENTO;
    return client_1.TipoArquivoAnexo.OUTRO;
}
function findWorksFolder(items) {
    return (items.find((item) => item.mimeType === exports.FOLDER_MIME && /^_PASTAS$/i.test(item.name.trim())) ?? null);
}
function parseWorkFolder(name, codigoCliente) {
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
const ROLE_BY_CODE = {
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
exports.ROLE_LABEL = {
    FRENTE: 'Frente',
    VERSO: 'Verso',
    ETIQUETA: 'Etiqueta',
    ASSINATURA: 'Assinatura',
    CERTIFICADO: 'Certificado',
};
function fileRole(name) {
    const base = name.trim().replace(/\.[^.]+$/, '');
    const code = /^\d+_[A-Za-z0-9]+_([A-Za-z]+)(?![A-Za-z])/.exec(base)?.[1];
    return code ? (ROLE_BY_CODE[code.toUpperCase()] ?? null) : null;
}
function normalizeName(value) {
    return value
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}
function matchArtist(name, artists) {
    const key = normalizeName(name);
    const exact = artists.filter((artist) => normalizeName(artist.nome) === key);
    const candidates = exact.length
        ? exact
        : artists.filter((artist) => normalizeName(artist.nome).endsWith(` ${key}`));
    if (candidates.length === 1)
        return { id: candidates[0].id };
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
//# sourceMappingURL=google-drive.rules.js.map