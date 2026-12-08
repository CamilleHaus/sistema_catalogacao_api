import { Type } from 'class-transformer';
import { TipoArquivoAnexo } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Página da galeria. 24 fecha as grades de 2, 3, 4 e 6 colunas. */
export class GalleryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limite = 24;
}

export class CreateWorkImageDto {
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    // O storage local responde em http://localhost:9000, que não tem TLD.
    require_tld: false,
  })
  @MaxLength(2048)
  imagemUrl!: string;

  @IsOptional() @IsString() @MaxLength(500) creditos?: string | null;
  @IsOptional() @IsString() @MaxLength(5000) observacoes?: string | null;
}

export class UpdateWorkImageDto {
  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    // O storage local responde em http://localhost:9000, que não tem TLD.
    require_tld: false,
  })
  @MaxLength(2048)
  imagemUrl?: string;

  @IsOptional() @IsString() @MaxLength(500) creditos?: string | null;
  @IsOptional() @IsString() @MaxLength(5000) observacoes?: string | null;
}

export class CreateWorkAttachmentDto {
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    // O storage local responde em http://localhost:9000, que não tem TLD.
    require_tld: false,
  })
  @MaxLength(2048)
  arquivoUrl!: string;

  @IsEnum(TipoArquivoAnexo) tipo!: TipoArquivoAnexo;
  @IsOptional() @IsString() @MaxLength(5000) observacoes?: string | null;
}

export class UpdateWorkAttachmentDto extends CreateWorkAttachmentDto {}
