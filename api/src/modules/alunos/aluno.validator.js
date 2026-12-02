import { hojeISO, isDataISO } from '../../shared/datas.js';
import { isNonEmptyString, isVazio, toNumber } from '../../shared/validation.js';

export const STATUS_ALUNO = ['ativo', 'inativo'];
export const OBSERVACOES_MAXIMO = 500;
const NASCIMENTO_MINIMO = '1900-01-01';

/**
 * Valida os dados de um aluno (RF02) e devolve os dados normalizados. Data de nascimento ("AAAA-MM-DD", até hoje) e
 * observações (só a escola vê) são opcionais: em branco, ficam vazias; ausentes da requisição, ficam como estão.
 */
export function validarAluno(input = {}, { hoje = hojeISO() } = {}) {
  const erros = [];
  if (!isNonEmptyString(input.nome, 2)) {
    erros.push({ campo: 'nome', mensagem: 'Informe o nome do aluno (mínimo 2 caracteres).' });
  }
  if (!isNonEmptyString(input.contato, 8)) {
    erros.push({ campo: 'contato', mensagem: 'Informe um contato válido (telefone ou e-mail).' });
  }
  if (!isNonEmptyString(input.instrumento, 2)) {
    erros.push({ campo: 'instrumento', mensagem: 'Informe o instrumento.' });
  }
  const planoId = toNumber(input.planoId);
  if (!Number.isInteger(planoId) || planoId <= 0) {
    erros.push({ campo: 'planoId', mensagem: 'Selecione um plano válido.' });
  }
  let usuarioRespId = null;
  if (!isVazio(input.usuarioRespId)) {
    usuarioRespId = toNumber(input.usuarioRespId);
    if (!Number.isInteger(usuarioRespId) || usuarioRespId <= 0) {
      erros.push({ campo: 'usuarioRespId', mensagem: 'Responsável inválido.' });
    }
  }

  const nascimento = isVazio(input.dataNascimento) ? null : input.dataNascimento;
  if (nascimento !== null && (!isDataISO(nascimento) || nascimento < NASCIMENTO_MINIMO || nascimento > hoje)) {
    erros.push({ campo: 'dataNascimento', mensagem: 'Informe uma data de nascimento válida (até hoje).' });
  }
  const observacoes = typeof input.observacoes === 'string' ? input.observacoes.trim() || null : null;
  if (!isVazio(input.observacoes) && typeof input.observacoes !== 'string') {
    erros.push({ campo: 'observacoes', mensagem: 'As observações precisam ser um texto.' });
  } else if (observacoes && observacoes.length > OBSERVACOES_MAXIMO) {
    erros.push({ campo: 'observacoes', mensagem: `Use no máximo ${OBSERVACOES_MAXIMO} caracteres nas observações.` });
  }

  if (erros.length > 0) return { erros, dados: null };
  return {
    erros,
    dados: {
      nome: input.nome.trim(),
      contato: input.contato.trim(),
      instrumento: input.instrumento.trim(),
      planoId,
      usuarioRespId,
      ...(input.dataNascimento !== undefined && { dataNascimento: nascimento }),
      ...(input.observacoes !== undefined && { observacoes }),
    },
  };
}
