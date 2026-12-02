-- =====================================================================
-- Migração 07 — EMMOO: telefone dos usuários e instrumentos que cada professor ensina.
--
-- - usuario.telefone: opcional, com DDD (ex.: "(11) 98765-4321").
-- - usuario.instrumentos: os instrumentos que o professor ensina, separados por vírgula ("Piano, Violão");
--   vazio para os outros perfis. O agendamento sugere primeiro quem ensina o instrumento do aluno.
-- Nada que já existe é apagado ou alterado (só acrescenta duas colunas).
--
-- Os horários de atendimento com períodos diferentes (ex.: segunda a sexta à tarde e sábado de manhã) não
-- precisam de migração: cada horário já guarda o seu dia da semana, a hora e a duração.
--
-- Quando usar: o banco já passou pelas migrações 01 a 06.
-- Como rodar no XAMPP: backup (phpMyAdmin → "Exportar") e depois phpMyAdmin → banco "emmoo" → "Importar" → este arquivo.
-- Rode uma única vez: numa segunda vez ele para no primeiro passo (a coluna já existe).
-- =====================================================================

SET NAMES utf8mb4;

ALTER TABLE `usuario` ADD COLUMN `telefone` VARCHAR(20) NULL AFTER `papel`,
    ADD COLUMN `instrumentos` VARCHAR(500) NOT NULL DEFAULT '' AFTER `telefone`;
