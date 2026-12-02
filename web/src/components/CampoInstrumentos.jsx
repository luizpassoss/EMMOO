import { useId, useState } from 'react';
import { semAcentos } from '../utils/format.js';
import Icone from './Icone.jsx';

/** Sugestões de instrumentos (a escola pode escrever qualquer outro). */
export const INSTRUMENTOS_COMUNS = [
  'Bateria',
  'Canto',
  'Cavaquinho',
  'Contrabaixo',
  'Flauta doce',
  'Flauta transversal',
  'Guitarra',
  'Musicalização infantil',
  'Percussão',
  'Piano',
  'Saxofone',
  'Teclado',
  'Teoria musical',
  'Trompete',
  'Ukulele',
  'Viola caipira',
  'Violão',
  'Violino',
  'Violoncelo',
];
export const MAXIMO_DE_INSTRUMENTOS = 10; // a mesma regra da API

/** Junta os nomes digitados (separados por vírgula) à lista, sem repetir: "violao" já está se "Violão" estiver. */
export function juntarInstrumentos(lista, texto) {
  const resultado = [...lista];
  for (const parte of texto.split(',')) {
    const nome = parte.trim().replace(/\s+/g, ' ');
    if (nome && !resultado.some((outro) => semAcentos(outro) === semAcentos(nome))) resultado.push(nome);
  }
  return resultado;
}

/**
 * Instrumentos que o professor ensina: cada um vira uma etiqueta (com "x" para tirar). Escreve-se e tecla Enter
 * (ou vírgula), ou escolhe-se da lista de sugestões. Enter aqui nunca envia o formulário.
 * `sugestoes`: além das comuns, os instrumentos que outros professores da escola já têm.
 */
export default function CampoInstrumentos({ valor, onChange, erro, sugestoes = [] }) {
  const [texto, setTexto] = useState('');
  const id = useId();
  const idLista = `${id}-sugestoes`;
  const idDescricao = `${id}-descricao`;
  const cheio = valor.length >= MAXIMO_DE_INSTRUMENTOS;
  const opcoes = juntarInstrumentos([], [...INSTRUMENTOS_COMUNS, ...sugestoes].join(','))
    .filter((nome) => !valor.some((escolhido) => semAcentos(escolhido) === semAcentos(nome)))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  function adicionar(novo) {
    const lista = juntarInstrumentos(valor, novo).slice(0, MAXIMO_DE_INSTRUMENTOS);
    if (lista.length !== valor.length) onChange(lista);
    setTexto('');
  }

  function aoDigitar(evento) {
    const { value } = evento.target;
    // Vírgula (digitada ou colada) separa os nomes; escolher da lista de sugestões já adiciona.
    if (value.includes(',') || evento.nativeEvent?.inputType === 'insertReplacementText') adicionar(value);
    else setTexto(value);
  }

  function aoTeclar(evento) {
    if (evento.key === 'Enter') {
      evento.preventDefault(); // não envia o formulário do usuário
      if (texto.trim()) adicionar(texto);
    } else if (evento.key === 'Backspace' && texto === '' && valor.length > 0) {
      onChange(valor.slice(0, -1));
    }
  }

  return (
    <div className="campo campo-instrumentos">
      <label htmlFor={id}>Instrumentos que ensina</label>
      {valor.length > 0 && (
        <ul className="chips" aria-label="Instrumentos escolhidos">
          {valor.map((nome) => (
            <li key={nome} className="chip">
              {nome}
              <button
                type="button"
                className="chip-remover"
                aria-label={`Tirar ${nome}`}
                title="Tirar"
                onClick={() => onChange(valor.filter((item) => item !== nome))}
              >
                <Icone nome="fechar" tamanho={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        list={idLista}
        value={texto}
        disabled={cheio}
        placeholder={cheio ? `No máximo ${MAXIMO_DE_INSTRUMENTOS} instrumentos` : 'Ex.: Piano'}
        autoComplete="off"
        enterKeyHint="enter"
        aria-invalid={erro ? true : undefined}
        aria-describedby={idDescricao}
        onChange={aoDigitar}
        onKeyDown={aoTeclar}
        onBlur={() => texto.trim() && adicionar(texto)}
      />
      <datalist id={idLista}>
        {opcoes.map((nome) => (
          <option key={nome} value={nome} />
        ))}
      </datalist>
      {erro ? (
        <small id={idDescricao} className="erro-campo">
          {erro}
        </small>
      ) : (
        <small id={idDescricao} className="dica-campo">
          Escreva e tecle Enter, ou escolha da lista. O agendamento sugere quem ensina o instrumento do aluno.
        </small>
      )}
    </div>
  );
}
