import { emailValido } from '../../shared/texto.js';
import { isNonEmptyString, isVazio } from '../../shared/validation.js';

export const PAPEIS = ['coordenacao', 'professor', 'responsavel'];
export const SENHA_MINIMA = 6;
const PADRAO_LOGIN = /^[a-z0-9._-]{3,40}$/; // sem "@": o login decide entre usuário e e-mail por ele

/**
 * Valida os dados de acesso de uma pessoa (nome, e-mail, usuário opcional e senha).
 * `exigirSenha`: no cadastro é obrigatória; na edição, em branco mantém a senha atual.
 */
export function validarAcesso(input = {}, { exigirSenha = true } = {}) {
  const erros = [];
  if (!isNonEmptyString(input.nome, 2)) erros.push({ campo: 'nome', mensagem: 'Informe o nome (mínimo 2 caracteres).' });
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!emailValido(email)) erros.push({ campo: 'email', mensagem: 'Informe um e-mail válido.' });
  const login = isVazio(input.login) ? null : String(input.login).trim().toLowerCase() || null;
  if (login !== null && !PADRAO_LOGIN.test(login)) {
    erros.push({ campo: 'login', mensagem: 'Use de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.' });
  }
  const senha = typeof input.senha === 'string' ? input.senha : '';
  if ((exigirSenha || senha) && senha.length < SENHA_MINIMA) {
    erros.push({ campo: 'senha', mensagem: `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.` });
  }
  return { erros, dados: { nome: String(input.nome ?? '').trim(), email, login, senha: senha || null } };
}

export const MAXIMO_DE_INSTRUMENTOS = 10;
const INSTRUMENTO_MINIMO = 2;
const INSTRUMENTO_MAXIMO = 40;

/**
 * Instrumentos que o professor ensina: na API, uma lista (["Piano", "Violão"]); no banco, um texto só
 * ("Piano, Violão"), por isso nenhum nome tem vírgula.
 */
export const instrumentosDoTexto = (texto) =>
  String(texto ?? '')
    .split(',')
    .map((nome) => nome.trim())
    .filter(Boolean);
export const textoDosInstrumentos = (lista) => lista.join(', ');

/** "Violão" e "violao" são o mesmo instrumento. */
export const chaveDoInstrumento = (nome) => nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Lista (ou texto separado por vírgulas) de instrumentos: sem repetidos, cada um com 2 a 40 caracteres. */
function validarInstrumentos(valor) {
  if (isVazio(valor)) return { lista: [] };
  const itens = typeof valor === 'string' ? valor.split(',') : valor;
  if (!Array.isArray(itens) || itens.some((item) => typeof item !== 'string')) {
    return { erro: 'Informe os instrumentos como uma lista de nomes.' };
  }
  const lista = [];
  for (const item of itens) {
    const nome = item.trim().replace(/\s+/g, ' ');
    if (!nome) continue;
    if (nome.length < INSTRUMENTO_MINIMO || nome.length > INSTRUMENTO_MAXIMO || nome.includes(',')) {
      return { erro: `Cada instrumento deve ter de ${INSTRUMENTO_MINIMO} a ${INSTRUMENTO_MAXIMO} caracteres, sem vírgula.` };
    }
    if (!lista.some((outro) => chaveDoInstrumento(outro) === chaveDoInstrumento(nome))) lista.push(nome);
  }
  if (lista.length > MAXIMO_DE_INSTRUMENTOS) return { erro: `Informe no máximo ${MAXIMO_DE_INSTRUMENTOS} instrumentos.` };
  return { lista };
}

/** Telefone opcional, com DDD: dígitos e a pontuação de costume; de 10 a 13 dígitos (com o 55 do país, se vier). */
function validarTelefone(valor) {
  const telefone = typeof valor === 'string' ? valor.trim() : valor;
  if (isVazio(telefone)) return { telefone: null };
  const digitos = typeof telefone === 'string' && /^[\d\s()+.-]{10,20}$/.test(telefone) ? telefone.replace(/\D/g, '') : '';
  if (digitos.length < 10 || digitos.length > 13) return { erro: 'Informe o telefone com DDD, como (11) 98765-4321.' };
  return { telefone };
}

/**
 * "Minha conta": nome, e-mail e telefone que a própria pessoa corrige. Telefone ausente da requisição fica como está.
 */
export function validarDadosPessoais(input = {}) {
  const acesso = validarAcesso({ nome: input.nome, email: input.email }, { exigirSenha: false });
  const telefone = validarTelefone(input.telefone);
  const erros = [...acesso.erros, ...(telefone.erro ? [{ campo: 'telefone', mensagem: telefone.erro }] : [])];
  if (erros.length > 0) return { erros, dados: null };
  return {
    erros,
    dados: {
      nome: acesso.dados.nome,
      email: acesso.dados.email,
      ...(input.telefone !== undefined && { telefone: telefone.telefone }),
    },
  };
}

/**
 * Valida um usuário da escola (RF01): acesso + papel, e o telefone e os instrumentos (do professor), opcionais.
 * Telefone e instrumentos ausentes da requisição ficam fora dos dados: na edição, continuam como estavam.
 * Quem não é professor não tem instrumentos (vira texto vazio, inclusive ao deixar de ser professor).
 */
export function validarUsuario(input = {}, opcoes) {
  const { erros, dados } = validarAcesso(input, opcoes);
  if (!PAPEIS.includes(input.papel)) erros.push({ campo: 'papel', mensagem: 'Escolha o perfil.' });
  const telefone = validarTelefone(input.telefone);
  if (telefone.erro) erros.push({ campo: 'telefone', mensagem: telefone.erro });
  const professor = input.papel === 'professor';
  const instrumentos = professor ? validarInstrumentos(input.instrumentos) : { lista: [] };
  if (instrumentos.erro) erros.push({ campo: 'instrumentos', mensagem: instrumentos.erro });
  if (erros.length > 0) return { erros, dados: null };
  return {
    erros,
    dados: {
      ...dados,
      papel: input.papel,
      ...(input.telefone !== undefined && { telefone: telefone.telefone }),
      ...((input.instrumentos !== undefined || !professor) && { instrumentos: textoDosInstrumentos(instrumentos.lista) }),
    },
  };
}
