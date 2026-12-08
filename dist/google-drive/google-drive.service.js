"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var GoogleDriveService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoogleDriveService = void 0;
const node_path_1 = require("node:path");
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const client_1 = require("@prisma/client");
const catalog_1 = require("../common/utils/catalog");
const prisma_service_1 = require("../database/prisma.service");
const storage_service_1 = require("../storage/storage.service");
const works_service_1 = require("../works/works.service");
const google_drive_gateway_1 = require("./google-drive.gateway");
const google_drive_rules_1 = require("./google-drive.rules");
const LOCAL_ASSINATURA_PADRAO = 'A definir';
const STALE_LOCK_MS = 5 * 60 * 1000;
const PROGRESS_WRITE_MS = 2000;
const MAX_DEPTH = 10;
const NO_MEDIA = {
    imagemId: null,
    anexoId: null,
    certificadoId: null,
    assinaturaId: null,
    oldUrl: null,
};
let GoogleDriveService = GoogleDriveService_1 = class GoogleDriveService {
    prisma;
    storage;
    works;
    drive;
    logger = new common_1.Logger(GoogleDriveService_1.name);
    maxBytes;
    intervalMinutes;
    environment;
    timers = [];
    constructor(prisma, storage, works, drive, config) {
        this.prisma = prisma;
        this.storage = storage;
        this.works = works;
        this.drive = drive;
        this.maxBytes = config.get('storage.maxFileSizeBytes', { infer: true });
        this.intervalMinutes = config.get('googleDrive.syncIntervalMinutes', {
            infer: true,
        });
        this.environment = config.get('app.environment', { infer: true });
    }
    onApplicationBootstrap() {
        if (!this.drive.accountEmail || this.environment === 'test')
            return;
        const run = () => void this.syncAll();
        this.timers = [
            setTimeout(run, 15_000),
            setInterval(run, this.intervalMinutes * 60_000),
        ];
        for (const timer of this.timers)
            timer.unref();
        this.logger.log(`Sincronização com o Google Drive a cada ${this.intervalMinutes} min.`);
    }
    onModuleDestroy() {
        for (const timer of this.timers)
            clearTimeout(timer);
    }
    async status(projetoId) {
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
                pastaUrl: (0, google_drive_rules_1.folderUrl)(integracao.pastaId),
                sincronizando: this.isRunning(integracao),
                progresso: this.isRunning(integracao)
                    ? (integracao.progresso ?? null)
                    : null,
                ultimaSincronizacaoEm: integracao.ultimaSincronizacaoEm,
                ultimoErro: integracao.ultimoErro,
                resumo: await this.counts(integracao.id),
            },
        };
    }
    async problems(projetoId) {
        const integracao = await this.prisma.integracaoDrive.findUnique({
            where: { projetoId },
            select: { id: true },
        });
        if (!integracao)
            return [];
        const [pastas, arquivos] = await Promise.all([
            this.prisma.pastaDrive.findMany({
                where: { integracaoId: integracao.id, mensagem: { not: null } },
                orderBy: { nome: 'asc' },
            }),
            this.prisma.arquivoDrive.findMany({
                where: {
                    integracaoId: integracao.id,
                    status: { not: client_1.StatusArquivoDrive.IMPORTADO },
                },
                orderBy: { caminho: 'asc' },
                take: 500,
            }),
        ]);
        return [
            ...pastas.map((pasta) => ({
                id: pasta.id,
                tipo: 'pasta',
                caminho: pasta.nome,
                status: pasta.obraId ? 'AVISO' : client_1.StatusArquivoDrive.ERRO,
                mensagem: pasta.mensagem,
                atualizadoEm: pasta.atualizadoEm,
            })),
            ...arquivos.map((arquivo) => ({
                id: arquivo.id,
                tipo: 'arquivo',
                caminho: arquivo.caminho,
                status: arquivo.status,
                mensagem: arquivo.mensagem,
                atualizadoEm: arquivo.atualizadoEm,
            })),
        ];
    }
    async link(projetoId, pasta) {
        const email = this.requireConfigured();
        const pastaId = (0, google_drive_rules_1.parseFolderId)(pasta);
        if (!pastaId)
            throw new common_1.BadRequestException('Cole o link de uma pasta do Google Drive.');
        let folder;
        try {
            folder = await this.drive.getFolder(pastaId);
        }
        catch (caught) {
            this.logger.error(`Falha ao abrir a pasta ${pastaId} no Drive.`, caught);
            throw new common_1.ServiceUnavailableException('Não foi possível falar com o Google Drive agora.');
        }
        if (!folder)
            throw new common_1.BadRequestException(`Não consegui abrir essa pasta. Compartilhe a pasta com ${email} ` +
                '(como leitor) e tente de novo.');
        const current = await this.prisma.integracaoDrive.findUnique({
            where: { projetoId },
        });
        if (current && current.pastaId !== pastaId) {
            this.assertIdle(current);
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
    async unlink(projetoId) {
        const integracao = await this.prisma.integracaoDrive.findUnique({
            where: { projetoId },
        });
        if (!integracao)
            throw new common_1.NotFoundException('Este projeto não está ligado ao Drive.');
        this.assertIdle(integracao);
        await this.prisma.integracaoDrive.delete({ where: { id: integracao.id } });
        return { removida: true };
    }
    async startSync(projetoId) {
        this.requireConfigured();
        const integracao = await this.prisma.integracaoDrive.findUnique({
            where: { projetoId },
            select: { id: true },
        });
        if (!integracao)
            throw new common_1.NotFoundException('Este projeto não está ligado ao Drive.');
        return { iniciada: await this.start(integracao.id) };
    }
    async syncIntegration(integracaoId) {
        if (!(await this.claim(integracaoId)))
            return null;
        return this.run(integracaoId);
    }
    async syncAll() {
        try {
            const integracoes = await this.prisma.integracaoDrive.findMany({
                where: { ativa: true, projeto: { status: client_1.StatusProjeto.ATIVO } },
                select: { id: true },
            });
            for (const { id } of integracoes)
                await this.syncIntegration(id);
        }
        catch (caught) {
            this.logger.error('Falha na sincronização agendada do Drive.', caught);
        }
    }
    async start(integracaoId) {
        if (!(await this.claim(integracaoId)))
            return false;
        void this.run(integracaoId).catch((caught) => this.logger.error('Falha na sincronização do Drive.', caught));
        return true;
    }
    async claim(integracaoId) {
        const cutoff = new Date(Date.now() - STALE_LOCK_MS);
        const now = new Date();
        const { count } = await this.prisma.integracaoDrive.updateMany({
            where: {
                id: integracaoId,
                ativa: true,
                OR: [
                    { sincronizandoDesde: null },
                    {
                        sincronizandoDesde: { lt: cutoff },
                        OR: [{ pulsoEm: null }, { pulsoEm: { lt: cutoff } }],
                    },
                ],
            },
            data: { sincronizandoDesde: now, pulsoEm: now, progresso: client_1.Prisma.DbNull },
        });
        return count > 0;
    }
    async run(integracaoId) {
        const summary = {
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
                throw new Error('Não foi possível abrir a pasta principal. Confira se ela continua ' +
                    `compartilhada com ${this.drive.accountEmail}.`);
            if (root.name !== integracao.pastaNome)
                await this.prisma.integracaoDrive.update({
                    where: { id: integracaoId },
                    data: { pastaNome: root.name },
                });
            const context = {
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
            const rootItems = await this.drive.listChildren(root.id);
            const worksFolder = (0, google_drive_rules_1.findWorksFolder)(rootItems);
            const items = this.sorted(worksFolder ? await this.drive.listChildren(worksFolder.id) : rootItems);
            const basePath = worksFolder
                ? `${root.name}/${worksFolder.name}`
                : root.name;
            context.progress.obrasTotal = items.filter((item) => item.mimeType === google_drive_rules_1.FOLDER_MIME).length;
            await this.reportProgress(context, true);
            for (const item of items) {
                if (item.mimeType === google_drive_rules_1.FOLDER_MIME) {
                    await this.syncFolder(context, item);
                    context.progress.obrasFeitas++;
                    await this.reportProgress(context, true);
                }
                else
                    await this.ignoreFile(context, item, `${basePath}/${item.name}`, null, 'Arquivo solto na pasta principal. Coloque-o dentro da pasta da obra.');
            }
            if (context.complete)
                await this.forgetVanished(context);
        }
        catch (caught) {
            summary.erro = this.message(caught);
            this.logger.warn(`Sincronização ${integracaoId} interrompida: ${summary.erro}`);
        }
        finally {
            await this.prisma.integracaoDrive.updateMany({
                where: { id: integracaoId },
                data: {
                    sincronizandoDesde: null,
                    pulsoEm: null,
                    progresso: client_1.Prisma.DbNull,
                    ultimaSincronizacaoEm: new Date(),
                    ultimoErro: summary.erro,
                },
            });
        }
        return summary;
    }
    async reportProgress(context, force = false) {
        const now = Date.now();
        if (!force && now - context.progressWrittenAt < PROGRESS_WRITE_MS)
            return;
        context.progressWrittenAt = now;
        await this.prisma.integracaoDrive.update({
            where: { id: context.integracaoId },
            data: { pulsoEm: new Date(now), progresso: { ...context.progress } },
        });
    }
    async forgetVanished(context) {
        const { integracaoId, seen } = context;
        const [files, folders] = await Promise.all([
            this.prisma.arquivoDrive.findMany({
                where: { integracaoId, status: { not: client_1.StatusArquivoDrive.IMPORTADO } },
                select: { id: true, driveId: true },
            }),
            this.prisma.pastaDrive.findMany({
                where: { integracaoId, obraId: null },
                select: { id: true, driveId: true },
            }),
        ]);
        const gone = (rows) => rows.filter((row) => !seen.has(row.driveId)).map((row) => row.id);
        await this.prisma.arquivoDrive.deleteMany({
            where: { id: { in: gone(files) } },
        });
        await this.prisma.pastaDrive.deleteMany({
            where: { id: { in: gone(folders) } },
        });
    }
    async syncFolder(context, folder) {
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
        let mensagem = null;
        const parsed = (0, google_drive_rules_1.parseWorkFolder)(folder.name, context.codigoCliente);
        try {
            if (!obraId) {
                if (parsed.erro !== undefined)
                    mensagem = parsed.erro;
                else
                    obraId = await this.findOrCreateWork(context, parsed.numero);
            }
            if (obraId && parsed.artista)
                mensagem = await this.linkArtist(context, obraId, parsed.artista);
        }
        catch (caught) {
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
        let files;
        try {
            files = await this.listFilesDeep(folder, folder.name, 0);
        }
        catch (caught) {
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
    async findOrCreateWork(context, numeroManual) {
        const find = () => this.prisma.obra.findFirst({
            where: {
                projetoId: context.projetoId,
                codigoAcervo: (0, catalog_1.buildCollectionCode)(numeroManual, context.codigoCliente),
            },
            select: { id: true },
        });
        const existing = await find();
        if (existing)
            return existing.id;
        try {
            const created = await this.works.create(context.projetoId, {
                numeroManual,
            });
            context.summary.obrasCriadas++;
            return created.id;
        }
        catch (caught) {
            if (!(caught instanceof common_1.ConflictException))
                throw caught;
            const raced = await find();
            if (!raced)
                throw caught;
            return raced.id;
        }
    }
    async linkArtist(context, obraId, nome) {
        const hasArtist = await this.prisma.obraArtista.count({
            where: { obraId },
        });
        if (hasArtist)
            return null;
        context.artists ??= await this.prisma.artista.findMany({
            where: { empresaId: context.empresaId },
            select: { id: true, nome: true },
        });
        const match = (0, google_drive_rules_1.matchArtist)(nome, context.artists);
        if (match.erro !== undefined)
            return match.erro;
        await this.prisma.obraArtista.create({
            data: { obraId, artistaId: match.id },
        });
        return null;
    }
    async listFilesDeep(folder, caminho, depth) {
        const result = [];
        for (const item of this.sorted(await this.drive.listChildren(folder.id))) {
            const path = `${caminho}/${item.name}`;
            if (item.mimeType !== google_drive_rules_1.FOLDER_MIME)
                result.push({ item, caminho: path });
            else if (depth < MAX_DEPTH)
                result.push(...(await this.listFilesDeep(item, path, depth + 1)));
        }
        return result;
    }
    async syncFile(context, obraId, item, caminho) {
        context.seen.add(item.id);
        const versao = (0, google_drive_rules_1.fileVersion)(item);
        const existing = await this.prisma.arquivoDrive.findUnique({
            where: {
                integracaoId_driveId: {
                    integracaoId: context.integracaoId,
                    driveId: item.id,
                },
            },
        });
        if (existing &&
            existing.versao === versao &&
            existing.obraId === obraId &&
            existing.status === client_1.StatusArquivoDrive.IMPORTADO) {
            if (existing.nome !== item.name || existing.caminho !== caminho)
                await this.prisma.arquivoDrive.update({
                    where: { id: existing.id },
                    data: { nome: item.name, caminho },
                });
            return;
        }
        const decision = (0, google_drive_rules_1.classifyFile)(item, this.maxBytes);
        if (decision.action === 'ignorar')
            return this.ignoreFile(context, item, caminho, obraId, decision.motivo);
        const papel = (0, google_drive_rules_1.fileRole)(item.name);
        try {
            const buffer = await this.drive.download(item.id);
            if (buffer.length > this.maxBytes)
                return this.ignoreFile(context, item, caminho, obraId, `Arquivo maior que o limite de ${Math.round(this.maxBytes / 1024 / 1024)} MB.`);
            const uploaded = await this.storage.uploadBuffer({ buffer, mimetype: item.mimeType, originalname: item.name }, `projetos/${context.projetoId}`);
            let saved;
            try {
                saved = await this.prisma.$transaction(async (tx) => {
                    const url = uploaded.url;
                    let media;
                    if (papel === 'CERTIFICADO')
                        media = await this.saveCertificate(tx, obraId, existing, url, caminho);
                    else if (papel === 'ASSINATURA' && decision.action === 'imagem')
                        media = await this.saveSignature(tx, context, obraId, existing, url);
                    else if (decision.action === 'imagem')
                        media = await this.saveImage(tx, obraId, existing, url, caminho, papel);
                    else
                        media = await this.saveAttachment(tx, obraId, existing, url, decision.tipo, caminho);
                    await this.record(tx, context, item, caminho, obraId, {
                        status: client_1.StatusArquivoDrive.IMPORTADO,
                        mensagem: null,
                        papel,
                        imagemId: media.imagemId,
                        anexoId: media.anexoId,
                        certificadoId: media.certificadoId,
                        assinaturaId: media.assinaturaId,
                    });
                    return media;
                });
            }
            catch (caught) {
                await this.storage.removeByUrl(uploaded.url);
                throw caught;
            }
            if (saved.oldUrl) {
                await this.storage.removeByUrl(saved.oldUrl);
                context.summary.arquivosAtualizados++;
            }
            else
                context.summary.arquivosNovos++;
        }
        catch (caught) {
            this.logger.warn(`Falha ao importar ${caminho} do Drive.`, caught);
            await this.record(this.prisma, context, item, caminho, obraId, {
                status: client_1.StatusArquivoDrive.ERRO,
                mensagem: `Falha ao importar: ${this.message(caught)}`,
            });
            context.summary.erros++;
        }
    }
    async saveImage(tx, obraId, existing, url, caminho, papel) {
        const current = existing?.imagemId && existing.obraId === obraId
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
        const label = papel ? `${google_drive_rules_1.ROLE_LABEL[papel]}. ` : '';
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
    async shouldBecomeMain(tx, obraId, papel) {
        const { imagemPrincipalId } = await tx.obra.findUniqueOrThrow({
            where: { id: obraId },
            select: { imagemPrincipalId: true },
        });
        if (!imagemPrincipalId)
            return true;
        if (papel !== 'FRENTE')
            return false;
        const source = await tx.arquivoDrive.findUnique({
            where: { imagemId: imagemPrincipalId },
            select: { papel: true },
        });
        return source !== null && source.papel !== 'FRENTE';
    }
    async saveCertificate(tx, obraId, existing, url, caminho) {
        const current = existing?.certificadoId && existing.obraId === obraId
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
    async saveSignature(tx, context, obraId, existing, url) {
        const current = existing?.assinaturaId && existing.obraId === obraId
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
    catalogFor(tx, obraId) {
        return tx.catalogacao.upsert({
            where: { obraId },
            create: { obraId },
            update: {},
            select: { id: true },
        });
    }
    async saveAttachment(tx, obraId, existing, url, tipo, caminho) {
        const extensao = (0, node_path_1.extname)(new URL(url).pathname).slice(1) || null;
        const current = existing?.anexoId && existing.obraId === obraId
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
    async ignoreFile(context, item, caminho, obraId, motivo) {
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
        const unchanged = existing?.status === client_1.StatusArquivoDrive.IGNORADO &&
            existing.versao === (0, google_drive_rules_1.fileVersion)(item) &&
            existing.mensagem === motivo;
        await this.record(this.prisma, context, item, caminho, obraId, {
            status: client_1.StatusArquivoDrive.IGNORADO,
            mensagem: motivo,
        });
        if (!unchanged)
            context.summary.ignorados++;
    }
    record(db, context, item, caminho, obraId, data) {
        const fields = {
            nome: item.name,
            caminho,
            mimeType: item.mimeType,
            versao: (0, google_drive_rules_1.fileVersion)(item),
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
    async counts(integracaoId) {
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
        const byStatus = (status) => arquivos.find((row) => row.status === status)?._count._all ?? 0;
        return {
            obras,
            arquivosImportados: byStatus(client_1.StatusArquivoDrive.IMPORTADO),
            ignorados: byStatus(client_1.StatusArquivoDrive.IGNORADO),
            erros: byStatus(client_1.StatusArquivoDrive.ERRO) + pastasComErro,
        };
    }
    requireConfigured() {
        const email = this.drive.accountEmail;
        if (!email)
            throw new common_1.ServiceUnavailableException('A integração com o Google Drive não está configurada no servidor.');
        return email;
    }
    assertIdle(lock) {
        if (this.isRunning(lock))
            throw new common_1.ConflictException('Há uma sincronização em andamento. Tente de novo quando ela terminar.');
    }
    isRunning({ sincronizandoDesde, pulsoEm }) {
        if (!sincronizandoDesde)
            return false;
        const last = Math.max(sincronizandoDesde.getTime(), pulsoEm?.getTime() ?? 0);
        return Date.now() - last < STALE_LOCK_MS;
    }
    sorted(items) {
        return [...items].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
    }
    message(caught) {
        return caught instanceof Error ? caught.message : String(caught);
    }
};
exports.GoogleDriveService = GoogleDriveService;
exports.GoogleDriveService = GoogleDriveService = GoogleDriveService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService,
        works_service_1.WorksService,
        google_drive_gateway_1.DriveGateway,
        config_1.ConfigService])
], GoogleDriveService);
//# sourceMappingURL=google-drive.service.js.map