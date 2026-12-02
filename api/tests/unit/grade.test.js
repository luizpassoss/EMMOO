import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { aulasForaDosHorarios, gerarGradeDeHorarios, planejarTrocaDeGrade } from '../../src/domain/agenda.js';
import { nomeDaForma } from '../../src/domain/mensalidades.js';
import { createHorarioService } from '../../src/modules/horarios/horario.service.js';
import { validarGrade } from '../../src/modules/horarios/horario.validator.js';
import { createUsuarioService } from '../../src/modules/usuarios/usuario.service.js';
import { ForbiddenError, ValidationError } from '../../src/shared/errors.js';
import { hasherFake, reposDaEscolaDemo } from '../helpers/fakes.js';

// Seed: o professor Luiz (id 2) atende segundas e quartas, 14:00, 14:45, 15:30 e 16:15 (45 min).
const COORDENACAO = { id: 1, papel: 'coordenacao' };
const PROFESSOR = { id: 2, papel: 'professor' };
const GRADE = { dias: [1, 2, 3, 4, 5], inicio: '14:00', fim: '18:00', duracaoMin: 45 };

describe('grade de atendimento do professor (RF04)', () => {
  it('gera aulas seguidas que terminam até o fim do período, nos dias escolhidos', () => {
    assert.deepEqual(gerarGradeDeHorarios({ dias: [3, 1], inicio: '14:00', fim: '16:00', duracaoMin: 45 }), [
      { diaSemana: 1, horaInicio: '14:00', duracaoMin: 45 },
      { diaSemana: 1, horaInicio: '14:45', duracaoMin: 45 },
      { diaSemana: 3, horaInicio: '14:00', duracaoMin: 45 },
      { diaSemana: 3, horaInicio: '14:45', duracaoMin: 45 },
    ]);
    assert.deepEqual(
      gerarGradeDeHorarios({ dias: [6], inicio: '08:00', fim: '10:00', duracaoMin: 60 }).map((h) => h.horaInicio),
      ['08:00', '09:00'], // a última termina exatamente às 10:00
    );
    assert.equal(gerarGradeDeHorarios(GRADE).length, 25); // 5 dias × 14:00, 14:45, 15:30, 16:15, 17:00
  });

  it('valida dias, início, término e duração', () => {
    assert.equal(validarGrade(GRADE).dados.horarios.length, 25);
    // O formato de um período só também devolve a lista de períodos (sem os horários dentro).
    assert.deepEqual(validarGrade(GRADE).dados.faixas, [{ dias: [1, 2, 3, 4, 5], inicio: '14:00', fim: '18:00', duracaoMin: 45 }]);
    assert.deepEqual(validarGrade({ ...GRADE, dias: ['1', '1', '3'] }).dados.dias, [1, 3]); // sem repetir
    assert.equal(validarGrade({ ...GRADE, duracaoMin: undefined }).dados.duracaoMin, 45); // padrão
    const campos = (input) => validarGrade(input).erros.map((erro) => erro.campo);
    assert.deepEqual(campos({}), ['dias', 'inicio', 'fim']);
    assert.deepEqual(campos({ ...GRADE, dias: [7] }), ['dias']);
    assert.deepEqual(campos({ ...GRADE, dias: 'segunda' }), ['dias']);
    assert.deepEqual(campos({ ...GRADE, fim: '13:00' }), ['fim']);
    assert.deepEqual(campos({ ...GRADE, duracaoMin: 10 }), ['duracaoMin']);
    assert.deepEqual(validarGrade({ ...GRADE, fim: '14:30' }).erros, [
      { campo: 'fim', mensagem: 'Entre o início e o término não cabe uma aula de 45 minutos.' },
    ]);
  });

  it('vários períodos, cada um com seus dias e horas: semana à tarde e sábado de manhã', () => {
    const { erros, dados } = validarGrade({
      faixas: [
        { dias: [5, 1, 3], inicio: '14:00', fim: '16:00', duracaoMin: 45 },
        { dias: ['6'], inicio: '08:00', fim: '10:00', duracaoMin: '60' },
        { dias: [1], inicio: '19:00', fim: '20:00' }, // segunda à noite também, com a duração padrão
      ],
    });
    assert.deepEqual(erros, []);
    assert.deepEqual(dados.faixas, [
      { dias: [1, 3, 5], inicio: '14:00', fim: '16:00', duracaoMin: 45 },
      { dias: [6], inicio: '08:00', fim: '10:00', duracaoMin: 60 },
      { dias: [1], inicio: '19:00', fim: '20:00', duracaoMin: 45 },
    ]);
    assert.deepEqual(
      dados.horarios.map((h) => `${h.diaSemana} ${h.horaInicio} ${h.duracaoMin}`),
      ['1 14:00 45', '1 14:45 45', '1 19:00 45', '3 14:00 45', '3 14:45 45', '5 14:00 45', '5 14:45 45', '6 08:00 60', '6 09:00 60'],
    );
  });

  it('erros de cada período saem com o número dele; períodos que se cruzam no mesmo dia são recusados', () => {
    const campos = (faixas) => validarGrade({ faixas }).erros.map((erro) => erro.campo);
    assert.deepEqual(campos([{ ...GRADE }, { dias: [], inicio: '08:00', fim: '07:00', duracaoMin: 5 }, null]), [
      'faixas.1.dias',
      'faixas.1.fim',
      'faixas.1.duracaoMin',
      'faixas.2.dias',
      'faixas.2.inicio',
      'faixas.2.fim',
    ]);
    assert.deepEqual(validarGrade({ faixas: [GRADE, { dias: [3, 6], inicio: '17:00', fim: '19:00' }] }).erros, [
      { campo: 'faixas.1.inicio', mensagem: 'Cruza com o período 1 na quarta-feira (14:00–18:00).' },
    ]);
    // Um período com erro antes de um válido: aponta só o erro (não há com o que comparar o válido).
    assert.deepEqual(validarGrade({ faixas: [{ ...GRADE, fim: '' }, GRADE] }).erros, [
      { campo: 'faixas.0.fim', mensagem: 'Informe o horário de término do atendimento.' },
    ]);
    const sabado = { dias: [6], inicio: '08:00', fim: '12:00' };
    assert.deepEqual(validarGrade({ faixas: [sabado, { ...sabado, inicio: '11:00', fim: '13:00' }] }).erros, [
      { campo: 'faixas.1.inicio', mensagem: 'Cruza com o período 1 no sábado (08:00–12:00).' },
    ]);
    // Encostar não é cruzar: um termina às 18:00 e o outro começa às 18:00.
    assert.deepEqual(validarGrade({ faixas: [GRADE, { dias: [1], inicio: '18:00', fim: '20:00' }] }).erros, []);
    // Mesmas horas em dias diferentes também não.
    assert.deepEqual(validarGrade({ faixas: [GRADE, { ...GRADE, dias: [6, 0] }] }).erros, []);
  });

  it('a lista de períodos precisa ter de 1 a 21 itens', () => {
    const mensagens = (faixas) => validarGrade({ faixas }).erros.map((erro) => `${erro.campo}: ${erro.mensagem}`);
    assert.deepEqual(mensagens([]), ['faixas: Informe ao menos um período de atendimento.']);
    assert.deepEqual(mensagens('segunda'), ['faixas: Informe ao menos um período de atendimento.']);
    const vinteEDois = Array.from({ length: 22 }, (_, i) => ({ dias: [i % 7], inicio: '08:00', fim: '09:00' }));
    assert.deepEqual(mensagens(vinteEDois), ['faixas: Use no máximo 21 períodos de atendimento.']);
  });

  it('troca de grade: fica o que é igual, sai o resto e entra o que falta', () => {
    const existentes = [
      { id: 1, diaSemana: 1, horaInicio: '14:00', duracaoMin: 45 },
      { id: 2, diaSemana: 1, horaInicio: '14:45', duracaoMin: 45 },
      { id: 3, diaSemana: 3, horaInicio: '14:00', duracaoMin: 45 },
    ];
    const nova = [
      { diaSemana: 1, horaInicio: '14:00', duracaoMin: 45 },
      { diaSemana: 1, horaInicio: '14:45', duracaoMin: 60 }, // mesma hora, outra duração: troca
      { diaSemana: 6, horaInicio: '08:00', duracaoMin: 60 },
    ];
    const { manter, remover, criar } = planejarTrocaDeGrade(existentes, nova);
    assert.deepEqual(manter.map((h) => h.id), [1]);
    assert.deepEqual(remover.map((h) => h.id), [2, 3]);
    assert.deepEqual(criar, nova.slice(1));
  });

  it('aulas marcadas fora dos horários: só as agendadas, em dia e hora sem nenhum horário de atendimento', () => {
    const horarios = [{ diaSemana: 1, horaInicio: '14:00', duracaoMin: 45 }];
    const aula = (data, hora, status = 'agendada') => ({ data, hora, duracaoMin: 45, status });
    const fora = aulasForaDosHorarios(
      [
        aula('2026-10-05', '14:00'), // segunda, no horário
        aula('2026-10-05', '14:30'), // segunda, encosta no horário: não está fora
        aula('2026-10-05', '15:00'), // segunda, depois do atendimento
        aula('2026-10-06', '14:00'), // terça: não há atendimento
        aula('2026-10-07', '09:00', 'cancelada'),
        aula('2026-10-08', '09:00', 'realizada'),
      ],
      horarios,
    );
    assert.deepEqual(fora.map((a) => `${a.data} ${a.hora}`), ['2026-10-05 15:00', '2026-10-06 14:00']);
  });
});

describe('HorarioService.criarGrade e professor criado com horários', () => {
  let repos;
  let carla;
  const horarios = () =>
    createHorarioService({
      horarios: repos.horarios,
      aulas: repos.aulas,
      usuarios: repos.usuarios,
      feriados: repos.feriados,
      alunos: repos.alunos,
      hoje: () => '2026-10-05',
      agora: () => '08:00',
    });
  const usuariosServico = () => createUsuarioService({ usuarios: repos.usuarios, passwordHasher: hasherFake, horarios: repos.horarios });
  const novaProfessora = { nome: 'Bia', email: 'bia@emmoo.com.br', senha: 'segredo1', papel: 'professor' };

  beforeEach(async () => {
    ({ repos } = await reposDaEscolaDemo({ hoje: '2026-10-05' }));
    carla = await repos.usuarios.create({ nome: 'Carla', email: 'carla@emmoo.com.br', senhaHash: 'h', papel: 'professor' });
  });

  it('coordenação aplica a grade a um professor sem horários; as vagas já aparecem no agendamento', async () => {
    const resultado = await horarios().criarGrade({ ...GRADE, professorId: String(carla.id) }, COORDENACAO);
    assert.deepEqual([resultado.criados, resultado.ignorados, resultado.horarios.length], [25, 0, 25]);
    const vagas = await horarios().livres({ inicio: '2026-10-05', fim: '2026-10-05', professorId: carla.id }, COORDENACAO);
    assert.deepEqual(vagas.map((vaga) => vaga.hora), ['14:00', '14:45', '15:30', '16:15', '17:00']);
  });

  it('não duplica: pula o que se sobrepõe ao que o professor já tem', async () => {
    const resultado = await horarios().criarGrade(GRADE, PROFESSOR); // o Luiz já atende seg e qua, 14:00–17:00
    assert.deepEqual([resultado.criados, resultado.ignorados], [17, 8]); // seg/qua ganham só as 17:00
    assert.equal((await repos.horarios.list({ professorId: 2 })).length, 25);
    assert.deepEqual((await horarios().criarGrade(GRADE, PROFESSOR)).criados, 0); // aplicar de novo não muda nada
  });

  it('professor só na própria agenda; coordenação precisa dizer o professor; grade inválida não grava nada', async () => {
    await assert.rejects(horarios().criarGrade({ ...GRADE, professorId: carla.id }, PROFESSOR), ForbiddenError);
    await assert.rejects(horarios().criarGrade(GRADE, COORDENACAO), ValidationError);
    await assert.rejects(horarios().criarGrade({ ...GRADE, professorId: 1 }, COORDENACAO), ValidationError); // não é professor
    await assert.rejects(horarios().criarGrade({ dias: [], professorId: carla.id }, COORDENACAO), ValidationError);
    assert.equal((await repos.horarios.list({ professorId: carla.id })).length, 0);
  });

  it('professor novo já sai com a grade de atendimento', async () => {
    const criado = await usuariosServico().criar({ ...novaProfessora, horarios: { ...GRADE, dias: [2, 4] } });
    assert.equal(criado.horariosCriados, 10);
    const grade = await repos.horarios.list({ professorId: criado.id });
    assert.deepEqual([...new Set(grade.map((h) => h.diaSemana))], [2, 4]);
    assert.ok(grade.every((h) => h.duracaoMin === 45 && h.disponivel === true));
  });

  it('grade inválida: nem o acesso é criado, e o erro diz o campo da grade', async () => {
    await assert.rejects(usuariosServico().criar({ ...novaProfessora, horarios: { ...GRADE, fim: '13:00' } }), (erro) => {
      assert.deepEqual(erro.details, [{ campo: 'horarios.fim', mensagem: 'O término precisa ser depois do início.' }]);
      return true;
    });
    assert.equal(await repos.usuarios.findByEmail('bia@emmoo.com.br'), null);
  });

  it('substituir: a grade enviada vira a grade inteira; as aulas marcadas ficam e são contadas se ficaram de fora', async () => {
    await horarios().criarGrade({ ...GRADE, professorId: carla.id }, COORDENACAO); // seg a sex, 14:00–18:00
    const [{ id: alunoId }] = await repos.alunos.list();
    const aula = (data, hora, status = 'agendada') => ({ alunoId, professorId: carla.id, data, hora, duracaoMin: 45, status });
    await repos.aulas.createMany([
      aula('2026-10-06', '14:00'), // terça à tarde: fica fora da grade nova (só manhãs)
      aula('2026-10-07', '09:00'), // quarta de manhã: dentro
      aula('2026-10-08', '15:00', 'cancelada'), // cancelada não conta
      aula('2026-10-01', '14:00'), // já passou: não conta
      aula('2026-10-05', '08:00'), // hoje, já começou (agora = 08:00): não conta
    ]);

    const nova = {
      professorId: carla.id,
      substituir: true,
      faixas: [
        { dias: [1, 2, 3, 4, 5], inicio: '08:00', fim: '12:00', duracaoMin: 60 },
        { dias: [6], inicio: '09:00', fim: '11:00', duracaoMin: 60 },
      ],
    };
    const resultado = await horarios().criarGrade(nova, COORDENACAO);
    assert.deepEqual(
      [resultado.criados, resultado.removidos, resultado.mantidos, resultado.aulasForaDaGrade, resultado.horarios.length],
      [22, 25, 0, 1, 22],
    );
    assert.equal((await repos.aulas.list({ professorId: carla.id })).length, 5); // nenhuma aula foi apagada
    const vagas = await horarios().livres({ inicio: '2026-10-10', fim: '2026-10-10', professorId: carla.id }, COORDENACAO);
    assert.deepEqual(vagas.map((vaga) => vaga.hora), ['09:00', '10:00']); // sábado

    // A mesma grade de novo: nada muda.
    const deNovo = await horarios().criarGrade(nova, COORDENACAO);
    assert.deepEqual([deNovo.criados, deNovo.removidos, deNovo.mantidos], [0, 0, 22]);
  });

  it('substituir: o professor troca a própria grade, não a de outro; grade inválida não apaga nada', async () => {
    const sabado = { substituir: true, faixas: [{ dias: [6], inicio: '08:00', fim: '10:00', duracaoMin: 60 }] };
    const resultado = await horarios().criarGrade(sabado, PROFESSOR); // o Luiz tinha 8 horários (seg e qua)
    assert.deepEqual([resultado.criados, resultado.removidos], [2, 8]);
    // As aulas da Ana (seg 14:00) e do Pedro (qua 15:30) ficaram fora: 8 semanas cada, a partir de hoje.
    assert.ok(resultado.aulasForaDaGrade > 0);
    await assert.rejects(horarios().criarGrade({ ...sabado, professorId: carla.id }, PROFESSOR), ForbiddenError);
    await assert.rejects(horarios().criarGrade({ ...sabado, faixas: [] }, PROFESSOR), ValidationError);
    assert.equal((await repos.horarios.list({ professorId: 2 })).length, 2);
  });

  it('professor novo com vários períodos; erro de um período aponta o campo dele', async () => {
    const faixas = [
      { dias: [2, 4], inicio: '14:00', fim: '16:00', duracaoMin: 60 },
      { dias: [6], inicio: '09:00', fim: '12:00', duracaoMin: 90 },
    ];
    const criado = await usuariosServico().criar({ ...novaProfessora, horarios: { faixas } });
    assert.equal(criado.horariosCriados, 6); // ter e qui: 14:00 e 15:00; sábado: 09:00 e 10:30
    await assert.rejects(
      usuariosServico().criar({ ...novaProfessora, email: 'c@d.com', horarios: { faixas: [faixas[0], { ...faixas[1], fim: '09:30' }] } }),
      (erro) => {
        assert.deepEqual(erro.details, [
          { campo: 'horarios.faixas.1.fim', mensagem: 'Entre o início e o término não cabe uma aula de 90 minutos.' },
        ]);
        return true;
      },
    );
  });

  it('sem grade, ou para outro perfil, nenhum horário é criado', async () => {
    assert.equal((await usuariosServico().criar(novaProfessora)).horariosCriados, 0);
    const responsavel = await usuariosServico().criar({
      ...novaProfessora,
      email: 'rui@x.com',
      papel: 'responsavel',
      horarios: GRADE,
    });
    assert.equal(responsavel.horariosCriados, 0);
    assert.equal((await repos.horarios.list({ professorId: responsavel.id })).length, 0);
  });
});

describe('formas de pagamento', () => {
  it('nome para a tela e o recibo, inclusive das formas aceitas antes', () => {
    assert.equal(nomeDaForma('pix'), 'Pix');
    assert.equal(nomeDaForma('dinheiro'), 'Dinheiro');
    assert.equal(nomeDaForma('cartao'), 'Cartão');
    assert.equal(nomeDaForma(null), null);
    assert.equal(nomeDaForma('cheque'), null);
  });
});
