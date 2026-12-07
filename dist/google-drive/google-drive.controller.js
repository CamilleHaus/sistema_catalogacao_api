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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoogleDriveController = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const require_project_access_decorator_1 = require("../auth/decorators/require-project-access.decorator");
const roles_decorator_1 = require("../auth/decorators/roles.decorator");
const link_drive_folder_dto_1 = require("./dto/link-drive-folder.dto");
const google_drive_service_1 = require("./google-drive.service");
let GoogleDriveController = class GoogleDriveController {
    service;
    constructor(service) {
        this.service = service;
    }
    status(projetoId) {
        return this.service.status(projetoId);
    }
    problems(projetoId) {
        return this.service.problems(projetoId);
    }
    link(projetoId, dto) {
        return this.service.link(projetoId, dto.pasta);
    }
    unlink(projetoId) {
        return this.service.unlink(projetoId);
    }
    sync(projetoId) {
        return this.service.startSync(projetoId);
    }
};
exports.GoogleDriveController = GoogleDriveController;
__decorate([
    (0, common_1.Get)(),
    (0, require_project_access_decorator_1.RequireProjectAccess)(client_1.PermissaoProjeto.VISUALIZAR),
    __param(0, (0, common_1.Param)('projetoId', new common_1.ParseUUIDPipe())),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], GoogleDriveController.prototype, "status", null);
__decorate([
    (0, common_1.Get)('pendencias'),
    (0, require_project_access_decorator_1.RequireProjectAccess)(client_1.PermissaoProjeto.VISUALIZAR),
    __param(0, (0, common_1.Param)('projetoId', new common_1.ParseUUIDPipe())),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], GoogleDriveController.prototype, "problems", null);
__decorate([
    (0, common_1.Put)(),
    (0, roles_decorator_1.Roles)(client_1.PapelUsuario.ADMIN_EMPRESA),
    (0, require_project_access_decorator_1.RequireProjectAccess)(client_1.PermissaoProjeto.EDITAR),
    __param(0, (0, common_1.Param)('projetoId', new common_1.ParseUUIDPipe())),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, link_drive_folder_dto_1.LinkDriveFolderDto]),
    __metadata("design:returntype", void 0)
], GoogleDriveController.prototype, "link", null);
__decorate([
    (0, common_1.Delete)(),
    (0, roles_decorator_1.Roles)(client_1.PapelUsuario.ADMIN_EMPRESA),
    (0, require_project_access_decorator_1.RequireProjectAccess)(client_1.PermissaoProjeto.EDITAR),
    __param(0, (0, common_1.Param)('projetoId', new common_1.ParseUUIDPipe())),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], GoogleDriveController.prototype, "unlink", null);
__decorate([
    (0, common_1.Post)('sincronizar'),
    (0, common_1.HttpCode)(common_1.HttpStatus.ACCEPTED),
    (0, require_project_access_decorator_1.RequireProjectAccess)(client_1.PermissaoProjeto.EDITAR),
    __param(0, (0, common_1.Param)('projetoId', new common_1.ParseUUIDPipe())),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], GoogleDriveController.prototype, "sync", null);
exports.GoogleDriveController = GoogleDriveController = __decorate([
    (0, common_1.Controller)('projetos/:projetoId/google-drive'),
    (0, roles_decorator_1.Roles)(client_1.PapelUsuario.ADMIN_EMPRESA, client_1.PapelUsuario.USUARIO),
    __metadata("design:paramtypes", [google_drive_service_1.GoogleDriveService])
], GoogleDriveController);
//# sourceMappingURL=google-drive.controller.js.map