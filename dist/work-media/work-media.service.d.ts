import { PrismaService } from '../database/prisma.service';
import { StorageService } from '../storage/storage.service';
import type { CreateWorkAttachmentDto, CreateWorkImageDto, GalleryQueryDto, UpdateWorkAttachmentDto, UpdateWorkImageDto } from './dto/work-media.dto';
export declare class WorkMediaService {
    private readonly prisma;
    private readonly storage;
    constructor(prisma: PrismaService, storage: StorageService);
    gallery(projetoId: string, obraId: string, query: GalleryQueryDto): Promise<{
        imagens: {
            principal: boolean;
            imagemUrl: string;
            creditos: string | null;
            observacoes: string | null;
            obraId: string;
            id: string;
            criadoEm: Date;
            atualizadoEm: Date;
        }[];
        assinaturas: ({
            localAssinatura: {
                id: string;
                nome: string;
            };
        } & {
            imagemUrl: string | null;
            id: string;
            catalogacaoId: string;
            localAssinaturaId: string;
            criadoEm: Date;
            atualizadoEm: Date;
        })[];
        paginacao: {
            pagina: number;
            limite: number;
            total: number;
            totalPaginas: number;
        };
    }>;
    createImage(projetoId: string, obraId: string, dto: CreateWorkImageDto): Promise<{
        imagemUrl: string;
        creditos: string | null;
        observacoes: string | null;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
    }>;
    updateImage(projetoId: string, obraId: string, id: string, dto: UpdateWorkImageDto): Promise<{
        imagemUrl: string;
        creditos: string | null;
        observacoes: string | null;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
    }>;
    setMain(projetoId: string, obraId: string, id: string): Promise<{
        imagemId: string;
        principal: boolean;
    }>;
    removeImage(projetoId: string, obraId: string, id: string): Promise<{
        imagemUrl: string;
        creditos: string | null;
        observacoes: string | null;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
    }>;
    listAttachments(projetoId: string, obraId: string): Promise<{
        observacoes: string | null;
        arquivoUrl: string;
        tipo: import("@prisma/client").$Enums.TipoArquivoAnexo;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
        extensao: string | null;
    }[]>;
    createAttachment(projetoId: string, obraId: string, dto: CreateWorkAttachmentDto): Promise<{
        observacoes: string | null;
        arquivoUrl: string;
        tipo: import("@prisma/client").$Enums.TipoArquivoAnexo;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
        extensao: string | null;
    }>;
    updateAttachment(projetoId: string, obraId: string, id: string, dto: UpdateWorkAttachmentDto): Promise<{
        observacoes: string | null;
        arquivoUrl: string;
        tipo: import("@prisma/client").$Enums.TipoArquivoAnexo;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
        extensao: string | null;
    }>;
    removeAttachment(projetoId: string, obraId: string, id: string): Promise<{
        observacoes: string | null;
        arquivoUrl: string;
        tipo: import("@prisma/client").$Enums.TipoArquivoAnexo;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
        extensao: string | null;
    }>;
    private imageData;
    private attachmentData;
    private requireWork;
    private requireImage;
    private requireAttachment;
    private text;
}
