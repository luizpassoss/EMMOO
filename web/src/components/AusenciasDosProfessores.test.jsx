import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/index.js';
import { ApiError } from '../api/client.js';
import { responderConfirmacao } from '../apoioTestes.js';
import AusenciasDosProfessores, { resumoDaAusencia } from './AusenciasDosProfessores.jsx';

vi.mock('../api/index.js', () => ({ api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

const PROFESSORES = [
  { id: 2, nome: 'Luiz' },
  { id: 5, nome: 'Rui', ativo: false },
  { id: 6, nome: 'Sara' },
];
const AUSENCIAS = [
  { id: 1, professorId: 2, inicio: '2026-10-12', fim: '2026-10-16', motivo: 'Férias', professor: { id: 2, nome: 'Luiz' } },
  { id: 2, professorId: 6, inicio: '2026-11-02', fim: '2026-11-02', motivo: null, professor: { id: 6, nome: 'Sara' } },
];

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue(AUSENCIAS);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AusenciasDosProfessores', () => {
  it('lista as próximas ausências com o professor, o período e o motivo', async () => {
    render(<AusenciasDosProfessores professores={PROFESSORES} />);
    expect(await screen.findByText('Luiz')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/ausencias');
    expect(screen.getByText('12 – 16 out 2026 · Férias')).toBeInTheDocument();
    expect(screen.getByText('2 nov 2026')).toBeInTheDocument();
    // No formulário, só quem tem acesso ativo.
    const opcoes = [...screen.getByLabelText('Professor(a)').querySelectorAll('option')].map((opcao) => opcao.textContent);
    expect(opcoes).toEqual(['Selecione…', 'Luiz', 'Sara']);
  });

  it('registra depois de confirmar e diz o que aconteceu: aulas canceladas, famílias avisadas e quem avisar', async () => {
    api.post.mockResolvedValue({
      id: 3,
      professor: { id: 6, nome: 'Sara' },
      aulasCanceladas: 3,
      familiasAvisadas: 1,
      alunosSemAviso: ['Pedro Henrique', 'Zeca'],
    });
    const onAlterado = vi.fn();
    render(<AusenciasDosProfessores professores={PROFESSORES} onAlterado={onAlterado} />);
    await screen.findByText('Luiz');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    expect(screen.getByText('Escolha o professor.')).toBeInTheDocument();
    expect(screen.getByText('Informe o primeiro dia da ausência.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Professor(a)'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-11-09' } });
    fireEvent.change(screen.getByLabelText('Até (opcional)'), { target: { value: '2026-11-13' } });
    fireEvent.change(screen.getByLabelText('Motivo (opcional)'), { target: { value: 'Curso' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await responderConfirmacao('Registrar ausência', {
      name: 'Registrar a ausência de Sara?',
      description: /As aulas de Sara em 9 – 13 nov 2026 serão canceladas, com direito a reposição/,
    });
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/ausencias', {
        professorId: 6,
        inicio: '2026-11-09',
        fim: '2026-11-13',
        motivo: 'Curso',
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Ausência de Sara registrada. 3 aulas canceladas (com direito a reposição), 1 família avisada por e-mail. Avise por WhatsApp ou telefone: Pedro Henrique e Zeca.',
    );
    expect(onAlterado).toHaveBeenCalled();
    expect(screen.getByLabelText('Professor(a)')).toHaveValue(''); // o formulário volta vazio
  });

  it('desistir não registra; ausência que cruza outra aparece no alto do formulário', async () => {
    render(<AusenciasDosProfessores professores={PROFESSORES} />);
    await screen.findByText('Luiz');
    fireEvent.change(screen.getByLabelText('Professor(a)'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-10-14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await responderConfirmacao('Voltar');
    expect(api.post).not.toHaveBeenCalled();

    api.post.mockRejectedValue(new ApiError(409, 'Já há uma ausência de Luiz nesse período (12/10/2026 a 16/10/2026).'));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await responderConfirmacao('Registrar ausência');
    expect(await screen.findByRole('alert')).toHaveTextContent('Já há uma ausência de Luiz nesse período');
  });

  it('remove depois de confirmar, avisando que as aulas canceladas não voltam sozinhas', async () => {
    api.delete.mockResolvedValue({ removida: true });
    const onAlterado = vi.fn();
    render(<AusenciasDosProfessores professores={PROFESSORES} onAlterado={onAlterado} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remover a ausência de Luiz' }));
    await responderConfirmacao('Remover', { description: /As aulas canceladas pela ausência não voltam sozinhas/ });
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/ausencias/1'));
    expect(await screen.findByRole('status')).toHaveTextContent('Ausência de Luiz removida.');
    expect(onAlterado).toHaveBeenCalled();
  });

  it('recolhida no fim da agenda: só o título e quantas há; sem nenhuma, diz isso', async () => {
    api.get.mockResolvedValueOnce([]);
    const { unmount } = render(<AusenciasDosProfessores professores={PROFESSORES} />);
    expect(await screen.findByText('Nenhuma ausência marcada.')).toBeInTheDocument();
    unmount();

    render(<AusenciasDosProfessores professores={PROFESSORES} recolhivel />);
    const titulo = await screen.findByRole('button', { name: /Ausências de professores.*2 próximas/ });
    expect(screen.queryByText('Luiz')).not.toBeInTheDocument();
    fireEvent.click(titulo);
    expect(screen.getByRole('button', { name: 'Remover a ausência de Luiz' })).toBeInTheDocument();
  });

  it('resumo sem aulas no período e sem ninguém a avisar', () => {
    expect(resumoDaAusencia({ professor: { nome: 'Luiz' }, aulasCanceladas: 0, familiasAvisadas: 0, alunosSemAviso: [] })).toBe(
      'Ausência de Luiz registrada.',
    );
    expect(resumoDaAusencia({ professor: { nome: 'Luiz' }, aulasCanceladas: 1, familiasAvisadas: 0, alunosSemAviso: ['Ana'] })).toBe(
      'Ausência de Luiz registrada. 1 aula cancelada (com direito a reposição). Avise por WhatsApp ou telefone: Ana.',
    );
  });
});
