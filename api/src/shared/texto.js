/**
 * Endereço sem as barras do fim ("https://x.com/" → "https://x.com"). Sem expressão regular de propósito: /\/+$/
 * faz o motor de regex voltar atrás a cada posição num texto cheio de barras (tempo quadrático).
 */
export function semBarrasNoFim(texto) {
  let fim = texto.length;
  while (fim > 0 && texto[fim - 1] === '/') fim -= 1;
  return texto.slice(0, fim);
}

/**
 * E-mail com formato válido, em tempo linear: as partes do domínio não têm ponto, e o usuário não tem "@" — nenhum
 * trecho pode casar de dois jeitos (a versão com [^\s@]+\.[^\s@]+ voltava atrás e levava tempo quadrático num texto
 * longo, o que travaria a API). O limite de 160 é o da coluna no banco.
 */
const PADRAO_EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
export const EMAIL_MAXIMO = 160;
export const emailValido = (email) => typeof email === 'string' && email.length <= EMAIL_MAXIMO && PADRAO_EMAIL.test(email);
