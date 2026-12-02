import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/index.js';
import { NOMES_DIAS } from '../utils/datas.js';
import { mapearErros } from '../utils/erros.js';
import { plural } from '../utils/format.js';
import { Aviso, Carregando, TituloDaSecao, useAviso, Vazio } from './Estrutura.jsx';
import GradeDeHorarios, {
  errosDaGrade,
  gradeDosHorarios,
  gradeParaApi,
  novaGrade,
  ORDEM_DIAS,
  problemaDaGrade,
  resumoDaTroca,
} from './GradeDeHorarios.jsx';
import Icone from './Icone.jsx';

/**
 * RF04 — horários em que o professor atende, agrupados por dia da semana (o "x" tira um horário). "Editar horários"
 * abre a semana dia a dia — cada dia com os seus horários, o sábado diferente da semana se for o caso —, que
 * substitui a atual ao salvar. Sem `professorId`, a API usa o professor logado; com ele, a coordenação edita a daquele
 * professor. `onAlterado`: depois de cada mudança (a Agenda mostra o domingo se alguém passa a atender nele).
 */
export default function HorariosDisponiveis({ professorId, recolhivel = false, onAlterado }) {
  const [aberta, setAberta] = useState(!recolhivel); // recolhida no fim da agenda do professor: só o título e o total
  const [horarios, setHorarios] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  // A grade dia a dia: aberta, já com os horários que existem; salva, substitui todos.
  const [grade, setGrade] = useState(null);
  const [errosGrade, setErrosGrade] = useState({});
  const [salvandoGrade, setSalvandoGrade] = useState(false);
  const [aviso, setAviso] = useAviso(8000);

  const carregar = useCallback(async () => {
    setErro('');
    try {
      setHorarios(await api.get(`/horarios${professorId ? `?professorId=${professorId}` : ''}`));
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [professorId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const grupos = ORDEM_DIAS.map((dia) => ({ dia, itens: horarios.filter((h) => h.diaSemana === dia) })).filter(
    (grupo) => grupo.itens.length > 0,
  );

  function abrirGrade() {
    setGrade(horarios.length > 0 ? gradeDosHorarios(horarios) : novaGrade());
    setErrosGrade({});
  }

  async function salvarGrade() {
    const problema = problemaDaGrade(grade);
    if (problema) {
      setErrosGrade({ alerta: problema }); // o horário com problema já aparece em vermelho, no dia
      return;
    }
    setSalvandoGrade(true);
    setErrosGrade({});
    try {
      const troca = await api.post('/horarios/grade', {
        ...(professorId && { professorId }),
        substituir: true,
        ...gradeParaApi(grade),
      });
      setHorarios(troca.horarios ?? []);
      setGrade(null);
      setAviso(resumoDaTroca(troca));
      onAlterado?.();
    } catch (e) {
      const mapeados = mapearErros(e);
      setErrosGrade({ ...errosDaGrade(mapeados, grade), ...(mapeados.geral && { alerta: mapeados.geral }) });
    } finally {
      setSalvandoGrade(false);
    }
  }

  async function remover(horario) {
    setErro('');
    try {
      await api.delete(`/horarios/${horario.id}`);
      await carregar();
      onAlterado?.();
    } catch (e) {
      setErro(e.message);
    }
  }

  return (
    <section className="card">
      <TituloDaSecao
        titulo="Horários de atendimento"
        resumo={carregando ? null : horarios.length === 0 ? 'nenhum' : plural(horarios.length, 'horário', 'horários')}
        recolhivel={recolhivel}
        aberta={aberta}
        onAlternar={() => setAberta((atual) => !atual)}
      />
      {erro && (
        <p className="alerta" role="alert">
          {erro}
        </p>
      )}

      <Aviso>{aviso}</Aviso>

      {aberta && grade && (
        <div className="formulario-secao">
          {errosGrade.alerta && (
            <p className="alerta" role="alert">
              {errosGrade.alerta}
            </p>
          )}
          <GradeDeHorarios valor={grade} onChange={setGrade} erros={errosGrade} />
          <p className="dica-campo">Os horários novos substituem os atuais. As aulas já marcadas continuam na agenda.</p>
          <div className="botoes">
            <button type="button" className="botao botao-primario botao-compacto" disabled={salvandoGrade} onClick={salvarGrade}>
              {salvandoGrade ? 'Salvando…' : 'Salvar horários'}
            </button>
            <button type="button" className="botao botao-fantasma botao-compacto" disabled={salvandoGrade} onClick={() => setGrade(null)}>
              Voltar
            </button>
          </div>
        </div>
      )}

      {aberta && !grade && (
        <div className="formulario-secao horarios-lista">
          {carregando ? (
            <Carregando linhas={2} />
          ) : grupos.length === 0 ? (
            <Vazio icone="relogio" titulo="Nenhum horário cadastrado." />
          ) : (
            <ul className="lista">
              {grupos.map(({ dia, itens }) => (
                <li key={dia} className="lista-item">
                  <span className="horarios-dia">{NOMES_DIAS[dia]}</span>
                  <div className="chips">
                    {itens.map((horario) => (
                      <span key={horario.id} className="chip" title={`Aula de ${horario.duracaoMin} minutos`}>
                        {horario.horaInicio}
                        <button
                          type="button"
                          className="chip-remover"
                          aria-label={`Remover ${NOMES_DIAS[dia]} ${horario.horaInicio}`}
                          title="Remover"
                          onClick={() => remover(horario)}
                        >
                          <Icone nome="fechar" tamanho={14} />
                        </button>
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!carregando && (
            <div className="botoes">
              <button type="button" className="botao botao-secundario botao-compacto" onClick={abrirGrade}>
                <Icone nome="editar" tamanho={16} />
                {horarios.length > 0 ? 'Editar horários' : 'Definir horários'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
