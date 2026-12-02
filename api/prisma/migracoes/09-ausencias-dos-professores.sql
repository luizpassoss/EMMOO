-- =====================================================================
-- Migração 09 — EMMOO: ausências dos professores (férias, atestado, curso…).
--
-- - ausencia: o professor, de que dia a que dia e o motivo (opcional). Registrar uma cancela as aulas dele no
--   período como cancelamento da escola (com direito a reposição) e avisa as famílias por e-mail; enquanto ela
--   existir, nada novo é marcado com ele nesses dias.
-- Nada que já existe é apagado ou alterado (só cria uma tabela).
--
-- Quando usar: o banco já passou pelas migrações 01 a 08.
-- Como rodar no XAMPP: backup (phpMyAdmin → "Exportar") e depois phpMyAdmin → banco "emmoo" → "Importar" → este arquivo.
-- Rode uma única vez: numa segunda vez ele para no primeiro passo (a tabela já existe).
-- =====================================================================

SET NAMES utf8mb4;

CREATE TABLE `ausencia` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `escola_id` INTEGER NOT NULL,
    `professor_id` INTEGER NOT NULL,
    `inicio` DATE NOT NULL,
    `fim` DATE NOT NULL,
    `motivo` VARCHAR(80) NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ausencia_escola_id_inicio_idx`(`escola_id`, `inicio`),
    INDEX `ausencia_professor_id_inicio_idx`(`professor_id`, `inicio`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ausencia` ADD CONSTRAINT `ausencia_escola_id_fkey` FOREIGN KEY (`escola_id`) REFERENCES `escola`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ausencia` ADD CONSTRAINT `ausencia_professor_id_fkey` FOREIGN KEY (`professor_id`) REFERENCES `usuario`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
