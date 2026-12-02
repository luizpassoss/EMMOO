import { entrar, expect, test, USUARIOS } from './apoio.js';

/** Todas as páginas de cada perfil abrem (também por endereço direto), sem erro e sem rolagem para os lados. */
const PAGINAS = {
  coordenacao: ['/', '/agenda', '/aulas', '/alunos', '/alunos/1', '/mensalidades', '/mensalidades/pagamentos', '/relatorios', '/planos', '/usuarios', '/escola', '/perfil'],
  professor: ['/', '/agenda', '/aulas', '/alunos', '/alunos/1', '/planos', '/perfil'],
  responsavel: ['/', '/agenda', '/alunos/1', '/mensalidades', '/mensalidades/pagamentos', '/planos', '/perfil'],
};

for (const [papel, paginas] of Object.entries(PAGINAS)) {
  test(`${papel}: todas as páginas abrem sem erro`, async ({ page }) => {
    await entrar(page, USUARIOS[papel]);
    for (const rota of paginas) {
      await page.goto(rota);
      await expect(page.locator('h1').first(), rota).toBeVisible();
      await expect(page.locator('main [role="alert"], section > .alerta'), rota).toHaveCount(0);
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sobra, `${rota}: rolagem lateral`).toBeLessThanOrEqual(1);
    }
  });
}
