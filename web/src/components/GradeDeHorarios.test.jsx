import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import GradeDeHorarios, {
  copiarHorarios,
  errosDaGrade,
  faixasDaGrade,
  GRADE_PADRAO,
  gradeDosHorarios,
  gradeParaApi,
  gradeTemDias,
  horasDaFaixa,
  nomeDosDias,
  novaGrade,
  problemaDaGrade,
  problemaDoIntervalo,
  proximoIntervalo,
  resumoDoIntervalo,
  sugestaoParaODia,
  totalDaGrade,
} from './GradeDeHorarios.jsx';

const TARDE = { inicio: '14:00', fim: '18:00', duracaoMin: '45' };
const intervalo = (inicio, fim, duracaoMin = '45', chave = `${inicio}-${fim}`) => ({ chave, inicio, fim, duracaoMin });
/** Uma grade com só os dias pedidos ligados: { 1: [intervalos], 6: [...] }. */
function grade(porDia) {
  return {
    dias: [1, 2, 3, 4, 5, 6, 0].map((dia) => ({ dia, ativo: dia in porDia, intervalos: porDia[dia] ?? [] })),
  };
}
const semChaves = (lista) => lista.map(({ chave: _chave, ...resto }) => resto);
const doDia = (valor, dia) => valor.dias.find((item) => item.dia === dia);

describe('grade de atendimento dia a dia — contas', () => {
  it('as horas de início: aulas seguidas que terminam até o fim (a mesma conta da API)', () => {
    expect(horasDaFaixa(TARDE)).toEqual(['14:00', '14:45', '15:30', '16:15', '17:00']);
    expect(horasDaFaixa({ inicio: '08:00', fim: '10:00', duracaoMin: '60' })).toEqual(['08:00', '09:00']);
    expect(horasDaFaixa({ inicio: '', fim: '10:00', duracaoMin: '60' })).toEqual([]);
    expect(horasDaFaixa({ inicio: '10:00', fim: '09:00', duracaoMin: '60' })).toEqual([]);
    expect(resumoDoIntervalo(TARDE)).toBe('5 aulas: 14:00, 14:45, 15:30, 16:15 e 17:00');
    expect(resumoDoIntervalo({ inicio: '08:00', fim: '09:00', duracaoMin: '60' })).toBe('1 aula: 08:00');
  });

  it('os dias por extenso curto: seguidos viram intervalo', () => {
    expect(nomeDosDias([5, 1, 2, 3, 4])).toBe('Seg a Sex');
    expect(nomeDosDias([1, 3, 5])).toBe('Seg, Qua e Sex');
    expect(nomeDosDias([6, 0])).toBe('Sáb e Dom');
    expect(nomeDosDias([5, 6, 0])).toBe('Sex a Dom');
    expect(nomeDosDias([6])).toBe('Sáb');
  });

  it('o que impede um horário de valer: incompleto, invertido, sem lugar para uma aula, cruzando outro', () => {
    expect(problemaDoIntervalo([intervalo('', '12:00')], 0)).toBe('Informe o início e o término.');
    expect(problemaDoIntervalo([intervalo('12:00', '10:00')], 0)).toBe('O término precisa ser depois do início.');
    expect(problemaDoIntervalo([intervalo('14:00', '14:30')], 0)).toBe('Entre 14:00 e 14:30 não cabe uma aula de 45 minutos.');
    const dia = [intervalo('14:00', '18:00'), intervalo('17:00', '19:00'), intervalo('18:00', '20:00')];
    expect(problemaDoIntervalo(dia, 0)).toBeNull();
    expect(problemaDoIntervalo(dia, 1)).toBe('Cruza com o horário das 14:00 às 18:00.');
    expect(problemaDoIntervalo([dia[0], dia[2]], 1)).toBeNull(); // encostar não é cruzar
  });

  it('o primeiro problema da grade, com o dia, para dizer antes de salvar (dia desligado não conta)', () => {
    expect(problemaDaGrade(GRADE_PADRAO)).toBeNull();
    const comProblema = grade({ 1: [intervalo('14:00', '18:00')], 6: [intervalo('12:00', '08:00')] });
    expect(problemaDaGrade(comProblema)).toBe('Sábado: o término precisa ser depois do início.');
    const desligado = { dias: comProblema.dias.map((item) => (item.dia === 6 ? { ...item, ativo: false } : item)) };
    expect(problemaDaGrade(desligado)).toBeNull();
  });

  it('total da semana e se algum dia atende', () => {
    expect(totalDaGrade(GRADE_PADRAO)).toBe(25); // 5 aulas × segunda a sexta
    const comSabado = grade({ 1: [intervalo('14:00', '18:00')], 6: [intervalo('08:00', '12:00', '60')] });
    expect(totalDaGrade(comSabado)).toBe(9); // 5 + 4
    expect(gradeTemDias(comSabado)).toBe(true);
    expect(gradeTemDias(grade({}))).toBe(false);
  });
});

describe('grade de atendimento dia a dia — ida e volta com a API', () => {
  it('o mesmo horário em vários dias vira uma faixa só; cada dia pode ter o seu (o sábado, de manhã)', () => {
    const semana = grade({
      1: [intervalo('19:00', '21:00', '60', 'seg-noite'), intervalo('14:00', '18:00', '45', 'seg-tarde')],
      2: [intervalo('14:00', '18:00', '45', 'ter')],
      3: [intervalo('14:00', '18:00', '45', 'qua')],
      6: [intervalo('08:00', '12:00', '60', 'sab')],
    });
    expect(gradeParaApi(semana)).toEqual({
      faixas: [
        { dias: [1, 2, 3], inicio: '14:00', fim: '18:00', duracaoMin: 45 },
        { dias: [1], inicio: '19:00', fim: '21:00', duracaoMin: 60 },
        { dias: [6], inicio: '08:00', fim: '12:00', duracaoMin: 60 },
      ],
    });
    expect(faixasDaGrade(semana).map((faixa) => faixa.origens)).toEqual([['seg-tarde', 'ter', 'qua'], ['seg-noite'], ['sab']]);
    // Domingo vai como dia 0, em ordem; dia desligado não vai.
    const domingo = grade({ 6: [intervalo('08:00', '12:00')], 0: [intervalo('08:00', '12:00')] });
    expect(gradeParaApi(domingo).faixas[0].dias).toEqual([0, 6]);
    expect(gradeParaApi(grade({})).faixas).toEqual([]);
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
    const atual = gradeDosHorarios(horarios);
    expect(semChaves(doDia(atual, 1).intervalos)).toEqual([
      { inicio: '14:00', fim: '16:15', duracaoMin: '45' },
      { inicio: '19:00', fim: '19:50', duracaoMin: '50' },
    ]);
    expect(semChaves(doDia(atual, 6).intervalos)).toEqual([{ inicio: '08:00', fim: '10:00', duracaoMin: '60' }]);
    expect(doDia(atual, 0)).toEqual({ dia: 0, ativo: false, intervalos: [] });
    expect(totalDaGrade(atual)).toBe(horarios.length);
    expect(gradeParaApi(atual).faixas).toEqual([
      { dias: [1, 2, 3, 4, 5], inicio: '14:00', fim: '16:15', duracaoMin: 45 },
      { dias: [1], inicio: '19:00', fim: '19:50', duracaoMin: 50 },
      { dias: [6], inicio: '08:00', fim: '10:00', duracaoMin: 60 },
    ]);
    // Um buraco no meio (o horário das 14:45 de quarta foi tirado) separa o dia em dois horários.
    const comBuraco = gradeDosHorarios(horarios.filter((h) => !(h.diaSemana === 3 && h.horaInicio === '14:45')));
    expect(semChaves(doDia(comBuraco, 3).intervalos)).toEqual([
      { inicio: '14:00', fim: '14:45', duracaoMin: '45' },
      { inicio: '15:30', fim: '16:15', duracaoMin: '45' },
    ]);
    expect(gradeTemDias(gradeDosHorarios([]))).toBe(false);
  });

  it('erros da API voltam aos horários da tela que formaram a faixa; os da grade toda, para o geral', () => {
    const semana = grade({
      1: [intervalo('14:00', '18:00', '45', 'seg')],
      2: [intervalo('14:00', '18:00', '45', 'ter')],
      6: [intervalo('08:00', '12:00', '60', 'sab')],
    });
    expect(
      errosDaGrade(
        {
          'horarios.faixas.1.inicio': 'Cruza com o período 1.',
          'faixas.0.duracaoMin': 'Entre 15 e 240.',
          nome: 'Informe o nome.',
          faixas: 'No máximo 21.',
        },
        semana,
      ),
    ).toEqual({
      geral: 'No máximo 21.',
      intervalos: { seg: { duracaoMin: 'Entre 15 e 240.' }, ter: { duracaoMin: 'Entre 15 e 240.' }, sab: { inicio: 'Cruza com o período 1.' } },
    });
    // Do formato de um horário só: para os da primeira faixa. Faixa que não existe (ou sem a grade): para o geral.
    expect(errosDaGrade({ 'horarios.fim': 'Depois do início.' }, semana).intervalos).toEqual({
      seg: { fim: 'Depois do início.' },
      ter: { fim: 'Depois do início.' },
    });
    expect(errosDaGrade({ 'faixas.5.fim': 'Depois do início.' }, semana)).toEqual({ geral: 'Depois do início.', intervalos: {} });
    expect(errosDaGrade({ nome: 'x' })).toEqual({ intervalos: {} });
  });

  it('grade nova (para quem não tem horários): a sugerida — segunda a sexta à tarde —, com chaves próprias', () => {
    const nova = novaGrade();
    expect(gradeParaApi(nova)).toEqual(gradeParaApi(GRADE_PADRAO));
    expect(gradeParaApi(nova).faixas).toEqual([{ dias: [1, 2, 3, 4, 5], inicio: '14:00', fim: '18:00', duracaoMin: 45 }]);
    expect(doDia(nova, 1).intervalos[0].chave).not.toBe(doDia(GRADE_PADRAO, 1).intervalos[0].chave);
    expect(doDia(nova, 6).ativo).toBe(false);
  });
});

describe('grade de atendimento dia a dia — sugestões', () => {
  it('ao ligar um dia: repete o vizinho do mesmo tipo; sem nenhum, tarde na semana e manhã no fim de semana', () => {
    const semana = grade({ 2: [intervalo('13:00', '17:00', '50')], 4: [intervalo('15:00', '19:00')] });
    expect(semChaves(sugestaoParaODia(semana, 3))).toEqual([{ inicio: '13:00', fim: '17:00', duracaoMin: '50' }]); // empate: a terça
    expect(semChaves(sugestaoParaODia(semana, 5))).toEqual([{ inicio: '15:00', fim: '19:00', duracaoMin: '45' }]);
    // Fim de semana não repete a semana: sugere a manhã, com a duração que a grade usa.
    expect(semChaves(sugestaoParaODia(semana, 6))).toEqual([{ inicio: '08:00', fim: '12:00', duracaoMin: '50' }]);
    const comSabado = grade({ 6: [intervalo('09:00', '13:00', '60')] });
    expect(semChaves(sugestaoParaODia(comSabado, 0))).toEqual([{ inicio: '09:00', fim: '13:00', duracaoMin: '60' }]);
    expect(semChaves(sugestaoParaODia(grade({}), 1))).toEqual([{ inicio: '14:00', fim: '18:00', duracaoMin: '45' }]);
    // A cópia tem chaves novas (não divide o horário com o vizinho).
    expect(sugestaoParaODia(semana, 3)[0].chave).not.toBe(doDia(semana, 2).intervalos[0].chave);
  });

  it('outro horário no dia: a manhã, a tarde ou a noite livre; senão, uma hora depois do último', () => {
    expect(semChaves([proximoIntervalo([intervalo('14:00', '18:00', '60')])])).toEqual([{ inicio: '08:00', fim: '12:00', duracaoMin: '60' }]);
    expect(proximoIntervalo([intervalo('08:00', '12:00')])).toMatchObject({ inicio: '14:00', fim: '18:00' });
    expect(proximoIntervalo([intervalo('08:00', '12:00'), intervalo('14:00', '18:00')])).toMatchObject({ inicio: '19:00', fim: '21:00' });
    expect(proximoIntervalo([intervalo('07:00', '22:00')])).toMatchObject({ inicio: '22:00', fim: '23:00' });
    expect(proximoIntervalo([intervalo('07:00', '23:30')])).toMatchObject({ inicio: '23:30', fim: '23:59' });
    expect(proximoIntervalo([])).toMatchObject({ inicio: '08:00', fim: '12:00', duracaoMin: '45' });
  });

  it('copiar os horários de um dia para outros: eles passam a atender, com os mesmos horários', () => {
    const semana = grade({ 1: [intervalo('14:00', '18:00'), intervalo('19:00', '21:00')], 2: [intervalo('08:00', '10:00')] });
    const copiada = copiarHorarios(semana, 1, [2, 5, 1]);
    for (const dia of [2, 5]) {
      expect(doDia(copiada, dia).ativo).toBe(true);
      expect(semChaves(doDia(copiada, dia).intervalos)).toEqual(semChaves(doDia(semana, 1).intervalos));
    }
    expect(doDia(copiada, 1)).toBe(doDia(semana, 1)); // a origem fica como está
    expect(doDia(copiada, 3).ativo).toBe(false);
  });
});

/** A grade de verdade, controlada como nas páginas. */
function GradeControlada({ inicial, erros }) {
  const [valor, setValor] = useState(inicial);
  return (
    <>
      <GradeDeHorarios valor={valor} onChange={setValor} erros={erros} mensagemSemDias="Ninguém atende." />
      <output data-testid="api">{JSON.stringify(gradeParaApi(valor))}</output>
    </>
  );
}
const enviada = () => JSON.parse(screen.getByTestId('api').textContent);
const dia = (nome) => screen.getByRole('group', { name: nome });

describe('GradeDeHorarios — a tela', () => {
  it('cada dia liga e desliga; o sábado ganha horário próprio, diferente da semana', () => {
    render(<GradeControlada inicial={novaGrade()} />);
    expect(screen.getByRole('checkbox', { name: 'Segunda' })).toBeChecked();
    expect(within(dia('Sábado')).getByText('Sem atendimento')).toBeInTheDocument();
    expect(screen.getByText('25 horários na semana')).toBeInTheDocument();
    // Em cada horário, só quantas aulas cabem (as horas ficam no título, ao passar o mouse).
    expect(within(dia('Segunda')).getByText('5 aulas')).toHaveAttribute('title', '5 aulas: 14:00, 14:45, 15:30, 16:15 e 17:00');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Sábado' }));
    expect(within(dia('Sábado')).getByLabelText('Das')).toHaveValue('08:00'); // fim de semana: a manhã
    fireEvent.change(within(dia('Sábado')).getByLabelText('Até'), { target: { value: '11:00' } });
    // A duração fica no topo; "Diferente por dia" dá uma a cada horário.
    expect(within(dia('Sábado')).queryByLabelText('Cada aula')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Duração das aulas'), { target: { value: 'por-dia' } });
    fireEvent.change(within(dia('Sábado')).getByLabelText('Cada aula'), { target: { value: '60' } });
    expect(within(dia('Sábado')).getByText('3 aulas')).toHaveAttribute('title', '3 aulas: 08:00, 09:00 e 10:00');

    // A sexta só à noite: muda só a sexta.
    fireEvent.change(within(dia('Sexta')).getByLabelText('Das'), { target: { value: '18:00' } });
    fireEvent.change(within(dia('Sexta')).getByLabelText('Até'), { target: { value: '21:00' } });
    expect(enviada().faixas).toEqual([
      { dias: [1, 2, 3, 4], inicio: '14:00', fim: '18:00', duracaoMin: 45 },
      { dias: [5], inicio: '18:00', fim: '21:00', duracaoMin: 45 },
      { dias: [6], inicio: '08:00', fim: '11:00', duracaoMin: 60 },
    ]);
    expect(screen.getByText('27 horários na semana')).toBeInTheDocument(); // 4 × 5 + 4 + 3

    // Desligar guarda o horário enquanto se edita: ligar de novo o traz de volta.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sábado' }));
    expect(enviada().faixas).toHaveLength(2);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sábado' }));
    expect(within(dia('Sábado')).getByLabelText('Até')).toHaveValue('11:00');
  });

  it('outro horário no dia (manhã e tarde); o que cruza aparece na hora; o "x" tira', () => {
    render(<GradeControlada inicial={novaGrade()} />);
    fireEvent.click(within(dia('Segunda')).getByRole('button', { name: 'Outro horário' }));
    const das = within(dia('Segunda')).getAllByLabelText('Das');
    expect(das.map((campo) => campo.value)).toEqual(['08:00', '14:00']); // a manhã entra antes da tarde
    fireEvent.change(within(dia('Segunda')).getAllByLabelText('Até')[0], { target: { value: '15:00' } });
    expect(within(dia('Segunda')).getByText('Cruza com o horário das 08:00 às 15:00.')).toBeInTheDocument();
    fireEvent.click(within(dia('Segunda')).getByRole('button', { name: 'Remover o horário das 08:00 às 15:00' }));
    expect(within(dia('Segunda')).getAllByLabelText('Das')).toHaveLength(1);
    // Com um horário só, não há "x": tira-se desligando o dia. No máximo três por dia.
    expect(within(dia('Segunda')).queryByRole('button', { name: /Remover o horário/ })).not.toBeInTheDocument();
    fireEvent.click(within(dia('Segunda')).getByRole('button', { name: 'Outro horário' }));
    fireEvent.click(within(dia('Segunda')).getByRole('button', { name: 'Outro horário' }));
    expect(within(dia('Segunda')).getAllByLabelText('Das')).toHaveLength(3);
    expect(within(dia('Segunda')).getByRole('button', { name: 'Outro horário' })).toBeDisabled();
  });

  it('a duração no topo vale para todos os dias; "Diferente por dia" separa e escolher uma junta de novo', () => {
    render(<GradeControlada inicial={novaGrade()} />);
    const duracao = screen.getByLabelText('Duração das aulas');
    expect(duracao).toHaveValue('45');
    fireEvent.change(duracao, { target: { value: '60' } });
    expect(enviada().faixas).toEqual([{ dias: [1, 2, 3, 4, 5], inicio: '14:00', fim: '18:00', duracaoMin: 60 }]);
    expect(within(dia('Segunda')).getByText('4 aulas')).toBeInTheDocument();
    expect(screen.getByText('20 horários na semana')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sábado' })); // o dia ligado já vem com 1 hora
    expect(enviada().faixas[1]).toEqual({ dias: [6], inicio: '08:00', fim: '12:00', duracaoMin: 60 });

    fireEvent.change(duracao, { target: { value: 'por-dia' } });
    expect(screen.getAllByLabelText('Cada aula')).toHaveLength(6);
    fireEvent.change(within(dia('Sábado')).getByLabelText('Cada aula'), { target: { value: '90' } });
    expect(enviada().faixas[1].duracaoMin).toBe(90);
    fireEvent.change(duracao, { target: { value: '45' } });
    expect(screen.queryByLabelText('Cada aula')).not.toBeInTheDocument();
    expect(enviada().faixas.map((faixa) => faixa.duracaoMin)).toEqual([45, 45]);
  });

  it('grade com durações diferentes já abre "Diferente por dia"; sem horário nenhum, vale a duração escolhida', () => {
    const { unmount } = render(
      <GradeControlada inicial={grade({ 1: [intervalo('14:00', '18:00', '45')], 6: [intervalo('08:00', '12:00', '60')] })} />,
    );
    expect(screen.getByLabelText('Duração das aulas')).toHaveValue('por-dia');
    expect(within(dia('Sábado')).getByLabelText('Cada aula')).toHaveValue('60');
    unmount();

    render(<GradeControlada inicial={grade({})} />);
    fireEvent.change(screen.getByLabelText('Duração das aulas'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Terça' }));
    expect(enviada().faixas).toEqual([{ dias: [2], inicio: '14:00', fim: '18:00', duracaoMin: 50 }]);
  });

  it('copiar para outros dias, com atalhos; cancelar não muda nada', () => {
    render(<GradeControlada inicial={grade({ 6: [intervalo('09:00', '12:00', '60', 'sab')] })} />);
    const botaoCopiar = within(dia('Sábado')).getByRole('button', { name: 'Copiar para outros dias' });
    expect(botaoCopiar).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(botaoCopiar);
    expect(botaoCopiar).toHaveAttribute('aria-expanded', 'true');
    const copiar = screen.getByRole('group', { name: 'Copiar os horários do sábado para' });
    expect(within(copiar).getByRole('button', { name: 'Copiar' })).toBeDisabled(); // nenhum dia escolhido ainda
    expect(within(copiar).queryByRole('checkbox', { name: 'Sábado' })).not.toBeInTheDocument();
    fireEvent.click(within(copiar).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('group', { name: /Copiar os horários/ })).not.toBeInTheDocument();
    expect(enviada().faixas).toEqual([{ dias: [6], inicio: '09:00', fim: '12:00', duracaoMin: 60 }]);

    fireEvent.click(botaoCopiar);
    const deNovo = screen.getByRole('group', { name: 'Copiar os horários do sábado para' });
    fireEvent.click(within(deNovo).getByRole('button', { name: 'Fim de semana' }));
    expect(within(deNovo).getByRole('checkbox', { name: 'Domingo' })).toBeChecked();
    fireEvent.click(within(deNovo).getByRole('button', { name: 'Dias úteis' }));
    expect(within(deNovo).getByRole('checkbox', { name: 'Domingo' })).not.toBeChecked();
    fireEvent.click(within(deNovo).getByRole('checkbox', { name: 'Sexta' })); // tira a sexta
    fireEvent.click(within(deNovo).getByRole('button', { name: 'Todos' }));
    fireEvent.click(within(deNovo).getByRole('checkbox', { name: 'Domingo' })); // e o domingo
    fireEvent.click(within(deNovo).getByRole('button', { name: 'Copiar' }));
    expect(enviada().faixas).toEqual([{ dias: [1, 2, 3, 4, 5, 6], inicio: '09:00', fim: '12:00', duracaoMin: 60 }]);
    expect(screen.queryByRole('group', { name: /Copiar os horários/ })).not.toBeInTheDocument();

    // Desligar o dia que está sendo copiado fecha a cópia.
    fireEvent.click(within(dia('Segunda')).getByRole('button', { name: 'Copiar para outros dias' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Segunda' }));
    expect(screen.queryByRole('group', { name: /Copiar os horários/ })).not.toBeInTheDocument();
  });

  it('erros da API no horário certo (campo marcado); sem nenhum dia, a mensagem da página', () => {
    const inicial = grade({ 1: [intervalo('14:00', '18:00', '45', 'seg')], 6: [intervalo('08:00', '12:00', '60', 'sab')] });
    const erros = errosDaGrade({ 'faixas.1.fim': 'O término passa do horário da escola.', faixas: 'Confira os horários.' }, inicial);
    render(<GradeControlada inicial={inicial} erros={erros} />);
    expect(within(dia('Sábado')).getByText('O término passa do horário da escola.')).toBeInTheDocument();
    expect(within(dia('Sábado')).getByLabelText('Até')).toHaveAttribute('aria-invalid', 'true');
    expect(within(dia('Segunda')).getByLabelText('Até')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByText('Confira os horários.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Segunda' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sábado' }));
    expect(screen.getByText('Ninguém atende.')).toBeInTheDocument();
  });
});
