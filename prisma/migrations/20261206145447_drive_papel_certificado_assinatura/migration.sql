-- AlterTable
ALTER TABLE "ArquivoDrive" ADD COLUMN     "assinaturaId" TEXT,
ADD COLUMN     "certificadoId" TEXT,
ADD COLUMN     "papel" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ArquivoDrive_certificadoId_key" ON "ArquivoDrive"("certificadoId");

-- CreateIndex
CREATE UNIQUE INDEX "ArquivoDrive_assinaturaId_key" ON "ArquivoDrive"("assinaturaId");

-- AddForeignKey
ALTER TABLE "ArquivoDrive" ADD CONSTRAINT "ArquivoDrive_certificadoId_fkey" FOREIGN KEY ("certificadoId") REFERENCES "Certificado"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArquivoDrive" ADD CONSTRAINT "ArquivoDrive_assinaturaId_fkey" FOREIGN KEY ("assinaturaId") REFERENCES "Assinatura"("id") ON DELETE SET NULL ON UPDATE CASCADE;

