import { describe, expect, it } from 'vitest';
import {
  conflitoDaFaixa,
  errosDaGrade,
  GRADE_PADRAO,
  gradeDosHorarios,
  gradeParaApi,
  gradeTemDias,
  horasDaFaixa,
  nomeDosDias,
  novaFaixa,
  novaGrade,
  resumoDaFaixa,
  totalDaGrade,
} from './GradeDeHorarios.jsx';

const [PADRAO] = GRADE_PADRAO.faixas;
const semChave = ({ faixas }) => faixas.map(({ chave: _chave, ...faixa }) => faixa);

describe('grade de atendimento em períodos (prévia no formulário)', () => {
  it('as horas de início: aulas seguidas que terminam até o fim (a mesma conta da API)', () => {
    expect(horasDaFaixa(PADRAO)).toEqual(['14:00', '14:45', '15:30', '16:15', '17:00']);
    expect(horasDaFaixa({ inicio: '08:00', fim: '10:00', duracaoMin: '60' })).toEqual(['08:00', '09:00']);
    expect(horasDaFaixa({ inicio: '', fim: '10:00', duracaoMin: '60' })).toEqual([]);
    expect(horasDaFaixa({ inicio: '10:00', fim: '09:00', duracaoMin: '60' })).toEqual([]);
  });

  it('resume o que um período cria, ou o que falta', () => {
    expect(resumoDaFaixa({ ...PADRAO, dias: [2] })).toBe('5 aulas por dia (14:00, 14:45, 15:30, 16:15 e 17:00) — 5 horários na semana.');
    expect(resumoDaFaixa({ ...PADRAO, fim: '14:45' })).toBe('1 aula por dia (14:00) — 5 horários na semana.');
    expect(resumoDaFaixa({ ...PADRAO, fim: '14:30' })).toBe('Entre o início e o término não cabe uma aula de 45 minutos.');
    expect(resumoDaFaixa({ ...PADRAO, fim: '12:00' })).toBe('O término precisa ser depois do início.');
    expect(resumoDaFaixa({ ...PADRAO, fim: '' })).toBe('Entre o início e o término não cabe uma aula de 45 minutos.');
    expect(resumoDaFaixa({ ...PADRAO, dias: [] })).toBe('Nenhum dia marcado.');
    expect(resumoDaFaixa({ ...PADRAO, dias: [] }, 'Sem horários.')).toBe('Sem horários.');
  });

  it('total da semana e se há algum dia marcado', () => {
    const grade = { faixas: [PADRAO, { dias: [6], inicio: '08:00', fim: '12:00', duracaoMin: '60' }] };
    expect(totalDaGrade(grade)).toBe(29); // 5 × 5 + 4
    expect(gradeTemDias(grade)).toBe(true);
    expect(gradeTemDias({ faixas: [{ ...PADRAO, dias: [] }] })).toBe(false);
  });

  it('os dias por extenso curto: seguidos viram intervalo', () => {
    expect(nomeDosDias([5, 1, 2, 3, 4])).toBe('Seg a Sex');
    expect(nomeDosDias([1, 3, 5])).toBe('Seg, Qua e Sex');
    expect(nomeDosDias([6, 0])).toBe('Sáb e Dom');
    expect(nomeDosDias([5, 6, 0])).toBe('Sex a Dom');
    expect(nomeDosDias([6])).toBe('Sáb');
  });

  it('períodos que se cruzam no mesmo dia (a mesma mensagem da API); encostar não é cruzar', () => {
    const tarde = { dias: [1, 3], inicio: '14:00', fim: '18:00', duracaoMin: '45' };
    expect(conflitoDaFaixa([tarde, { dias: [3, 6], inicio: '17:00', fim: '19:00' }], 1)).toBe(
      'Cruza com o período 1 na quarta-feira (14:00–18:00).',
    );
    expect(conflitoDaFaixa([{ ...tarde, dias: [6] }, { dias: [6], inicio: '15:00', fim: '16:00' }], 1)).toBe(
      'Cruza com o período 1 no sábado (14:00–18:00).',
    );
    expect(conflitoDaFaixa([tarde, { dias: [1], inicio: '18:00', fim: '20:00' }], 1)).toBeNull();
    expect(conflitoDaFaixa([tarde, { dias: [2], inicio: '14:00', fim: '18:00' }], 1)).toBeNull();
    expect(conflitoDaFaixa([tarde, { dias: [1], inicio: '', fim: '20:00' }], 1)).toBeNull(); // incompleto: ainda não
    expect(conflitoDaFaixa([tarde], 0)).toBeNull();
  });

  it('período novo: sugere o sábado de manhã, depois o domingo, com a duração do primeiro', () => {
    const grade = { faixas: [{ ...PADRAO, duracaoMin: '60' }] };
    const sabado = novaFaixa(grade);
    expect(sabado).toMatchObject({ dias: [6], inicio: '08:00', fim: '12:00', duracaoMin: '60' });
    const domingo = novaFaixa({ faixas: [...grade.faixas, sabado] });
    expect(domingo.dias).toEqual([0]);
    expect(novaFaixa({ faixas: [...grade.faixas, sabado, domingo] }).dias).toEqual([]);
    expect(new Set([sabado.chave, domingo.chave]).size).toBe(2); // cada período com a sua chave
  });

  it('corpo para a API: os períodos na ordem da tela, dias em ordem e duração como número', () => {
    const grade = {
      faixas: [
        { chave: 7, dias: [5, 1, 3], inicio: '14:00', fim: '18:00', duracaoMin: '60' },
        { chave: 8, dias: [], inicio: '08:00', fim: '12:00', duracaoMin: '45' },
      ],
    };
    expect(gradeParaApi(grade)).toEqual({
      faixas: [
        { dias: [1, 3, 5], inicio: '14:00', fim: '18:00', duracaoMin: 60 },
        { dias: [], inicio: '08:00', fim: '12:00', duracaoMin: 45 },
      ],
    });
  });

  it('erros da API: por período, do formato de um período só e da grade toda', () => {
    expect(
      errosDaGrade({
        'horarios.fim': 'Depois do início.',
        nome: 'Informe o nome.',
        dias: 'Escolha um dia.',
        'horarios.faixas.2.inicio': 'Cruza com o período 1.',
        'faixas.1.duracaoMin': 'Entre 15 e 240.',
        faixas: 'No máximo 21.',
      }),
    ).toEqual({
      geral: 'No máximo 21.',
      faixas: [{ fim: 'Depois do início.', dias: 'Escolha um dia.' }, { duracaoMin: 'Entre 15 e 240.' }, { inicio: 'Cruza com o período 1.' }],
    });
    expect(errosDaGrade({ nome: 'x' })).toEqual({ faixas: [] });
  });

  it('a grade a partir dos horários que o professor tem: refaz exatamente os mesmos horários', () => {
    const horario = (diaSemana, horaInicio, duracaoMin = 45) => ({ diaSemana, horaInicio, duracaoMin });
    const horarios = [
      // Seg a Sex, 14:00–16:15 (3 aulas de 45 min); sábado, 08:00–10:00 (aulas de 60); segunda também à noite.
      ...[1, 2, 3, 4, 5].flatMap((dia) => ['14:00', '14:45', '15:30'].map((hora) => horario(dia, hora))),
      horario(6, '09:00', 60),
      horario(6, '08:00', 60),
      horario(1, '19:00', 50),
    ];
    const grade = gradeDosHorarios(horarios);
    expect(semChave(grade)).toEqual([
      { dias: [1, 2, 3, 4, 5], inicio: '14:00', fim: '16:15', duracaoMin: '45' },
      { dias: [1], inicio: '19:00', fim: '19:50', duracaoMin: '50' },
      { dias: [6], inicio: '08:00', fim: '10:00', duracaoMin: '60' },
    ]);
    expect(totalDaGrade(grade)).toBe(horarios.length);
    // Um buraco no meio (o horário das 14:45 de quarta foi tirado) separa o dia em dois períodos.
    const comBuraco = gradeDosHorarios(horarios.filter((h) => !(h.diaSemana === 3 && h.horaInicio === '14:45')));
    expect(semChave(comBuraco).filter((faixa) => faixa.dias.includes(3))).toEqual([
      { dias: [3], inicio: '14:00', fim: '14:45', duracaoMin: '45' },
      { dias: [3], inicio: '15:30', fim: '16:15', duracaoMin: '45' },
    ]);
    expect(gradeDosHorarios([])).toEqual({ faixas: [] });
  });

  it('grade nova (para quem não tem horários): a sugerida, com chave própria', () => {
    const nova = novaGrade();
    expect(semChave(nova)).toEqual(semChave(GRADE_PADRAO));
    expect(nova.faixas[0].chave).not.toBe(GRADE_PADRAO.faixas[0].chave);
  });
});
