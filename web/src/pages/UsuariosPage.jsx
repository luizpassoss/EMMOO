import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/index.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Campo, { Opcoes } from '../components/Campo.jsx';
import CampoInstrumentos from '../components/CampoInstrumentos.jsx';
import { Aviso, CabecalhoPagina, Carregando, Painel, useAviso, useConfirmacao, usePainel, Vazio } from '../components/Estrutura.jsx';
import GradeDeHorarios, {
  errosDaGrade,
  GRADE_PADRAO,
  gradeParaApi,
  gradeTemDias,
  problemaDaGrade,
  resumoDaTroca,
} from '../components/GradeDeHorarios.jsx';
import HorariosDoProfessor from '../components/HorariosDoProfessor.jsx';
import Icone from '../components/Icone.jsx';
import LinkWhatsApp from '../components/LinkWhatsApp.jsx';
import { mapearErros } from '../utils/erros.js';
import { foiAlterado, formatarContato, iniciais, plural, rotuloPapel, semAcentos } from '../utils/format.js';

const PAPEIS = ['coordenacao', 'professor', 'responsavel'];
const FORM_VAZIO = { papel: 'professor', nome: '', email: '', login: '', senha: '', telefone: '', instrumentos: [] };
const FILTROS = [
  { valor: '', rotulo: 'Todos' },
  { valor: 'professor', rotulo: 'Professores' },
  { valor: 'responsavel', rotulo: 'Responsáveis' },
  { valor: 'coordenacao', rotulo: 'Coordenação' },
];

// Ativos primeiro; depois coordenação, professores e responsáveis; dentro de cada perfil, por nome.
const porPapelENome = (a, b) =>
  Number(a.ativo === false) - Number(b.ativo === false) ||
  PAPEIS.indexOf(a.papel) - PAPEIS.indexOf(b.papel) ||
  a.nome.localeCompare(b.nome, 'pt-BR');

const dadosDoFormulario = (usuario) => ({
  papel: usuario.papel,
  nome: usuario.nome,
  email: usuario.email,
  login: usuario.login ?? '',
  senha: '',
  telefone: usuario.telefone ?? '',
  instrumentos: usuario.instrumentos ?? [],
});

/** A grade como a API a recebe, para comparar duas grades sem as chaves da tela. */
const mesmaGrade = (a, b) => JSON.stringify(gradeParaApi(a)) === JSON.stringify(gradeParaApi(b));

/** E-mail ou usuário repetido volta como 409 sem detalhes: a mensagem vai para o campo certo. */
function errosDaApi(erro) {
  if (erro.status === 409) return /e-mail/i.test(erro.message) ? { email: erro.message } : { login: erro.message };
  return mapearErros(erro);
}

const primeiroNome = (nome) => String(nome ?? '').split(' ')[0];

/** Na lista: os instrumentos (do professor) e o usuário ou e-mail com que a pessoa entra. */
function detalheDaLinha(usuario) {
  if (usuario.ativo === false) return 'acesso desativado';
  const instrumentos = usuario.papel === 'professor' && usuario.instrumentos?.length ? usuario.instrumentos.join(', ') : null;
  return [instrumentos, usuario.login ?? usuario.email].filter(Boolean).join(' · ');
}

/** RF01 — quem acessa a escola: a coordenação cadastra professores, responsáveis e outras coordenadoras. */
export default function UsuariosPage() {
  const { usuario: eu } = useAuth();
  const [usuarios, setUsuarios] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useAviso(8000); // os avisos daqui às vezes dizem o que fazer depois: mais tempo para ler
  const [confirmar, confirmacao] = useConfirmacao();
  const [filtroPapel, setFiltroPapel] = useState('');
  const [busca, setBusca] = useState('');
  // Painel na URL: /usuarios?usuario=novo ou /usuarios?usuario=3 — o "voltar" fecha o painel.
  const [painel, abrirPainel, fecharPainel] = usePainel('usuario');
  const editandoId = painel !== null && painel !== 'novo' ? Number(painel) : null;
  const [form, setForm] = useState(FORM_VAZIO);
  const [formInicial, setFormInicial] = useState(FORM_VAZIO); // o que veio da URL: base para saber se algo mudou
  const [errosForm, setErrosForm] = useState({});
  const [salvando, setSalvando] = useState(false);
  // Professor novo já sai com a grade de atendimento (RF04): o agendamento sugere os horários dele desde o início.
  const [grade, setGrade] = useState(GRADE_PADRAO);
  // Na edição de um professor, "Alterar horários" abre a grade (`gradeEdicao`) a partir da atual (`gradeBase`, ou
  // null quando ele ainda não tem horários); ao salvar o formulário, a grade nova substitui a atual.
  const [gradeEdicao, setGradeEdicao] = useState(null);
  const [gradeBase, setGradeBase] = useState(null);

  const carregar = useCallback(async () => {
    setErro('');
    try {
      setUsuarios(await api.get('/usuarios'));
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // O formulário segue a URL: vazio no cadastro e com os dados da pessoa na edição (inclusive por link direto).
  useEffect(() => {
    setErrosForm({});
    setGradeEdicao(null);
    setGradeBase(null);
    if (painel === null || painel === 'novo') {
      setForm(FORM_VAZIO);
      setFormInicial(FORM_VAZIO);
      setGrade(GRADE_PADRAO);
      return;
    }
    if (carregando) return;
    const usuario = usuarios.find((item) => String(item.id) === painel);
    if (usuario) {
      setForm(dadosDoFormulario(usuario));
      setFormInicial(dadosDoFormulario(usuario));
    }
    else fecharPainel(); // link para alguém que não existe (ou de outra escola)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só a URL e o carregamento: recarregar a lista não pode apagar o que se digita
  }, [painel, carregando]);

  function alterarCampo(evento) {
    const { name, value } = evento.target;
    setForm((atual) => ({ ...atual, [name]: value }));
  }

  const professor = form.papel === 'professor';
  const gradeAlterada = !editandoId && professor && !mesmaGrade(grade, GRADE_PADRAO);
  const gradeEdicaoAlterada = gradeEdicao !== null && (gradeBase === null || !mesmaGrade(gradeEdicao, gradeBase));
  const trocarGrade = editandoId !== null && professor && gradeEdicaoAlterada;

  async function atualizar(dados) {
    await api.put(`/usuarios/${editandoId}`, dados);
    if (!trocarGrade) {
      setAviso(`Dados de ${dados.nome} atualizados.`);
      return;
    }
    // Os dados já estão salvos: se a grade nova for recusada, só ela fica para corrigir (e salvar de novo).
    setFormInicial(form);
    void carregar();
    try {
      const troca = await api.post('/horarios/grade', { professorId: editandoId, substituir: true, ...gradeParaApi(gradeEdicao) });
      setAviso(`Dados de ${dados.nome} atualizados. ${resumoDaTroca(troca)}`);
    } catch (e) {
      setAviso(`Dados de ${dados.nome} atualizados; os horários ainda não. Confira os horários e salve de novo.`);
      throw e;
    }
  }

  async function criar(dados) {
    const comGrade = professor && gradeTemDias(grade);
    const criado = await api.post('/usuarios', { ...dados, ...(comGrade && { horarios: gradeParaApi(grade) }) });
    setAviso(
      criado?.horariosCriados > 0
        ? `Acesso de ${dados.nome} criado, com ${plural(criado.horariosCriados, 'horário de atendimento', 'horários de atendimento')}.`
        : `Acesso de ${dados.nome} criado.`,
    );
  }

  async function salvar(evento) {
    evento.preventDefault();
    // Horário com problema (término antes do início, cruzando outro…) já aparece no dia: nada vai para a API.
    const gradeQueVai = editandoId ? trocarGrade && gradeEdicao : professor && gradeTemDias(grade) && grade;
    const problema = gradeQueVai ? problemaDaGrade(gradeQueVai) : null;
    if (problema) {
      setErrosForm({ faixas: problema });
      return;
    }
    setSalvando(true);
    setErrosForm({});
    const dados = {
      ...form,
      nome: form.nome.trim(),
      email: form.email.trim(),
      login: form.login.trim(),
      telefone: formatarContato(form.telefone),
      instrumentos: professor ? form.instrumentos : [],
    };
    try {
      await (editandoId ? atualizar(dados) : criar(dados));
      fecharPainel();
      await carregar();
    } catch (e) {
      setErrosForm(errosDaApi(e));
    } finally {
      setSalvando(false);
    }
  }

  const editandoASiMesmo = editandoId !== null && editandoId === eu?.id;
  const usuarioEditado = editandoId !== null ? usuarios.find((usuario) => usuario.id === editandoId) : null;
  const errosDaGradeNoForm = errosDaGrade(errosForm, editandoId ? gradeEdicao : grade);
  // Sugestões de instrumentos: além das comuns, os que os professores da escola já ensinam.
  const instrumentosDaEscola = usuarios.flatMap((usuario) => usuario.instrumentos ?? []);

  const termo = semAcentos(busca.trim());
  const visiveis = [...usuarios]
    .sort(porPapelENome)
    .filter(
      (usuario) =>
        (!filtroPapel || usuario.papel === filtroPapel) &&
        (!termo ||
          [usuario.nome, usuario.email, usuario.login, ...(usuario.instrumentos ?? [])].some((texto) =>
            semAcentos(texto).includes(termo),
          )),
    );
  const contagem = (papel) => usuarios.filter((usuario) => !papel || usuario.papel === papel).length;

  /** Desativar tira o acesso na hora (a sessão aberta termina); reativar devolve. Ninguém desativa a si mesmo. */
  async function alternarAcesso(usuario) {
    const desativar = usuario.ativo !== false;
    if (desativar) {
      const confirmado = await confirmar({
        titulo: `Desativar o acesso de ${usuario.nome}?`,
        mensagem:
          'A sessão da pessoa será encerrada imediatamente e ela não poderá mais entrar. ' +
          'O cadastro e as aulas já agendadas são mantidos, e o acesso pode ser reativado depois.',
        acao: 'Desativar',
        perigo: true,
      });
      if (!confirmado) return;
    }
    setErrosForm({});
    try {
      const resposta = await api.patch(`/usuarios/${usuario.id}/${desativar ? 'desativar' : 'reativar'}`);
      fecharPainel();
      await carregar();
      // Professor desativado com aulas marcadas: elas continuam na agenda até alguém trocar o professor.
      const aulasFuturas = desativar ? (resposta?.aulasFuturas ?? 0) : 0;
      setAviso(
        aulasFuturas > 0
          ? `Acesso de ${usuario.nome} desativado. ${plural(aulasFuturas, 'aula marcada continua', 'aulas marcadas continuam')} com ${primeiroNome(usuario.nome)}: na Agenda, abra a aula e use "Trocar professor".`
          : `Acesso de ${usuario.nome} ${desativar ? 'desativado' : 'reativado'}.`,
      );
    } catch (e) {
      setErrosForm({ geral: e.message });
    }
  }

  let lista;
  if (carregando) {
    lista = (
      <div className="card">
        <Carregando linhas={3} />
      </div>
    );
  } else if (visiveis.length === 0) {
    lista = (
      <div className="card">
        <Vazio
          icone={usuarios.length === 0 ? 'usuario' : 'busca'}
          titulo={usuarios.length === 0 ? 'Nenhum usuário cadastrado.' : 'Nenhum usuário encontrado.'}
        />
      </div>
    );
  } else {
    lista = (
      <div className="card card-lista">
        <ul className="lista">
          {visiveis.map((usuario) => (
            <li key={usuario.id}>
              <button
                type="button"
                className={`linha${usuario.ativo === false ? ' linha-inativa' : ''}`}
                onClick={() => abrirPainel(usuario.id)}
              >
                <span className="avatar" aria-hidden="true">
                  {iniciais(usuario.nome)}
                </span>
                <span className="linha-texto">
                  <strong>
                    {usuario.nome}
                    {usuario.id === eu?.id && <span className="texto-suave"> (você)</span>}
                  </strong>
                  <small>
                    {rotuloPapel(usuario.papel)} · {detalheDaLinha(usuario)}
                  </small>
                </span>
                <Icone nome="proximo" tamanho={18} className="linha-seta" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <section>
      <CabecalhoPagina titulo="Usuários">
        {painel === null && (
          <button type="button" className="botao botao-primario" onClick={() => abrirPainel('novo')}>
            <Icone nome="mais" tamanho={18} />
            Novo usuário
          </button>
        )}
      </CabecalhoPagina>

      {erro && (
        <p className="alerta" role="alert">
          {erro}
        </p>
      )}
      <Aviso>{aviso}</Aviso>

      {painel !== null && (
        <Painel
          titulo={editandoId ? 'Editar usuário' : 'Novo usuário'}
          descricao={usuarioEditado?.ativo === false ? 'Acesso desativado: a pessoa não consegue entrar.' : undefined}
          onFechar={fecharPainel}
          onSubmit={salvar}
          erros={errosForm}
          alterado={foiAlterado(form, formInicial) || gradeAlterada || trocarGrade}
          acao={
            <button type="submit" className="botao botao-primario" disabled={salvando}>
              {salvando ? 'Salvando…' : editandoId ? 'Salvar alterações' : 'Criar acesso'}
            </button>
          }
          outrasAcoes={
            usuarioEditado &&
            !editandoASiMesmo && (
              <button
                type="button"
                className={`botao botao-fantasma${usuarioEditado.ativo === false ? '' : ' botao-perigo'}`}
                onClick={() => alternarAcesso(usuarioEditado)}
              >
                {usuarioEditado.ativo === false ? 'Reativar acesso' : 'Desativar acesso'}
              </button>
            )
          }
        >
          {errosForm.geral && (
            <p className="alerta" role="alert">
              {errosForm.geral}
            </p>
          )}
          <Opcoes
            legenda="Perfil"
            nome="papel"
            valor={form.papel}
            onChange={alterarCampo}
            erro={errosForm.papel}
            desabilitado={editandoASiMesmo}
            dica={editandoASiMesmo ? 'O seu próprio perfil não pode ser alterado.' : undefined}
            opcoes={PAPEIS.map((papel) => ({ valor: papel, rotulo: rotuloPapel(papel) }))}
          />
          <div className="grade">
            <Campo rotulo="Nome" erro={errosForm.nome}>
              <input name="nome" autoComplete="off" value={form.nome} onChange={alterarCampo} />
            </Campo>
            <Campo rotulo="E-mail" erro={errosForm.email}>
              <input name="email" type="email" inputMode="email" autoComplete="off" value={form.email} onChange={alterarCampo} />
            </Campo>
          </div>
          <div className="grade">
            <Campo rotulo="Usuário (opcional)" erro={errosForm.login}>
              <input
                name="login"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={form.login}
                onChange={alterarCampo}
              />
            </Campo>
            <Campo
              rotulo={editandoId ? 'Nova senha' : 'Senha'}
              erro={errosForm.senha}
              dica={editandoId ? 'Em branco, mantém a atual.' : 'Mínimo de 6 caracteres.'}
            >
              <input name="senha" type="password" autoComplete="new-password" value={form.senha} onChange={alterarCampo} />
            </Campo>
          </div>
          <div className="grade">
            <Campo rotulo="Telefone (opcional)" erro={errosForm.telefone} dica="Com DDD, para a escola falar com a pessoa.">
              <input
                name="telefone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={form.telefone}
                onChange={alterarCampo}
                // Ao sair do campo, o telefone ganha o formato "(47) 99999-0001".
                onBlur={() => setForm((atual) => ({ ...atual, telefone: formatarContato(atual.telefone) }))}
              />
            </Campo>
          </div>
          {usuarioEditado?.telefone && (
            <LinkWhatsApp
              contato={usuarioEditado.telefone}
              mensagem={`Olá, ${primeiroNome(usuarioEditado.nome)}!${eu?.escola?.nome ? ` Aqui é da ${eu.escola.nome}.` : ''} `}
            />
          )}
          {professor && (
            <CampoInstrumentos
              valor={form.instrumentos}
              onChange={(instrumentos) => setForm((atual) => ({ ...atual, instrumentos }))}
              erro={errosForm.instrumentos}
              sugestoes={instrumentosDaEscola}
            />
          )}
          {!editandoId && professor && (
            <section className="bloco" aria-label="Horários de atendimento">
              <h3>Horários de atendimento</h3>
              <GradeDeHorarios
                valor={grade}
                onChange={setGrade}
                erros={errosDaGradeNoForm}
                mensagemSemDias="Nenhum dia com atendimento: o professor fica sem horários por enquanto."
              />
            </section>
          )}
          {usuarioEditado?.papel === 'professor' && professor && (
            <HorariosDoProfessor
              key={usuarioEditado.id}
              professor={usuarioEditado}
              grade={gradeEdicao}
              onEditar={(inicial, base) => {
                setGradeEdicao(inicial);
                setGradeBase(base);
              }}
              onChange={setGradeEdicao}
              onCancelar={() => {
                setGradeEdicao(null);
                setGradeBase(null);
              }}
              erros={errosDaGradeNoForm}
            />
          )}
        </Painel>
      )}

      <div className="filtros">
        <div className="segmentos" role="group" aria-label="Filtrar por perfil">
          {FILTROS.map((filtro) => (
            <button
              key={filtro.rotulo}
              type="button"
              className={`segmento${filtroPapel === filtro.valor ? ' ativo' : ''}`}
              aria-pressed={filtroPapel === filtro.valor}
              onClick={() => setFiltroPapel(filtro.valor)}
            >
              {filtro.rotulo} <small>{contagem(filtro.valor)}</small>
            </button>
          ))}
        </div>
        <div className="busca">
          <Icone nome="busca" tamanho={18} />
          <input
            type="search"
            enterKeyHint="search"
            placeholder="Nome, e-mail ou instrumento"
            aria-label="Buscar usuário"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
      </div>

      {lista}
      {confirmacao}
    </section>
  );
}
