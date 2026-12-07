import { IsString, MaxLength, MinLength } from 'class-validator';

export class LinkDriveFolderDto {
  /** Link da pasta no Google Drive ou só o ID dela. */
  @IsString() @MinLength(10) @MaxLength(500) pasta!: string;
}
