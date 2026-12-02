import {
  ausenciaNaData,
  encontrarAulaEmConflito,
  feriadoNaData,
  gerarDatasSemanais,
  jaComecou,
  PERIODO_MAXIMO_DIAS,
  porDataEHora,
  SEM_AUSENCIAS,
} from '../../domain/agenda.js';
import { avisoNoPrazo, dataNoPrazoDaReposicao, horasAteAAula, prazoDaReposicao } from '../../domain/reposicoes.js';
import { diaDaSemana, formatarDataBR, horaAtual, hojeISO } from '../../shared/datas.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { assertValid, parseId, parseIdOpcional, validarPeriodo } from '../../shared/validation.js';
import { DURACAO_PADRAO_MIN } from '../planos/plano.validator.js';
import { createEnriquecedorDeAulas, resumoDaAula } from './aulaEnriquecida.js';
import { validarAgendamento, validarDiario, validarPresenca, validarRemarcacao, validarTrocaDeProfessor } from './aula.validator.js';

/** "AAAA-MM-DDTHH:MM" → "12/10/2026 às 14:00". */
const dataHoraBR = (texto) => `${formatarDataBR(texto.slice(0, 10))} às ${texto.slice(11, 16)}`;

function descreverConflito(nova, existente, quem) {
  return `${formatarDataBR(nova.data)} às ${nova.hora}: ${quem} já tem aula das ${existente.hora} (${existente.duracaoMin} min).`;
}

/** "O(a) professor(a) estará ausente em 12/10/2026 (Férias)." */
const professorAusente = (data, ausencia) =>
  `O(a) professor(a) estará ausente em ${formatarDataBR(data)}${ausencia.motivo ? ` (${ausencia.motivo})` : ''}.`;

/** Por que nenhuma data da série serve: o feriado ou a ausência (uma data) ou o que cobre todas (várias). */
function semDatas(todasAsDatas, feriados, ausente) {
  const [primeira] = todasAsDatas;
  if (todasAsDatas.length === 1) {
    const feriado = feriadoNaData(primeira, feriados);
    if (feriado) return `${formatarDataBR(primeira)} é "${feriado.descricao}": não há aula nesse dia.`;
    return professorAusente(primeira, ausente(primeira));
  }
  return todasAsDatas.some(ausente)
    ? 'Todas as datas caem em feriados, recessos ou ausências do professor.'
    : 'Todas as datas caem em feriados ou recessos da escola.';
}

/** O primeiro conflito descrito e, se houver, quantas outras datas também conflitam. */
function mensagemDosConflitos(conflitos) {
  const restantes = conflitos.length - 1;
  if (restantes === 0) return conflitos[0];
  return `${conflitos[0]} ${restantes === 1 ? 'Outra data também conflita.' : `Outras ${restantes} datas também conflitam.`}`;
}

/**
 * A aula semanal a partir desta: as aulas agendadas do mesmo aluno, com o mesmo professor, no mesmo dia da semana e
 * horário, desta data em diante e que ainda não começaram (`lista`: as aulas do aluno).
 */
function serieDaAula(aula, lista, quando) {
  const dia = diaDaSemana(aula.data);
  return lista.filter(
    (outra) =>
      outra.professorId === aula.professorId &&
      outra.status === 'agendada' &&
      outra.hora === aula.hora &&
      outra.data >= aula.data &&
      diaDaSemana(outra.data) === dia &&
      !jaComecou(outra, quando),
  );
}

/**
 * Casos de uso das aulas: agenda por papel, agendamento (RF05, RN08–RN10), cancelamento, aviso de falta (RF06),
 * presença (RF08) e diário (RF09). `reposicoes` informa se uma aula perdida pode ser reposta (RF07).
 */
export function createAulaService({
  aulas,
  alunos,
  planos,
  usuarios,
  feriados,
  solicitacoes,
  diarios,
  reposicoes,
  ausencias = SEM_AUSENCIAS,
  hoje = hojeISO,
  agora = horaAtual,
}) {
  const enriquecer = createEnriquecedorDeAulas({ alunos, usuarios, solicitacoes, diarios });
  const momento = () => ({ hoje: hoje(), agora: agora() });

  /** Cada papel enxerga só a sua parte da agenda (RN01–RN03). */
  async function filtroPorPapel(query, usuario) {
    if (usuario.papel === 'professor') return { professorId: usuario.id };
    if (usuario.papel === 'responsavel') {
      const dependentes = await alunos.list({ usuarioRespId: usuario.id });
      return { alunoIds: dependentes.map((aluno) => aluno.id) };
    }
    return {
      professorId: parseIdOpcional(query.professorId, 'professorId'),
      alunoId: parseIdOpcional(query.alunoId, 'alunoId'),
    };
  }

  /**
   * A aula, se o usuário pode vê-la: professor, as próprias (RN02); responsável, as dos dependentes (RN03 —
   * e sem revelar que a aula de outro aluno existe); coordenação, todas.
   */
  async function aulaDoUsuario(id, usuario) {
    const aula = await aulas.findById(parseId(id));
    if (!aula) throw new NotFoundError('Aula não encontrada.');
    if (usuario.papel === 'professor' && aula.professorId !== usuario.id) {
      throw new ForbiddenError('Professores só acessam as próprias aulas.');
    }
    if (usuario.papel === 'responsavel') {
      const aluno = await alunos.findById(aula.alunoId);
      if (aluno?.usuarioRespId !== usuario.id) throw new NotFoundError('Aula não encontrada.');
    }
    return aula;
  }

  async function garantirReferencias({ alunoId, professorId }) {
    const [aluno, professor] = await Promise.all([alunos.findById(alunoId), usuarios.findById(professorId)]);
    const erros = [];
    if (!aluno) erros.push({ campo: 'alunoId', mensagem: 'Aluno não encontrado.' });
    else if (aluno.status !== 'ativo') erros.push({ campo: 'alunoId', mensagem: 'Aluno inativo não pode ter aulas agendadas.' }); // RN08
    if (!professor || professor.papel !== 'professor') erros.push({ campo: 'professorId', mensagem: 'Professor não encontrado.' });
    else if (professor.ativo === false) erros.push({ campo: 'professorId', mensagem: 'Este professor está com o acesso desativado.' });
    if (erros.length > 0) throw new ValidationError(erros);
    return aluno;
  }

  /** Reposição (ativa) já marcada para a aula perdida, se houver. */
  async function reposicaoDe(aula) {
    const doAluno = await aulas.list({ alunoId: aula.alunoId });
    return doAluno.find((outra) => outra.reposicaoDeId === aula.id && outra.status !== 'cancelada') ?? null;
  }

  return {
    /**
     * Agenda do período. Aula cancelada — à mão, pela inativação do aluno ou por um feriado — não aparece:
     * o horário está livre. Ela continua guardada (histórico), e as da inativação e do feriado voltam se o motivo
     * deixar de valer. As que aconteceram (realizada, falta) aparecem normalmente.
     */
    async listar(query = {}, usuario) {
      const periodo = validarPeriodo(query, PERIODO_MAXIMO_DIAS);
      const lista = await aulas.list({ ...periodo, ...(await filtroPorPapel(query, usuario)) });
      return enriquecer(lista.filter((aula) => aula.status !== 'cancelada'));
    },

    /**
     * Tudo sobre uma aula, para a tela da aula: diário, aviso de falta, reposição, o plano deixado na aula
     * anterior do aluno (continuidade pedagógica) e o que o usuário pode fazer com ela agora.
     */
    async detalhe(id, usuario) {
      const aula = await aulaDoUsuario(id, usuario);
      const [[enriquecida], diario, avisos, remarcacoes, doAluno] = await Promise.all([
        enriquecer([aula]),
        diarios.findByAulaId(aula.id),
        solicitacoes.list({ aulaIds: [aula.id], tipo: 'falta' }),
        solicitacoes.list({ aulaIds: [aula.id], tipo: 'remarcacao' }),
        aulas.list({ alunoId: aula.alunoId }),
      ]);
      const aviso = aula.status === 'falta' ? (avisos.at(-1) ?? null) : null;
      const remarcacao = remarcacoes.at(-1) ?? null;
      const original = aula.reposicaoDeId ? (doAluno.find((outra) => outra.id === aula.reposicaoDeId) ?? null) : null;
      const reposta = doAluno.find((outra) => outra.reposicaoDeId === aula.id && outra.status !== 'cancelada') ?? null;

      // Continuidade (RF09): o "plano para a próxima aula" da aula anterior mais recente que tem diário.
      const anteriores = doAluno.filter((outra) => porDataEHora(outra, aula) < 0 && outra.status !== 'cancelada');
      const diariosAnteriores = await diarios.list({ aulaIds: anteriores.map((outra) => outra.id) });
      const comPlano = new Map(diariosAnteriores.filter((d) => d.planoProxima).map((d) => [d.aulaId, d]));
      const ultimaComPlano = anteriores.filter((outra) => comPlano.has(outra.id)).at(-1);

      const quando = momento();
      const comecou = jaComecou(aula, quando);
      const daEscola = usuario.papel === 'coordenacao' || usuario.papel === 'professor';
      const daFamilia = usuario.papel === 'coordenacao' || usuario.papel === 'responsavel';
      const credito = daFamilia && !reposta ? await reposicoes.creditoDaAula(aula) : null;
      const podeTrocarProfessor = usuario.papel === 'coordenacao' && aula.status === 'agendada' && !comecou;
      // A escola (coordenação e professor) fala com a família: o telefone do responsável ou o contato do aluno.
      const aluno = daEscola ? await alunos.findById(aula.alunoId) : null;
      const responsavel = aluno?.usuarioRespId ? await usuarios.findById(aluno.usuarioRespId) : null;
      return {
        ...enriquecida,
        ...(daEscola && { contatoDaFamilia: responsavel?.telefone || aluno?.contato || null }),
        // Para a troca de professor: quantas aulas tem a aula semanal a partir desta (ela inclusive).
        ...(podeTrocarProfessor && { aulasDaSerie: serieDaAula(aula, doAluno, quando).length }),
        diario: diario ? { conteudoMinistrado: diario.conteudoMinistrado, planoProxima: diario.planoProxima ?? null } : null,
        avisoFalta: aviso ? { dataSolicitacao: aviso.dataSolicitacao, liberaReposicao: Boolean(aviso.liberaReposicao) } : null,
        // A última remarcação: de quando a aula saiu ("AAAA-MM-DDTHH:MM") e quando isso foi feito.
        remarcadaDe: remarcacao?.dataAnterior
          ? { dataHora: remarcacao.dataAnterior, em: remarcacao.dataSolicitacao, vezes: remarcacoes.length }
          : null,
        reposicaoDe: original ? resumoDaAula(original) : null,
        reposicaoMarcada: reposta ? resumoDaAula(reposta) : null,
        planoAnterior: ultimaComPlano
          ? { aula: resumoDaAula(ultimaComPlano), planoProxima: comPlano.get(ultimaComPlano.id).planoProxima }
          : null,
        reposicaoPossivel: credito
          ? {
              permitido: credito.permitido,
              bloqueio: credito.bloqueio,
              mensagem: credito.mensagem,
              prazoAte: credito.prazoAte,
              contaNoLimite: credito.contaNoLimite,
            }
          : null,
        acoes: {
          registrar: daEscola && comecou && aula.status !== 'cancelada', // RF08/RF09
          cancelar: daEscola && aula.status === 'agendada' && !comecou,
          remarcar: daEscola && aula.status === 'agendada' && !comecou,
          trocarProfessor: podeTrocarProfessor,
          avisarFalta: daFamilia && aula.status === 'agendada' && !comecou, // RF06
          solicitarReposicao: Boolean(credito?.permitido), // RF07
        },
        horasAteAAula: Math.round(horasAteAAula(aula, quando) * 10) / 10,
      };
    },

    /** Agenda a aula (ou uma série semanal). Se qualquer data conflitar, nenhuma aula é criada. */
    async agendar(input) {
      const { erros, dados } = validarAgendamento(input);
      assertValid(erros);
      if (dados.data < hoje()) {
        throw new ValidationError([{ campo: 'data', mensagem: 'Escolha uma data a partir de hoje.' }]);
      }
      if (jaComecou(dados, momento())) {
        throw new ValidationError([{ campo: 'hora', mensagem: 'Este horário de hoje já passou. Escolha um mais tarde.' }]);
      }
      const aluno = await garantirReferencias(dados);
      const plano = await planos.findById(aluno.planoId);
      const duracaoMin = dados.duracaoMin ?? plano?.duracaoMin ?? DURACAO_PADRAO_MIN;

      const todasAsDatas = gerarDatasSemanais(dados.data, dados.semanas);
      const periodo = { inicio: todasAsDatas[0], fim: todasAsDatas.at(-1) };
      const [doProfessor, doAluno, feriadosDoPeriodo, ausenciasDoPeriodo] = await Promise.all([
        aulas.list({ ...periodo, professorId: dados.professorId }),
        aulas.list({ ...periodo, alunoId: dados.alunoId }),
        feriados.list(periodo),
        ausencias.list({ ...periodo, professorId: dados.professorId }),
      ]);
      // A série pula os feriados e recessos da escola e as ausências do professor; sem data nenhuma, explica por quê.
      const ausente = (data) => ausenciaNaData(dados.professorId, data, ausenciasDoPeriodo);
      const datas = todasAsDatas.filter((data) => !feriadoNaData(data, feriadosDoPeriodo) && !ausente(data));
      if (datas.length === 0) {
        throw new ValidationError([{ campo: 'data', mensagem: semDatas(todasAsDatas, feriadosDoPeriodo, ausente) }]);
      }

      const novas = datas.map((data) => ({
        alunoId: dados.alunoId,
        professorId: dados.professorId,
        data,
        hora: dados.hora,
        duracaoMin,
        status: 'agendada',
        motivoCancelamento: null,
      }));
      const conflitos = novas.flatMap((nova) => {
        const doProf = encontrarAulaEmConflito(nova, doProfessor); // RN09
        if (doProf) return [descreverConflito(nova, doProf, 'o professor')];
        const doAl = encontrarAulaEmConflito(nova, doAluno); // RN10
        return doAl ? [descreverConflito(nova, doAl, 'o aluno')] : [];
      });
      if (conflitos.length > 0) {
        throw new ConflictError('Conflito de agenda.', [{ campo: 'hora', mensagem: mensagemDosConflitos(conflitos) }]);
      }
      return enriquecer(await aulas.createMany(novas));
    },

    /**
     * Troca o professor de uma aula agendada que ainda não começou — com `serie`, também o das próximas aulas do
     * mesmo horário (a aula semanal). O novo professor precisa ter acesso e estar livre em todas (RN09): se uma
     * conflitar, nenhuma muda. Data, horário, aluno, presença e diário ficam como estão. Só a coordenação (a rota).
     */
    async trocarProfessor(id, input = {}) {
      const aula = await aulas.findById(parseId(id));
      if (!aula) throw new NotFoundError('Aula não encontrada.');
      const { erros, dados } = validarTrocaDeProfessor(input);
      assertValid(erros);
      const quando = momento();
      if (aula.status !== 'agendada' || jaComecou(aula, quando)) {
        throw new ConflictError('Só aulas agendadas que ainda não começaram podem mudar de professor.');
      }
      if (dados.professorId === aula.professorId) {
        throw new ValidationError([{ campo: 'professorId', mensagem: 'Escolha um professor diferente do atual.' }]);
      }
      const aluno = await garantirReferencias({ alunoId: aula.alunoId, professorId: dados.professorId });
      const novo = await usuarios.findById(dados.professorId);

      const alvo = dados.serie ? serieDaAula(aula, await aulas.list({ alunoId: aula.alunoId, inicio: aula.data }), quando) : [aula];
      const datas = alvo.map((outra) => outra.data).sort((a, b) => a.localeCompare(b));
      const periodo = { inicio: datas[0], fim: datas.at(-1), professorId: novo.id };
      const [doNovo, ausenciasDoNovo] = await Promise.all([aulas.list(periodo), ausencias.list(periodo)]);
      const conflitos = alvo.flatMap((outra) => {
        if (ausenciaNaData(novo.id, outra.data, ausenciasDoNovo)) {
          return [`${formatarDataBR(outra.data)} às ${outra.hora}: ${novo.nome} estará ausente.`];
        }
        const conflito = encontrarAulaEmConflito(outra, doNovo);
        return conflito ? [descreverConflito(outra, conflito, novo.nome)] : [];
      });
      if (conflitos.length > 0) {
        throw new ConflictError('Conflito de agenda.', [{ campo: 'professorId', mensagem: mensagemDosConflitos(conflitos) }]);
      }

      await aulas.updateMany(
        alvo.map((outra) => outra.id),
        { professorId: novo.id },
      );
      const aPartirDe = `${formatarDataBR(aula.data)} às ${aula.hora}`;
      return {
        aulas: await enriquecer(alvo.map((outra) => ({ ...outra, professorId: novo.id }))),
        mensagem:
          alvo.length === 1
            ? `Aula de ${aluno.nome} em ${aPartirDe} passou para ${novo.nome}.`
            : `${alvo.length} aulas de ${aluno.nome}, a partir de ${aPartirDe}, passaram para ${novo.nome}.`,
      };
    },

    async cancelar(id, usuario) {
      const aula = await aulas.findById(parseId(id));
      if (!aula) throw new NotFoundError('Aula não encontrada.');
      if (usuario.papel === 'professor' && aula.professorId !== usuario.id) {
        throw new ForbiddenError('Professores só podem cancelar as próprias aulas.');
      }
      if (aula.status !== 'agendada') throw new ConflictError('Apenas aulas agendadas podem ser canceladas.');
      // Aula que já começou não se cancela: ela será registrada como realizada ou falta (RF08).
      if (jaComecou(aula, momento())) {
        throw new ConflictError('Esta aula já começou e não pode mais ser cancelada.');
      }
      const alterada = await aulas.update(aula.id, { status: 'cancelada', motivoCancelamento: 'manual' });
      const [cancelada] = await enriquecer([alterada]);
      return cancelada;
    },

    /**
     * Remarca uma aula agendada que ainda não começou: muda a data e o horário (a mesma aula, com o mesmo aluno,
     * professor e duração), sem conflito com outra aula do professor (RN09) ou do aluno (RN10) e fora de feriado.
     * Fica registrada como solicitação "remarcação" (de quando para quando), para o histórico do aluno.
     * Reposição remarcada continua dentro do prazo de 30 dias da aula perdida (RN11).
     */
    async remarcar(id, input = {}, usuario) {
      const aula = await aulas.findById(parseId(id));
      if (!aula) throw new NotFoundError('Aula não encontrada.');
      if (usuario.papel === 'professor' && aula.professorId !== usuario.id) {
        throw new ForbiddenError('Professores só podem remarcar as próprias aulas.');
      }
      const { erros, dados } = validarRemarcacao(input);
      assertValid(erros);
      if (aula.status !== 'agendada') throw new ConflictError('Apenas aulas agendadas podem ser remarcadas.');
      const quando = momento();
      if (jaComecou(aula, quando)) throw new ConflictError('Esta aula já começou e não pode mais ser remarcada.');
      if (dados.data === aula.data && dados.hora === aula.hora) {
        throw new ValidationError([{ campo: 'hora', mensagem: 'Escolha uma data ou um horário diferente do atual.' }]);
      }
      if (dados.data < quando.hoje) {
        throw new ValidationError([{ campo: 'data', mensagem: 'Escolha uma data a partir de hoje.' }]);
      }
      if (jaComecou(dados, quando)) {
        throw new ValidationError([{ campo: 'hora', mensagem: 'Este horário de hoje já passou. Escolha um mais tarde.' }]);
      }
      await garantirReferencias(aula); // aluno ativo (RN08) e professor com acesso
      if (aula.reposicaoDeId != null) {
        const original = await aulas.findById(aula.reposicaoDeId);
        if (original && !dataNoPrazoDaReposicao(original, dados.data)) {
          throw new ValidationError([
            {
              campo: 'data',
              mensagem: `Esta aula é reposição da de ${formatarDataBR(original.data)}: remarque para até ${formatarDataBR(prazoDaReposicao(original))} (prazo de 30 dias).`,
            },
          ]);
        }
      }

      const dia = { inicio: dados.data, fim: dados.data };
      const [doProfessor, doAluno, feriadosDoDia, ausenciasDoDia] = await Promise.all([
        aulas.list({ ...dia, professorId: aula.professorId }),
        aulas.list({ ...dia, alunoId: aula.alunoId }),
        feriados.list(dia),
        ausencias.list({ ...dia, professorId: aula.professorId }),
      ]);
      const feriado = feriadoNaData(dados.data, feriadosDoDia);
      if (feriado) {
        throw new ValidationError([
          { campo: 'data', mensagem: `${formatarDataBR(dados.data)} é "${feriado.descricao}": não há aula nesse dia.` },
        ]);
      }
      const ausencia = ausenciaNaData(aula.professorId, dados.data, ausenciasDoDia);
      if (ausencia) {
        throw new ValidationError([{ campo: 'data', mensagem: professorAusente(dados.data, ausencia) }]);
      }
      const nova = { ...aula, data: dados.data, hora: dados.hora };
      const outras = (lista) => lista.filter((outra) => outra.id !== aula.id); // a própria aula não conflita consigo
      const doProf = encontrarAulaEmConflito(nova, outras(doProfessor)); // RN09
      const doAl = doProf ? null : encontrarAulaEmConflito(nova, outras(doAluno)); // RN10
      if (doProf || doAl) {
        throw new ConflictError('Conflito de agenda.', [
          { campo: 'hora', mensagem: descreverConflito(nova, doProf ?? doAl, doProf ? 'o professor' : 'o aluno') },
        ]);
      }

      const anterior = `${aula.data}T${aula.hora}`;
      const novaData = `${dados.data}T${dados.hora}`;
      const alterada = await aulas.update(aula.id, { data: dados.data, hora: dados.hora });
      await solicitacoes.create({
        alunoId: aula.alunoId,
        aulaId: aula.id,
        tipo: 'remarcacao',
        status: 'aprovada',
        novaData,
        dataAnterior: anterior,
        liberaReposicao: false,
        dataSolicitacao: new Date().toISOString(),
      });
      const [remarcada] = await enriquecer([alterada]);
      return {
        aula: remarcada,
        de: { data: aula.data, hora: aula.hora },
        mensagem: `Aula remarcada de ${dataHoraBR(anterior)} para ${dataHoraBR(novaData)}.`,
      };
    },

    /**
     * RF06 — o responsável (ou a coordenação) avisa que o aluno vai faltar. A falta fica registrada e o horário
     * fica livre; com pelo menos 24h de antecedência (RN05) ela dá direito a reposição — com menos, não.
     * A falta numa aula que já é reposição não gera outra reposição.
     */
    async avisarFalta(id, usuario) {
      const aula = await aulaDoUsuario(id, usuario);
      if (aula.status !== 'agendada') throw new ConflictError('Só é possível avisar falta de uma aula agendada.');
      const quando = momento();
      if (jaComecou(aula, quando)) throw new ConflictError('Esta aula já começou: a falta é registrada pelo professor.');
      const liberaReposicao = aula.reposicaoDeId == null && avisoNoPrazo(aula, quando);
      await solicitacoes.create({
        alunoId: aula.alunoId,
        aulaId: aula.id,
        tipo: 'falta',
        status: 'aprovada',
        liberaReposicao,
        dataSolicitacao: new Date().toISOString(),
      });
      const [alterada] = await enriquecer([await aulas.update(aula.id, { status: 'falta' })]);
      return { aula: alterada, liberaReposicao, horasDeAntecedencia: Math.floor(horasAteAAula(aula, quando)) };
    },

    /** RF08 — o professor (das próprias aulas) ou a coordenação registra presença ou falta, a partir do início da aula. */
    async registrarPresenca(id, input = {}, usuario) {
      const aula = await aulaDoUsuario(id, usuario);
      const { erros, dados } = validarPresenca(input);
      assertValid(erros);
      if (aula.status === 'cancelada') throw new ConflictError('Aula cancelada não tem presença.');
      if (!jaComecou(aula, momento())) {
        throw new ValidationError([{ campo: 'status', mensagem: 'A presença é registrada a partir do início da aula.' }]);
      }
      if (dados.status === 'realizada' && aula.status === 'falta' && (await reposicaoDe(aula))) {
        throw new ConflictError('Esta falta já tem reposição marcada. Cancele a reposição antes de registrar presença.');
      }
      const [alterada] = await enriquecer([await aulas.update(aula.id, { status: dados.status })]);
      return alterada;
    },

    /** RF09 — diário: o conteúdo ministrado e o plano para a próxima aula (a partir do início da aula). */
    async salvarDiario(id, input = {}, usuario) {
      const aula = await aulaDoUsuario(id, usuario);
      const { erros, dados } = validarDiario(input);
      assertValid(erros);
      if (aula.status === 'cancelada') throw new ConflictError('Aula cancelada não tem diário.');
      if (!jaComecou(aula, momento())) {
        throw new ValidationError([
          { campo: 'conteudoMinistrado', mensagem: 'O diário é preenchido a partir do início da aula.' },
        ]);
      }
      const diario = await diarios.salvar({ aulaId: aula.id, ...dados });
      return { aulaId: aula.id, conteudoMinistrado: diario.conteudoMinistrado, planoProxima: diario.planoProxima ?? null };
    },
  };
}
