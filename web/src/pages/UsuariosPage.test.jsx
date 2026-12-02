import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/index.js';
import { responderConfirmacao } from '../apoioTestes.js';
import { AuthContext } from '../auth/AuthContext.jsx';
import UsuariosPage from './UsuariosPage.jsx';

vi.mock('../api/index.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() } }));

const USUARIOS = [
  { id: 3, nome: 'Mary', email: 'mary@emmoo.com.br', login: null, papel: 'responsavel' },
  { id: 2, nome: 'Luiz', email: 'luiz@emmoo.com.br', login: 'luiz', papel: 'professor', instrumentos: ['Violão', 'Violino'] },
  { id: 1, nome: 'Lucimara', email: 'lucimara@emmoo.com.br', login: 'admin', papel: 'coordenacao' },
];

function renderizar(endereco = '/usuarios') {
  return render(
    <AuthContext.Provider value={{ autenticado: true, usuario: { id: 1, nome: 'Lucimara', papel: 'coordenacao' } }}>
      <MemoryRouter initialEntries={[endereco]}>
        <Routes>
          <Route path="/usuarios" element={<UsuariosPage />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

const linhas = () => within(screen.getByRole('list')).getAllByRole('button');
/** O que a linha diz (nome, perfil e acesso), sem as iniciais do avatar. */
const textoDaLinha = (linha) => linha.querySelector('.linha-texto').textContent;
const linhaDe = (nome) => screen.getByRole('button', { name: new RegExp(`^${nome}`) });

// O professor Luiz atende segundas e quartas, das 14:00 às 17:00.
const HORARIOS_LUIZ = [1, 3].flatMap((diaSemana) =>
  ['14:00', '14:45', '15:30', '16:15'].map((horaInicio, i) => ({ id: diaSemana * 10 + i, diaSemana, horaInicio, duracaoMin: 45 })),
);
let horariosDoProfessor;

beforeEach(() => {
  vi.clearAllMocks();
  horariosDoProfessor = HORARIOS_LUIZ;
  api.get.mockImplementation(async (caminho) => (caminho.startsWith('/horarios') ? horariosDoProfessor : USUARIOS));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('UsuariosPage', () => {
  it('lista por perfil (coordenação, professores, responsáveis) com os instrumentos e o usuário ou o e-mail', async () => {
    renderizar();
    await screen.findByText('Luiz');
    expect(linhas().map(textoDaLinha)).toEqual([
      'Lucimara (você)Coordenação · admin',
      'LuizProfessor(a) · Violão, Violino · luiz',
      'MaryResponsável · mary@emmoo.com.br',
    ]);
  });

  it('filtra por perfil e busca por nome, e-mail ou instrumento (sem acento)', async () => {
    renderizar();
    await screen.findByText('Luiz');
    const busca = screen.getByRole('searchbox', { name: 'Buscar usuário' });
    expect(screen.getByRole('button', { name: 'Professores 1' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Professores 1' }));
    expect(linhas().map(textoDaLinha)).toEqual(['LuizProfessor(a) · Violão, Violino · luiz']);
    fireEvent.click(screen.getByRole('button', { name: 'Todos 3' }));
    fireEvent.change(busca, { target: { value: 'violao' } });
    expect(linhas().map(textoDaLinha)).toEqual(['LuizProfessor(a) · Violão, Violino · luiz']);
    fireEvent.change(busca, { target: { value: 'MARY@' } });
    expect(linhas().map(textoDaLinha)).toEqual(['MaryResponsável · mary@emmoo.com.br']);
    fireEvent.change(busca, { target: { value: 'piano' } });
    expect(screen.getByText('Nenhum usuário encontrado.')).toBeInTheDocument();
  });

  it('cria o acesso de um professor com telefone, instrumentos e horários diferentes no sábado', async () => {
    api.post.mockResolvedValue({ id: 4, horariosCriados: 20 });
    renderizar();
    await screen.findByText('Luiz');
    fireEvent.click(screen.getByRole('button', { name: 'Novo usuário' }));
    expect(screen.getByRole('radio', { name: 'Professor(a)' })).toBeChecked(); // o perfil mais comum
    // A grade sugerida: segunda a sexta, das 14:00 às 18:00, aulas de 45 minutos; o fim de semana sem atendimento.
    const grade = screen.getByRole('region', { name: 'Horários de atendimento' });
    const dia = (nome) => within(grade).getByRole('group', { name: nome });
    expect(within(grade).getByRole('checkbox', { name: 'Segunda' })).toBeChecked();
    expect(within(grade).getByRole('checkbox', { name: 'Sábado' })).not.toBeChecked();
    expect(within(dia('Segunda')).getByText('5 aulas: 14:00, 14:45, 15:30, 16:15 e 17:00')).toBeInTheDocument();
    expect(within(grade).getByText('Ao todo, 25 horários de atendimento na semana.')).toBeInTheDocument();

    // Segunda até 17:30, repetida de terça a quinta (a sexta fica sem atendimento).
    fireEvent.change(within(dia('Segunda')).getByLabelText('Até'), { target: { value: '17:30' } });
    expect(within(dia('Segunda')).getByText('4 aulas: 14:00, 14:45, 15:30 e 16:15')).toBeInTheDocument();
    fireEvent.click(within(dia('Segunda')).getByRole('button', { name: 'Copiar para…' }));
    const copiar = within(grade).getByRole('group', { name: 'Copiar os horários da segunda para' });
    fireEvent.click(within(copiar).getByRole('button', { name: 'Dias úteis' }));
    fireEvent.click(within(copiar).getByRole('checkbox', { name: 'Sexta' }));
    fireEvent.click(within(copiar).getByRole('button', { name: 'Copiar' }));
    fireEvent.click(within(grade).getByRole('checkbox', { name: 'Sexta' }));

    // O sábado, diferente: de manhã (a sugestão para o fim de semana), com aulas de 1 hora.
    fireEvent.click(within(grade).getByRole('checkbox', { name: 'Sábado' }));
    fireEvent.change(within(dia('Sábado')).getByLabelText('Cada aula'), { target: { value: '60' } });
    expect(within(dia('Sábado')).getByText('4 aulas: 08:00, 09:00, 10:00 e 11:00')).toBeInTheDocument();
    expect(within(grade).getByText('Ao todo, 20 horários de atendimento na semana.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: ' Bia ' } });
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'bia@emmoo.com.br' } });
    fireEvent.change(screen.getByLabelText('Usuário (opcional)'), { target: { value: 'bia' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'violino1' } });
    const telefone = screen.getByLabelText('Telefone (opcional)');
    fireEvent.change(telefone, { target: { value: '47999990001' } });
    fireEvent.blur(telefone);
    expect(telefone).toHaveValue('(47) 99999-0001');
    const instrumentos = screen.getByLabelText('Instrumentos que ensina');
    fireEvent.change(instrumentos, { target: { value: 'Piano' } });
    fireEvent.keyDown(instrumentos, { key: 'Enter' });
    fireEvent.change(instrumentos, { target: { value: 'piano, Teclado,' } }); // a vírgula separa; repetido não entra
    const escolhidos = within(screen.getByRole('list', { name: 'Instrumentos escolhidos' })).getAllByRole('listitem');
    expect(escolhidos.map((item) => item.textContent)).toEqual(['Piano', 'Teclado']);
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/usuarios', {
        papel: 'professor',
        nome: 'Bia',
        email: 'bia@emmoo.com.br',
        login: 'bia',
        senha: 'violino1',
        telefone: '(47) 99999-0001',
        instrumentos: ['Piano', 'Teclado'],
        horarios: {
          faixas: [
            { dias: [1, 2, 3, 4], inicio: '14:00', fim: '17:30', duracaoMin: 45 },
            { dias: [6], inicio: '08:00', fim: '12:00', duracaoMin: 60 },
          ],
        },
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Acesso de Bia criado, com 20 horários de atendimento.');
    expect(screen.queryByRole('button', { name: 'Criar acesso' })).not.toBeInTheDocument();
    expect(api.get.mock.calls.filter(([caminho]) => caminho === '/usuarios')).toHaveLength(2); // recarrega a lista
  });

  it('horários que se cruzam no mesmo dia: o aviso aparece na hora, nada vai para a API; remover tira o aviso', async () => {
    renderizar('/usuarios?usuario=novo');
    await screen.findByText('Luiz');
    const grade = screen.getByRole('region', { name: 'Horários de atendimento' });
    const quarta = within(grade).getByRole('group', { name: 'Quarta' });
    fireEvent.click(within(quarta).getByRole('button', { name: 'Outro horário' })); // a manhã, antes da tarde
    fireEvent.change(within(quarta).getAllByLabelText('Até')[0], { target: { value: '15:00' } });
    expect(within(quarta).getByText('Cruza com o horário das 08:00 às 15:00.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));
    expect(within(grade).getByText('Quarta: cruza com o horário das 08:00 às 15:00.')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(within(quarta).getByRole('button', { name: 'Remover o horário das 08:00 às 15:00' }));
    expect(within(quarta).queryByText(/Cruza com/)).not.toBeInTheDocument();
  });

  it('responsável não tem grade nem instrumentos; professor sem nenhum dia marcado fica sem horários', async () => {
    api.post.mockResolvedValue({ id: 5, horariosCriados: 0 });
    renderizar('/usuarios?usuario=novo');
    await screen.findByText('Luiz');
    fireEvent.click(screen.getByRole('radio', { name: 'Responsável' }));
    expect(screen.queryByRole('region', { name: 'Horários de atendimento' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Instrumentos que ensina')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Professor(a)' }));
    const grade = screen.getByRole('region', { name: 'Horários de atendimento' });
    for (const dia of ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta']) fireEvent.click(within(grade).getByRole('checkbox', { name: dia }));
    expect(within(grade).getByText('Nenhum dia com atendimento: o professor fica sem horários por enquanto.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Rui' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1].horarios).toBeUndefined();
    expect(await screen.findByRole('status')).toHaveTextContent('Acesso de Rui criado.');
  });

  it('erro da grade, devolvido pela API, aparece nos horários do dia certo', async () => {
    api.post.mockRejectedValueOnce({
      status: 400,
      message: 'Dados inválidos.',
      details: [{ campo: 'horarios.fim', mensagem: 'O término passa do horário da escola.' }],
    });
    renderizar('/usuarios?usuario=novo');
    await screen.findByText('Luiz');
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));
    // Segunda a sexta foram juntas, num período só: o erro aparece nos cinco dias.
    expect(await screen.findAllByText('O término passa do horário da escola.')).toHaveLength(5);
    expect(screen.getAllByLabelText('Até').every((campo) => campo.getAttribute('aria-invalid') === 'true')).toBe(true);

    api.post.mockRejectedValueOnce({
      status: 400,
      message: 'Dados inválidos.',
      details: [{ campo: 'horarios.faixas.1.duracaoMin', mensagem: 'A duração passa do limite.' }],
    });
    const grade = screen.getByRole('region', { name: 'Horários de atendimento' });
    fireEvent.click(within(grade).getByRole('checkbox', { name: 'Sábado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));
    const sabado = within(grade).getByRole('group', { name: 'Sábado' });
    expect(await within(sabado).findByText('A duração passa do limite.')).toBeInTheDocument();
    expect(within(sabado).getByLabelText('Cada aula')).toHaveAttribute('aria-invalid', 'true');
    expect(within(grade).getByRole('group', { name: 'Segunda' })).not.toHaveTextContent('A duração passa do limite.');
  });

  it('na edição do professor: o resumo dos horários e a troca da grade ao salvar', async () => {
    api.put.mockResolvedValue({});
    api.post.mockResolvedValue({ criados: 4, removidos: 0, mantidos: 8, aulasForaDaGrade: 2, horarios: Array(12).fill({}) });
    renderizar('/usuarios?usuario=2');
    const secao = await screen.findByRole('region', { name: 'Horários de atendimento' });
    expect(await within(secao).findByText('Seg e Qua')).toBeInTheDocument();
    expect(within(secao).getByText('14:00–17:00')).toBeInTheDocument();
    expect(within(secao).getByText('4 aulas de 45 min por dia')).toBeInTheDocument();
    expect(within(secao).getByText('8 horários de atendimento por semana')).toBeInTheDocument();
    expect(within(secao).getByRole('link', { name: 'Ajustar na Agenda' })).toHaveAttribute('href', '/agenda?professor=2');

    // A grade abre com o que ele já tem: segunda e quarta, das 14:00 às 17:00; ganha o sábado de manhã.
    fireEvent.click(within(secao).getByRole('button', { name: 'Alterar horários' }));
    expect(within(secao).getByRole('checkbox', { name: 'Segunda' })).toBeChecked();
    expect(within(secao).getByRole('checkbox', { name: 'Terça' })).not.toBeChecked();
    expect(within(within(secao).getByRole('group', { name: 'Quarta' })).getByLabelText('Até')).toHaveValue('17:00');
    fireEvent.click(within(secao).getByRole('checkbox', { name: 'Sábado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/horarios/grade', {
        professorId: 2,
        substituir: true,
        faixas: [
          { dias: [1, 3], inicio: '14:00', fim: '17:00', duracaoMin: 45 },
          { dias: [6], inicio: '08:00', fim: '12:00', duracaoMin: 45 },
        ],
      }),
    );
    expect(api.put).toHaveBeenCalledWith('/usuarios/2', expect.objectContaining({ nome: 'Luiz', instrumentos: ['Violão', 'Violino'] }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Dados de Luiz atualizados. Horários de atendimento: 12 horários por semana. 2 aulas já marcadas ficaram fora deles e continuam na agenda.',
    );
  });

  it('na edição: abrir a grade e manter os horários atuais (ou salvar sem mudar) não troca nada', async () => {
    api.put.mockResolvedValue({});
    renderizar('/usuarios?usuario=2');
    const secao = await screen.findByRole('region', { name: 'Horários de atendimento' });
    fireEvent.click(await within(secao).findByRole('button', { name: 'Alterar horários' }));
    fireEvent.click(within(secao).getByRole('button', { name: 'Manter os horários atuais' }));
    expect(within(secao).getByText('Seg e Qua')).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole('button', { name: 'Alterar horários' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Dados de Luiz atualizados.');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('professor sem horários: explica, oferece definir e mostra o erro da grade (os dados já ficam salvos)', async () => {
    horariosDoProfessor = [];
    api.put.mockResolvedValue({});
    api.post.mockRejectedValue({
      status: 400,
      message: 'Dados inválidos.',
      details: [{ campo: 'faixas.0.dias', mensagem: 'Escolha ao menos um dia da semana.' }],
    });
    renderizar('/usuarios?usuario=2');
    const secao = await screen.findByRole('region', { name: 'Horários de atendimento' });
    expect(await within(secao).findByText(/Luiz ainda não tem horários de atendimento/)).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole('button', { name: 'Definir horários de atendimento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/horarios/grade', expect.objectContaining({ substituir: true })));
    expect(await within(within(secao).getByRole('group', { name: 'Segunda' })).findByText('Escolha ao menos um dia da semana.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Dados de Luiz atualizados; os horários ainda não.');
    expect(screen.getByRole('heading', { name: 'Editar usuário' })).toBeInTheDocument(); // o painel continua aberto
    fireEvent.click(within(secao).getByRole('button', { name: 'Deixar para depois' }));
    expect(within(secao).queryByRole('checkbox', { name: 'Segunda' })).not.toBeInTheDocument();
  });

  it('edita tocando na linha; senha em branco mantém a atual', async () => {
    api.put.mockResolvedValue({});
    renderizar();
    await screen.findByText('Mary');
    fireEvent.click(linhaDe('Mary'));
    expect(screen.getByRole('heading', { name: 'Editar usuário' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nome')).toHaveValue('Mary');
    expect(screen.getByLabelText('Nova senha')).toHaveAccessibleDescription('Em branco, mantém a atual.');
    fireEvent.click(screen.getByRole('radio', { name: 'Professor(a)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('/usuarios/3', {
        papel: 'professor',
        nome: 'Mary',
        email: 'mary@emmoo.com.br',
        login: '',
        senha: '',
        telefone: '',
        instrumentos: [],
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Dados de Mary atualizados.');
  });

  it('o próprio perfil aparece, mas não pode ser trocado', async () => {
    renderizar('/usuarios?usuario=1');
    expect(await screen.findByLabelText('Nome')).toHaveValue('Lucimara');
    expect(screen.getByRole('radio', { name: 'Coordenação' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Professor(a)' })).toBeDisabled();
    expect(screen.getByText('O seu próprio perfil não pode ser alterado.')).toBeInTheDocument();
  });

  it('e-mail ou usuário repetidos aparecem no campo certo', async () => {
    api.post.mockRejectedValueOnce({ status: 409, message: 'E-mail já cadastrado nesta escola.' });
    api.post.mockRejectedValueOnce({ status: 409, message: 'Usuário já cadastrado nesta escola.' });
    renderizar('/usuarios?usuario=novo');
    await screen.findByText('Luiz');
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));
    expect(await screen.findByText('E-mail já cadastrado nesta escola.')).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));
    expect(await screen.findByText('Usuário já cadastrado nesta escola.')).toBeInTheDocument();
    expect(screen.getByLabelText('Usuário (opcional)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('mostra os erros de validação da API junto aos campos', async () => {
    api.post.mockRejectedValue({
      status: 400,
      message: 'Dados inválidos.',
      details: [
        { campo: 'senha', mensagem: 'A senha precisa ter pelo menos 6 caracteres.' },
        { campo: 'telefone', mensagem: 'Informe o telefone com DDD, como (11) 98765-4321.' },
        { campo: 'instrumentos', mensagem: 'Informe no máximo 10 instrumentos.' },
      ],
    });
    renderizar('/usuarios?usuario=novo');
    await screen.findByText('Luiz');
    fireEvent.click(screen.getByRole('button', { name: 'Criar acesso' }));
    expect(await screen.findByText('A senha precisa ter pelo menos 6 caracteres.')).toBeInTheDocument();
    expect(screen.getByLabelText('Telefone (opcional)')).toHaveAccessibleDescription('Informe o telefone com DDD, como (11) 98765-4321.');
    expect(screen.getByLabelText('Instrumentos que ensina')).toHaveAccessibleDescription('Informe no máximo 10 instrumentos.');
  });

  it('link para alguém que não existe fecha o painel', async () => {
    renderizar('/usuarios?usuario=99');
    await screen.findByText('Luiz');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Editar usuário' })).not.toBeInTheDocument());
  });

  it('desativa o acesso de alguém após confirmar; o próprio acesso não tem o botão', async () => {
    api.patch.mockResolvedValue({ id: 2, ativo: false });
    renderizar();
    await screen.findByText('Luiz');
    fireEvent.click(linhaDe('Lucimara'));
    expect(screen.queryByRole('button', { name: 'Desativar acesso' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));

    fireEvent.click(await screen.findByRole('button', { name: /^Luiz/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Desativar acesso' }));
    await responderConfirmacao('Desativar', {
      name: 'Desativar o acesso de Luiz?',
      description: /A sessão da pessoa será encerrada imediatamente/,
    });
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/usuarios/2/desativar'));
    expect(await screen.findByRole('status')).toHaveTextContent('Acesso de Luiz desativado.');
  });

  it('professor desativado com aulas marcadas: o aviso diz quantas e como trocar o professor', async () => {
    api.patch.mockResolvedValue({ id: 2, ativo: false, aulasFuturas: 12 });
    renderizar('/usuarios?usuario=2');
    fireEvent.click(await screen.findByRole('button', { name: 'Desativar acesso' }));
    await responderConfirmacao('Desativar');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Acesso de Luiz desativado. 12 aulas marcadas continuam com Luiz: na Agenda, abra a aula e use "Trocar professor".',
    );
  });

  it('na edição, com celular cadastrado, há o atalho para o WhatsApp da pessoa', async () => {
    api.get.mockImplementation(async (caminho) =>
      caminho.startsWith('/horarios')
        ? HORARIOS_LUIZ
        : USUARIOS.map((u) => (u.id === 3 ? { ...u, telefone: '(47) 99999-0005' } : u)),
    );
    const { unmount } = renderizar('/usuarios?usuario=3');
    const link = await screen.findByRole('link', { name: 'WhatsApp' });
    expect(link).toHaveAttribute('href', 'https://wa.me/5547999990005?text=Ol%C3%A1%2C%20Mary!%20');
    unmount();
    renderizar('/usuarios?usuario=2'); // o Luiz não tem telefone: sem o atalho
    expect(await screen.findByLabelText('Nome')).toHaveValue('Luiz');
    expect(screen.queryAllByRole('link', { name: 'WhatsApp' })).toHaveLength(0);
  });

  it('acesso desativado aparece no fim da lista, apagado, e pode ser reativado', async () => {
    const comLuizDesativado = [
      ...USUARIOS.filter((u) => u.id !== 2),
      { id: 2, nome: 'Luiz', email: 'luiz@emmoo.com.br', login: 'luiz', papel: 'professor', ativo: false },
    ];
    api.get.mockImplementation(async (caminho) => (caminho.startsWith('/horarios') ? HORARIOS_LUIZ : comLuizDesativado));
    api.patch.mockResolvedValue({ id: 2, ativo: true });
    renderizar();
    await screen.findByText('Luiz');
    expect(linhas().map(textoDaLinha).at(-1)).toBe('LuizProfessor(a) · acesso desativado');
    expect(linhaDe('Luiz')).toHaveClass('linha-inativa');
    fireEvent.click(linhaDe('Luiz'));
    fireEvent.click(screen.getByRole('button', { name: 'Reativar acesso' }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/usuarios/2/reativar'));
    expect(await screen.findByRole('status')).toHaveTextContent('Acesso de Luiz reativado.');
  });

  it('não desativa quando a pessoa desiste; erro da API aparece no painel', async () => {
    api.patch.mockRejectedValue(new Error('Este acesso já está desativado.'));
    renderizar('/usuarios?usuario=2');
    fireEvent.click(await screen.findByRole('button', { name: 'Desativar acesso' }));
    await responderConfirmacao('Voltar');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.patch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Desativar acesso' }));
    await responderConfirmacao('Desativar');
    expect(await screen.findByRole('alert')).toHaveTextContent('Este acesso já está desativado.');
  });

  it('erro ao carregar e lista vazia', async () => {
    api.get.mockRejectedValueOnce(new Error('Falha de rede.'));
    const { unmount } = renderizar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha de rede.');
    unmount();
    api.get.mockResolvedValue([]);
    renderizar();
    expect(await screen.findByText('Nenhum usuário cadastrado.')).toBeInTheDocument();
  });
});
