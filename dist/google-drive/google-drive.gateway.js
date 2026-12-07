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
var GoogleDriveGateway_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoogleDriveGateway = exports.DriveGateway = void 0;
const node_fs_1 = require("node:fs");
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const drive_1 = require("@googleapis/drive");
const google_drive_rules_1 = require("./google-drive.rules");
class DriveGateway {
}
exports.DriveGateway = DriveGateway;
let GoogleDriveGateway = GoogleDriveGateway_1 = class GoogleDriveGateway extends DriveGateway {
    logger = new common_1.Logger(GoogleDriveGateway_1.name);
    client = null;
    accountEmail = null;
    constructor(config) {
        super();
        const keyFile = config.get('googleDrive.credentialsFile', { infer: true });
        if (!keyFile)
            return;
        try {
            const key = JSON.parse((0, node_fs_1.readFileSync)(keyFile, 'utf8'));
            this.accountEmail = key.client_email ?? null;
            this.client = (0, drive_1.drive)({
                version: 'v3',
                auth: new drive_1.auth.JWT({
                    email: key.client_email,
                    key: key.private_key,
                    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
                }),
            });
        }
        catch (caught) {
            this.logger.error(`Não foi possível ler a chave do Google Drive em ${keyFile}.`, caught);
        }
    }
    async getFolder(id) {
        try {
            const { data } = await this.api.files.get({
                fileId: id,
                fields: 'id, name, mimeType, trashed',
                supportsAllDrives: true,
            });
            if (data.trashed || data.mimeType !== google_drive_rules_1.FOLDER_MIME)
                return null;
            return this.item(data);
        }
        catch (caught) {
            if (this.status(caught) === 404)
                return null;
            throw caught;
        }
    }
    async listChildren(folderId) {
        const items = [];
        let pageToken;
        do {
            const { data } = await this.api.files.list({
                q: `'${folderId}' in parents and trashed = false`,
                fields: 'nextPageToken, files(id, name, mimeType, md5Checksum, modifiedTime, size)',
                pageSize: 1000,
                pageToken,
                supportsAllDrives: true,
                includeItemsFromAllDrives: true,
            });
            for (const file of data.files ?? [])
                items.push(this.item(file));
            pageToken = data.nextPageToken ?? undefined;
        } while (pageToken);
        return items;
    }
    async download(fileId) {
        const { data } = await this.api.files.get({ fileId, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
        return Buffer.from(data);
    }
    get api() {
        if (!this.client)
            throw new Error('Integração com o Google Drive não configurada.');
        return this.client;
    }
    item(file) {
        return {
            id: file.id ?? '',
            name: file.name ?? '',
            mimeType: file.mimeType ?? '',
            md5Checksum: file.md5Checksum,
            modifiedTime: file.modifiedTime,
            size: file.size,
        };
    }
    status(caught) {
        return caught?.code;
    }
};
exports.GoogleDriveGateway = GoogleDriveGateway;
exports.GoogleDriveGateway = GoogleDriveGateway = GoogleDriveGateway_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], GoogleDriveGateway);
//# sourceMappingURL=google-drive.gateway.js.map