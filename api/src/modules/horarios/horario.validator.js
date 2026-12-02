import { gerarGradeDeHorarios } from '../../domain/agenda.js';
import { isHora } from '../../shared/datas.js';
import { isVazio, toNumber } from '../../shared/validation.js';
import { DURACAO_PADRAO_MIN } from '../planos/plano.validator.js';

export const NOMES_DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** Valida um horário disponível do professor (RF04) e devolve os dados normalizados. */
export function validarHorario(input = {}) {
  const erros = [];
  const diaSemana = toNumber(input.diaSemana);
  if (!Number.isInteger(diaSemana) || diaSemana < 0 || diaSemana > 6) {
    erros.push({ campo: 'diaSemana', mensagem: 'Selecione um dia da semana válido.' });
  }
  if (!isHora(input.horaInicio)) {
    erros.push({ campo: 'horaInicio', mensagem: 'Informe o horário de início.' });
  }
  const duracaoMin = isVazio(input.duracaoMin) ? DURACAO_PADRAO_MIN : toNumber(input.duracaoMin);
  if (!Number.isInteger(duracaoMin) || duracaoMin < 15 || duracaoMin > 240) {
    erros.push({ campo: 'duracaoMin', mensagem: 'A duração da aula deve ficar entre 15 e 240 minutos.' });
  }
  let professorId;
  if (!isVazio(input.professorId)) {
    professorId = toNumber(input.professorId);
    if (!Number.isInteger(professorId) || professorId <= 0) {
      erros.push({ campo: 'professorId', mensagem: 'Professor inválido.' });
    }
  }

  if (erros.length > 0) return { erros, dados: null };
  return { erros, dados: { diaSemana, horaInicio: input.horaInicio, duracaoMin, professorId } };
}

/** Uma grade tem no máximo 21 faixas: até três por dia (manhã, tarde e noite) com horários diferentes todo dia. */
export const MAXIMO_DE_FAIXAS = 21;

/**
 * Uma faixa da grade: nos `dias`, das `inicio` às `fim`, aulas de `duracaoMin` minutos. Os erros saem com o campo
 * prefixado (`prefixo` = "faixas.1." numa grade com várias faixas; vazio no formato de uma faixa só).
 */
function validarFaixa(input, prefixo = '') {
  const erros = [];
  const erro = (campo, mensagem) => erros.push({ campo: `${prefixo}${campo}`, mensagem });
  const faixa = input !== null && typeof input === 'object' ? input : {};
  const dias = Array.isArray(faixa.dias) ? [...new Set(faixa.dias.map(toNumber))] : [];
  if (dias.length === 0 || dias.some((dia) => !Number.isInteger(dia) || dia < 0 || dia > 6)) {
    erro('dias', 'Escolha ao menos um dia da semana.');
  }
  if (!isHora(faixa.inicio)) erro('inicio', 'Informe o horário de início do atendimento.');
  if (!isHora(faixa.fim)) erro('fim', 'Informe o horário de término do atendimento.');
  else if (isHora(faixa.inicio) && faixa.fim <= faixa.inicio) erro('fim', 'O término precisa ser depois do início.');
  const duracaoMin = isVazio(faixa.duracaoMin) ? DURACAO_PADRAO_MIN : toNumber(faixa.duracaoMin);
  if (!Number.isInteger(duracaoMin) || duracaoMin < 15 || duracaoMin > 240) {
    erro('duracaoMin', 'A duração da aula deve ficar entre 15 e 240 minutos.');
  }
  if (erros.length > 0) return { erros, dados: null };

  const dados = { dias: [...dias].sort((a, b) => a - b), inicio: faixa.inicio, fim: faixa.fim, duracaoMin };
  const horarios = gerarGradeDeHorarios(dados);
  if (horarios.length === 0) {
    erro('fim', `Entre o início e o término não cabe uma aula de ${duracaoMin} minutos.`);
    return { erros, dados: null };
  }
  return { erros, dados: { ...dados, horarios } };
}

/** "na quarta-feira", "no sábado". */
const noDia = (dia) => `${dia === 0 || dia === 6 ? 'no' : 'na'} ${NOMES_DIAS[dia]}`;

/** Duas faixas que atendem num mesmo dia, em horas que se cruzam: o primeiro dia em comum, ou undefined. */
function diaEmConflito(a, b) {
  if (!(a.inicio < b.fim && b.inicio < a.fim)) return undefined;
  return a.dias.find((dia) => b.dias.includes(dia));
}

/**
 * RF04 — grade de atendimento de uma vez. Aceita várias faixas, cada uma com os seus dias e horas
 * (`{ faixas: [{ dias, inicio, fim, duracaoMin }, …] }`: ex.: segunda a sexta à tarde e sábado de manhã), ou uma
 * faixa só, no formato antigo (`{ dias, inicio, fim, duracaoMin }`). Faixas que se cruzam no mesmo dia são recusadas.
 * Devolve as faixas normalizadas e todos os horários que elas geram, por dia e hora.
 */
export function validarGrade(input = {}) {
  if (input.faixas === undefined) {
    const { erros, dados } = validarFaixa(input);
    if (erros.length > 0) return { erros, dados: null };
    const { horarios, ...faixa } = dados;
    return { erros, dados: { ...faixa, faixas: [faixa], horarios } };
  }
  if (!Array.isArray(input.faixas) || input.faixas.length === 0) {
    return { erros: [{ campo: 'faixas', mensagem: 'Informe ao menos um período de atendimento.' }], dados: null };
  }
  if (input.faixas.length > MAXIMO_DE_FAIXAS) {
    return { erros: [{ campo: 'faixas', mensagem: `Use no máximo ${MAXIMO_DE_FAIXAS} períodos de atendimento.` }], dados: null };
  }

  const resultados = input.faixas.map((faixa, indice) => validarFaixa(faixa, `faixas.${indice}.`));
  const erros = resultados.flatMap((resultado) => resultado.erros);
  resultados.forEach(({ dados: faixa }, indice) => {
    if (!faixa) return;
    // Só o primeiro conflito de cada faixa: basta para a pessoa ajustar os dias ou as horas.
    for (let anterior = 0; anterior < indice; anterior += 1) {
      const outra = resultados[anterior].dados;
      if (!outra) continue; // período anterior com erro: o erro dele já foi apontado
      const dia = diaEmConflito(faixa, outra);
      if (dia !== undefined) {
        erros.push({
          campo: `faixas.${indice}.inicio`,
          mensagem: `Cruza com o período ${anterior + 1} ${noDia(dia)} (${outra.inicio}–${outra.fim}).`,
        });
        break;
      }
    }
  });
  if (erros.length > 0) return { erros, dados: null };

  const faixas = resultados.map(({ dados: { horarios: _horarios, ...faixa } }) => faixa);
  const horarios = resultados
    .flatMap((resultado) => resultado.dados.horarios)
    .sort((a, b) => a.diaSemana - b.diaSemana || a.horaInicio.localeCompare(b.horaInicio));
  return { erros, dados: { faixas, horarios } };
}
