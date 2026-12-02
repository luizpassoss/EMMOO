import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMAIL_MAXIMO, emailValido, semBarrasNoFim } from '../../src/shared/texto.js';

describe('texto: e-mail e endereços, em tempo linear', () => {
  it('e-mail: aceita os comuns e recusa formatos quebrados', () => {
    for (const email of ['a@b.co', 'luiz@emmoo.com.br', 'nome.sobrenome+escola@gmail.com']) assert.equal(emailValido(email), true, email);
    for (const email of ['', 'a@b', 'a@.b.c', 'a@b..c', 'a@b.c.', '@b.c', 'a b@c.d', 'a@b@c.d', null, 42]) {
      assert.equal(emailValido(email), false, String(email));
    }
  });

  it('e-mail: limite de 160 caracteres (o da coluna no banco)', () => {
    const usuario = 'a'.repeat(EMAIL_MAXIMO - '@b.com'.length);
    assert.equal(emailValido(`${usuario}@b.com`), true);
    assert.equal(emailValido(`${usuario}a@b.com`), false);
  });

  it('e-mail: um texto feito para travar a validação responde na hora (sem voltar atrás)', () => {
    const ataque = `a@${'x.'.repeat(50_000)} `; // 100 mil caracteres, o limite do corpo da requisição
    const inicio = process.hrtime.bigint();
    assert.equal(emailValido(ataque), false);
    assert.ok(Number(process.hrtime.bigint() - inicio) / 1e6 < 50);
  });

  it('semBarrasNoFim: tira só as barras do fim', () => {
    assert.equal(semBarrasNoFim('https://emmoo.app///'), 'https://emmoo.app');
    assert.equal(semBarrasNoFim('https://emmoo.app/login'), 'https://emmoo.app/login');
    assert.equal(semBarrasNoFim('///'), '');
    assert.equal(semBarrasNoFim(''), '');
  });
});
