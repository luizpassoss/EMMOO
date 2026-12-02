import { NOMES_DIAS } from '../utils/datas.js';
import { plural } from '../utils/format.js';
import Campo from './Campo.jsx';
import Icone from './Icone.jsx';

const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0]; // segunda a domingo
export const DURACOES = [30, 45, 50, 60, 90];
/** No máximo 21 períodos (a mesma regra da API): até três por dia, com horários diferentes todo dia. */
export const MAXIMO_DE_FAIXAS = 21;
/** Os nomes que a API usa nas mensagens ("Cruza com o período 1 na quarta-feira"). */
const DIAS_POR_EXTENSO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

let proximaChave = 1;
/** Cada período (na API, "faixa") ganha uma chave só da tela, para a lista do React; ela não vai para a API. */
const comChave = (faixa) => ({ ...faixa, chave: proximaChave++ });

/** Grade sugerida para professor novo: segunda a sexta, das 14:00 às 18:00, aulas de 45 minutos. */
export const GRADE_PADRAO = { faixas: [{ chave: 0, dias: [1, 2, 3, 4, 5], inicio: '14:00', fim: '18:00', duracaoMin: '45' }] };

const paraMinutos = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const paraHora = (minutos) => `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const horasValidas = ({ inicio, fim }) => HORA.test(inicio ?? '') && HORA.test(fim ?? '') && fim > inicio;

/** Horas de início que um período gera num dia (a mesma conta da API): aulas seguidas que terminam até o fim. */
export function horasDaFaixa({ inicio, fim, duracaoMin }) {
  const duracao = Number(duracaoMin);
  if (!HORA.test(inicio ?? '') || !HORA.test(fim ?? '') || !(duracao > 0)) return [];
  const horas = [];
  for (let minuto = paraMinutos(inicio); minuto + duracao <= paraMinutos(fim); minuto += duracao) horas.push(paraHora(minuto));
  return horas;
}

/** "14:00, 14:45 e 15:30". */
const listaComE = (itens) => (itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`);

/** "Seg a Sex" (três ou mais dias seguidos), "Seg, Qua e Sex", "Sáb". */
export function nomeDosDias(dias) {
  const ordem = ORDEM_DIAS.filter((dia) => dias.includes(dia));
  const nomes = ordem.map((dia) => NOMES_DIAS[dia].slice(0, 3));
  const posicoes = ordem.map((dia) => ORDEM_DIAS.indexOf(dia));
  const seguidos = ordem.length >= 3 && posicoes.every((posicao, i) => i === 0 || posicao === posicoes[i - 1] + 1);
  return seguidos ? `${nomes[0]} a ${nomes.at(-1)}` : listaComE(nomes);
}

export const gradeTemDias = (grade) => grade.faixas.some((faixa) => faixa.dias.length > 0);

/** Horários que a grade inteira cria na semana. */
export const totalDaGrade = (grade) =>
  grade.faixas.reduce((soma, faixa) => soma + horasDaFaixa(faixa).length * faixa.dias.length, 0);

/** O que um período vai criar, numa frase — ou o que falta para ele valer. */
export function resumoDaFaixa(faixa, mensagemSemDias = 'Nenhum dia marcado.') {
  if (faixa.dias.length === 0) return mensagemSemDias;
  if (HORA.test(faixa.inicio ?? '') && HORA.test(faixa.fim ?? '') && faixa.fim <= faixa.inicio) {
    return 'O término precisa ser depois do início.';
  }
  const horas = horasDaFaixa(faixa);
  if (horas.length === 0) return `Entre o início e o término não cabe uma aula de ${faixa.duracaoMin} minutos.`;
  const naSemana = horas.length * faixa.dias.length;
  return `${plural(horas.length, 'aula', 'aulas')} por dia (${listaComE(horas)}) — ${plural(naSemana, 'horário', 'horários')} na semana.`;
}

const noDia = (dia) => `${dia === 0 || dia === 6 ? 'no' : 'na'} ${DIAS_POR_EXTENSO[dia]}`;

/** O primeiro período anterior que cruza com este num mesmo dia (a mesma regra e a mesma mensagem da API), ou null. */
export function conflitoDaFaixa(faixas, indice) {
  const faixa = faixas[indice];
  if (!horasValidas(faixa)) return null;
  const dias = [...faixa.dias].sort((a, b) => a - b);
  for (let anterior = 0; anterior < indice; anterior += 1) {
    const outra = faixas[anterior];
    if (!horasValidas(outra) || !(faixa.inicio < outra.fim && outra.inicio < faixa.fim)) continue;
    const dia = dias.find((item) => outra.dias.includes(item));
    if (dia !== undefined) return `Cruza com o período ${anterior + 1} ${noDia(dia)} (${outra.inicio}–${outra.fim}).`;
  }
  return null;
}

/** Sugestão para um período novo: o dia do fim de semana ainda sem horário (sábado, depois domingo), de manhã. */
export function novaFaixa(grade) {
  const usados = grade.faixas.flatMap((faixa) => faixa.dias);
  const dia = [6, 0].find((item) => !usados.includes(item));
  return comChave({
    dias: dia === undefined ? [] : [dia],
    inicio: '08:00',
    fim: '12:00',
    duracaoMin: grade.faixas[0]?.duracaoMin ?? '45',
  });
}

/** Corpo da grade para a API: os períodos na ordem da tela (os erros voltam com o número de cada um). */
export const gradeParaApi = (grade) => ({
  faixas: grade.faixas.map(({ dias, inicio, fim, duracaoMin }) => ({
    dias: [...dias].sort((a, b) => a - b),
    inicio,
    fim,
    duracaoMin: Number(duracaoMin),
  })),
});

const ordemNaSemana = (faixa) => Math.min(...faixa.dias.map((dia) => ORDEM_DIAS.indexOf(dia)));

/**
 * A grade (os períodos) dos horários que o professor já tem, para alterá-la: em cada dia, horários seguidos com a
 * mesma duração formam um período, e dias com o mesmo período se juntam. Salva sem mudanças, refaz os mesmos horários.
 */
export function gradeDosHorarios(horarios) {
  const blocos = [];
  const ordenados = [...horarios].sort((a, b) => a.diaSemana - b.diaSemana || a.horaInicio.localeCompare(b.horaInicio));
  for (const horario of ordenados) {
    const fim = paraHora(Math.min(paraMinutos(horario.horaInicio) + horario.duracaoMin, 23 * 60 + 59));
    const ultimo = blocos.at(-1);
    const continua =
      ultimo?.dia === horario.diaSemana && ultimo.fim === horario.horaInicio && ultimo.duracaoMin === horario.duracaoMin;
    if (continua) ultimo.fim = fim;
    else blocos.push({ dia: horario.diaSemana, inicio: horario.horaInicio, fim, duracaoMin: horario.duracaoMin });
  }
  const faixas = [];
  for (const { dia, inicio, fim, duracaoMin } of blocos) {
    const igual = faixas.find((faixa) => faixa.inicio === inicio && faixa.fim === fim && faixa.duracaoMin === String(duracaoMin));
    if (igual) igual.dias.push(dia);
    else faixas.push(comChave({ dias: [dia], inicio, fim, duracaoMin: String(duracaoMin) }));
  }
  faixas.sort((a, b) => ordemNaSemana(a) - ordemNaSemana(b) || a.inicio.localeCompare(b.inicio));
  return { faixas };
}

/** Depois de trocar a grade: o total da semana e, se houver, as aulas já marcadas que ficaram fora dela. */
export function resumoDaTroca({ horarios = [], aulasForaDaGrade = 0 }) {
  const total = `Horários de atendimento: ${plural(horarios.length, 'horário', 'horários')} por semana.`;
  if (aulasForaDaGrade === 0) return total;
  const fora = plural(aulasForaDaGrade, 'aula já marcada ficou', 'aulas já marcadas ficaram');
  return `${total} ${fora} fora deles e ${aulasForaDaGrade === 1 ? 'continua' : 'continuam'} na agenda.`;
}

/** Uma grade nova (a sugerida), com chave própria: para professor que ainda não tem horários. */
export const novaGrade = () => ({ faixas: GRADE_PADRAO.faixas.map(({ chave: _chave, ...faixa }) => comChave(faixa)) });

const CAMPOS_DA_FAIXA = ['dias', 'inicio', 'fim', 'duracaoMin'];

/**
 * Erros da API para a grade: "horarios.faixas.1.fim" (no cadastro do professor) ou "faixas.1.fim" (na troca da grade)
 * vão para o período 2; os do formato de um período só ("fim", "horarios.fim") vão para o primeiro; "faixas", para a
 * grade toda. Devolve { geral?, faixas: [{ campo: mensagem }] }.
 */
export function errosDaGrade(erros = {}) {
  const resultado = { faixas: [] };
  const daFaixa = (indice) => {
    resultado.faixas[indice] ??= {};
    return resultado.faixas[indice];
  };
  for (const [campo, mensagem] of Object.entries(erros)) {
    const nome = campo.replace(/^horarios\./, '');
    const partes = /^faixas\.(\d+)\.(\w+)$/.exec(nome);
    if (partes) daFaixa(Number(partes[1]))[partes[2]] = mensagem;
    else if (CAMPOS_DA_FAIXA.includes(nome)) daFaixa(0)[nome] = mensagem;
    else if (nome === 'faixas') resultado.geral = mensagem;
  }
  return resultado;
}

/**
 * RF04 — grade de atendimento do professor em períodos: cada um com seus dias, das … às …, e a duração das aulas.
 * Assim, sábado de manhã (ou a segunda à noite) pode ter horários diferentes dos outros dias.
 * Controlado: `valor` = { faixas: [{ chave, dias: number[], inicio, fim, duracaoMin }] }; `erros` = errosDaGrade(…).
 * `mensagemSemDias`: o que dizer quando o único período não tem dia marcado.
 */
export default function GradeDeHorarios({ valor, onChange, erros = {}, mensagemSemDias }) {
  const { faixas } = valor;
  const varias = faixas.length > 1;
  const mudarFaixas = (novas) => onChange({ ...valor, faixas: novas });
  const alterar = (indice, mudancas) => mudarFaixas(faixas.map((faixa, i) => (i === indice ? { ...faixa, ...mudancas } : faixa)));
  function alternarDia(indice, dia) {
    const { dias } = faixas[indice];
    alterar(indice, { dias: dias.includes(dia) ? dias.filter((item) => item !== dia) : [...dias, dia] });
  }

  return (
    <div className="grade-horarios">
      {faixas.map((faixa, indice) => {
        const errosDaFaixa = erros.faixas?.[indice] ?? {};
        const conflito = conflitoDaFaixa(faixas, indice);
        const duracoes = [...new Set([...DURACOES, Number(faixa.duracaoMin)])].sort((a, b) => a - b);
        return (
          <fieldset key={faixa.chave} className={`faixa-horario${varias ? ' faixa-horario-varias' : ''}`}>
            <legend className={varias ? 'faixa-titulo' : 'sr-only'}>{varias ? `Período ${indice + 1}` : 'Período de atendimento'}</legend>
            {varias && (
              <button
                type="button"
                className="botao-icone discreto faixa-remover"
                aria-label={`Remover o período ${indice + 1}`}
                title="Remover este período"
                onClick={() => mudarFaixas(faixas.filter((_, i) => i !== indice))}
              >
                <Icone nome="fechar" tamanho={16} />
              </button>
            )}
            <fieldset className="campo">
              <legend>Dias de atendimento</legend>
              <div className="dias-semana">
                {ORDEM_DIAS.map((dia) => {
                  const marcado = faixa.dias.includes(dia);
                  return (
                    <label key={dia} className={`dia-semana${marcado ? ' ativo' : ''}`} title={NOMES_DIAS[dia]}>
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={marcado}
                        onChange={() => alternarDia(indice, dia)}
                        aria-label={NOMES_DIAS[dia]}
                      />
                      {NOMES_DIAS[dia].slice(0, 3)}
                    </label>
                  );
                })}
              </div>
              {errosDaFaixa.dias && <small className="erro-campo">{errosDaFaixa.dias}</small>}
            </fieldset>
            <div className="grade grade-horas">
              <Campo rotulo="Das" erro={errosDaFaixa.inicio}>
                <input type="time" value={faixa.inicio} onChange={(e) => alterar(indice, { inicio: e.target.value })} />
              </Campo>
              <Campo rotulo="Até" erro={errosDaFaixa.fim}>
                <input type="time" value={faixa.fim} onChange={(e) => alterar(indice, { fim: e.target.value })} />
              </Campo>
              <Campo rotulo="Cada aula" erro={errosDaFaixa.duracaoMin}>
                <select value={faixa.duracaoMin} onChange={(e) => alterar(indice, { duracaoMin: e.target.value })}>
                  {duracoes.map((minutos) => (
                    <option key={minutos} value={minutos}>
                      {minutos} min
                    </option>
                  ))}
                </select>
              </Campo>
            </div>
            {/* Um período só: o resumo fala por si (e é anunciado). Com vários, o total da semana é que é anunciado. */}
            <p className={`${conflito ? 'erro-campo' : 'dica-campo'} grade-resumo`} aria-live={varias ? undefined : 'polite'}>
              {conflito ?? resumoDaFaixa(faixa, varias ? undefined : mensagemSemDias)}
            </p>
          </fieldset>
        );
      })}

      {erros.geral && <small className="erro-campo">{erros.geral}</small>}
      <div className="faixa-acoes">
        {faixas.length < MAXIMO_DE_FAIXAS && (
          <button type="button" className="botao-link" onClick={() => mudarFaixas([...faixas, novaFaixa(valor)])}>
            <Icone nome="mais" tamanho={16} />
            Adicionar período
          </button>
        )}
        <small className="dica-campo" aria-live={varias ? 'polite' : undefined}>
          {varias
            ? `Ao todo, ${plural(totalDaGrade(valor), 'horário', 'horários')} na semana.`
            : 'Para horários diferentes em outros dias, como sábado de manhã.'}
        </small>
      </div>
    </div>
  );
}
