import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/index.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Campo from '../components/Campo.jsx';
import { Aviso, CabecalhoPagina, useAviso } from '../components/Estrutura.jsx';
import Icone from '../components/Icone.jsx';
import { mapearErros } from '../utils/erros.js';
import { foiAlterado, formatarContato, iniciais, rotuloPapel } from '../utils/format.js';

const SENHA_MINIMA = 6; // a mesma regra da API
const FORM_VAZIO = { senhaAtual: '', novaSenha: '', confirmacao: '' };
const dadosDe = (usuario) => ({ nome: usuario?.nome ?? '', email: usuario?.email ?? '', telefone: usuario?.telefone ?? '' });

/** E-mail de outra pessoa da escola volta como 409 sem detalhes: a mensagem vai para o campo do e-mail. */
const errosDosDados = (erro) => (erro.status === 409 ? { email: erro.message } : mapearErros(erro));

/**
 * Minha conta: os dados de quem está logado, que a própria pessoa corrige (nome, e-mail e telefone — trocar o e-mail
 * pede a senha), e a troca da própria senha (com a senha atual). Na troca de senha, as outras sessões abertas (outro
 * celular, outro computador) terminam; a deste aparelho continua, com o token novo.
 */
export default function PerfilPage() {
  const { usuario, token, entrar, logout } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(FORM_VAZIO);
  const [erros, setErros] = useState({});
  const [mostrar, setMostrar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useAviso(7000);
  // Meus dados: começam com os da sessão e são confirmados com os da API (a coordenação pode ter mudado algo).
  const [dadosIniciais, setDadosIniciais] = useState(() => dadosDe(usuario));
  const [dados, setDados] = useState(dadosIniciais);
  const [senhaDoEmail, setSenhaDoEmail] = useState('');
  const [errosDados, setErrosDados] = useState({});
  const [salvandoDados, setSalvandoDados] = useState(false);

  useEffect(() => {
    let ativo = true;
    api
      .get('/auth/me')
      .then((atual) => {
        if (!ativo || !atual) return;
        const novos = dadosDe(atual);
        setDadosIniciais(novos);
        // Se a pessoa já começou a digitar, o que ela digitou fica.
        setDados((digitados) => (foiAlterado(digitados, dadosDe(usuario)) ? digitados : novos));
      })
      .catch(() => {}); // sem a resposta, ficam os dados da sessão
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez, ao abrir a página
  }, []);

  const emailMudou = dados.email.trim().toLowerCase() !== dadosIniciais.email;

  function alterarDados(evento) {
    const { name, value } = evento.target;
    setDados((atual) => ({ ...atual, [name]: value }));
  }

  async function salvarDados(evento) {
    evento.preventDefault();
    if (emailMudou && !senhaDoEmail) {
      setErrosDados({ senhaAtual: 'Para trocar o e-mail, informe a sua senha.' });
      return;
    }
    setSalvandoDados(true);
    setErrosDados({});
    try {
      const atualizado = await api.put('/auth/perfil', {
        nome: dados.nome.trim(),
        email: dados.email.trim(),
        telefone: formatarContato(dados.telefone),
        ...(emailMudou && { senhaAtual: senhaDoEmail }),
      });
      entrar({ token, usuario: atualizado }); // o nome e o e-mail novos já aparecem no menu e nesta página
      setDadosIniciais(dadosDe(atualizado));
      setDados(dadosDe(atualizado));
      setSenhaDoEmail('');
      setAviso(emailMudou ? 'Dados atualizados. Para entrar, use o e-mail novo.' : 'Dados atualizados.');
    } catch (e) {
      setErrosDados(errosDosDados(e));
    } finally {
      setSalvandoDados(false);
    }
  }

  function alterar(evento) {
    const { name, value } = evento.target;
    setForm((atual) => ({ ...atual, [name]: value }));
  }

  async function trocarSenha(evento) {
    evento.preventDefault();
    const locais = {};
    if (!form.senhaAtual) locais.senhaAtual = 'Informe a senha atual.';
    if (form.novaSenha.length < SENHA_MINIMA) locais.novaSenha = `A nova senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
    else if (form.confirmacao !== form.novaSenha) locais.confirmacao = 'As duas senhas não são iguais.';
    setErros(locais);
    if (Object.keys(locais).length > 0) return;
    setSalvando(true);
    try {
      const sessao = await api.put('/auth/senha', { senhaAtual: form.senhaAtual, novaSenha: form.novaSenha });
      entrar(sessao); // o token antigo deixou de valer: este aparelho segue com o novo
      setForm(FORM_VAZIO);
      setAviso('Senha alterada. Nos outros aparelhos, será preciso entrar de novo com a senha nova.');
    } catch (e) {
      setErros(mapearErros(e));
    } finally {
      setSalvando(false);
    }
  }

  function sair() {
    logout();
    navigate('/login', { replace: true });
  }

  const tipoSenha = mostrar ? 'text' : 'password';
  return (
    <section>
      <CabecalhoPagina voltar titulo="Minha conta" />
      <Aviso>{aviso}</Aviso>

      <article className="card conta">
        <span className="avatar avatar-grande" aria-hidden="true">
          {iniciais(usuario?.nome)}
        </span>
        <div className="linha-texto">
          <strong>{usuario?.nome}</strong>
          <small>
            {rotuloPapel(usuario?.papel)}
            {usuario?.escola?.nome ? ` · ${usuario.escola.nome}` : ''}
          </small>
        </div>
        <dl className="detalhes conta-detalhes">
          <div>
            <dt>E-mail</dt>
            <dd>{usuario?.email ?? '—'}</dd>
          </div>
          <div>
            <dt>Usuário</dt>
            <dd>{usuario?.login || '— (entra com o e-mail)'}</dd>
          </div>
          <div>
            <dt>Código da escola</dt>
            <dd>{usuario?.escola?.codigo ?? '—'}</dd>
          </div>
        </dl>
      </article>

      <article className="card">
        <h2 className="secao-titulo">Meus dados</h2>
        <form className="formulario" onSubmit={salvarDados} noValidate>
          {errosDados.geral && (
            <p className="alerta" role="alert">
              {errosDados.geral}
            </p>
          )}
          <div className="grade">
            <Campo rotulo="Nome" erro={errosDados.nome}>
              <input name="nome" autoComplete="name" value={dados.nome} onChange={alterarDados} />
            </Campo>
            <Campo rotulo="E-mail" erro={errosDados.email} dica="Com ele você entra e recupera a senha.">
              <input name="email" type="email" inputMode="email" autoComplete="email" value={dados.email} onChange={alterarDados} />
            </Campo>
            <Campo rotulo="Telefone (opcional)" erro={errosDados.telefone}>
              <input
                name="telefone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="(47) 99999-0001"
                value={dados.telefone}
                onChange={alterarDados}
                onBlur={() => setDados((atual) => ({ ...atual, telefone: formatarContato(atual.telefone) }))}
              />
            </Campo>
            {emailMudou && (
              <Campo rotulo="Sua senha" erro={errosDados.senhaAtual} dica="Para trocar o e-mail, confirme com a sua senha.">
                <input
                  name="senhaDoEmail"
                  type="password"
                  autoComplete="current-password"
                  value={senhaDoEmail}
                  onChange={(e) => setSenhaDoEmail(e.target.value)}
                />
              </Campo>
            )}
          </div>
          <div className="botoes">
            <button type="submit" className="botao botao-primario" disabled={salvandoDados || !foiAlterado(dados, dadosIniciais)}>
              {salvandoDados ? 'Salvando…' : 'Salvar dados'}
            </button>
          </div>
        </form>
      </article>

      <article className="card">
        <h2 className="secao-titulo">Trocar senha</h2>
        <form className="formulario" onSubmit={trocarSenha} noValidate>
          {erros.geral && (
            <p className="alerta" role="alert">
              {erros.geral}
            </p>
          )}
          <div className="grade">
            <Campo rotulo="Senha atual" erro={erros.senhaAtual}>
              <input name="senhaAtual" type={tipoSenha} autoComplete="current-password" value={form.senhaAtual} onChange={alterar} />
            </Campo>
            <Campo rotulo="Nova senha" erro={erros.novaSenha} dica={`Pelo menos ${SENHA_MINIMA} caracteres.`}>
              <input name="novaSenha" type={tipoSenha} autoComplete="new-password" value={form.novaSenha} onChange={alterar} />
            </Campo>
            <Campo rotulo="Repita a nova senha" erro={erros.confirmacao}>
              <input name="confirmacao" type={tipoSenha} autoComplete="new-password" value={form.confirmacao} onChange={alterar} />
            </Campo>
          </div>
          <label className="marcar">
            <input type="checkbox" checked={mostrar} onChange={(e) => setMostrar(e.target.checked)} />
            Mostrar as senhas
          </label>
          <div className="botoes">
            <button type="submit" className="botao botao-primario" disabled={salvando}>
              <Icone nome="cadeado" tamanho={18} />
              {salvando ? 'Salvando…' : 'Trocar senha'}
            </button>
          </div>
        </form>
      </article>

      <button type="button" className="botao botao-secundario conta-sair" onClick={sair}>
        <Icone nome="sair" tamanho={18} />
        Sair do sistema
      </button>
    </section>
  );
}
