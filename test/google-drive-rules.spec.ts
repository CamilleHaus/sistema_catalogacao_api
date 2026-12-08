import assert from 'node:assert/strict';
import test from 'node:test';
import { TipoArquivoAnexo } from '@prisma/client';
import {
  classifyFile,
  fileVersion,
  fileRole,
  findWorksFolder,
  FOLDER_MIME,
  matchArtist,
  parseFolderId,
  parseWorkFolder,
} from '../src/google-drive/google-drive.rules';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz_-012';
const MB = 1024 * 1024;

void test('acha a subpasta _PASTAS do cliente', () => {
  const pastas = { id: 'p', name: '_PASTAS', mimeType: FOLDER_MIME };
  const contrato = {
    id: 'c',
    name: 'contrato.pdf',
    mimeType: 'application/pdf',
  };
  assert.equal(findWorksFolder([contrato, pastas]), pastas);
  assert.equal(findWorksFolder([{ ...pastas, name: ' _pastas ' }])?.id, 'p');
  // Arquivo com o mesmo nome não conta; sem _PASTAS, as obras ficam na raiz.
  assert.equal(findWorksFolder([{ ...contrato, name: '_PASTAS' }]), null);
  assert.equal(
    findWorksFolder([
      { id: 'o', name: '001_MM_PALATNIK', mimeType: FOLDER_MIME },
    ]),
    null,
  );
});

void test('lê o ID da pasta pelo link ou direto', () => {
  assert.equal(parseFolderId(ID), ID);
  assert.equal(
    parseFolderId(`https://drive.google.com/drive/folders/${ID}?usp=sharing`),
    ID,
  );
  assert.equal(
    parseFolderId(`https://drive.google.com/drive/u/0/folders/${ID}`),
    ID,
  );
  assert.equal(parseFolderId(`https://drive.google.com/open?id=${ID}`), ID);
  assert.equal(parseFolderId(`https://example.com/folders/${ID}`), null);
  assert.equal(parseFolderId('não é link'), null);
});

void test('classifica arquivos do Drive', () => {
  const file = (mimeType: string, size = 1000) => ({
    id: 'x',
    name: 'arquivo',
    mimeType,
    size: String(size),
  });
  assert.deepEqual(classifyFile(file('image/jpeg'), 10 * MB), {
    action: 'imagem',
  });
  assert.deepEqual(classifyFile(file('application/pdf'), 10 * MB), {
    action: 'anexo',
    tipo: TipoArquivoAnexo.PDF,
  });
  assert.deepEqual(
    classifyFile(
      file('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      10 * MB,
    ),
    { action: 'anexo', tipo: TipoArquivoAnexo.PLANILHA },
  );
  assert.equal(
    classifyFile(file('application/vnd.google-apps.document'), 10 * MB).action,
    'ignorar',
  );
  assert.equal(
    classifyFile(file('application/x-photoshop'), 10 * MB).action,
    'ignorar',
  );
  assert.equal(
    classifyFile(file('image/tiff', 11 * MB), 10 * MB).action,
    'ignorar',
  );
});

void test('usa o checksum como versão do arquivo', () => {
  assert.equal(
    fileVersion({ id: 'x', name: 'a', mimeType: 'a', md5Checksum: 'abc' }),
    'abc',
  );
  assert.equal(
    fileVersion({ id: 'x', name: 'a', mimeType: 'a', modifiedTime: 't' }),
    't',
  );
});

void test('lê número, cliente e artista do nome da pasta', () => {
  assert.deepEqual(parseWorkFolder('001_MM_PALATNIK', 'MM'), {
    numero: '001',
    artista: 'PALATNIK',
  });
  assert.deepEqual(parseWorkFolder('007_MM_TARSILA DO AMARAL', 'mm'), {
    numero: '007',
    artista: 'TARSILA DO AMARAL',
  });
  assert.deepEqual(parseWorkFolder('012_MM', 'MM'), {
    numero: '012',
    artista: null,
  });
  assert.match(parseWorkFolder('001_XY_PALATNIK', 'MM').erro ?? '', /XY/);
  assert.ok(parseWorkFolder('DOCUMENTOS', 'MM').erro);
  assert.ok(parseWorkFolder('_CONSERVACAO', 'MM').erro);
});

void test('lê o papel do arquivo pelo sufixo', () => {
  assert.equal(fileRole('001_MM_F.jpg'), 'FRENTE');
  assert.equal(fileRole('001_MM_F2.jpg'), 'FRENTE');
  assert.equal(fileRole('001_MM_V.JPG'), 'VERSO');
  assert.equal(fileRole('001_MM_ETQ.png'), 'ETIQUETA');
  assert.equal(fileRole('001_MM_ASS.jpg'), 'ASSINATURA');
  assert.equal(fileRole('001_MM_CA.pdf'), 'CERTIFICADO');
  assert.equal(fileRole('001_MM_DET1.jpg'), null);
  assert.equal(fileRole('foto qualquer.jpg'), null);
});

void test('acha o artista pelo nome completo ou sobrenome, sem acento', () => {
  const artists = [
    { id: '1', nome: 'Abraham Palatnik' },
    { id: '2', nome: 'Antônio Bandeira' },
    { id: '3', nome: 'Tarsila do Amaral' },
    { id: '4', nome: 'Raymundo Colares' },
    { id: '5', nome: 'Maria Colares' },
  ];
  assert.equal(matchArtist('PALATNIK', artists).id, '1');
  assert.equal(matchArtist('ANTONIO BANDEIRA', artists).id, '2');
  assert.equal(matchArtist('TARSILA DO AMARAL', artists).id, '3');
  assert.equal(matchArtist('RAYMUNDO COLARES', artists).id, '4');
  assert.match(matchArtist('COLARES', artists).erro ?? '', /Mais de um/);
  assert.match(matchArtist('ZERBINI', artists).erro ?? '', /não encontrado/);
});
