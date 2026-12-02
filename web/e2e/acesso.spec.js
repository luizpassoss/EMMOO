import { entrar, expect, sufixo, test, USUARIOS } from './apoio.js';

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

  test('a coordenação com senha provisória corrige os próprios dados e troca a senha em Minha conta', async ({ page, request }, testInfo) => {
    // Uma coordenadora nova, com o e-mail provisório que a escola recebe no cadastro (cada projeto cria a sua).
    const marca = sufixo(testInfo).toLowerCase();
    const provisoria = 'Provisoria123';
    const { token } = await (await request.post('/api/auth/login', { data: { escola: 'emmoo', ...USUARIOS.coordenacao } })).json();
    const criada = await request.post('/api/usuarios', {
      headers: { Authorization: `Bearer ${token}` },
      data: { nome: 'Coordenadora', email: `coord-${marca}@provisorio.com.br`, login: `coord-${marca}`, senha: provisoria, papel: 'coordenacao' },
    });
    expect(criada.ok()).toBe(true);

    await entrar(page, { login: `coord-${marca}`, senha: provisoria });
    // Minha conta pelo menu: o próprio nome no menu lateral (computador) ou as iniciais no topo (celular).
    await page.locator('a[href="/perfil"]').filter({ visible: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Minha conta' })).toBeVisible();

    const email = `coordenadora.${marca}@escola.com.br`;
    await page.getByLabel('Nome', { exact: true }).fill(`Coordenadora Nova ${marca}`);
    await page.getByLabel('E-mail', { exact: true }).fill(email);
    await page.getByLabel('Telefone (opcional)').fill('47999990013');
    await page.getByRole('button', { name: 'Salvar dados' }).click();
    await expect(page.getByText('Para trocar o e-mail, informe a sua senha.')).toBeVisible(); // trocar o e-mail pede a senha
    await page.getByLabel('Sua senha').fill(provisoria);
    await page.getByRole('button', { name: 'Salvar dados' }).click();
    await expect(page.getByRole('status')).toHaveText('Dados atualizados. Para entrar, use o e-mail novo.');
    await expect(page.getByLabel('Telefone (opcional)')).toHaveValue('(47) 99999-0013');

    const nova = 'MinhaSenhaNova2026';
    await page.getByLabel('Senha atual').fill(provisoria);
    await page.getByLabel('Nova senha', { exact: true }).fill(nova);
    await page.getByLabel('Repita a nova senha').fill(nova);
    await page.getByRole('button', { name: 'Trocar senha' }).click();
    await expect(page.getByRole('status')).toContainText('Senha alterada.');
    await page.getByRole('button', { name: 'Sair do sistema' }).click();
    await expect(page).toHaveURL(/\/login/);

    // A senha provisória deixou de valer; o e-mail novo e a senha nova entram, e os dados ficaram salvos.
    await page.goto('/login?escola=emmoo');
    await page.getByLabel('Usuário ou e-mail', { exact: true }).fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(provisoria);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('alert')).toHaveText('Escola, usuário ou senha inválidos.');
    await page.getByLabel('Senha', { exact: true }).fill(nova);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/perfil');
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`Coordenadora Nova ${marca}`);
    await expect(page.getByLabel('E-mail', { exact: true })).toHaveValue(email);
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
