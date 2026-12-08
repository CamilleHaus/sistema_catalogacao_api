import { CreateWorkAttachmentDto, CreateWorkImageDto, GalleryQueryDto, UpdateWorkAttachmentDto, UpdateWorkImageDto } from './dto/work-media.dto';
import { WorkMediaService } from './work-media.service';
export declare class WorkMediaController {
    private readonly service;
    constructor(service: WorkMediaService);
    gallery(p: string, w: string, query: GalleryQueryDto): Promise<{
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
    createImage(p: string, w: string, dto: CreateWorkImageDto): Promise<{
        imagemUrl: string;
        creditos: string | null;
        observacoes: string | null;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
    }>;
    updateImage(p: string, w: string, id: string, dto: UpdateWorkImageDto): Promise<{
        imagemUrl: string;
        creditos: string | null;
        observacoes: string | null;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
    }>;
    setMain(p: string, w: string, id: string): Promise<{
        imagemId: string;
        principal: boolean;
    }>;
    removeImage(p: string, w: string, id: string): Promise<{
        imagemUrl: string;
        creditos: string | null;
        observacoes: string | null;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
    }>;
    attachments(p: string, w: string): Promise<{
        observacoes: string | null;
        arquivoUrl: string;
        tipo: import("@prisma/client").$Enums.TipoArquivoAnexo;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
        extensao: string | null;
    }[]>;
    createAttachment(p: string, w: string, dto: CreateWorkAttachmentDto): Promise<{
        observacoes: string | null;
        arquivoUrl: string;
        tipo: import("@prisma/client").$Enums.TipoArquivoAnexo;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
        extensao: string | null;
    }>;
    updateAttachment(p: string, w: string, id: string, dto: UpdateWorkAttachmentDto): Promise<{
        observacoes: string | null;
        arquivoUrl: string;
        tipo: import("@prisma/client").$Enums.TipoArquivoAnexo;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
        extensao: string | null;
    }>;
    removeAttachment(p: string, w: string, id: string): Promise<{
        observacoes: string | null;
        arquivoUrl: string;
        tipo: import("@prisma/client").$Enums.TipoArquivoAnexo;
        obraId: string;
        id: string;
        criadoEm: Date;
        atualizadoEm: Date;
        extensao: string | null;
    }>;
}
