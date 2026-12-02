import { entrar, expect, test, USUARIOS } from './apoio.js';

test.describe('responsável e professor', () => {
  test('o responsável avisa a falta de uma aula futura da filha, com direito a reposição', async ({ page }, testInfo) => {
    await entrar(page, USUARIOS.responsavel);
    await page.goto('/agenda');
    // Semanas diferentes para o computador e o celular: os dois projetos usam o mesmo banco.
    const semanas = testInfo.project.name === 'celular' ? 2 : 1;
    for (let i = 0; i < semanas; i += 1) await page.getByRole('button', { name: 'Próxima semana' }).click();
    await page.getByRole('button', { name: /Ana Beatriz/ }).first().click();
    const painel = page.getByRole('dialog', { name: /Aula de Ana Beatriz/ });
    await painel.getByRole('button', { name: 'Avisar falta' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Avisar falta' }).click();
    await expect(page.getByRole('status')).toContainText('Falta avisada. A aula pode ser reposta até');
  });

  test('o responsável vê as mensalidades da filha e o histórico de pagamentos', async ({ page }) => {
    await entrar(page, USUARIOS.responsavel);
    await page.goto('/mensalidades');
    await expect(page.getByRole('heading', { level: 1, name: 'Mensalidades' })).toBeVisible();
    // Com um só dependente, a lista mostra o mês (sem repetir o nome da filha em cada linha).
    await expect(page.getByRole('listitem').filter({ hasText: /[A-ZÇ][a-zç]+ de \d{4}/ }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Histórico de pagamentos' }).click();
    await expect(page).toHaveURL(/\/mensalidades\/pagamentos$/);
  });

  test('o professor vê as próprias aulas na agenda', async ({ page }) => {
    await entrar(page, USUARIOS.professor);
    await page.goto('/agenda');
    await page.getByRole('button', { name: 'Próxima semana' }).click();
    await expect(page.getByRole('button', { name: /Ana Beatriz/ }).first()).toBeVisible();
  });

  test('o professor acrescenta um período à própria grade e corrige o telefone em Minha conta', async ({ page }, testInfo) => {
    await entrar(page, USUARIOS.professor);
    await page.goto('/agenda');
    await page.getByRole('button', { name: /Horários de atendimento/ }).click();
    await page.getByRole('button', { name: 'Alterar em períodos' }).click();
    // A grade abre com o que ele tem (segunda e quarta à tarde) e ganha um período no fim de semana.
    await expect(page.getByRole('checkbox', { name: 'Segunda' }).first()).toBeChecked();
    await page.getByRole('button', { name: 'Adicionar período' }).click();
    await expect(page.getByRole('group', { name: /^Período \d$/ }).last()).toBeVisible();
    await page.getByRole('button', { name: 'Salvar horários' }).click();
    await expect(page.getByRole('status')).toContainText('Horários de atendimento:');

    await page.goto('/perfil');
    const telefone = page.getByLabel('Telefone (opcional)');
    await telefone.fill(testInfo.project.name === 'celular' ? '47999990011' : '47999990012');
    await telefone.blur();
    await page.getByRole('button', { name: 'Salvar dados' }).click();
    await expect(page.getByRole('status')).toContainText('Dados atualizados.');
  });
});
