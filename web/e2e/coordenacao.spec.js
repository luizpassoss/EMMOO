import { entrar, expect, proximoDiaDaSemana, sufixo, test, USUARIOS } from './apoio.js';

test.describe('coordenação: o caminho completo de um aluno novo', () => {
  test('cadastra plano e aluno, agenda aulas semanais, gera e recebe a mensalidade com recibo', async ({ page }, testInfo) => {
    const marca = sufixo(testInfo);
    const plano = `Plano E2E ${marca}`;
    const aluno = `Aluno E2E ${marca}`;
    await entrar(page, USUARIOS.coordenacao);

    // Plano
    await page.goto('/planos');
    await page.getByRole('button', { name: 'Novo plano' }).click();
    await page.getByLabel('Particular').check({ force: true });
    await page.getByRole('group', { name: 'Aulas por semana' }).getByLabel('1', { exact: true }).check({ force: true });
    await page.getByLabel('Valor mensal (R$)').fill('155');
    await page.getByLabel('Nome (opcional)').fill(plano);
    await page.getByRole('button', { name: 'Cadastrar plano' }).click();
    await expect(page.getByRole('status')).toContainText(`Plano "${plano}" cadastrado.`);

    // Aluno, com esse plano
    await page.goto('/alunos');
    await page.getByRole('button', { name: 'Novo aluno' }).click();
    await page.getByLabel('Nome', { exact: true }).fill(aluno);
    await page.getByLabel('Contato').fill('(47) 99999-1234');
    await page.getByLabel('Instrumento').fill('Piano');
    // A opção mostra o nome e o valor ("Plano E2E PC — R$ 155"): escolhe pelo começo do texto.
    const opcaoDoPlano = page.getByLabel('Plano', { exact: true }).locator('option', { hasText: plano });
    await page.getByLabel('Plano', { exact: true }).selectOption(await opcaoDoPlano.getAttribute('value'));
    await page.getByRole('button', { name: 'Cadastrar aluno' }).click();
    await expect(page.getByRole('status')).toContainText(`Cadastro de ${aluno} concluído.`);

    // Duas aulas semanais numa terça daqui a três semanas, cedo (fora dos horários do exemplo). Cada projeto num
    // horário: o professor é o mesmo, e a regra de conflito (RN09) recusaria a segunda aula no mesmo horário.
    const celular = testInfo.project.name === 'celular';
    const data = proximoDiaDaSemana(2, celular ? 28 : 21);
    await page.goto('/agenda');
    await page.getByRole('button', { name: 'Agendar aula', exact: true }).click(); // não os atalhos de cada dia
    const agendamento = page.getByRole('dialog', { name: 'Agendar aula' }); // a agenda tem filtros com os mesmos nomes
    await agendamento.getByLabel('Aluno', { exact: true }).selectOption({ label: `${aluno} (Piano)` });
    await agendamento.getByLabel('Professor(a)').selectOption({ label: 'Luiz' });
    await agendamento.getByLabel('Data', { exact: true }).fill(data);
    await agendamento.getByLabel('Horário', { exact: true }).fill(celular ? '06:30' : '07:30');
    await agendamento.getByLabel('Semanas seguidas').fill('2');
    await agendamento.getByRole('button', { name: 'Agendar', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('2 aulas agendadas');

    // A mensalidade do mês (o aluno é novo: gera agora) e o pagamento por Pix, com o recibo
    await page.goto('/mensalidades');
    await page.getByRole('button', { name: 'Gerar mensalidades' }).click();
    const confirmacao = page.getByRole('alertdialog');
    await confirmacao.getByRole('button', { name: 'Gerar mensalidades' }).click();
    await expect(page.getByRole('status')).toBeVisible();
    await page.getByRole('button', { name: new RegExp(aluno) }).click();
    const painel = page.getByRole('dialog', { name: 'Registrar pagamento' });
    await painel.getByRole('group', { name: 'Forma de pagamento' }).getByText('Pix', { exact: true }).click();
    await painel.getByRole('button', { name: 'Registrar pagamento' }).click();
    const paga = page.getByRole('dialog', { name: 'Mensalidade paga' });
    await expect(paga).toBeVisible();
    const download = page.waitForEvent('download');
    await paga.getByRole('button', { name: 'Baixar recibo' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  });

  test('configura o Pix da escola e confere o QR de exemplo', async ({ page }, testInfo) => {
    await entrar(page, USUARIOS.coordenacao);
    await page.goto('/escola');
    // Dados diferentes em cada projeto: o mesmo banco, e o Salvar só se habilita quando algo muda.
    const celular = testInfo.project.name === 'celular';
    await page.getByLabel('Tipo da chave').selectOption({ label: 'E-mail' });
    await page.getByLabel('Chave Pix').fill(celular ? 'pix@emmoo.com.br' : 'financeiro@emmoo.com.br');
    await page.getByLabel('Cidade').fill(celular ? 'Blumenau' : 'Joinville');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toContainText('Dados salvos');
    await expect(page.getByRole('img', { name: 'QR Code do Pix' })).toBeVisible();
    await expect(page.getByLabel('Link de acesso da equipe', { exact: true })).toHaveValue(/\/login\?escola=emmoo$/);
  });
});
