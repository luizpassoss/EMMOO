import { useId, useState } from 'react';
import { NOMES_DIAS } from '../utils/datas.js';
import { plural } from '../utils/format.js';
import Icone from './Icone.jsx';

export const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0]; // segunda a domingo
const DIAS_UTEIS = [1, 2, 3, 4, 5];
const FIM_DE_SEMANA = [6, 0];
export const DURACOES = [30, 45, 50, 60, 90];
/** Até três horários por dia (manhã, tarde e noite): 7 × 3 = 21, o limite de períodos da API. */
export const MAXIMO_POR_DIA = 3;
/** Os nomes que as mensagens usam ("os horários da segunda", "do sábado"). */
const DIAS_MINUSCULOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const ehFimDeSemana = (dia) => FIM_DE_SEMANA.includes(dia);
const deDia = (dia) => `${ehFimDeSemana(dia) ? 'do' : 'da'} ${DIAS_MINUSCULOS[dia]}`;

let proximaChave = 1;
/** Cada horário ganha uma chave só da tela (para a lista do React e para achar o erro da API); ela não vai para a API. */
const novoIntervalo = ({ inicio, fim, duracaoMin }) => ({ chave: proximaChave++, inicio, fim, duracaoMin: String(duracaoMin) });

const MANHA = { inicio: '08:00', fim: '12:00' };
const TARDE = { inicio: '14:00', fim: '18:00' };
const NOITE = { inicio: '19:00', fim: '21:00' };

const paraMinutos = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const paraHora = (minutos) => `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const horasValidas = ({ inicio, fim }) => HORA.test(inicio ?? '') && HORA.test(fim ?? '') && fim > inicio;
const cruzam = (a, b) => horasValidas(a) && horasValidas(b) && a.inicio < b.fim && b.inicio < a.fim;

/** Horas de início que um horário gera num dia (a mesma conta da API): aulas seguidas que terminam até o fim. */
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

/*
 * A grade na tela: os sete dias, de segunda a domingo, cada um ligado ou não e com os seus horários —
 * { dias: [{ dia, ativo, intervalos: [{ chave, inicio, fim, duracaoMin }] }] }. Assim o sábado (ou qualquer dia) tem
 * horários próprios. Desligar um dia guarda os horários dele enquanto se edita: ligar de novo os traz de volta.
 */
const gradeVazia = () => ({ dias: ORDEM_DIAS.map((dia) => ({ dia, ativo: false, intervalos: [] })) });

/** Grade sugerida para professor novo: segunda a sexta, das 14:00 às 18:00, aulas de 45 minutos; fim de semana livre. */
export const GRADE_PADRAO = Object.freeze({
  dias: ORDEM_DIAS.map((dia) => ({
    dia,
    ativo: DIAS_UTEIS.includes(dia),
    intervalos: DIAS_UTEIS.includes(dia) ? [{ chave: `padrao-${dia}`, ...TARDE, duracaoMin: '45' }] : [],
  })),
});

/** Uma grade nova (a sugerida), com chaves próprias: para professor que ainda não tem horários. */
export const novaGrade = () => ({
  dias: GRADE_PADRAO.dias.map((item) => ({ ...item, intervalos: item.intervalos.map(novoIntervalo) })),
});

const intervalosAtivos = (grade) => grade.dias.filter((item) => item.ativo).flatMap((item) => item.intervalos);

export const gradeTemDias = (grade) => grade.dias.some((item) => item.ativo && item.intervalos.length > 0);

/** Horários que a grade inteira cria na semana. */
export const totalDaGrade = (grade) => intervalosAtivos(grade).reduce((soma, item) => soma + horasDaFaixa(item).length, 0);

/**
 * A grade dos horários que o professor já tem, para alterá-la: em cada dia, horários seguidos com a mesma duração
 * formam um só ("das 14:00 às 18:00"). Salva sem mudanças, refaz os mesmos horários.
 */
export function gradeDosHorarios(horarios) {
  const grade = gradeVazia();
  const ordenados = [...horarios].sort((a, b) => a.diaSemana - b.diaSemana || a.horaInicio.localeCompare(b.horaInicio));
  for (const horario of ordenados) {
    const doDia = grade.dias.find((item) => item.dia === horario.diaSemana);
    if (!doDia) continue;
    const fim = paraHora(Math.min(paraMinutos(horario.horaInicio) + horario.duracaoMin, 23 * 60 + 59));
    const ultimo = doDia.intervalos.at(-1);
    if (ultimo?.fim === horario.horaInicio && ultimo.duracaoMin === String(horario.duracaoMin)) ultimo.fim = fim;
    else doDia.intervalos.push(novoIntervalo({ inicio: horario.horaInicio, fim, duracaoMin: horario.duracaoMin }));
    doDia.ativo = true;
  }
  return grade;
}

/**
 * Os horários da grade como a API os recebe ("faixas"): o mesmo horário em vários dias vira uma faixa só
 * (Seg a Sex, 14:00–18:00). `origens` guarda as chaves dos horários da tela de cada faixa, para o erro voltar ao lugar.
 */
export function faixasDaGrade(grade) {
  const faixas = [];
  for (const { dia, ativo, intervalos } of grade.dias) {
    if (!ativo) continue;
    for (const intervalo of [...intervalos].sort((a, b) => a.inicio.localeCompare(b.inicio))) {
      const { inicio, fim } = intervalo;
      const duracaoMin = Number(intervalo.duracaoMin);
      const igual = faixas.find((faixa) => faixa.inicio === inicio && faixa.fim === fim && faixa.duracaoMin === duracaoMin);
      if (igual) {
        igual.dias.push(dia);
        igual.origens.push(intervalo.chave);
      } else faixas.push({ dias: [dia], inicio, fim, duracaoMin, origens: [intervalo.chave] });
    }
  }
  return faixas;
}

/** Corpo da grade para a API. */
export const gradeParaApi = (grade) => ({
  faixas: faixasDaGrade(grade).map(({ dias, inicio, fim, duracaoMin }) => ({
    dias: [...dias].sort((a, b) => a - b),
    inicio,
    fim,
    duracaoMin,
  })),
});

/** O que impede um horário do dia de valer (incompleto, invertido, sem lugar para uma aula, cruzando outro), ou null. */
export function problemaDoIntervalo(intervalos, indice) {
  const intervalo = intervalos[indice];
  if (!HORA.test(intervalo.inicio ?? '') || !HORA.test(intervalo.fim ?? '')) return 'Informe o início e o término.';
  if (intervalo.fim <= intervalo.inicio) return 'O término precisa ser depois do início.';
  if (horasDaFaixa(intervalo).length === 0) {
    return `Entre ${intervalo.inicio} e ${intervalo.fim} não cabe uma aula de ${intervalo.duracaoMin} minutos.`;
  }
  const outro = intervalos.slice(0, indice).find((anterior) => cruzam(anterior, intervalo));
  return outro ? `Cruza com o horário das ${outro.inicio} às ${outro.fim}.` : null;
}

/** O primeiro problema da grade, para dizer antes de salvar ("Sábado: o término precisa ser…"), ou null. */
export function problemaDaGrade(grade) {
  for (const { dia, ativo, intervalos } of grade.dias) {
    if (!ativo) continue;
    for (let indice = 0; indice < intervalos.length; indice += 1) {
      const problema = problemaDoIntervalo(intervalos, indice);
      if (problema) return `${NOMES_DIAS[dia]}: ${problema.charAt(0).toLowerCase()}${problema.slice(1)}`;
    }
  }
  return null;
}

/** "5 aulas: 14:00, 14:45, 15:30, 16:15 e 17:00". */
export function resumoDoIntervalo(intervalo) {
  const horas = horasDaFaixa(intervalo);
  return `${plural(horas.length, 'aula', 'aulas')}: ${listaComE(horas)}`;
}

/** As durações de aula que os dias que atendem usam: uma só, o comum; mais de uma, quando um dia é diferente. */
export const duracoesDaGrade = (grade) => [...new Set(intervalosAtivos(grade).map((item) => String(item.duracaoMin)))];

/** A duração das aulas que a grade já usa (para os horários novos), ou 45 minutos. */
const duracaoDaGrade = (grade) => intervalosAtivos(grade)[0]?.duracaoMin ?? '45';

/**
 * Ao ligar um dia: os horários do dia do mesmo tipo mais próximo que já atende (a terça repete a segunda; o domingo, o
 * sábado). Sem nenhum, a tarde nos dias úteis e a manhã no fim de semana — que costuma ter horário diferente.
 */
export function sugestaoParaODia(grade, dia, duracaoMin = duracaoDaGrade(grade)) {
  const posicao = ORDEM_DIAS.indexOf(dia);
  const distancia = (item) => Math.abs(ORDEM_DIAS.indexOf(item.dia) - posicao);
  const parecidos = grade.dias.filter(
    (item) => item.ativo && item.intervalos.length > 0 && item.dia !== dia && ehFimDeSemana(item.dia) === ehFimDeSemana(dia),
  );
  // O mais perto; no empate, o de antes (a quarta, entre a terça e a quinta, repete a terça).
  const vizinho = parecidos.sort((a, b) => distancia(a) - distancia(b) || ORDEM_DIAS.indexOf(a.dia) - ORDEM_DIAS.indexOf(b.dia))[0];
  if (vizinho) return vizinho.intervalos.map(novoIntervalo);
  return [novoIntervalo({ ...(ehFimDeSemana(dia) ? MANHA : TARDE), duracaoMin })];
}

/** Mais um horário no dia: a manhã, a tarde ou a noite que ainda estiver livre; senão, uma hora depois do último. */
export function proximoIntervalo(intervalos) {
  const duracaoMin = intervalos.at(-1)?.duracaoMin ?? '45';
  const livre = [MANHA, TARDE, NOITE].find((opcao) => !intervalos.some((item) => cruzam(item, opcao)));
  if (livre) return novoIntervalo({ ...livre, duracaoMin });
  const ultimoFim = intervalos.filter(horasValidas).reduce((maior, item) => (item.fim > maior ? item.fim : maior), '00:00');
  const inicio = paraMinutos(ultimoFim);
  return novoIntervalo({ inicio: paraHora(inicio), fim: paraHora(Math.min(inicio + 60, 23 * 60 + 59)), duracaoMin });
}

/** Os horários de um dia copiados para outros (que passam a atender, com os mesmos horários). */
export function copiarHorarios(grade, origem, destinos) {
  const fonte = grade.dias.find((item) => item.dia === origem);
  return {
    ...grade,
    dias: grade.dias.map((item) =>
      destinos.includes(item.dia) && item.dia !== origem
        ? { ...item, ativo: true, intervalos: fonte.intervalos.map(novoIntervalo) }
        : item,
    ),
  };
}

/** Depois de trocar a grade: o total da semana e, se houver, as aulas já marcadas que ficaram fora dela. */
export function resumoDaTroca({ horarios = [], aulasForaDaGrade = 0 }) {
  const total = `Horários de atendimento: ${plural(horarios.length, 'horário', 'horários')} por semana.`;
  if (aulasForaDaGrade === 0) return total;
  const fora = plural(aulasForaDaGrade, 'aula já marcada ficou', 'aulas já marcadas ficaram');
  return `${total} ${fora} fora deles e ${aulasForaDaGrade === 1 ? 'continua' : 'continuam'} na agenda.`;
}

const CAMPOS_DO_HORARIO = ['dias', 'inicio', 'fim', 'duracaoMin'];

/**
 * Erros da API para a grade (`grade` = a que foi enviada): "horarios.faixas.1.fim" (no cadastro do professor) ou
 * "faixas.1.fim" (na troca da grade) vão para os horários da tela que formaram a faixa 1; os do formato de um horário
 * só ("fim"), para os da primeira; "faixas", para a grade toda.
 * Devolve { geral?, intervalos: { [chave]: { campo: mensagem } } }.
 */
export function errosDaGrade(erros = {}, grade = null) {
  const resultado = { intervalos: {} };
  const faixas = grade ? faixasDaGrade(grade) : [];
  const marcar = (indice, campo, mensagem) => {
    const origens = faixas[indice]?.origens ?? [];
    if (origens.length === 0) resultado.geral = mensagem;
    for (const chave of origens) {
      resultado.intervalos[chave] ??= {};
      resultado.intervalos[chave][campo] = mensagem;
    }
  };
  for (const [campo, mensagem] of Object.entries(erros)) {
    const nome = campo.replace(/^horarios\./, '');
    const partes = /^faixas\.(\d+)\.(\w+)$/.exec(nome);
    if (partes) marcar(Number(partes[1]), partes[2], mensagem);
    else if (CAMPOS_DO_HORARIO.includes(nome)) marcar(0, nome, mensagem);
    else if (nome === 'faixas') resultado.geral = mensagem;
  }
  return resultado;
}

/** Copiar os horários de um dia: para quais dias, com atalhos (dias úteis, fim de semana, todos). */
function CopiarHorarios({ origem, onCopiar, onCancelar }) {
  const [destinos, setDestinos] = useState([]);
  const marcarSo = (dias) => setDestinos(dias.filter((dia) => dia !== origem));
  const alternar = (dia) => setDestinos((atual) => (atual.includes(dia) ? atual.filter((item) => item !== dia) : [...atual, dia]));
  return (
    <div className="copiar-horarios" role="group" aria-label={`Copiar os horários ${deDia(origem)} para`}>
      <p className="copiar-titulo">Copiar estes horários para:</p>
      <div className="dias-semana dias-semana-6">
        {ORDEM_DIAS.filter((dia) => dia !== origem).map((dia) => {
          const marcado = destinos.includes(dia);
          return (
            <label key={dia} className={`dia-semana${marcado ? ' ativo' : ''}`} title={NOMES_DIAS[dia]}>
              <input
                type="checkbox"
                className="sr-only"
                checked={marcado}
                onChange={() => alternar(dia)}
                aria-label={NOMES_DIAS[dia]}
              />
              {NOMES_DIAS[dia].slice(0, 3)}
            </label>
          );
        })}
      </div>
      <div className="copiar-atalhos">
        <button type="button" className="botao-link" onClick={() => marcarSo(DIAS_UTEIS)}>
          Dias úteis
        </button>
        <button type="button" className="botao-link" onClick={() => marcarSo(FIM_DE_SEMANA)}>
          Fim de semana
        </button>
        <button type="button" className="botao-link" onClick={() => marcarSo(ORDEM_DIAS)}>
          Todos
        </button>
      </div>
      <div className="botoes">
        <button
          type="button"
          className="botao botao-primario botao-compacto"
          disabled={destinos.length === 0}
          onClick={() => onCopiar(destinos)}
        >
          Copiar
        </button>
        <button type="button" className="botao botao-fantasma botao-compacto" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** "Diferente por dia", no seletor de duração do topo: cada horário ganha o seu. */
const POR_DIA = 'por-dia';

/** As durações para escolher, com a que já está em uso (ex.: 40 min, vinda de horários antigos). */
const opcoesDeDuracao = (atual) =>
  [...new Set([...DURACOES, Number(atual)])].filter((minutos) => minutos > 0).sort((a, b) => a - b);

/**
 * Um horário do dia, numa linha: das … às …, quantas aulas cabem (as horas, ao passar o mouse) e, se a duração
 * varia por dia, a duração dele. Embaixo, só quando há: o que falta para valer.
 */
function Intervalo({ intervalo, problema, erros, comDuracao, removivel, onAlterar, onRemover }) {
  const mensagem = problema ?? erros.inicio ?? erros.fim ?? erros.duracaoMin ?? erros.dias;
  const aulas = horasDaFaixa(intervalo).length;
  return (
    <div className="intervalo">
      <div className="intervalo-campos">
        <input
          type="time"
          aria-label="Das"
          value={intervalo.inicio}
          aria-invalid={Boolean(erros.inicio) || undefined}
          onChange={(e) => onAlterar({ inicio: e.target.value })}
        />
        <span className="intervalo-separador" aria-hidden="true">
          –
        </span>
        <input
          type="time"
          aria-label="Até"
          value={intervalo.fim}
          aria-invalid={Boolean(erros.fim) || undefined}
          onChange={(e) => onAlterar({ fim: e.target.value })}
        />
        {comDuracao && (
          <select
            aria-label="Cada aula"
            title="Duração de cada aula"
            value={intervalo.duracaoMin}
            aria-invalid={Boolean(erros.duracaoMin) || undefined}
            onChange={(e) => onAlterar({ duracaoMin: e.target.value })}
          >
            {opcoesDeDuracao(intervalo.duracaoMin).map((minutos) => (
              <option key={minutos} value={minutos}>
                {minutos} min
              </option>
            ))}
          </select>
        )}
        {!mensagem && aulas > 0 && (
          <span className="intervalo-aulas" title={resumoDoIntervalo(intervalo)}>
            {plural(aulas, 'aula', 'aulas')}
          </span>
        )}
        {removivel && (
          <button
            type="button"
            className="botao-icone discreto intervalo-remover"
            aria-label={`Remover o horário das ${intervalo.inicio} às ${intervalo.fim}`}
            title="Remover este horário"
            onClick={onRemover}
          >
            <Icone nome="fechar" tamanho={15} />
          </button>
        )}
      </div>
      {mensagem && <small className="erro-campo">{mensagem}</small>}
    </div>
  );
}

/**
 * RF04 — grade de atendimento do professor, dia a dia: uma linha por dia, com o interruptor, os horários (até três:
 * manhã, tarde e noite) e quantas aulas cabem; "+" acrescenta um horário e "copiar" repete o dia em outros. A
 * duração das aulas fica uma vez só, no topo — ou "Diferente por dia", quando o sábado tem aulas de 1 hora, por
 * exemplo. Controlado: `valor` = { dias: [...] }; `erros` = errosDaGrade(…). `mensagemSemDias`: quando ninguém atende.
 */
export default function GradeDeHorarios({ valor, onChange, erros = {}, mensagemSemDias = 'Nenhum dia com atendimento.' }) {
  const [copiando, setCopiando] = useState(null); // o dia cujos horários estão sendo copiados
  const [porDia, setPorDia] = useState(false); // escolheu "Diferente por dia"
  const [duracaoEscolhida, setDuracaoEscolhida] = useState(null); // vale para os dias ligados depois
  const idDuracao = useId();

  const usadas = duracoesDaGrade(valor);
  const variada = porDia || usadas.length > 1;
  const duracao = usadas.length === 1 ? usadas[0] : (duracaoEscolhida ?? '45');

  const mudarDia = (dia, mudar) => onChange({ ...valor, dias: valor.dias.map((item) => (item.dia === dia ? mudar(item) : item)) });
  function alternarDia(dia) {
    mudarDia(dia, (item) => {
      if (item.ativo) return { ...item, ativo: false };
      const intervalos = item.intervalos.length > 0 ? item.intervalos : sugestaoParaODia(valor, dia, duracao);
      return { ...item, ativo: true, intervalos };
    });
    if (copiando === dia) setCopiando(null);
  }
  function escolherDuracao(escolha) {
    if (escolha === POR_DIA) {
      setPorDia(true);
      return;
    }
    setPorDia(false);
    setDuracaoEscolhida(escolha);
    onChange({
      ...valor,
      dias: valor.dias.map((item) => ({
        ...item,
        intervalos: item.intervalos.map((intervalo) => ({ ...intervalo, duracaoMin: escolha })),
      })),
    });
  }
  const alterarIntervalo = (dia, chave, mudancas) =>
    mudarDia(dia, (item) => ({
      ...item,
      intervalos: item.intervalos.map((intervalo) => (intervalo.chave === chave ? { ...intervalo, ...mudancas } : intervalo)),
    }));
  const removerIntervalo = (dia, chave) =>
    mudarDia(dia, (item) => ({ ...item, intervalos: item.intervalos.filter((intervalo) => intervalo.chave !== chave) }));
  // O horário novo entra na ordem do dia (a manhã antes da tarde).
  const acrescentarIntervalo = (dia) =>
    mudarDia(dia, (item) => ({
      ...item,
      intervalos: [...item.intervalos, proximoIntervalo(item.intervalos)].sort((a, b) => a.inicio.localeCompare(b.inicio)),
    }));
  function copiar(destinos) {
    onChange(copiarHorarios(valor, copiando, destinos));
    setCopiando(null);
  }

  return (
    <div className="grade-horarios">
      <div className="semana-horarios">
        <div className="grade-cabecalho">
          <div className="grade-duracao">
            <label htmlFor={idDuracao}>Duração das aulas</label>
            <select id={idDuracao} value={variada ? POR_DIA : duracao} onChange={(e) => escolherDuracao(e.target.value)}>
              {opcoesDeDuracao(duracao).map((minutos) => (
                <option key={minutos} value={minutos}>
                  {minutos} min
                </option>
              ))}
              <option value={POR_DIA}>Diferente por dia</option>
            </select>
          </div>
          <small className="grade-total" aria-live="polite">
            {gradeTemDias(valor) ? `${plural(totalDaGrade(valor), 'horário', 'horários')} na semana` : mensagemSemDias}
          </small>
        </div>
        {valor.dias.map(({ dia, ativo, intervalos }) => (
          <div key={dia} className={`dia-horarios${ativo ? ' ativo' : ''}`} role="group" aria-label={NOMES_DIAS[dia]}>
            <label className="dia-horarios-nome">
              <input
                type="checkbox"
                className="interruptor"
                checked={ativo}
                onChange={() => alternarDia(dia)}
                aria-label={NOMES_DIAS[dia]}
              />
              <span>{NOMES_DIAS[dia]}</span>
            </label>
            {ativo ? (
              <>
                <div className="dia-horarios-corpo">
                  {intervalos.map((intervalo, indice) => (
                    <Intervalo
                      key={intervalo.chave}
                      intervalo={intervalo}
                      problema={problemaDoIntervalo(intervalos, indice)}
                      erros={erros.intervalos?.[intervalo.chave] ?? {}}
                      comDuracao={variada}
                      removivel={intervalos.length > 1}
                      onAlterar={(mudancas) => alterarIntervalo(dia, intervalo.chave, mudancas)}
                      onRemover={() => removerIntervalo(dia, intervalo.chave)}
                    />
                  ))}
                </div>
                <div className="dia-horarios-acoes">
                  <button
                    type="button"
                    className="botao-icone discreto"
                    aria-label="Outro horário"
                    title={intervalos.length < MAXIMO_POR_DIA ? 'Outro horário neste dia' : 'No máximo três horários por dia'}
                    disabled={intervalos.length >= MAXIMO_POR_DIA}
                    onClick={() => acrescentarIntervalo(dia)}
                  >
                    <Icone nome="mais" tamanho={17} />
                  </button>
                  <button
                    type="button"
                    className={`botao-icone discreto${copiando === dia ? ' ativo' : ''}`}
                    aria-label="Copiar para outros dias"
                    title="Copiar para outros dias"
                    aria-expanded={copiando === dia}
                    onClick={() => setCopiando(copiando === dia ? null : dia)}
                  >
                    <Icone nome="copiar" tamanho={16} />
                  </button>
                </div>
                {copiando === dia && <CopiarHorarios origem={dia} onCopiar={copiar} onCancelar={() => setCopiando(null)} />}
              </>
            ) : (
              <span className="dia-horarios-folga">Sem atendimento</span>
            )}
          </div>
        ))}
      </div>
      {erros.geral && <small className="erro-campo">{erros.geral}</small>}
    </div>
  );
}
