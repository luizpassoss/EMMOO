import { jaComecou, porDataEHora } from '../../domain/agenda.js';
import { PRAZO_REPOSICAO_DIAS } from '../../domain/regras.js';
import { diaDaSemana, formatarDataBR, horaAtual, hojeISO } from '../../shared/datas.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { semBarrasNoFim } from '../../shared/texto.js';
import { assertValid, parseId, parseIdOpcional, validarPeriodo } from '../../shared/validation.js';
import { NOMES_DIAS } from '../horarios/horario.validator.js';
import { DURACAO_MAXIMA_DIAS, validarAusencia } from './ausencia.validator.js';

/** "segunda-feira, 12/10/2026, às 14:00". */
const quandoPorExtenso = (aula) => `${NOMES_DIAS[diaDaSemana(aula.data)]}, ${formatarDataBR(aula.data)}, às ${aula.hora}`;
const periodoBR = ({ inicio, fim }) =>
  inicio === fim ? formatarDataBR(inicio) : `${formatarDataBR(inicio)} a ${formatarDataBR(fim)}`;

/**
 * Ausências dos professores (férias, atestado, curso…). Registrar uma cancela as aulas do professor no período
 * como cancelamento da escola — cada uma pode ser reposta, sem contar no limite do mês (RN12) — e avisa as famílias
 * por e-mail. Enquanto ela existir, nada novo é marcado com ele nesses dias (agendamento, remarcação, vagas e troca
 * de professor). Remover a ausência só tira esse bloqueio: as aulas canceladas não voltam sozinhas, porque as
 * famílias já foram avisadas e podem ter marcado a reposição.
 */
export function createAusenciaService({
  ausencias,
  aulas,
  alunos,
  usuarios,
  mailer = { configurado: false },
  escola = async () => null,
  appUrl = '',
  logger = console,
  hoje = hojeISO,
  agora = horaAtual,
}) {
  async function professorDaEscola(professorId) {
    const professor = await usuarios.findById(professorId);
    if (!professor || professor.papel !== 'professor') {
      throw new ValidationError([{ campo: 'professorId', mensagem: 'Professor não encontrado.' }]);
    }
    return professor;
  }

  /** Um e-mail por família, com as aulas canceladas dos seus dependentes e como repor. */
  function mensagens(canceladas, professor, motivo, todosAlunos, responsaveis, nomeDaEscola) {
    const alunoPorId = new Map(todosAlunos.map((aluno) => [aluno.id, aluno]));
    const responsavelPorId = new Map(responsaveis.map((responsavel) => [responsavel.id, responsavel]));
    const porFamilia = new Map();
    const semAviso = new Set();
    for (const aula of canceladas) {
      const aluno = alunoPorId.get(aula.alunoId);
      const responsavel = aluno?.usuarioRespId ? responsavelPorId.get(aluno.usuarioRespId) : null;
      if (!mailer.configurado || !responsavel?.email || responsavel.ativo === false) {
        if (aluno) semAviso.add(aluno.nome);
        continue;
      }
      if (!porFamilia.has(responsavel.id)) porFamilia.set(responsavel.id, { responsavel, linhas: [] });
      porFamilia.get(responsavel.id).linhas.push(`- ${aluno.nome}: ${quandoPorExtenso(aula)}`);
    }
    const endereco = semBarrasNoFim(appUrl);
    const lista = [...porFamilia.values()].map(({ responsavel, linhas }) => ({
      para: responsavel.email,
      assunto: `Aulas canceladas: ausência de ${professor.nome}`,
      texto: [
        `Olá, ${responsavel.nome}.`,
        '',
        `Por ausência do(a) professor(a) ${professor.nome}${motivo ? ` (${motivo})` : ''}, estas aulas foram canceladas:`,
        ...linhas,
        '',
        `Cada uma pode ser reposta sem custo, em até ${PRAZO_REPOSICAO_DIAS} dias depois da aula: no EMMOO, abra a aula na Agenda e escolha um horário${endereco ? ` (${endereco})` : ''}.`,
        '',
        nomeDaEscola ?? 'EMMOO',
      ].join('\n'),
    }));
    return { lista, semAviso: [...semAviso].sort((a, b) => a.localeCompare(b, 'pt-BR')) };
  }

  /** O envio (a parte demorada) segue em segundo plano: uma falha fica no log e não desfaz a ausência. */
  function enviarEmSegundoPlano(lista) {
    if (lista.length === 0) return;
    void (async () => {
      for (const mensagem of lista) {
        try {
          await mailer.enviar(mensagem);
        } catch (erro) {
          logger.error(`[ausencia] aviso por e-mail não enviado: ${String(erro?.message ?? erro).slice(0, 200)}`);
        }
      }
    })();
  }

  return {
    /**
     * As ausências que tocam o período (sem período: de hoje em diante), com o nome do professor. O professor vê só
     * as dele; a coordenação, todas (ou as de um professor, com `professorId`).
     */
    async listar(query = {}, usuario) {
      const professorId =
        usuario?.papel === 'professor' ? usuario.id : parseIdOpcional(query.professorId, 'professorId');
      const periodo =
        query.inicio === undefined && query.fim === undefined
          ? { inicio: hoje() }
          : validarPeriodo(query, DURACAO_MAXIMA_DIAS * 2);
      const [lista, professores] = await Promise.all([
        ausencias.list({ ...periodo, professorId }),
        usuarios.list({ papel: 'professor' }),
      ]);
      const nomePorId = new Map(professores.map((professor) => [professor.id, professor.nome]));
      return lista.map((ausencia) => ({
        ...ausencia,
        professor: { id: ausencia.professorId, nome: nomePorId.get(ausencia.professorId) ?? 'Professor excluído' },
      }));
    },

    async criar(input = {}) {
      const { erros, dados } = validarAusencia(input);
      assertValid(erros);
      const quando = { hoje: hoje(), agora: agora() };
      if (dados.fim < quando.hoje) throw new ValidationError([{ campo: 'fim', mensagem: 'Este período já passou.' }]);
      const professor = await professorDaEscola(dados.professorId);
      const [cruzada] = await ausencias.list({ professorId: professor.id, inicio: dados.inicio, fim: dados.fim });
      if (cruzada) {
        throw new ConflictError(`Já há uma ausência de ${professor.nome} nesse período (${periodoBR(cruzada)}).`);
      }

      const criada = await ausencias.create(dados);
      const canceladas = (await aulas.list({ inicio: dados.inicio, fim: dados.fim, professorId: professor.id }))
        .filter((aula) => aula.status === 'agendada' && !jaComecou(aula, quando))
        .sort(porDataEHora);
      await aulas.updateMany(
        canceladas.map((aula) => aula.id),
        { status: 'cancelada', motivoCancelamento: 'manual' }, // da escola: dá direito a reposição (RN12)
      );

      const [todosAlunos, responsaveis, dadosDaEscola] =
        canceladas.length > 0
          ? await Promise.all([alunos.list(), usuarios.list({ papel: 'responsavel' }), escola()])
          : [[], [], null];
      const avisos = mensagens(canceladas, professor, dados.motivo, todosAlunos, responsaveis, dadosDaEscola?.nome);
      enviarEmSegundoPlano(avisos.lista);
      return {
        ...criada,
        professor: { id: professor.id, nome: professor.nome },
        aulasCanceladas: canceladas.length,
        alunosAfetados: new Set(canceladas.map((aula) => aula.alunoId)).size,
        familiasAvisadas: avisos.lista.length,
        alunosSemAviso: avisos.semAviso,
      };
    },

    /** Tira o bloqueio da agenda; as aulas canceladas pela ausência continuam canceladas (podem ser repostas). */
    async remover(id) {
      const ausencia = await ausencias.findById(parseId(id));
      if (!ausencia) throw new NotFoundError('Ausência não encontrada.');
      await ausencias.remove(ausencia.id);
      return { removida: true };
    },
  };
}
