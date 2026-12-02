import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/index.js';
import { plural } from '../utils/format.js';
import { Carregando } from './Estrutura.jsx';
import GradeDeHorarios, { faixasDaGrade, gradeDosHorarios, horasDaFaixa, nomeDosDias, novaGrade } from './GradeDeHorarios.jsx';

/**
 * Os horários que o professor tem, os dias com o mesmo horário numa linha só:
 * "Seg a Sex · 14:00–18:00 · 5 aulas de 45 min por dia" e, embaixo, "Sáb · 08:00–12:00 · 4 aulas de 60 min".
 */
export function ResumoDaGrade({ horarios }) {
  const faixas = faixasDaGrade(gradeDosHorarios(horarios));
  return (
    <div className="resumo-horarios">
      <ul className="resumo-grade">
        {faixas.map((faixa) => {
          const aulas = horasDaFaixa(faixa).length;
          return (
            <li key={`${faixa.inicio}-${faixa.fim}-${faixa.duracaoMin}`}>
              <strong>{nomeDosDias(faixa.dias)}</strong>
              <span>
                {faixa.inicio}–{faixa.fim}
              </span>
              <small>
                {plural(aulas, 'aula', 'aulas')} de {faixa.duracaoMin} min{faixa.dias.length > 1 ? ' por dia' : ''}
              </small>
            </li>
          );
        })}
      </ul>
      <small>{plural(horarios.length, 'horário', 'horários')} de atendimento por semana</small>
    </div>
  );
}

/**
 * RF04 — horários de atendimento de um professor, na edição do acesso dele: o resumo do que existe e, em
 * "Alterar horários", a semana dia a dia já preenchida com o que ele tem. A grade nova substitui a atual quando a
 * coordenação salva o formulário (`grade` e `onChange` vêm da página). Ajustes horário a horário ficam na Agenda.
 * `onEditar(grade, base)`: abre a edição; `base` é a grade atual (null se o professor não tem horários).
 */
export default function HorariosDoProfessor({ professor, grade, onEditar, onChange, onCancelar, erros }) {
  const [horarios, setHorarios] = useState(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      setHorarios(await api.get(`/horarios?professorId=${professor.id}`));
      setErro('');
    } catch (e) {
      setErro(e.message);
    }
  }, [professor.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function editar() {
    if (horarios.length === 0) {
      onEditar(novaGrade(), null);
      return;
    }
    const atual = gradeDosHorarios(horarios);
    onEditar(atual, atual);
  }

  let conteudo;
  if (grade) {
    conteudo = (
      <>
        <GradeDeHorarios valor={grade} onChange={onChange} erros={erros} />
        <p className="dica-campo">
          Os horários passam a valer quando você salvar. As aulas já marcadas continuam na agenda.
        </p>
        <div className="botoes">
          <button type="button" className="botao botao-fantasma botao-compacto" onClick={onCancelar}>
            {horarios?.length ? 'Manter os horários atuais' : 'Deixar para depois'}
          </button>
        </div>
      </>
    );
  } else if (!horarios) {
    conteudo = !erro && <Carregando linhas={1} />;
  } else {
    conteudo = (
      <>
        {horarios.length === 0 ? (
          <p className="informacao">{professor.nome} ainda não tem horários de atendimento.</p>
        ) : (
          <ResumoDaGrade horarios={horarios} />
        )}
        <div className="botoes">
          <button type="button" className="botao botao-secundario botao-compacto" onClick={editar}>
            {horarios.length === 0 ? 'Definir horários de atendimento' : 'Alterar horários'}
          </button>
          {horarios.length > 0 && (
            <Link to={`/agenda?professor=${professor.id}`} className="botao botao-secundario botao-compacto">
              Ajustar na Agenda
            </Link>
          )}
        </div>
      </>
    );
  }

  return (
    <section className="bloco horarios-professor" aria-label="Horários de atendimento">
      <h3>Horários de atendimento</h3>
      {erro && (
        <p className="alerta" role="alert">
          {erro}
        </p>
      )}
      {conteudo}
    </section>
  );
}
