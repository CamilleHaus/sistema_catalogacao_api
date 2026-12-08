import { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app.config';
import { PrismaService } from '../database/prisma.service';
import { StorageService } from '../storage/storage.service';
import { WorksService } from '../works/works.service';
import { DriveGateway } from './google-drive.gateway';
export interface SyncSummary {
    obrasCriadas: number;
    arquivosNovos: number;
    arquivosAtualizados: number;
    ignorados: number;
    erros: number;
    erro: string | null;
}
export type SyncProgress = {
    obrasTotal: number;
    obrasFeitas: number;
    obraAtual: string | null;
    arquivosTotal: number;
    arquivosFeitos: number;
};
export declare class GoogleDriveService implements OnApplicationBootstrap, OnModuleDestroy {
    private readonly prisma;
    private readonly storage;
    private readonly works;
    private readonly drive;
    private readonly logger;
    private readonly maxBytes;
    private readonly intervalMinutes;
    private readonly environment;
    private timers;
    constructor(prisma: PrismaService, storage: StorageService, works: WorksService, drive: DriveGateway, config: ConfigService<AppConfig, true>);
    onApplicationBootstrap(): void;
    onModuleDestroy(): void;
    status(projetoId: string): Promise<{
        disponivel: boolean;
        contaServico: string | null;
        intervaloMinutos: number;
        integracao: {
            pastaId: string;
            pastaNome: string;
            pastaUrl: string;
            sincronizando: boolean;
            progresso: SyncProgress | null;
            ultimaSincronizacaoEm: Date | null;
            ultimoErro: string | null;
            resumo: {
                obras: number;
                arquivosImportados: number;
                ignorados: number;
                erros: number;
            };
        } | null;
    }>;
    problems(projetoId: string): Promise<({
        id: string;
        tipo: "pasta";
        caminho: string;
        status: "ERRO" | "AVISO";
        mensagem: string | null;
        atualizadoEm: Date;
    } | {
        id: string;
        tipo: "arquivo";
        caminho: string;
        status: import("@prisma/client").$Enums.StatusArquivoDrive;
        mensagem: string | null;
        atualizadoEm: Date;
    })[]>;
    link(projetoId: string, pasta: string): Promise<{
        disponivel: boolean;
        contaServico: string | null;
        intervaloMinutos: number;
        integracao: {
            pastaId: string;
            pastaNome: string;
            pastaUrl: string;
            sincronizando: boolean;
            progresso: SyncProgress | null;
            ultimaSincronizacaoEm: Date | null;
            ultimoErro: string | null;
            resumo: {
                obras: number;
                arquivosImportados: number;
                ignorados: number;
                erros: number;
            };
        } | null;
    }>;
    unlink(projetoId: string): Promise<{
        removida: boolean;
    }>;
    startSync(projetoId: string): Promise<{
        iniciada: boolean;
    }>;
    syncIntegration(integracaoId: string): Promise<SyncSummary | null>;
    private syncAll;
    private start;
    private claim;
    private run;
    private reportProgress;
    private forgetVanished;
    private syncFolder;
    private findOrCreateWork;
    private linkArtist;
    private listFilesDeep;
    private syncFile;
    private saveImage;
    private shouldBecomeMain;
    private saveCertificate;
    private saveSignature;
    private catalogFor;
    private saveAttachment;
    private ignoreFile;
    private record;
    private counts;
    private requireConfigured;
    private assertIdle;
    private isRunning;
    private sorted;
    private message;
}
