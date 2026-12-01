-- AlterTable
ALTER TABLE `empresas` ADD COLUMN `fusoHorario` VARCHAR(100) NOT NULL DEFAULT 'America/Sao_Paulo';

-- CreateTable
CREATE TABLE `usuarios` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `email` VARCHAR(191) NOT NULL,
    `senhaHash` VARCHAR(191) NOT NULL,
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `podeCriarEmpresa` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `usuarios_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `membros_empresa` (
    `usuarioId` INTEGER NOT NULL,
    `empresaId` INTEGER NOT NULL,
    `papel` ENUM('ADMIN', 'RECEPCAO') NOT NULL,

    INDEX `membros_empresa_empresaId_idx`(`empresaId`),
    PRIMARY KEY (`usuarioId`, `empresaId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessoes` (
    `tokenHash` CHAR(64) NOT NULL,
    `usuarioId` INTEGER NOT NULL,
    `expiraEm` DATETIME(3) NOT NULL,

    INDEX `sessoes_usuarioId_expiraEm_idx`(`usuarioId`, `expiraEm`),
    PRIMARY KEY (`tokenHash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `agendamentos_disponibilidade_idx` ON `agendamentos`(`empresaId`, `profissionalId`, `status`, `inicio`);

-- CreateIndex
CREATE INDEX `agendamentos_empresa_inicio_idx` ON `agendamentos`(`empresaId`, `inicio`);

-- AddForeignKey
ALTER TABLE `membros_empresa` ADD CONSTRAINT `membros_empresa_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `usuarios`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `membros_empresa` ADD CONSTRAINT `membros_empresa_empresaId_fkey` FOREIGN KEY (`empresaId`) REFERENCES `empresas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sessoes` ADD CONSTRAINT `sessoes_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `usuarios`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
