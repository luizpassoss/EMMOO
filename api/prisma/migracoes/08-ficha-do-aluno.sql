-- =====================================================================
-- Migração 08 — EMMOO: data de nascimento e observações na ficha do aluno.
--
-- - aluno.data_nascimento: opcional; mostra a idade no histórico e os aniversariantes do mês no Início.
-- - aluno.observacoes: opcional, até 500 caracteres; só a coordenação e os professores veem (não a família).
-- Nada que já existe é apagado ou alterado (só acrescenta duas colunas).
--
-- Quando usar: o banco já passou pelas migrações 01 a 07.
-- Como rodar no XAMPP: backup (phpMyAdmin → "Exportar") e depois phpMyAdmin → banco "emmoo" → "Importar" → este arquivo.
-- Rode uma única vez: numa segunda vez ele para no primeiro passo (a coluna já existe).
-- =====================================================================

SET NAMES utf8mb4;

ALTER TABLE `aluno` ADD COLUMN `data_nascimento` DATE NULL AFTER `usuario_resp_id`,
    ADD COLUMN `observacoes` VARCHAR(500) NULL AFTER `data_nascimento`;
