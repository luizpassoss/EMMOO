import { linkDoWhatsApp } from '../utils/format.js';
import Icone from './Icone.jsx';

/**
 * Abre a conversa no WhatsApp (outra aba ou o aplicativo, no celular) com a mensagem já escrita, para a pessoa
 * conferir e enviar. Sem um celular no contato (fixo, e-mail ou vazio), não aparece.
 */
export default function LinkWhatsApp({ contato, mensagem, children = 'WhatsApp' }) {
  const link = linkDoWhatsApp(contato, mensagem);
  if (!link) return null;
  return (
    <a
      className="botao botao-secundario botao-compacto"
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      title="Abre a conversa no WhatsApp, com a mensagem pronta para conferir e enviar"
    >
      <Icone nome="conversa" tamanho={18} />
      {children}
    </a>
  );
}
