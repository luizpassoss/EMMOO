import { ensinaInstrumento } from '../utils/format.js';

/**
 * As opções de um seletor de professor. Com o instrumento do aluno, quem o ensina vem primeiro, num grupo próprio
 * ("Ensinam Violão"), e os demais depois; se ninguém (ou todos) ensina, a lista de sempre.
 */
export default function OpcoesDeProfessores({ professores, instrumento }) {
  const doInstrumento = professores.filter((professor) => ensinaInstrumento(professor, instrumento));
  const outros = professores.filter((professor) => !doInstrumento.includes(professor));
  const opcao = (professor) => (
    <option key={professor.id} value={professor.id}>
      {professor.nome}
    </option>
  );
  if (doInstrumento.length === 0 || outros.length === 0) return professores.map(opcao);
  return (
    <>
      <optgroup label={`Ensinam ${instrumento}`}>{doInstrumento.map(opcao)}</optgroup>
      <optgroup label="Outros professores">{outros.map(opcao)}</optgroup>
    </>
  );
}
