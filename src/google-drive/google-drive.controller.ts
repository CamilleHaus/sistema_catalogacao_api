import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { PapelUsuario, PermissaoProjeto } from '@prisma/client';
import { RequireProjectAccess } from '../auth/decorators/require-project-access.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { LinkDriveFolderDto } from './dto/link-drive-folder.dto';
import { GoogleDriveService } from './google-drive.service';

@Controller('projetos/:projetoId/google-drive')
@Roles(PapelUsuario.ADMIN_EMPRESA, PapelUsuario.USUARIO)
export class GoogleDriveController {
  constructor(private readonly service: GoogleDriveService) {}

  @Get()
  @RequireProjectAccess(PermissaoProjeto.VISUALIZAR)
  status(@Param('projetoId', new ParseUUIDPipe()) projetoId: string) {
    return this.service.status(projetoId);
  }

  @Get('pendencias')
  @RequireProjectAccess(PermissaoProjeto.VISUALIZAR)
  problems(@Param('projetoId', new ParseUUIDPipe()) projetoId: string) {
    return this.service.problems(projetoId);
  }

  /** Liga (ou troca) a pasta do projeto e já começa a sincronizar. */
  @Put()
  @Roles(PapelUsuario.ADMIN_EMPRESA)
  @RequireProjectAccess(PermissaoProjeto.EDITAR)
  link(
    @Param('projetoId', new ParseUUIDPipe()) projetoId: string,
    @Body() dto: LinkDriveFolderDto,
  ) {
    return this.service.link(projetoId, dto.pasta);
  }

  /** Desliga a pasta. O que já foi importado continua no sistema. */
  @Delete()
  @Roles(PapelUsuario.ADMIN_EMPRESA)
  @RequireProjectAccess(PermissaoProjeto.EDITAR)
  unlink(@Param('projetoId', new ParseUUIDPipe()) projetoId: string) {
    return this.service.unlink(projetoId);
  }

  @Post('sincronizar')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireProjectAccess(PermissaoProjeto.EDITAR)
  sync(@Param('projetoId', new ParseUUIDPipe()) projetoId: string) {
    return this.service.startSync(projetoId);
  }
}
