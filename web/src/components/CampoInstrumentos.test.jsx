import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import CampoInstrumentos, { juntarInstrumentos, MAXIMO_DE_INSTRUMENTOS } from './CampoInstrumentos.jsx';

/** O campo dentro de um formulário, como na página de usuários: Enter no campo não pode enviar. */
function Formulario({ inicial = [], onSubmit = vi.fn(), sugestoes }) {
  const [valor, setValor] = useState(inicial);
  return (
    <form onSubmit={onSubmit}>
      <CampoInstrumentos valor={valor} onChange={setValor} sugestoes={sugestoes} />
    </form>
  );
}

const campo = () => screen.getByLabelText('Instrumentos que ensina');
const escolhidos = () =>
  screen.queryByRole('list', { name: 'Instrumentos escolhidos' })
    ? within(screen.getByRole('list', { name: 'Instrumentos escolhidos' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    : [];
const sugestoes = () => [...document.querySelectorAll('datalist option')].map((opcao) => opcao.value);

describe('CampoInstrumentos', () => {
  it('junta nomes separados por vírgula, sem repetir (nem por acento ou maiúscula) e sem espaços sobrando', () => {
    expect(juntarInstrumentos(['Violão'], ' violao ,  Canto   lírico,,Piano ')).toEqual(['Violão', 'Canto lírico', 'Piano']);
    expect(juntarInstrumentos([], '')).toEqual([]);
  });

  it('Enter adiciona (sem enviar o formulário); vírgula e sair do campo também; Backspace vazio tira o último', () => {
    const onSubmit = vi.fn();
    render(<Formulario onSubmit={onSubmit} />);
    fireEvent.change(campo(), { target: { value: 'Piano' } });
    fireEvent.keyDown(campo(), { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(escolhidos()).toEqual(['Piano']);
    expect(campo()).toHaveValue('');

    fireEvent.change(campo(), { target: { value: 'Canto,' } });
    fireEvent.change(campo(), { target: { value: 'Bateria' } });
    fireEvent.blur(campo());
    expect(escolhidos()).toEqual(['Piano', 'Canto', 'Bateria']);

    fireEvent.keyDown(campo(), { key: 'Backspace' });
    expect(escolhidos()).toEqual(['Piano', 'Canto']);
    fireEvent.keyDown(campo(), { key: 'Enter' }); // vazio: nada a fazer
    expect(escolhidos()).toEqual(['Piano', 'Canto']);
  });

  it('o "x" tira o instrumento; as sugestões não repetem os já escolhidos e incluem os da escola', () => {
    render(<Formulario inicial={['Piano', 'Violão']} sugestoes={['Harpa', 'piano']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tirar Piano' }));
    expect(escolhidos()).toEqual(['Violão']);
    expect(sugestoes()).toContain('Harpa');
    expect(sugestoes()).toContain('Piano');
    expect(sugestoes()).not.toContain('Violão');
    expect(sugestoes().filter((nome) => nome.toLowerCase() === 'piano')).toHaveLength(1);
  });

  it('escolher uma sugestão da lista já adiciona', () => {
    render(<Formulario />);
    const evento = new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' });
    const definirValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    definirValor.call(campo(), 'Ukulele');
    campo().dispatchEvent(evento);
    expect(escolhidos()).toEqual(['Ukulele']);
  });

  it(`no máximo ${MAXIMO_DE_INSTRUMENTOS}: cheio, o campo fica desabilitado`, () => {
    const dez = Array.from({ length: MAXIMO_DE_INSTRUMENTOS }, (_, i) => `Instrumento ${i + 1}`);
    render(<Formulario inicial={dez} />);
    expect(campo()).toBeDisabled();
    expect(campo()).toHaveAttribute('placeholder', `No máximo ${MAXIMO_DE_INSTRUMENTOS} instrumentos`);
  });
});
