import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { ausenciaNaData } from '../../src/domain/agenda.js';
import { origemDaReposicao } from '../../src/domain/reposicoes.js';
import { createAlunoService } from '../../src/modules/alunos/aluno.service.js';
import { createAulaService } from '../../src/modules/aulas/aula.service.js';
import { createAusenciaService } from '../../src/modules/ausencias/ausencia.service.js';
import { validarAusencia } from '../../src/modules/ausencias/ausencia.validator.js';
import { createFeriadoService } from '../../src/modules/feriados/feriado.service.js';
import { createHorarioService } from '../../src/modules/horarios/horario.service.js';
import { ConflictError, NotFoundError, ValidationError } from '../../src/shared/errors.js';
import { aguardarTick, reposDaEscolaDemo } from '../helpers/fakes.js';

// Seed com HOJE = quarta 07/10/2026: Ana (responsável Mary) às segundas 14:00 (aulas 1–8, desde 05/10) e Pedro
// (sem responsável) às quartas 15:30 (aulas 9–16, desde 07/10), com o professor Luiz (id 2).
const HOJE = '2026-10-07';
const COORDENACAO = { id: 1, papel: 'coordenacao' };
const LUIZ = { id: 2, papel: 'professor' };
const FERIAS = { professorId: 2, inicio: '2026-10-12', fim: '2026-10-16', motivo: 'Férias' };

let repos;
let enviados;
let falhar;
let logs;
let carla;
beforeEach(async () => {
  ({ repos } = await reposDaEscolaDemo({ hoje: HOJE }));
  enviados = [];
  falhar = false;
  logs = [];
  carla = await repos.usuarios.create({ nome: 'Carla', email: 'carla@emmoo.com.br', senhaHash: 'h', papel: 'professor' });
});

const relogio = ({ hoje = HOJE, agora = '10:00' } = {}) => ({ hoje: () => hoje, agora: () => agora });
const mailer = {
  configurado: true,
  async enviar(mensagem) {
    if (falhar) throw new Error('SMTP fora do ar');
    enviados.push(mensagem);
  },
};
const ausenciasDe = (opcoes = {}) =>
  createAusenciaService({
    ausencias: repos.ausencias,
    aulas: repos.aulas,
    alunos: repos.alunos,
    usuarios: repos.usuarios,
    mailer: opcoes.mailer ?? mailer,
    escola: async () => ({ nome: 'Escola de Música EMMOO' }),
    appUrl: 'https://app.emmoo.com.br/',
    logger: { error: (mensagem) => logs.push(mensagem) },
    ...relogio(opcoes),
  });
const comum = (opcoes) => ({ ausencias: repos.ausencias, ...relogio(opcoes) });
const aulasDe = (opcoes) =>
  createAulaService({
    aulas: repos.aulas,
    solicitacoes: repos.solicitacoes,
    diarios: repos.diarios,
    alunos: repos.alunos,
    planos: repos.planos,
    usuarios: repos.usuarios,
    feriados: repos.feriados,
    ...comum(opcoes),
  });
const horariosDe = (opcoes) =>
  createHorarioService({
    horarios: repos.horarios,
    aulas: repos.aulas,
    usuarios: repos.usuarios,
    feriados: repos.feriados,
    alunos: repos.alunos,
    ...comum(opcoes),
  });
const statusDe = async (id) => {
  const aula = await repos.aulas.findById(id);
  return `${aula.status}${aula.motivoCancelamento ? ` (${aula.motivoCancelamento})` : ''}`;
};

describe('validarAusencia', () => {
  it('professor, período (um dia só, se o fim ficar em branco) e motivo opcional', () => {
    assert.deepEqual(validarAusencia({ professorId: '2', inicio: '2026-10-12', motivo: '  Atestado ' }).dados, {
      professorId: 2,
      inicio: '2026-10-12',
      fim: '2026-10-12',
      motivo: 'Atestado',
    });
    assert.equal(validarAusencia({ ...FERIAS, motivo: '   ' }).dados.motivo, null);
    const campos = (input) => validarAusencia(input).erros.map((erro) => erro.campo);
    assert.deepEqual(campos({}), ['professorId', 'inicio', 'fim']);
    assert.deepEqual(campos({ ...FERIAS, fim: '2026-10-11' }), ['fim']);
    assert.deepEqual(campos({ ...FERIAS, fim: '2027-02-10' }), ['fim']); // mais de 120 dias
    assert.deepEqual(campos({ ...FERIAS, motivo: 'x'.repeat(81) }), ['motivo']);
    assert.deepEqual(campos({ ...FERIAS, motivo: 7 }), ['motivo']);
  });

  it('a ausência que cobre uma data, do professor certo', () => {
    const lista = [{ professorId: 2, inicio: '2026-10-12', fim: '2026-10-16' }];
    assert.ok(ausenciaNaData(2, '2026-10-12', lista));
    assert.ok(ausenciaNaData(2, '2026-10-16', lista));
    assert.equal(ausenciaNaData(2, '2026-10-17', lista), null);
    assert.equal(ausenciaNaData(3, '2026-10-13', lista), null);
  });
});

describe('AusenciaService', () => {
  it('cancela as aulas do professor no período, com direito a reposição, e avisa as famílias por e-mail', async () => {
    const criada = await ausenciasDe().criar(FERIAS);
    assert.deepEqual(
      [criada.professor.nome, criada.aulasCanceladas, criada.alunosAfetados, criada.familiasAvisadas, criada.alunosSemAviso],
      ['Luiz', 2, 2, 1, ['Pedro Henrique']], // a Ana (12/10) e o Pedro (14/10); o Pedro não tem responsável
    );
    assert.deepEqual([await statusDe(2), await statusDe(10)], ['cancelada (manual)', 'cancelada (manual)']);
    assert.deepEqual([await statusDe(1), await statusDe(3), await statusDe(11)], ['agendada', 'agendada', 'agendada']);
    // Cancelada pela escola: dá direito a reposição, sem contar no limite do mês (RN12).
    assert.equal(origemDaReposicao(await repos.aulas.findById(2)).motivo, 'cancelamento_professor');

    await aguardarTick();
    assert.equal(enviados.length, 1);
    const [email] = enviados;
    assert.equal(email.para, 'mary@emmoo.com.br');
    assert.equal(email.assunto, 'Aulas canceladas: ausência de Luiz');
    assert.match(email.texto, /^Olá, Mary\./);
    assert.match(email.texto, /Por ausência do\(a\) professor\(a\) Luiz \(Férias\), estas aulas foram canceladas:/);
    assert.match(email.texto, /- Ana Beatriz: segunda-feira, 12\/10\/2026, às 14:00/);
    assert.match(email.texto, /em até 30 dias depois da aula: no EMMOO, .* \(https:\/\/app\.emmoo\.com\.br\)\./);
    assert.match(email.texto, /Escola de Música EMMOO$/);
  });

  it('a aula de hoje que já começou fica como está; sem e-mail configurado, ninguém é avisado (e a tela diz quem)', async () => {
    const criada = await ausenciasDe({ agora: '16:00', mailer: { configurado: false } }).criar({ professorId: 2, inicio: HOJE });
    assert.deepEqual([criada.aulasCanceladas, criada.familiasAvisadas, criada.alunosSemAviso], [0, 0, []]);
    assert.equal(await statusDe(9), 'agendada'); // a do Pedro, hoje às 15:30

    const semEmail = await ausenciasDe({ mailer: { configurado: false } }).criar(FERIAS);
    assert.deepEqual([semEmail.familiasAvisadas, semEmail.alunosSemAviso], [0, ['Ana Beatriz', 'Pedro Henrique']]);
  });

  it('falha no envio do e-mail fica no log e não desfaz a ausência', async () => {
    falhar = true;
    const criada = await ausenciasDe().criar(FERIAS);
    assert.equal(criada.familiasAvisadas, 1);
    await aguardarTick();
    assert.match(logs[0], /\[ausencia\] aviso por e-mail não enviado: SMTP fora do ar/);
    assert.equal((await repos.ausencias.list()).length, 1);
  });

  it('recusa período passado, quem não é professor e ausência que cruza outra do mesmo professor', async () => {
    const servico = ausenciasDe();
    await assert.rejects(servico.criar({ professorId: 2, inicio: '2026-10-01', fim: '2026-10-06' }), {
      name: ValidationError.name,
    });
    await assert.rejects(servico.criar({ ...FERIAS, professorId: 1 }), (erro) => {
      assert.deepEqual(erro.details, [{ campo: 'professorId', mensagem: 'Professor não encontrado.' }]);
      return true;
    });
    await servico.criar(FERIAS);
    await assert.rejects(servico.criar({ professorId: 2, inicio: '2026-10-16', fim: '2026-10-20' }), {
      name: ConflictError.name,
      message: 'Já há uma ausência de Luiz nesse período (12/10/2026 a 16/10/2026).',
    });
    // Outro professor, no mesmo período: pode.
    assert.equal((await servico.criar({ ...FERIAS, professorId: carla.id })).aulasCanceladas, 0);
  });

  it('lista: a coordenação vê todas (com o nome do professor); o professor, só as dele; remover tira só o bloqueio', async () => {
    const servico = ausenciasDe();
    const daLuiz = await servico.criar(FERIAS);
    await servico.criar({ professorId: carla.id, inicio: '2026-11-02', motivo: 'Curso' });
    assert.deepEqual(
      (await servico.listar({}, COORDENACAO)).map((a) => `${a.professor.nome} ${a.inicio}–${a.fim} ${a.motivo}`),
      ['Luiz 2026-10-12–2026-10-16 Férias', 'Carla 2026-11-02–2026-11-02 Curso'],
    );
    assert.deepEqual((await servico.listar({ professorId: String(carla.id) }, COORDENACAO)).length, 1);
    assert.deepEqual((await servico.listar({ professorId: carla.id }, LUIZ)).map((a) => a.professor.nome), ['Luiz']);
    assert.equal((await servico.listar({ inicio: '2026-12-01', fim: '2026-12-31' }, COORDENACAO)).length, 0);
    await assert.rejects(servico.listar({ inicio: '2026-12-31', fim: '2026-12-01' }, COORDENACAO), ValidationError);

    assert.deepEqual(await servico.remover(String(daLuiz.id)), { removida: true });
    assert.equal(await statusDe(2), 'cancelada (manual)'); // a aula não volta sozinha
    await assert.rejects(servico.remover(daLuiz.id), NotFoundError);
  });
});

describe('a agenda respeita as ausências', () => {
  beforeEach(async () => {
    await ausenciasDe().criar(FERIAS);
  });

  it('sem vagas do professor nos dias de ausência', async () => {
    const vagas = await horariosDe().livres({ inicio: '2026-10-12', fim: '2026-10-19', professorId: 2 }, COORDENACAO);
    assert.deepEqual([...new Set(vagas.map((vaga) => vaga.data))], ['2026-10-19']); // a segunda seguinte
  });

  it('a série pula os dias de ausência; uma data só, dentro dela, é recusada com o motivo', async () => {
    const criadas = await aulasDe().agendar({ alunoId: 2, professorId: 2, data: '2026-10-12', hora: '17:00', semanas: 3 });
    assert.deepEqual(criadas.map((aula) => aula.data), ['2026-10-19', '2026-10-26']);
    await assert.rejects(aulasDe().agendar({ alunoId: 2, professorId: 2, data: '2026-10-13', hora: '17:00' }), (erro) => {
      assert.deepEqual(erro.details, [{ campo: 'data', mensagem: 'O(a) professor(a) estará ausente em 13/10/2026 (Férias).' }]);
      return true;
    });
    // Com outro professor, o mesmo dia serve.
    assert.equal((await aulasDe().agendar({ alunoId: 2, professorId: carla.id, data: '2026-10-13', hora: '17:00' })).length, 1);
  });

  it('não remarca para um dia de ausência; não troca para um professor ausente', async () => {
    await assert.rejects(aulasDe().remarcar(3, { data: '2026-10-15', hora: '09:00' }, COORDENACAO), (erro) => {
      assert.equal(erro.details[0].mensagem, 'O(a) professor(a) estará ausente em 15/10/2026 (Férias).');
      return true;
    });
    await ausenciasDe().criar({ professorId: carla.id, inicio: '2026-10-19', fim: '2026-10-23' });
    await assert.rejects(aulasDe().trocarProfessor(3, { professorId: carla.id, serie: true }), (erro) => {
      assert.ok(erro instanceof ConflictError);
      assert.equal(erro.details[0].mensagem, '19/10/2026 às 14:00: Carla estará ausente.');
      return true;
    });
    assert.equal((await repos.aulas.findById(3)).professorId, 2); // nada mudou
  });

  it('feriado removido e aluno reativado não devolvem a aula de um dia de ausência', async () => {
    // A aula da Ana de 19/10: um feriado a tira; depois o Luiz fica ausente nesse dia; o feriado sai.
    const feriados = createFeriadoService({ feriados: repos.feriados, aulas: repos.aulas, alunos: repos.alunos, ...comum() });
    const feriado = await feriados.criar({ descricao: 'Recesso', inicio: '2026-10-19' });
    await ausenciasDe().criar({ professorId: 2, inicio: '2026-10-19' });
    const removido = await feriados.remover(feriado.id);
    assert.deepEqual([removido.aulasRestauradas, removido.aulasNaoRestauradas], [0, 1]);
    assert.equal(await statusDe(3), 'cancelada (manual)'); // cancelada pela escola: pode ser reposta

    // O Pedro é inativado, o Luiz fica ausente em 21/10 e o Pedro volta: só essa aula não volta.
    const alunos = createAlunoService({
      alunos: repos.alunos,
      planos: repos.planos,
      usuarios: repos.usuarios,
      aulas: repos.aulas,
      feriados: repos.feriados,
      mensalidades: repos.mensalidades,
      ...comum(),
    });
    await alunos.inativar(2);
    await ausenciasDe().criar({ professorId: 2, inicio: '2026-10-21' });
    const reativado = await alunos.reativar(2);
    assert.equal(reativado.aulasNaoRestauradas, 1);
    assert.equal(await statusDe(11), 'cancelada (manual)'); // 21/10
    assert.equal(await statusDe(12), 'agendada'); // 28/10
  });
});
