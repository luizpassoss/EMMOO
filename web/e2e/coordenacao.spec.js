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
    await page.getByLabel('Data de nascimento (opcional)').fill('2015-05-20');
    await page.getByLabel('Observações (opcional)').fill('Começou agora; prefere músicas conhecidas.');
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

  test('cadastra professora com instrumento, telefone e outro horário no sábado; depois troca o sábado', async ({ page }, testInfo) => {
    // Os dois projetos usam o mesmo banco: nome e e-mail únicos (também numa nova tentativa do mesmo teste).
    const marca = `${sufixo(testInfo)} ${Date.now() % 100000}`;
    const nome = `Professora E2E ${marca}`;
    await entrar(page, USUARIOS.coordenacao);
    await page.goto('/usuarios');
    await page.getByRole('button', { name: 'Novo usuário' }).click();
    const painel = page.getByRole('dialog', { name: 'Novo usuário' });
    await painel.getByLabel('Nome', { exact: true }).fill(nome);
    await painel.getByLabel('E-mail').fill(`prof-${marca.replace(' ', '-').toLowerCase()}@emmoo.com.br`);
    await painel.getByLabel('Senha', { exact: true }).fill('segredo1');
    await painel.getByLabel('Telefone (opcional)').fill('47999990009');
    const instrumentos = painel.getByLabel('Instrumentos que ensina');
    await instrumentos.fill('Saxofone');
    await instrumentos.press('Enter'); // adiciona, sem enviar o formulário
    await expect(painel.getByRole('list', { name: 'Instrumentos escolhidos' })).toHaveText('Saxofone');

    // Segunda a sexta à tarde (a sugestão) e o sábado, diferente: de manhã, com aulas de 1 hora.
    const grade = painel.getByRole('region', { name: 'Horários de atendimento' });
    await grade.getByRole('checkbox', { name: 'Sábado' }).check();
    const sabado = grade.getByRole('group', { name: 'Sábado', exact: true });
    await expect(sabado.getByLabel('Das')).toHaveValue('08:00');
    await grade.getByLabel('Duração das aulas').selectOption('Diferente por dia');
    await sabado.getByLabel('Cada aula').selectOption('60');
    await expect(grade.getByText('29 horários na semana')).toBeVisible();
    await painel.getByRole('button', { name: 'Criar acesso' }).click();
    await expect(page.getByRole('status')).toContainText(`Acesso de ${nome} criado, com 29 horários de atendimento.`);

    // A lista mostra o instrumento; a edição, o telefone e o resumo dos horários (os dias iguais numa linha só).
    const linha = page.getByRole('button', { name: new RegExp(nome) });
    await expect(linha).toContainText('Saxofone');
    await linha.click();
    const edicao = page.getByRole('dialog', { name: 'Editar usuário' });
    await expect(edicao.getByLabel('Telefone (opcional)')).toHaveValue('(47) 99999-0009');
    const horarios = edicao.getByRole('region', { name: 'Horários de atendimento' });
    // O resumo mostra até o fim da última aula: das 14:00, aulas de 45 min, a última termina às 17:45.
    await expect(horarios.getByRole('listitem').filter({ hasText: 'Seg a Sex' })).toContainText('14:00–17:45');
    await expect(horarios.getByRole('listitem').filter({ hasText: 'Sáb' })).toContainText('08:00–12:00');

    // O sábado passa para a tarde: a grade nova substitui a anterior ao salvar.
    await horarios.getByRole('button', { name: 'Alterar horários' }).click();
    const sabadoNaEdicao = horarios.getByRole('group', { name: 'Sábado', exact: true });
    await sabadoNaEdicao.getByLabel('Das').fill('13:00');
    await sabadoNaEdicao.getByLabel('Até').fill('17:00');
    await edicao.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByRole('status')).toContainText('Horários de atendimento: 29 horários por semana.');
    await linha.click();
    await expect(
      page.getByRole('dialog', { name: 'Editar usuário' }).getByRole('listitem').filter({ hasText: 'Sáb' }),
    ).toContainText('13:00–17:00');
  });

  test('troca o professor de uma aula e fala com a família pelo WhatsApp', async ({ page }, testInfo) => {
    const marca = `${sufixo(testInfo)} ${Date.now() % 100000}`;
    const nome = `Substituta E2E ${marca}`;
    await entrar(page, USUARIOS.coordenacao);
    await page.goto('/usuarios');
    await page.getByRole('button', { name: 'Novo usuário' }).click();
    const cadastro = page.getByRole('dialog', { name: 'Novo usuário' });
    await cadastro.getByLabel('Nome', { exact: true }).fill(nome);
    await cadastro.getByLabel('E-mail').fill(`subst-${marca.replace(' ', '-').toLowerCase()}@emmoo.com.br`);
    await cadastro.getByLabel('Senha', { exact: true }).fill('segredo1');
    await cadastro.getByRole('button', { name: 'Criar acesso' }).click();
    await expect(page.getByRole('status')).toContainText(`Acesso de ${nome} criado`);

    // Uma aula da Ana, semanas à frente (cada projeto numa semana, longe das usadas nos outros testes): só ela muda.
    await page.goto('/agenda');
    const semanas = testInfo.project.name === 'celular' ? 4 : 3;
    for (let i = 0; i < semanas; i += 1) await page.getByRole('button', { name: 'Próxima semana' }).click();
    await page.getByRole('button', { name: /Ana Beatriz/ }).first().click();
    const aula = page.getByRole('dialog', { name: 'Aula de Ana Beatriz' });
    await expect(aula.getByRole('link', { name: 'Falar com a família' })).toHaveAttribute(
      'href',
      /^https:\/\/wa\.me\/5547999990001\?text=Ol%C3%A1!%20Sobre%20a%20aula%20de%20Ana/,
    );
    await aula.getByRole('button', { name: 'Trocar professor' }).click();
    const troca = page.getByRole('dialog', { name: 'Trocar o professor da aula de Ana Beatriz' });
    await troca.getByLabel('Novo professor(a)').selectOption({ label: nome });
    await troca.getByRole('button', { name: 'Trocar professor' }).click();
    await expect(page.getByRole('status')).toContainText(`passou para ${nome}.`);
  });

  test('registra e remove a ausência de um professor pela agenda', async ({ page }, testInfo) => {
    const marca = `${sufixo(testInfo)} ${Date.now() % 100000}`;
    const nome = `Ausente E2E ${marca}`;
    await entrar(page, USUARIOS.coordenacao);
    await page.goto('/usuarios');
    await page.getByRole('button', { name: 'Novo usuário' }).click();
    const cadastro = page.getByRole('dialog', { name: 'Novo usuário' });
    await cadastro.getByLabel('Nome', { exact: true }).fill(nome);
    await cadastro.getByLabel('E-mail').fill(`ausente-${marca.replace(' ', '-').toLowerCase()}@emmoo.com.br`);
    await cadastro.getByLabel('Senha', { exact: true }).fill('segredo1');
    await cadastro.getByRole('button', { name: 'Criar acesso' }).click();
    await expect(page.getByRole('status')).toContainText(`Acesso de ${nome} criado`);

    await page.goto('/agenda');
    await page.getByRole('button', { name: /Ausências de professores/ }).click();
    const secao = page.locator('section.card', { has: page.getByRole('button', { name: /Ausências de professores/ }) });
    await secao.getByLabel('Professor(a)').selectOption({ label: nome });
    await secao.getByLabel('De').fill(proximoDiaDaSemana(1, 60));
    await secao.getByLabel('Motivo (opcional)').fill('Curso');
    await secao.getByRole('button', { name: 'Registrar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Registrar ausência' }).click();
    await expect(page.getByRole('status')).toContainText(`Ausência de ${nome} registrada.`);
    await expect(secao.getByRole('button', { name: `Remover a ausência de ${nome}` })).toBeVisible(); // na lista

    await secao.getByRole('button', { name: `Remover a ausência de ${nome}` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remover' }).click();
    await expect(page.getByRole('status')).toContainText(`Ausência de ${nome} removida.`);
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
