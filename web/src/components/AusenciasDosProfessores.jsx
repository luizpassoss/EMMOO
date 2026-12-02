import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/index.js';
import { hojeISO, rotuloPeriodo } from '../utils/datas.js';
import { mapearErros } from '../utils/erros.js';
import { plural } from '../utils/format.js';
import Campo from './Campo.jsx';
import { Aviso, Carregando, TituloDaSecao, useAviso, useConfirmacao, Vazio } from './Estrutura.jsx';
import Icone from './Icone.jsx';

const FORM_VAZIO = { professorId: '', inicio: '', fim: '', motivo: '' };

/** "Ana Beatriz", "Ana Beatriz e Pedro", "Ana, Pedro e Lia". */
const listaComE = (nomes) => (nomes.length <= 1 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`);

/** O que aconteceu ao registrar: as aulas canceladas, quem foi avisado por e-mail e quem a escola precisa avisar. */
export function resumoDaAusencia({ professor, aulasCanceladas, familiasAvisadas, alunosSemAviso = [] }) {
  const partes = [`Ausência de ${professor.nome} registrada.`];
  if (aulasCanceladas > 0) {
    const avisadas = familiasAvisadas > 0 ? `, ${plural(familiasAvisadas, 'família avisada', 'famílias avisadas')} por e-mail` : '';
    partes.push(`${plural(aulasCanceladas, 'aula cancelada', 'aulas canceladas')} (com direito a reposição)${avisadas}.`);
  }
  if (alunosSemAviso.length > 0) partes.push(`Avise por WhatsApp ou telefone: ${listaComE(alunosSemAviso)}.`);
  return partes.join(' ');
}

/**
 * Ausências dos professores (férias, atestado, curso…), no fim da agenda da coordenação. Registrar cancela as aulas
 * do professor no período — cada uma pode ser reposta — e avisa as famílias por e-mail; enquanto ela existir, nada
 * novo é marcado com ele nesses dias. Remover só tira o bloqueio. `onAlterado` recarrega a semana.
 */
export default function AusenciasDosProfessores({ professores = [], onAlterado, recolhivel = false }) {
  const [aberta, setAberta] = useState(!recolhivel);
  const [ausencias, setAusencias] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [form, setForm] = useState(FORM_VAZIO);
  const [errosForm, setErrosForm] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useAviso(10000); // pode trazer quem avisar: tempo para ler
  const [confirmar, confirmacao] = useConfirmacao();
  const ativos = professores.filter((professor) => professor.ativo !== false);

  const carregar = useCallback(async () => {
    setErro('');
    try {
      setAusencias(await api.get('/ausencias')); // de hoje em diante
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function alterarCampo(evento) {
    const { name, value } = evento.target;
    setForm((atual) => ({ ...atual, [name]: value }));
  }

  async function registrar(evento) {
    evento.preventDefault();
    const professor = ativos.find((item) => String(item.id) === form.professorId);
    const faltando = {
      ...(!professor && { professorId: 'Escolha o professor.' }),
      ...(!form.inicio && { inicio: 'Informe o primeiro dia da ausência.' }),
    };
    if (Object.keys(faltando).length > 0) {
      setErrosForm(faltando);
      return;
    }
    const periodo = rotuloPeriodo(form.inicio, form.fim || form.inicio);
    const confirmado = await confirmar({
      titulo: `Registrar a ausência de ${professor.nome}?`,
      mensagem:
        `As aulas de ${professor.nome} em ${periodo} serão canceladas, com direito a reposição, e as famílias com ` +
        'e-mail cadastrado serão avisadas. Nesses dias, nada novo poderá ser marcado com esse professor.',
      acao: 'Registrar ausência',
    });
    if (!confirmado) return;
    setSalvando(true);
    setErrosForm({});
    try {
      const criada = await api.post('/ausencias', { ...form, professorId: Number(form.professorId) });
      setForm(FORM_VAZIO);
      setAviso(resumoDaAusencia(criada));
      await carregar();
      onAlterado?.();
    } catch (e) {
      setErrosForm(e.status === 409 ? { geral: e.message } : mapearErros(e));
    } finally {
      setSalvando(false);
    }
  }

  async function remover(ausencia) {
    const confirmado = await confirmar({
      titulo: `Remover a ausência de ${ausencia.professor.nome}?`,
      mensagem:
        'O professor volta a ter horários livres nesses dias. As aulas canceladas pela ausência não voltam sozinhas: ' +
        'remarque-as se precisar.',
      acao: 'Remover',
    });
    if (!confirmado) return;
    setErro('');
    try {
      await api.delete(`/ausencias/${ausencia.id}`);
      setAviso(`Ausência de ${ausencia.professor.nome} removida.`);
      await carregar();
      onAlterado?.();
    } catch (e) {
      setErro(e.message);
    }
  }

  let conteudo;
  if (carregando) conteudo = <Carregando linhas={2} />;
  else if (ausencias.length === 0) conteudo = <Vazio icone="usuario" titulo="Nenhuma ausência marcada." />;
  else {
    conteudo = (
      <ul className="lista">
        {ausencias.map((ausencia) => (
          <li key={ausencia.id} className="lista-item feriado">
            <span className="linha-texto">
              <strong>{ausencia.professor.nome}</strong>
              <small>
                {rotuloPeriodo(ausencia.inicio, ausencia.fim)}
                {ausencia.motivo ? ` · ${ausencia.motivo}` : ''}
              </small>
            </span>
            <button
              type="button"
              className="botao-icone discreto"
              aria-label={`Remover a ausência de ${ausencia.professor.nome}`}
              title="Remover"
              onClick={() => remover(ausencia)}
            >
              <Icone nome="fechar" tamanho={16} />
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="card">
      <div className="card-cabecalho">
        <TituloDaSecao
          titulo="Ausências de professores"
          resumo={carregando ? null : ausencias.length === 0 ? 'nenhuma marcada' : plural(ausencias.length, 'próxima', 'próximas')}
          recolhivel={recolhivel}
          aberta={aberta}
          onAlternar={() => setAberta((atual) => !atual)}
        />
      </div>
      {erro && (
        <p className="alerta" role="alert">
          {erro}
        </p>
      )}
      <Aviso>{aviso}</Aviso>

      {aberta && (
        <>
          <div className="formulario-secao">{conteudo}</div>

          <form className="formulario formulario-secao" onSubmit={registrar} noValidate>
            {errosForm.geral && (
              <p className="alerta" role="alert">
                {errosForm.geral}
              </p>
            )}
            <div className="formulario-linha">
              <Campo rotulo="Professor(a)" erro={errosForm.professorId}>
                <select name="professorId" value={form.professorId} onChange={alterarCampo}>
                  <option value="">Selecione…</option>
                  {ativos.map((professor) => (
                    <option key={professor.id} value={professor.id}>
                      {professor.nome}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo rotulo="De" erro={errosForm.inicio}>
                <input name="inicio" type="date" min={hojeISO()} value={form.inicio} onChange={alterarCampo} />
              </Campo>
              <Campo rotulo="Até (opcional)" erro={errosForm.fim}>
                <input name="fim" type="date" min={form.inicio || hojeISO()} value={form.fim} onChange={alterarCampo} />
              </Campo>
              <Campo rotulo="Motivo (opcional)" erro={errosForm.motivo}>
                <input name="motivo" placeholder="Ex.: Férias" maxLength={80} autoComplete="off" value={form.motivo} onChange={alterarCampo} />
              </Campo>
              <button type="submit" className="botao botao-secundario" disabled={salvando}>
                <Icone nome="mais" tamanho={18} />
                {salvando ? 'Registrando…' : 'Registrar'}
              </button>
            </div>
          </form>
        </>
      )}
      {confirmacao}
    </section>
  );
}
