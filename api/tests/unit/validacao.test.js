import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validarAluno } from '../../src/modules/alunos/aluno.validator.js';
import { validarAgendamento } from '../../src/modules/aulas/aula.validator.js';
import { validarCadastroEscola } from '../../src/modules/escolas/escola.validator.js';
import { validarHorario } from '../../src/modules/horarios/horario.validator.js';
import { validarPlano } from '../../src/modules/planos/plano.validator.js';
import { validarUsuario } from '../../src/modules/usuarios/usuario.validator.js';
import { AppError, ValidationError } from '../../src/shared/errors.js';
import {
  assertValid,
  isNonEmptyString,
  isVazio,
  parseId,
  parseIdOpcional,
  toNumber,
  validarPeriodo,
} from '../../src/shared/validation.js';

describe('utilitários de validação', () => {
  it('isNonEmptyString considera espaços e tamanho mínimo', () => {
    assert.equal(isNonEmptyString('  ab  ', 2), true);
    assert.equal(isNonEmptyString('   '), false);
    assert.equal(isNonEmptyString(42), false);
  });
  it('toNumber aceita número ou texto numérico', () => {
    assert.equal(toNumber(3), 3);
    assert.equal(toNumber(' 7 '), 7);
    assert.ok(Number.isNaN(toNumber('')));
    assert.ok(Number.isNaN(toNumber(true)));
    assert.ok(Number.isNaN(toNumber(null)));
  });
  it('parseId aceita apenas inteiros positivos', () => {
    assert.equal(parseId('12'), 12);
    for (const invalido of ['0', '-1', '1.5', 'abc', undefined]) {
      assert.throws(() => parseId(invalido), ValidationError);
    }
  });
  it('isVazio reconhece campos opcionais não informados', () => {
    assert.deepEqual([undefined, null, '', 0, ' '].map(isVazio), [true, true, true, false, false]);
  });
  it('parseIdOpcional devolve undefined quando vazio e valida o resto', () => {
    assert.equal(parseIdOpcional('', 'professorId'), undefined);
    assert.equal(parseIdOpcional('4', 'professorId'), 4);
    assert.throws(() => parseIdOpcional('0', 'professorId'), (erro) => erro.details[0].campo === 'professorId');
  });
  it('validarPeriodo exige datas válidas, em ordem e dentro do limite', () => {
    assert.deepEqual(validarPeriodo({ inicio: '2026-10-05', fim: '2026-10-05' }, 7), { inicio: '2026-10-05', fim: '2026-10-05' });
    const campos = (periodo) => {
      try {
        validarPeriodo(periodo, 7);
        return [];
      } catch (erro) {
        return erro.details.map((d) => d.campo);
      }
    };
    assert.deepEqual(campos(), ['inicio', 'fim']);
    assert.deepEqual(campos({ inicio: '2026-10-05', fim: '2026-10-04' }), ['fim']);
    assert.deepEqual(campos({ inicio: '2026-10-05', fim: '2026-10-13' }), ['fim']);
    assert.deepEqual(campos({ inicio: '2026-10-05', fim: '2026-10-12' }), []);
  });
  it('assertValid só lança quando há erros', () => {
    assert.doesNotThrow(() => assertValid([]));
    assert.throws(() => assertValid([{ campo: 'x', mensagem: 'y' }]), (erro) => {
      assert.ok(erro instanceof AppError);
      assert.equal(erro.status, 400);
      assert.deepEqual(erro.details, [{ campo: 'x', mensagem: 'y' }]);
      return true;
    });
  });
});

describe('validarPlano (RF03)', () => {
  const valido = { nome: ' Particular · 1 aula por semana ', tipo: 'particular', valor: '140', freqSemanal: 1 };

  it('normaliza um plano válido e aplica duração padrão de 45 min', () => {
    const { erros, dados } = validarPlano(valido);
    assert.deepEqual(erros, []);
    assert.deepEqual(dados, { nome: 'Particular · 1 aula por semana', tipo: 'particular', valor: 140, freqSemanal: 1, duracaoMin: 45 });
  });
  it('arredonda o valor para centavos', () => {
    assert.equal(validarPlano({ ...valido, valor: 99.999 }).dados.valor, 100);
  });
  it('aponta todos os campos inválidos', () => {
    const { erros, dados } = validarPlano({ nome: 'A', tipo: 'vip', valor: 0, freqSemanal: 9, duracaoMin: 5 });
    assert.equal(dados, null);
    assert.deepEqual(erros.map((e) => e.campo), ['nome', 'tipo', 'valor', 'freqSemanal', 'duracaoMin']);
  });
  it('trata entrada ausente', () => {
    assert.equal(validarPlano().erros.length, 4);
  });
});

describe('validarAluno (RF02)', () => {
  const valido = { nome: ' Ana ', contato: '(47) 99999-0001', instrumento: 'Violino', planoId: '1' };

  it('normaliza um aluno válido sem responsável', () => {
    const { erros, dados } = validarAluno(valido);
    assert.deepEqual(erros, []);
    assert.deepEqual(dados, {
      nome: 'Ana',
      contato: '(47) 99999-0001',
      instrumento: 'Violino',
      planoId: 1,
      usuarioRespId: null,
    });
  });
  it('aceita responsável opcional', () => {
    assert.equal(validarAluno({ ...valido, usuarioRespId: 3 }).dados.usuarioRespId, 3);
    assert.equal(validarAluno({ ...valido, usuarioRespId: '' }).dados.usuarioRespId, null);
  });
  it('aponta os campos inválidos', () => {
    const { erros, dados } = validarAluno({ nome: '', contato: '123', instrumento: '', planoId: 'x', usuarioRespId: -2 });
    assert.equal(dados, null);
    assert.deepEqual(erros.map((e) => e.campo), ['nome', 'contato', 'instrumento', 'planoId', 'usuarioRespId']);
  });
  it('trata entrada ausente', () => {
    assert.equal(validarAluno().erros.length, 4);
  });
  it('data de nascimento e observações: opcionais; ausentes ficam fora dos dados (a edição não as apaga)', () => {
    const hoje = { hoje: '2026-10-07' };
    const dados = validarAluno({ ...valido, dataNascimento: '2016-03-09', observacoes: '  Canhota; prefere repertório pop.  ' }, hoje).dados;
    assert.deepEqual([dados.dataNascimento, dados.observacoes], ['2016-03-09', 'Canhota; prefere repertório pop.']);
    const vazios = validarAluno({ ...valido, dataNascimento: '', observacoes: '   ' }, hoje).dados;
    assert.deepEqual([vazios.dataNascimento, vazios.observacoes], [null, null]);
    assert.equal('dataNascimento' in validarAluno(valido, hoje).dados, false);
    assert.equal('observacoes' in validarAluno(valido, hoje).dados, false);
    const campos = (extra) => validarAluno({ ...valido, ...extra }, hoje).erros.map((e) => e.campo);
    for (const dataNascimento of ['2026-10-08', '1899-12-31', '2016-02-30', '09/03/2016']) {
      assert.deepEqual(campos({ dataNascimento }), ['dataNascimento']);
    }
    assert.deepEqual(campos({ dataNascimento: '2026-10-07' }), []); // nasceu hoje
    assert.deepEqual(campos({ observacoes: 'x'.repeat(501) }), ['observacoes']);
    assert.deepEqual(campos({ observacoes: 42 }), ['observacoes']);
  });
});

describe('validarHorario (RF04)', () => {
  it('normaliza e aplica duração padrão de 45 min', () => {
    assert.deepEqual(validarHorario({ diaSemana: '1', horaInicio: '14:00', duracaoMin: '' }).dados, {
      diaSemana: 1,
      horaInicio: '14:00',
      duracaoMin: 45,
      professorId: undefined,
    });
    assert.equal(validarHorario({ diaSemana: 0, horaInicio: '08:00', professorId: '2' }).dados.professorId, 2);
  });
  it('aponta os campos inválidos', () => {
    const { erros, dados } = validarHorario({ diaSemana: 7, horaInicio: '8h', duracaoMin: 10, professorId: 'x' });
    assert.equal(dados, null);
    assert.deepEqual(erros.map((e) => e.campo), ['diaSemana', 'horaInicio', 'duracaoMin', 'professorId']);
    assert.equal(validarHorario().erros.length, 2);
  });
});

describe('validarAgendamento (RF05)', () => {
  const valido = { alunoId: '1', professorId: 2, data: '2026-10-05', hora: '14:00' };

  it('normaliza: duração do plano (null) e uma semana por padrão', () => {
    assert.deepEqual(validarAgendamento(valido).dados, {
      alunoId: 1,
      professorId: 2,
      data: '2026-10-05',
      hora: '14:00',
      duracaoMin: null,
      semanas: 1,
    });
    const serie = validarAgendamento({ ...valido, duracaoMin: '60', semanas: '4' }).dados;
    assert.deepEqual([serie.duracaoMin, serie.semanas], [60, 4]);
  });
  it('aponta os campos inválidos', () => {
    const { erros, dados } = validarAgendamento({
      alunoId: 0,
      professorId: 'x',
      data: '2026-02-30',
      hora: '14:00:00',
      duracaoMin: 300,
      semanas: 27,
    });
    assert.equal(dados, null);
    assert.deepEqual(erros.map((e) => e.campo), ['alunoId', 'professorId', 'data', 'hora', 'duracaoMin', 'semanas']);
    assert.equal(validarAgendamento().erros.length, 4);
  });
});

describe('validarUsuario (RF01)', () => {
  const valido = { nome: ' Bia ', email: ' BIA@Sol.com ', login: ' Bia.Silva ', senha: 'segredo', papel: 'professor' };

  it('normaliza nome, e-mail e usuário', () => {
    assert.deepEqual(validarUsuario(valido).dados, {
      nome: 'Bia',
      email: 'bia@sol.com',
      login: 'bia.silva',
      senha: 'segredo',
      papel: 'professor',
    });
  });
  it('o usuário é opcional (entra pelo e-mail)', () => {
    for (const login of [undefined, null, '', '   ']) {
      assert.equal(validarUsuario({ ...valido, login }).dados.login, null);
    }
  });
  it('aponta os campos inválidos', () => {
    const { erros, dados } = validarUsuario({ nome: 'B', email: 'sem-arroba', login: 'a@b', senha: '123', papel: 'aluno' });
    assert.equal(dados, null);
    assert.deepEqual(erros.map((e) => e.campo), ['nome', 'email', 'login', 'senha', 'papel']);
    assert.equal(validarUsuario().erros.length, 4); // nome, e-mail, senha e papel
    assert.equal(validarUsuario({ ...valido, login: 'ab' }).erros[0].campo, 'login'); // curto demais
  });
  it('na edição, senha em branco mantém a atual; se informada, segue o mínimo', () => {
    const semSenha = validarUsuario({ ...valido, senha: '' }, { exigirSenha: false });
    assert.deepEqual([semSenha.erros, semSenha.dados.senha], [[], null]);
    assert.deepEqual(validarUsuario({ ...valido, senha: '123' }, { exigirSenha: false }).erros.map((e) => e.campo), ['senha']);
    assert.deepEqual(validarUsuario({ ...valido, senha: '' }).erros.map((e) => e.campo), ['senha']);
  });

  it('telefone opcional, com DDD (10 a 13 dígitos); em branco fica sem telefone', () => {
    for (const telefone of ['(11) 98765-4321', '11 3333-4444', '+55 47 99999-0002']) {
      assert.equal(validarUsuario({ ...valido, telefone: ` ${telefone} ` }).dados.telefone, telefone);
    }
    for (const telefone of ['', '   ', null]) assert.equal(validarUsuario({ ...valido, telefone }).dados.telefone, null);
    for (const telefone of ['9876-5432', 'abc 1234567890', '(11) 98765-4321 ramal 2', 12345678901, '1'.repeat(14)]) {
      assert.deepEqual(validarUsuario({ ...valido, telefone }).erros, [
        { campo: 'telefone', mensagem: 'Informe o telefone com DDD, como (11) 98765-4321.' },
      ]);
    }
  });

  it('instrumentos do professor: lista ou texto com vírgulas, sem repetidos (nem por acento ou maiúscula)', () => {
    const instrumentos = (valor) => validarUsuario({ ...valido, instrumentos: valor }).dados.instrumentos;
    assert.equal(instrumentos([' Piano ', 'Violão', 'violao', 'Canto  lírico', '']), 'Piano, Violão, Canto lírico');
    assert.equal(instrumentos('Bateria, Percussão,, '), 'Bateria, Percussão');
    assert.equal(instrumentos([]), '');
    assert.equal(instrumentos(null), '');
    const erro = (valor) => validarUsuario({ ...valido, instrumentos: valor }).erros.map((e) => e.mensagem);
    assert.deepEqual(erro(['P']), ['Cada instrumento deve ter de 2 a 40 caracteres, sem vírgula.']);
    assert.deepEqual(erro(['Piano, Violão']), ['Cada instrumento deve ter de 2 a 40 caracteres, sem vírgula.']);
    assert.deepEqual(erro(['x'.repeat(41)]), ['Cada instrumento deve ter de 2 a 40 caracteres, sem vírgula.']);
    assert.deepEqual(erro([1, 2]), ['Informe os instrumentos como uma lista de nomes.']);
    assert.deepEqual(erro({ nome: 'Piano' }), ['Informe os instrumentos como uma lista de nomes.']);
    assert.deepEqual(erro(Array.from({ length: 11 }, (_, i) => `Instrumento ${i}`)), ['Informe no máximo 10 instrumentos.']);
  });

  it('telefone e instrumentos ausentes ficam fora dos dados (a edição não os apaga); só professor tem instrumentos', () => {
    assert.equal('telefone' in validarUsuario(valido).dados, false);
    assert.equal('instrumentos' in validarUsuario(valido).dados, false);
    // Outro perfil: os instrumentos são sempre apagados, mesmo enviados (e nem são validados).
    const responsavel = validarUsuario({ ...valido, papel: 'responsavel', instrumentos: ['P'] });
    assert.deepEqual([responsavel.erros, responsavel.dados.instrumentos], [[], '']);
    assert.equal(validarUsuario({ ...valido, papel: 'coordenacao' }).dados.instrumentos, '');
  });
});

describe('validarCadastroEscola (multi-tenant)', () => {
  const valido = { nomeEscola: ' Escola Sol ', codigo: ' Escola-Sol ', nome: 'Rita', email: 'rita@sol.com', senha: 'segredo' };

  it('separa a escola de quem vai coordená-la', () => {
    assert.deepEqual(validarCadastroEscola(valido).dados, {
      escola: { nome: 'Escola Sol', codigo: 'escola-sol' },
      responsavel: { nome: 'Rita', email: 'rita@sol.com', login: null, senha: 'segredo' },
    });
  });
  it('o código vira parte do acesso: só minúsculas, números e hífen, sem hífen nas pontas', () => {
    for (const codigo of ['sol', 'escola-sol-2', 'a1b']) {
      assert.equal(validarCadastroEscola({ ...valido, codigo }).erros.length, 0, codigo);
    }
    for (const codigo of ['so', '-sol', 'sol-', 'escola sol', 'escola_sol', 'açaí', 'a'.repeat(41), 42]) {
      assert.deepEqual(validarCadastroEscola({ ...valido, codigo }).erros.map((e) => e.campo), ['codigo'], String(codigo));
    }
  });
  it('aponta todos os campos inválidos, da escola e da pessoa', () => {
    const { erros, dados } = validarCadastroEscola({ nomeEscola: 'AB', codigo: 'x', nome: '', email: 'x', senha: '1' });
    assert.equal(dados, null);
    assert.deepEqual(erros.map((e) => e.campo), ['nomeEscola', 'codigo', 'nome', 'email', 'senha']);
    assert.equal(validarCadastroEscola().erros.length, 5);
  });
});
