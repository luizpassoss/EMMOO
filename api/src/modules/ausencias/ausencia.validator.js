import { diferencaEmDias, isDataISO } from '../../shared/datas.js';
import { isVazio, toNumber } from '../../shared/validation.js';

export const DURACAO_MAXIMA_DIAS = 120; // férias longas cabem; mais que isso é engano de digitação
const MOTIVO_MAXIMO = 80;

/** Ausência de um professor: de `inicio` a `fim` (em branco = um dia só), com o motivo opcional (ex.: Férias). */
export function validarAusencia(input = {}) {
  const erros = [];
  const professorId = toNumber(input.professorId);
  if (!Number.isInteger(professorId) || professorId <= 0) {
    erros.push({ campo: 'professorId', mensagem: 'Escolha o professor.' });
  }
  const inicio = input.inicio;
  const fim = isVazio(input.fim) ? inicio : input.fim;
  if (!isDataISO(inicio)) erros.push({ campo: 'inicio', mensagem: 'Informe o primeiro dia da ausência.' });
  if (!isDataISO(fim)) {
    erros.push({ campo: 'fim', mensagem: 'Informe uma data final válida.' });
  } else if (isDataISO(inicio)) {
    const dias = diferencaEmDias(inicio, fim);
    if (dias < 0) erros.push({ campo: 'fim', mensagem: 'A data final deve ser igual ou posterior à inicial.' });
    else if (dias >= DURACAO_MAXIMA_DIAS) {
      erros.push({ campo: 'fim', mensagem: `Uma ausência pode ter no máximo ${DURACAO_MAXIMA_DIAS} dias.` });
    }
  }
  const motivo = typeof input.motivo === 'string' ? input.motivo.trim() || null : null;
  if (!isVazio(input.motivo) && typeof input.motivo !== 'string') {
    erros.push({ campo: 'motivo', mensagem: 'O motivo precisa ser um texto.' });
  } else if (motivo && motivo.length > MOTIVO_MAXIMO) {
    erros.push({ campo: 'motivo', mensagem: `Use no máximo ${MOTIVO_MAXIMO} caracteres no motivo.` });
  }
  if (erros.length > 0) return { erros, dados: null };
  return { erros, dados: { professorId, inicio, fim, motivo } };
}
