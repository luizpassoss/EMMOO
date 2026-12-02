import { defineConfig, devices } from '@playwright/test';

/**
 * Testes de ponta a ponta (e2e/): o sistema inteiro num navegador de verdade — a API (em memória, com a escola de
 * demonstração) entrega o front já construído (dist/), como em produção. Rode antes `npm run build`.
 * Os testes compartilham o mesmo banco em memória, então rodam em série. Localmente usam o Chrome instalado;
 * no CI, o Chromium baixado pelo Playwright.
 */
const PORTA = 3340;
const NO_CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  fullyParallel: false,
  forbidOnly: NO_CI,
  retries: NO_CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: NO_CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORTA}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(NO_CI ? {} : { channel: 'chrome' }),
  },
  projects: [
    { name: 'computador', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node ../api/src/server.js',
    url: `http://localhost:${PORTA}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PORT: String(PORTA),
      NODE_ENV: 'development',
      DB_DRIVER: 'memory',
      FRONT_DIR: 'dist',
      // O "hoje" da API e o do navegador no mesmo fuso, também no CI (que roda em UTC).
      TZ: 'America/Sao_Paulo',
      ROTINAS: 'ligadas',
      CADASTRO_ESCOLAS: 'aberto',
      JWT_SECRET: 'segredo-dos-testes-de-ponta-a-ponta-com-folga',
    },
  },
});
