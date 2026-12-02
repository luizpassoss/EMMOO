import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { after, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import { createContainer } from '../../src/container.js';
import { createRegistroDeRequisicoes } from '../../src/middlewares/requisicoes.js';

const servidores = [];
async function subir(opcoes) {
  const env = loadEnv({ NODE_ENV: 'test', DB_DRIVER: 'memory', JWT_SECRET: 'segredo-de-teste' });
  const { auth, escolas, servicosDaEscola, tokenService } = await createContainer(env);
  const app = createApp({ auth, escolas, servicosDaEscola, tokenService, ...opcoes });
  const servidor = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => servidor.once('listening', resolve));
  servidores.push(servidor);
  return `http://127.0.0.1:${servidor.address().port}/api`;
}
after(() => Promise.all(servidores.map((servidor) => new Promise((resolve) => servidor.close(resolve)))));

describe('observabilidade', () => {
  it('saúde: com o banco fora do ar, responde 503 e registra o motivo', async () => {
    const erros = [];
    const api = await subir({
      verificarBanco: async () => {
        throw new Error('conexão recusada');
      },
      logger: { error: (mensagem) => erros.push(mensagem) },
    });
    const resposta = await fetch(`${api}/health`);
    assert.equal(resposta.status, 503);
    assert.deepEqual(await resposta.json().then(({ status, banco }) => [status, banco]), ['erro', 'indisponivel']);
    assert.deepEqual(erros, ['[saude] banco indisponível: conexão recusada']);
  });

  it('log de acesso: uma linha JSON por requisição da API, sem query string, sem a saúde e com quem fez', async () => {
    const linhas = [];
    const api = await subir({ registrarRequisicoes: true, logger: { info: (linha) => linhas.push(JSON.parse(linha)), error() {} } });
    await fetch(`${api}/health`);
    await fetch(`${api}/escolas/configuracao?x=1`);
    const login = await fetch(`${api}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ escola: 'emmoo', login: 'admin', senha: 'admin' }),
    }).then((r) => r.json());
    await fetch(`${api}/alunos`, { headers: { Authorization: `Bearer ${login.token}` } });
    await fetch(`${api}/nada`);

    assert.deepEqual(
      linhas.map(({ metodo, rota, status }) => `${metodo} ${rota} ${status}`),
      ['GET /api/escolas/configuracao 200', 'POST /api/auth/login 200', 'GET /api/alunos 200', 'GET /api/nada 404'],
    );
    const alunos = linhas[2];
    assert.deepEqual([alunos.escola, typeof alunos.usuario, typeof alunos.ms], [1, 'number', 'number']);
    assert.match(alunos.momento, /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(!JSON.stringify(linhas).includes(login.token)); // o token nunca vai para o log
  });

  it('o registro mede o tempo até a resposta terminar', () => {
    let relogio = 1000;
    const linhas = [];
    const registrar = createRegistroDeRequisicoes({ logger: { info: (linha) => linhas.push(JSON.parse(linha)) }, agora: () => relogio });
    const res = Object.assign(new EventEmitter(), { statusCode: 201 });
    let seguiu = false;
    registrar({ method: 'POST', originalUrl: '/api/planos', ip: '10.0.0.1' }, res, () => (seguiu = true));
    relogio += 42;
    res.emit('finish');
    assert.equal(seguiu, true);
    assert.deepEqual([linhas[0].ms, linhas[0].status, linhas[0].ip, linhas[0].usuario], [42, 201, '10.0.0.1', null]);
    registrar({ method: 'GET', originalUrl: '/assets/x.js' }, Object.assign(new EventEmitter(), { statusCode: 200 }), () => {});
    assert.equal(linhas.length, 1); // arquivos do front não entram
  });
});
