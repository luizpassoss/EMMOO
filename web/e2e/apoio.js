import { test as base, expect } from '@playwright/test';

/** Usuários da escola de demonstração (os mesmos do README). */
export const USUARIOS = {
  coordenacao: { login: 'admin', senha: 'admin' },
  professor: { login: 'luiz', senha: 'Luiz123' },
  responsavel: { login: 'mary@emmoo.com.br', senha: 'emmoo123' },
};

/**
 * Todo teste falha se a página tiver erro de JavaScript, erro no console ou resposta 5xx da API — mesmo que o fluxo
 * em si tenha dado certo. (Respostas 4xx são esperadas em alguns fluxos, como senha errada.)
 */
export const test = base.extend({
  problemas: [
    async ({ page }, use) => {
      const problemas = [];
      page.on('pageerror', (erro) => problemas.push(`erro de página: ${erro.message}`));
      page.on('console', (mensagem) => {
        if (mensagem.type() === 'error' && !/status of 4\d\d/.test(mensagem.text())) problemas.push(`console: ${mensagem.text()}`);
      });
      page.on('response', (resposta) => {
        if (resposta.url().includes('/api/') && resposta.status() >= 500) {
          problemas.push(`API ${resposta.status()}: ${resposta.request().method()} ${new URL(resposta.url()).pathname}`);
        }
      });
      await use(problemas);
      expect(problemas, 'erros durante o teste').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Entra na escola de demonstração com um dos usuários e espera o Início. */
export async function entrar(page, { login, senha }) {
  await page.goto('/login?escola=emmoo');
  await page.getByLabel('Usuário ou e-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** A data de hoje (AAAA-MM-DD) no fuso da escola, mais `dias`. */
export function dataDaEscola(dias = 0) {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const data = new Date(`${hoje}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

/** A próxima data, a partir de `minimoDias`, que cai no dia da semana pedido (0 = domingo ... 6 = sábado). */
export function proximoDiaDaSemana(diaSemana, minimoDias) {
  for (let dias = minimoDias; dias < minimoDias + 7; dias += 1) {
    const data = dataDaEscola(dias);
    if (new Date(`${data}T12:00:00Z`).getUTCDay() === diaSemana) return data;
  }
  throw new Error('dia da semana inválido');
}

/** Um sufixo para os nomes criados: os dois projetos (computador e celular) usam o mesmo banco em memória. */
export const sufixo = (testInfo) => (testInfo.project.name === 'celular' ? 'Cel' : 'PC');
