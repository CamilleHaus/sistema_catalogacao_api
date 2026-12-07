-- CreateEnum
CREATE TYPE "StatusArquivoDrive" AS ENUM ('IMPORTADO', 'IGNORADO', 'ERRO');

-- CreateTable
CREATE TABLE "IntegracaoDrive" (
    "id" TEXT NOT NULL,
    "projetoId" TEXT NOT NULL,
    "pastaId" TEXT NOT NULL,
    "pastaNome" TEXT NOT NULL,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "sincronizandoDesde" TIMESTAMP(3),
    "ultimaSincronizacaoEm" TIMESTAMP(3),
    "ultimoErro" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegracaoDrive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PastaDrive" (
    "id" TEXT NOT NULL,
    "integracaoId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "obraId" TEXT,
    "mensagem" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PastaDrive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArquivoDrive" (
    "id" TEXT NOT NULL,
    "integracaoId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "caminho" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "versao" TEXT NOT NULL,
    "status" "StatusArquivoDrive" NOT NULL,
    "mensagem" TEXT,
    "obraId" TEXT,
    "imagemId" TEXT,
    "anexoId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArquivoDrive_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IntegracaoDrive_projetoId_key" ON "IntegracaoDrive"("projetoId");

-- CreateIndex
CREATE INDEX "PastaDrive_obraId_idx" ON "PastaDrive"("obraId");

-- CreateIndex
CREATE UNIQUE INDEX "PastaDrive_integracaoId_driveId_key" ON "PastaDrive"("integracaoId", "driveId");

-- CreateIndex
CREATE UNIQUE INDEX "ArquivoDrive_imagemId_key" ON "ArquivoDrive"("imagemId");

-- CreateIndex
CREATE UNIQUE INDEX "ArquivoDrive_anexoId_key" ON "ArquivoDrive"("anexoId");

-- CreateIndex
CREATE INDEX "ArquivoDrive_integracaoId_status_idx" ON "ArquivoDrive"("integracaoId", "status");

-- CreateIndex
CREATE INDEX "ArquivoDrive_obraId_idx" ON "ArquivoDrive"("obraId");

-- CreateIndex
CREATE UNIQUE INDEX "ArquivoDrive_integracaoId_driveId_key" ON "ArquivoDrive"("integracaoId", "driveId");

-- AddForeignKey
ALTER TABLE "IntegracaoDrive" ADD CONSTRAINT "IntegracaoDrive_projetoId_fkey" FOREIGN KEY ("projetoId") REFERENCES "Projeto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PastaDrive" ADD CONSTRAINT "PastaDrive_integracaoId_fkey" FOREIGN KEY ("integracaoId") REFERENCES "IntegracaoDrive"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PastaDrive" ADD CONSTRAINT "PastaDrive_obraId_fkey" FOREIGN KEY ("obraId") REFERENCES "Obra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArquivoDrive" ADD CONSTRAINT "ArquivoDrive_integracaoId_fkey" FOREIGN KEY ("integracaoId") REFERENCES "IntegracaoDrive"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArquivoDrive" ADD CONSTRAINT "ArquivoDrive_obraId_fkey" FOREIGN KEY ("obraId") REFERENCES "Obra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArquivoDrive" ADD CONSTRAINT "ArquivoDrive_imagemId_fkey" FOREIGN KEY ("imagemId") REFERENCES "ImagemObra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArquivoDrive" ADD CONSTRAINT "ArquivoDrive_anexoId_fkey" FOREIGN KEY ("anexoId") REFERENCES "AnexoObra"("id") ON DELETE SET NULL ON UPDATE CASCADE;
