import { extname } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  StatusArquivoDrive,
  StatusProjeto,
  TipoArquivoAnexo,
  type ArquivoDrive,
} from '@prisma/client';
import { buildCollectionCode } from '../common/utils/catalog';
import type { AppConfig } from '../config/app.config';
import { PrismaService } from '../database/prisma.service';
import { StorageService } from '../storage/storage.service';
import { WorksService } from '../works/works.service';
import { DriveGateway } from './google-drive.gateway';
import {
  FOLDER_MIME,
  classifyFile,
  fileVersion,
  findWorksFolder,
  folderUrl,
  fileRole,
  matchArtist,
  parseFolderId,
  parseWorkFolder,
  ROLE_LABEL,
  type DriveItem,
  type FileRole,
} from './google-drive.rules';

/** Local usado nas assinaturas importadas; alguém ajusta depois na obra. */
const LOCAL_ASSINATURA_PADRAO = 'A definir';

/**
 * Sincronização sem sinal de vida há mais tempo que isso é dada como parada
 * (a API reiniciou no meio, por exemplo) e outra pode começar.
 */
const STALE_LOCK_MS = 5 * 60 * 1000;
/** Intervalo mínimo entre duas gravações do andamento no banco. */
const PROGRESS_WRITE_MS = 2000;
/** Pastas dentro da pasta da obra são lidas até esta profundidade. */
const MAX_DEPTH = 10;

export interface SyncSummary {
  obrasCriadas: number;
  arquivosNovos: number;
  arquivosAtualizados: number;
  ignorados: number;
  erros: number;
  erro: string | null;
}

/** Andamento da sincronização em curso, mostrado na tela do Drive. */
export type SyncProgress = {
  obrasTotal: number;
  obrasFeitas: number;
  obraAtual: string | null;
  arquivosTotal: number;
  arquivosFeitos: number;
};

type SyncLock = { sincronizandoDesde: Date | null; pulsoEm: Date | null };

interface SyncContext {
  integracaoId: string;
  projetoId: string;
  empresaId: string;
  codigoCliente: string;
  summary: SyncSummary;
  progress: SyncProgress;
  progressWrittenAt: number;
  /** IDs do Drive vistos nesta rodada, para limpar pendências que sumiram. */
  seen: Set<string>;
  /** Falso se alguma pasta não pôde ser lida: aí nada é limpo. */
  complete: boolean;
  /** Artistas da empresa, lidos uma vez por sincronização. */
  artists?: { id: string; nome: string }[];
}

type SavedMedia = {
  imagemId: string | null;
  anexoId: string | null;
  certificadoId: string | null;
  assinaturaId: string | null;
  /** Arquivo antigo no storage, apagado depois que o banco confirmar. */
  oldUrl: string | null;
};

const NO_MEDIA: SavedMedia = {
  imagemId: null,
  anexoId: null,
  certificadoId: null,
  assinaturaId: null,
  oldUrl: null,
};

@Injectable()
export class GoogleDriveService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(GoogleDriveService.name);
  private readonly maxBytes: number;
  private readonly intervalMinutes: number;
  private readonly environment: AppConfig['app']['environment'];
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly works: WorksService,
    private readonly drive: DriveGateway,
    config: ConfigService<AppConfig, true>,
  ) {
    this.maxBytes = config.get('storage.maxFileSizeBytes', { infer: true });
    this.intervalMinutes = config.get('googleDrive.syncIntervalMinutes', {
      infer: true,
    });
    this.environment = config.get('app.environment', { infer: true });
  }

  onApplicationBootstrap() {
    if (!this.drive.accountEmail || this.environment === 'test') return;
    const run = () => void this.syncAll();
    // Uma rodada logo após subir, depois no intervalo configurado.
    this.timers = [
      setTimeout(run, 15_000),
      setInterval(run, this.intervalMinutes * 60_000),
    ];
    for (const timer of this.timers) timer.unref();
    this.logger.log(
      `Sincronização com o Google Drive a cada ${this.intervalMinutes} min.`,
    );
  }

  onModuleDestroy() {
    for (const timer of this.timers) clearTimeout(timer);
  }

  async status(projetoId: string) {
    const integracao = await this.prisma.integracaoDrive.findUnique({
      where: { projetoId },
    });
    return {
      disponivel: this.drive.accountEmail !== null,
      contaServico: this.drive.accountEmail,
      intervaloMinutos: this.intervalMinutes,
      integracao: integracao && {
        pastaId: integracao.pastaId,
        pastaNome: integracao.pastaNome,
        pastaUrl: folderUrl(integracao.pastaId),
        sincronizando: this.isRunning(integracao),
        progresso: this.isRunning(integracao)
          ? ((integracao.progresso as SyncProgress | null) ?? null)
          : null,
        ultimaSincronizacaoEm: integracao.ultimaSincronizacaoEm,
        ultimoErro: integracao.ultimoErro,
        resumo: await this.counts(integracao.id),
      },
    };
  }

  /** Arquivos e pastas que não entraram no sistema, com o motivo. */
  async problems(projetoId: string) {
    const integracao = await this.prisma.integracaoDrive.findUnique({
      where: { projetoId },
      select: { id: true },
    });
    if (!integracao) return [];
    const [pastas, arquivos] = await Promise.all([
      this.prisma.pastaDrive.findMany({
        where: { integracaoId: integracao.id, mensagem: { not: null } },
        orderBy: { nome: 'asc' },
      }),
      this.prisma.arquivoDrive.findMany({
        where: {
          integracaoId: integracao.id,
          status: { not: StatusArquivoDrive.IMPORTADO },
        },
        orderBy: { caminho: 'asc' },
        take: 500,
      }),
    ]);
    return [
      ...pastas.map((pasta) => ({
        id: pasta.id,
        tipo: 'pasta' as const,
        caminho: pasta.nome,
        // Pasta com obra só tem aviso (ex.: artista não encontrado).
        status: pasta.obraId ? ('AVISO' as const) : StatusArquivoDrive.ERRO,
        mensagem: pasta.mensagem,
        atualizadoEm: pasta.atualizadoEm,
      })),
      ...arquivos.map((arquivo) => ({
        id: arquivo.id,
        tipo: 'arquivo' as const,
        caminho: arquivo.caminho,
        status: arquivo.status,
        mensagem: arquivo.mensagem,
        atualizadoEm: arquivo.atualizadoEm,
      })),
    ];
  }

  async link(projetoId: string, pasta: string) {
    const email = this.requireConfigured();
    const pastaId = parseFolderId(pasta);
    if (!pastaId)
      throw new BadRequestException(
        'Cole o link de uma pasta do Google Drive.',
      );
    let folder: DriveItem | null;
    try {
      folder = await this.drive.getFolder(pastaId);
    } catch (caught: unknown) {
      this.logger.error(`Falha ao abrir a pasta ${pastaId} no Drive.`, caught);
      throw new ServiceUnavailableException(
        'Não foi possível falar com o Google Drive agora.',
      );
    }
    if (!folder)
      throw new BadRequestException(
        `Não consegui abrir essa pasta. Compartilhe a pasta com ${email} ` +
          '(como leitor) e tente de novo.',
      );

    const current = await this.prisma.integracaoDrive.findUnique({
      where: { projetoId },
    });
    if (current && current.pastaId !== pastaId) {
      this.assertIdle(current);
      // Outra pasta: começa do zero. Obras e arquivos já importados ficam.
      await this.prisma.integracaoDrive.delete({ where: { id: current.id } });
    }
    const integracao = await this.prisma.integracaoDrive.upsert({
      where: { projetoId },
      create: { projetoId, pastaId, pastaNome: folder.name },
      update: { pastaNome: folder.name, ativa: true, ultimoErro: null },
    });
    await this.start(integracao.id);
    return this.status(projetoId);
  }

  async unlink(projetoId: string) {
    const integracao = await this.prisma.integracaoDrive.findUnique({
      where: { projetoId },
    });
    if (!integracao)
      throw new NotFoundException('Este projeto não está ligado ao Drive.');
    this.assertIdle(integracao);
    await this.prisma.integracaoDrive.delete({ where: { id: integracao.id } });
    return { removida: true };
  }

  async startSync(projetoId: string) {
    this.requireConfigured();
    const integracao = await this.prisma.integracaoDrive.findUnique({
      where: { projetoId },
      select: { id: true },
    });
    if (!integracao)
      throw new NotFoundException('Este projeto não está ligado ao Drive.');
    return { iniciada: await this.start(integracao.id) };
  }

  /** Roda a sincronização de uma integração e espera terminar. */
  async syncIntegration(integracaoId: string) {
    if (!(await this.claim(integracaoId))) return null;
    return this.run(integracaoId);
  }

  private async syncAll() {
    try {
      const integracoes = await this.prisma.integracaoDrive.findMany({
        where: { ativa: true, projeto: { status: StatusProjeto.ATIVO } },
        select: { id: true },
      });
      for (const { id } of integracoes) await this.syncIntegration(id);
    } catch (caught: unknown) {
      this.logger.error('Falha na sincronização agendada do Drive.', caught);
    }
  }

  /** Marca a integração como em andamento e roda em segundo plano. */
  private async start(integracaoId: string) {
    if (!(await this.claim(integracaoId))) return false;
    void this.run(integracaoId).catch((caught: unknown) =>
      this.logger.error('Falha na sincronização do Drive.', caught),
    );
    return true;
  }

  private async claim(integracaoId: string) {
    const cutoff = new Date(Date.now() - STALE_LOCK_MS);
    const now = new Date();
    const { count } = await this.prisma.integracaoDrive.updateMany({
      where: {
        id: integracaoId,
        ativa: true,
        OR: [
          { sincronizandoDesde: null },
          // Parada: começou e não dá sinal de vida há STALE_LOCK_MS.
          {
            sincronizandoDesde: { lt: cutoff },
            OR: [{ pulsoEm: null }, { pulsoEm: { lt: cutoff } }],
          },
        ],
      },
      data: { sincronizandoDesde: now, pulsoEm: now, progresso: Prisma.DbNull },
    });
    return count > 0;
  }

  private async run(integracaoId: string): Promise<SyncSummary> {
    const summary: SyncSummary = {
      obrasCriadas: 0,
      arquivosNovos: 0,
      arquivosAtualizados: 0,
      ignorados: 0,
      erros: 0,
      erro: null,
    };
    try {
      const integracao = await this.prisma.integracaoDrive.findUniqueOrThrow({
        where: { id: integracaoId },
        include: {
          projeto: { select: { empresaId: true, cliente: true } },
        },
      });
      const root = await this.drive.getFolder(integracao.pastaId);
      if (!root)
        throw new Error(
          'Não foi possível abrir a pasta principal. Confira se ela continua ' +
            `compartilhada com ${this.drive.accountEmail}.`,
        );
      if (root.name !== integracao.pastaNome)
        await this.prisma.integracaoDrive.update({
          where: { id: integracaoId },
          data: { pastaNome: root.name },
        });

      const context: SyncContext = {
        integracaoId,
        projetoId: integracao.projetoId,
        empresaId: integracao.projeto.empresaId,
        codigoCliente: integracao.projeto.cliente.codigo,
        summary,
        progress: {
          obrasTotal: 0,
          obrasFeitas: 0,
          obraAtual: null,
          arquivosTotal: 0,
          arquivosFeitos: 0,
        },
        progressWrittenAt: 0,
        seen: new Set(),
        complete: true,
      };
      // Pasta do cliente com _PASTAS: as obras ficam ali, e o resto da pasta
      // do cliente (contratos, planilhas…) não é do sistema.
      const rootItems = await this.drive.listChildren(root.id);
      const worksFolder = findWorksFolder(rootItems);
      const items = this.sorted(
        worksFolder ? await this.drive.listChildren(worksFolder.id) : rootItems,
      );
      const basePath = worksFolder
        ? `${root.name}/${worksFolder.name}`
        : root.name;
      context.progress.obrasTotal = items.filter(
        (item) => item.mimeType === FOLDER_MIME,
      ).length;
      await this.reportProgress(context, true);
      for (const item of items) {
        if (item.mimeType === FOLDER_MIME) {
          await this.syncFolder(context, item);
          context.progress.obrasFeitas++;
          await this.reportProgress(context, true);
        } else
          await this.ignoreFile(
            context,
            item,
            `${basePath}/${item.name}`,
            null,
            'Arquivo solto na pasta principal. Coloque-o dentro da pasta da obra.',
          );
      }
      if (context.complete) await this.forgetVanished(context);
    } catch (caught: unknown) {
      summary.erro = this.message(caught);
      this.logger.warn(
        `Sincronização ${integracaoId} interrompida: ${summary.erro}`,
      );
    } finally {
      await this.prisma.integracaoDrive.updateMany({
        where: { id: integracaoId },
        data: {
          sincronizandoDesde: null,
          pulsoEm: null,
          progresso: Prisma.DbNull,
          ultimaSincronizacaoEm: new Date(),
          ultimoErro: summary.erro,
        },
      });
    }
    return summary;
  }

  /** Grava o andamento e o sinal de vida; sem `force`, no máximo a cada 2 s. */
  private async reportProgress(context: SyncContext, force = false) {
    const now = Date.now();
    if (!force && now - context.progressWrittenAt < PROGRESS_WRITE_MS) return;
    context.progressWrittenAt = now;
    await this.prisma.integracaoDrive.update({
      where: { id: context.integracaoId },
      data: { pulsoEm: new Date(now), progresso: { ...context.progress } },
    });
  }

  /**
   * Apaga as pendências (ignorados, erros, pastas sem obra) de itens que não
   * estão mais no Drive. O que foi importado nunca é tocado.
   */
  private async forgetVanished(context: SyncContext) {
    const { integracaoId, seen } = context;
    const [files, folders] = await Promise.all([
      this.prisma.arquivoDrive.findMany({
        where: { integracaoId, status: { not: StatusArquivoDrive.IMPORTADO } },
        select: { id: true, driveId: true },
      }),
      this.prisma.pastaDrive.findMany({
        where: { integracaoId, obraId: null },
        select: { id: true, driveId: true },
      }),
    ]);
    const gone = (rows: { id: string; driveId: string }[]) =>
      rows.filter((row) => !seen.has(row.driveId)).map((row) => row.id);
    await this.prisma.arquivoDrive.deleteMany({
      where: { id: { in: gone(files) } },
    });
    await this.prisma.pastaDrive.deleteMany({
      where: { id: { in: gone(folders) } },
    });
  }

  private async syncFolder(context: SyncContext, folder: DriveItem) {
    context.seen.add(folder.id);
    context.progress.obraAtual = folder.name;
    context.progress.arquivosTotal = 0;
    context.progress.arquivosFeitos = 0;
    await this.reportProgress(context, true);
    const key = {
      integracaoId_driveId: {
        integracaoId: context.integracaoId,
        driveId: folder.id,
      },
    };
    const known = await this.prisma.pastaDrive.findUnique({ where: key });
    let obraId = known?.obraId ?? null;
    let mensagem: string | null = null;
    const parsed = parseWorkFolder(folder.name, context.codigoCliente);
    try {
      if (!obraId) {
        if (parsed.erro !== undefined) mensagem = parsed.erro;
        else obraId = await this.findOrCreateWork(context, parsed.numero);
      }
      if (obraId && parsed.artista)
        mensagem = await this.linkArtist(context, obraId, parsed.artista);
    } catch (caught: unknown) {
      mensagem = obraId
        ? `Não foi possível ligar o artista: ${this.message(caught)}`
        : `Não foi possível criar a obra: ${this.message(caught)}`;
    }
    await this.prisma.pastaDrive.upsert({
      where: key,
      create: {
        integracaoId: context.integracaoId,
        driveId: folder.id,
        nome: folder.name,
        obraId,
        mensagem,
      },
      update: { nome: folder.name, obraId, mensagem },
    });
    if (!obraId) {
      context.summary.erros++;
      return;
    }

    let files: { item: DriveItem; caminho: string }[];
    try {
      files = await this.listFilesDeep(folder, folder.name, 0);
    } catch (caught: unknown) {
      await this.prisma.pastaDrive.update({
        where: key,
        data: { mensagem: `Falha ao ler a pasta: ${this.message(caught)}` },
      });
      context.summary.erros++;
      context.complete = false;
      return;
    }
    context.progress.arquivosTotal = files.length;
    await this.reportProgress(context, true);
    for (const { item, caminho } of files) {
      await this.syncFile(context, obraId, item, caminho);
      context.progress.arquivosFeitos++;
      await this.reportProgress(context);
    }
  }

  private async findOrCreateWork(context: SyncContext, numeroManual: string) {
    const find = () =>
      this.prisma.obra.findFirst({
        where: {
          projetoId: context.projetoId,
          codigoAcervo: buildCollectionCode(
            numeroManual,
            context.codigoCliente,
          ),
        },
        select: { id: true },
      });
    const existing = await find();
    if (existing) return existing.id;
    try {
      const created = await this.works.create(context.projetoId, {
        numeroManual,
      });
      context.summary.obrasCriadas++;
      return created.id;
    } catch (caught: unknown) {
      // Criada por outra pessoa no meio do caminho: usa a que já existe.
      if (!(caught instanceof ConflictException)) throw caught;
      const raced = await find();
      if (!raced) throw caught;
      return raced.id;
    }
  }

  /**
   * Liga o artista do nome da pasta à obra que ainda não tem artista. Devolve
   * o aviso quando não dá; obra com artista escolhido à mão não é tocada.
   */
  private async linkArtist(
    context: SyncContext,
    obraId: string,
    nome: string,
  ): Promise<string | null> {
    const hasArtist = await this.prisma.obraArtista.count({
      where: { obraId },
    });
    if (hasArtist) return null;
    context.artists ??= await this.prisma.artista.findMany({
      where: { empresaId: context.empresaId },
      select: { id: true, nome: true },
    });
    const match = matchArtist(nome, context.artists);
    if (match.erro !== undefined) return match.erro;
    await this.prisma.obraArtista.create({
      data: { obraId, artistaId: match.id },
    });
    return null;
  }

  private async listFilesDeep(
    folder: DriveItem,
    caminho: string,
    depth: number,
  ): Promise<{ item: DriveItem; caminho: string }[]> {
    const result: { item: DriveItem; caminho: string }[] = [];
    for (const item of this.sorted(await this.drive.listChildren(folder.id))) {
      const path = `${caminho}/${item.name}`;
      if (item.mimeType !== FOLDER_MIME) result.push({ item, caminho: path });
      else if (depth < MAX_DEPTH)
        result.push(...(await this.listFilesDeep(item, path, depth + 1)));
    }
    return result;
  }

  private async syncFile(
    context: SyncContext,
    obraId: string,
    item: DriveItem,
    caminho: string,
  ) {
    context.seen.add(item.id);
    const versao = fileVersion(item);
    const existing = await this.prisma.arquivoDrive.findUnique({
      where: {
        integracaoId_driveId: {
          integracaoId: context.integracaoId,
          driveId: item.id,
        },
      },
    });
    if (
      existing &&
      existing.versao === versao &&
      existing.obraId === obraId &&
      // Ignorados e com erro são avaliados de novo: uma regra pode ter mudado
      // (ex.: limite de tamanho maior). Sem mudança, ignoreFile não recria nada.
      existing.status === StatusArquivoDrive.IMPORTADO
    ) {
      // Sem mudança no conteúdo. Se a imagem foi apagada no sistema, continua
      // apagada: só volta se o arquivo mudar no Drive.
      if (existing.nome !== item.name || existing.caminho !== caminho)
        await this.prisma.arquivoDrive.update({
          where: { id: existing.id },
          data: { nome: item.name, caminho },
        });
      return;
    }

    const decision = classifyFile(item, this.maxBytes);
    if (decision.action === 'ignorar')
      return this.ignoreFile(context, item, caminho, obraId, decision.motivo);
    const papel = fileRole(item.name);

    try {
      const buffer = await this.drive.download(item.id);
      if (buffer.length > this.maxBytes)
        return this.ignoreFile(
          context,
          item,
          caminho,
          obraId,
          `Arquivo maior que o limite de ${Math.round(this.maxBytes / 1024 / 1024)} MB.`,
        );
      const uploaded = await this.storage.uploadBuffer(
        { buffer, mimetype: item.mimeType, originalname: item.name },
        `projetos/${context.projetoId}`,
      );
      let saved: SavedMedia;
      try {
        saved = await this.prisma.$transaction(async (tx) => {
          const url = uploaded.url;
          let media: SavedMedia;
          if (papel === 'CERTIFICADO')
            media = await this.saveCertificate(
              tx,
              obraId,
              existing,
              url,
              caminho,
            );
          else if (papel === 'ASSINATURA' && decision.action === 'imagem')
            media = await this.saveSignature(
              tx,
              context,
              obraId,
              existing,
              url,
            );
          else if (decision.action === 'imagem')
            media = await this.saveImage(
              tx,
              obraId,
              existing,
              url,
              caminho,
              papel,
            );
          else
            media = await this.saveAttachment(
              tx,
              obraId,
              existing,
              url,
              decision.tipo,
              caminho,
            );
          await this.record(tx, context, item, caminho, obraId, {
            status: StatusArquivoDrive.IMPORTADO,
            mensagem: null,
            papel,
            imagemId: media.imagemId,
            anexoId: media.anexoId,
            certificadoId: media.certificadoId,
            assinaturaId: media.assinaturaId,
          });
          return media;
        });
      } catch (caught: unknown) {
        await this.storage.removeByUrl(uploaded.url);
        throw caught;
      }
      if (saved.oldUrl) {
        await this.storage.removeByUrl(saved.oldUrl);
        context.summary.arquivosAtualizados++;
      } else context.summary.arquivosNovos++;
    } catch (caught: unknown) {
      this.logger.warn(`Falha ao importar ${caminho} do Drive.`, caught);
      await this.record(this.prisma, context, item, caminho, obraId, {
        status: StatusArquivoDrive.ERRO,
        mensagem: `Falha ao importar: ${this.message(caught)}`,
      });
      context.summary.erros++;
    }
  }

  private async saveImage(
    tx: Prisma.TransactionClient,
    obraId: string,
    existing: ArquivoDrive | null,
    url: string,
    caminho: string,
    papel: FileRole | null,
  ): Promise<SavedMedia> {
    const current =
      existing?.imagemId && existing.obraId === obraId
        ? await tx.imagemObra.findFirst({
            where: { id: existing.imagemId, obraId },
          })
        : null;
    if (current) {
      await tx.imagemObra.update({
        where: { id: current.id },
        data: { imagemUrl: url },
      });
      await tx.obra.updateMany({
        where: { id: obraId, imagemPrincipalId: current.id },
        data: { fotoPrincipalUrl: url },
      });
      return { ...NO_MEDIA, imagemId: current.id, oldUrl: current.imagemUrl };
    }
    const label = papel ? `${ROLE_LABEL[papel]}. ` : '';
    const image = await tx.imagemObra.create({
      data: {
        obraId,
        imagemUrl: url,
        observacoes: `${label}Importada do Google Drive: ${caminho}`,
      },
    });
    if (await this.shouldBecomeMain(tx, obraId, papel))
      await tx.obra.update({
        where: { id: obraId },
        data: { imagemPrincipalId: image.id, fotoPrincipalUrl: url },
      });
    return { ...NO_MEDIA, imagemId: image.id };
  }

  /**
   * A frente (_F) é a foto principal. Sem frente, a primeira imagem ocupa o
   * lugar até a frente chegar. Imagem de fora do Drive escolhida como
   * principal não é trocada.
   */
  private async shouldBecomeMain(
    tx: Prisma.TransactionClient,
    obraId: string,
    papel: FileRole | null,
  ) {
    const { imagemPrincipalId } = await tx.obra.findUniqueOrThrow({
      where: { id: obraId },
      select: { imagemPrincipalId: true },
    });
    if (!imagemPrincipalId) return true;
    if (papel !== 'FRENTE') return false;
    const source = await tx.arquivoDrive.findUnique({
      where: { imagemId: imagemPrincipalId },
      select: { papel: true },
    });
    return source !== null && source.papel !== 'FRENTE';
  }

  private async saveCertificate(
    tx: Prisma.TransactionClient,
    obraId: string,
    existing: ArquivoDrive | null,
    url: string,
    caminho: string,
  ): Promise<SavedMedia> {
    const current =
      existing?.certificadoId && existing.obraId === obraId
        ? await tx.certificado.findUnique({
            where: { id: existing.certificadoId },
          })
        : null;
    if (current) {
      await tx.certificado.update({
        where: { id: current.id },
        data: { imagemUrl: url },
      });
      return {
        ...NO_MEDIA,
        certificadoId: current.id,
        oldUrl: current.imagemUrl,
      };
    }
    const catalogacao = await this.catalogFor(tx, obraId);
    const certificado = await tx.certificado.create({
      data: {
        catalogacaoId: catalogacao.id,
        imagemUrl: url,
        observacoes: `Importado do Google Drive: ${caminho}`,
      },
    });
    return { ...NO_MEDIA, certificadoId: certificado.id };
  }

  private async saveSignature(
    tx: Prisma.TransactionClient,
    context: SyncContext,
    obraId: string,
    existing: ArquivoDrive | null,
    url: string,
  ): Promise<SavedMedia> {
    const current =
      existing?.assinaturaId && existing.obraId === obraId
        ? await tx.assinatura.findUnique({
            where: { id: existing.assinaturaId },
          })
        : null;
    if (current) {
      await tx.assinatura.update({
        where: { id: current.id },
        data: { imagemUrl: url },
      });
      return {
        ...NO_MEDIA,
        assinaturaId: current.id,
        oldUrl: current.imagemUrl,
      };
    }
    const catalogacao = await this.catalogFor(tx, obraId);
    const local = await tx.localAssinatura.upsert({
      where: {
        empresaId_nome: {
          empresaId: context.empresaId,
          nome: LOCAL_ASSINATURA_PADRAO,
        },
      },
      create: { empresaId: context.empresaId, nome: LOCAL_ASSINATURA_PADRAO },
      update: {},
    });
    const assinatura = await tx.assinatura.create({
      data: {
        catalogacaoId: catalogacao.id,
        localAssinaturaId: local.id,
        imagemUrl: url,
      },
    });
    return { ...NO_MEDIA, assinaturaId: assinatura.id };
  }

  /** Certificado e assinatura ficam na catalogação; cria uma vazia se faltar. */
  private catalogFor(tx: Prisma.TransactionClient, obraId: string) {
    return tx.catalogacao.upsert({
      where: { obraId },
      create: { obraId },
      update: {},
      select: { id: true },
    });
  }

  private async saveAttachment(
    tx: Prisma.TransactionClient,
    obraId: string,
    existing: ArquivoDrive | null,
    url: string,
    tipo: TipoArquivoAnexo,
    caminho: string,
  ): Promise<SavedMedia> {
    const extensao = extname(new URL(url).pathname).slice(1) || null;
    const current =
      existing?.anexoId && existing.obraId === obraId
        ? await tx.anexoObra.findFirst({
            where: { id: existing.anexoId, obraId },
          })
        : null;
    if (current) {
      await tx.anexoObra.update({
        where: { id: current.id },
        data: { arquivoUrl: url, tipo, extensao },
      });
      return { ...NO_MEDIA, anexoId: current.id, oldUrl: current.arquivoUrl };
    }
    const anexo = await tx.anexoObra.create({
      data: {
        obraId,
        arquivoUrl: url,
        tipo,
        extensao,
        observacoes: `Importado do Google Drive: ${caminho}`,
      },
    });
    return { ...NO_MEDIA, anexoId: anexo.id };
  }

  private async ignoreFile(
    context: SyncContext,
    item: DriveItem,
    caminho: string,
    obraId: string | null,
    motivo: string,
  ) {
    context.seen.add(item.id);
    const existing = await this.prisma.arquivoDrive.findUnique({
      where: {
        integracaoId_driveId: {
          integracaoId: context.integracaoId,
          driveId: item.id,
        },
      },
      select: { status: true, versao: true, mensagem: true },
    });
    const unchanged =
      existing?.status === StatusArquivoDrive.IGNORADO &&
      existing.versao === fileVersion(item) &&
      existing.mensagem === motivo;
    await this.record(this.prisma, context, item, caminho, obraId, {
      status: StatusArquivoDrive.IGNORADO,
      mensagem: motivo,
    });
    if (!unchanged) context.summary.ignorados++;
  }

  private record(
    db: Prisma.TransactionClient,
    context: SyncContext,
    item: DriveItem,
    caminho: string,
    obraId: string | null,
    data: {
      status: StatusArquivoDrive;
      mensagem: string | null;
      papel?: FileRole | null;
      imagemId?: string | null;
      anexoId?: string | null;
      certificadoId?: string | null;
      assinaturaId?: string | null;
    },
  ) {
    const fields = {
      nome: item.name,
      caminho,
      mimeType: item.mimeType,
      versao: fileVersion(item),
      obraId,
      ...data,
    };
    return db.arquivoDrive.upsert({
      where: {
        integracaoId_driveId: {
          integracaoId: context.integracaoId,
          driveId: item.id,
        },
      },
      create: {
        integracaoId: context.integracaoId,
        driveId: item.id,
        ...fields,
      },
      update: fields,
    });
  }

  private async counts(integracaoId: string) {
    const [obras, pastasComErro, arquivos] = await Promise.all([
      this.prisma.pastaDrive.count({
        where: { integracaoId, obraId: { not: null } },
      }),
      this.prisma.pastaDrive.count({
        where: { integracaoId, obraId: null, mensagem: { not: null } },
      }),
      this.prisma.arquivoDrive.groupBy({
        by: ['status'],
        where: { integracaoId },
        _count: { _all: true },
      }),
    ]);
    const byStatus = (status: StatusArquivoDrive) =>
      arquivos.find((row) => row.status === status)?._count._all ?? 0;
    return {
      obras,
      arquivosImportados: byStatus(StatusArquivoDrive.IMPORTADO),
      ignorados: byStatus(StatusArquivoDrive.IGNORADO),
      erros: byStatus(StatusArquivoDrive.ERRO) + pastasComErro,
    };
  }

  private requireConfigured() {
    const email = this.drive.accountEmail;
    if (!email)
      throw new ServiceUnavailableException(
        'A integração com o Google Drive não está configurada no servidor.',
      );
    return email;
  }

  private assertIdle(lock: SyncLock) {
    if (this.isRunning(lock))
      throw new ConflictException(
        'Há uma sincronização em andamento. Tente de novo quando ela terminar.',
      );
  }

  /** Em andamento: começou e deu sinal de vida há menos de STALE_LOCK_MS. */
  private isRunning({ sincronizandoDesde, pulsoEm }: SyncLock) {
    if (!sincronizandoDesde) return false;
    const last = Math.max(
      sincronizandoDesde.getTime(),
      pulsoEm?.getTime() ?? 0,
    );
    return Date.now() - last < STALE_LOCK_MS;
  }

  private sorted(items: DriveItem[]) {
    return [...items].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR', { numeric: true }),
    );
  }

  private message(caught: unknown) {
    return caught instanceof Error ? caught.message : String(caught);
  }
}
