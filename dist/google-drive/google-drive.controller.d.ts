import { LinkDriveFolderDto } from './dto/link-drive-folder.dto';
import { GoogleDriveService } from './google-drive.service';
export declare class GoogleDriveController {
    private readonly service;
    constructor(service: GoogleDriveService);
    status(projetoId: string): Promise<{
        disponivel: boolean;
        contaServico: string | null;
        intervaloMinutos: number;
        integracao: {
            pastaId: string;
            pastaNome: string;
            pastaUrl: string;
            sincronizando: boolean;
            progresso: import("./google-drive.service").SyncProgress | null;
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
    link(projetoId: string, dto: LinkDriveFolderDto): Promise<{
        disponivel: boolean;
        contaServico: string | null;
        intervaloMinutos: number;
        integracao: {
            pastaId: string;
            pastaNome: string;
            pastaUrl: string;
            sincronizando: boolean;
            progresso: import("./google-drive.service").SyncProgress | null;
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
    sync(projetoId: string): Promise<{
        iniciada: boolean;
    }>;
}
