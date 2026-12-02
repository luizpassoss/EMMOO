import { entrar, expect, test, USUARIOS } from './apoio.js';

test.describe('acesso e permissões', () => {
  test('senha errada não entra e mostra o aviso; a certa entra na escola', async ({ page }) => {
    await page.goto('/login?escola=emmoo');
    await page.getByLabel('Usuário ou e-mail', { exact: true }).fill('admin');
    await page.getByLabel('Senha', { exact: true }).fill('senha-errada');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('alert')).toHaveText('Escola, usuário ou senha inválidos.');
    await expect(page).toHaveURL(/\/login/);

    await page.getByLabel('Senha', { exact: true }).fill('admin');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/$/);
    // O nome da escola fica na marca (menu lateral no computador, barra do topo no celular).
    await expect(page.getByText('Escola de Música EMMOO').filter({ visible: true }).first()).toBeVisible();
  });

  test('cada perfil só abre as páginas do seu papel', async ({ page }) => {
    await entrar(page, USUARIOS.professor);
    await page.goto('/mensalidades');
    await expect(page).toHaveURL(/\/$/); // professor não vê mensalidades: volta ao Início
    await page.goto('/usuarios');
    await expect(page).toHaveURL(/\/$/);

    await page.evaluate(() => localStorage.removeItem('emmoo.token'));
    await entrar(page, USUARIOS.responsavel);
    await page.goto('/alunos');
    await expect(page).toHaveURL(/\/$/); // responsável não vê a lista de alunos
    await page.goto('/mensalidades');
    await expect(page.getByRole('heading', { level: 1, name: 'Mensalidades' })).toBeVisible();
  });

  test('sem login, as páginas levam ao login; o aviso de privacidade é público', async ({ page }) => {
    await page.goto('/agenda');
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole('link', { name: 'Aviso de privacidade' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Aviso de privacidade' })).toBeVisible();
    await page.getByRole('link', { name: 'Voltar ao login' }).click();
    await expect(page.getByLabel('Usuário ou e-mail', { exact: true })).toBeVisible();
  });
});
