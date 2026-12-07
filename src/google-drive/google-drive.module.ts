import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorksModule } from '../works/works.module';
import { GoogleDriveController } from './google-drive.controller';
import { DriveGateway, GoogleDriveGateway } from './google-drive.gateway';
import { GoogleDriveService } from './google-drive.service';

@Module({
  imports: [AuthModule, WorksModule],
  controllers: [GoogleDriveController],
  providers: [
    GoogleDriveService,
    { provide: DriveGateway, useClass: GoogleDriveGateway },
  ],
})
export class GoogleDriveModule {}
