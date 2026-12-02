/**
 * Log de acesso estruturado (observabilidade): uma linha JSON por requisição da API, ao terminar — fácil de filtrar
 * no servidor (`docker compose logs app | grep '"status":5'`) ou num serviço de logs. Sem a query string (buscas e
 * filtros não precisam ir para o log) e sem o /api/health, que o Docker consulta a cada 30 segundos.
 */
export function createRegistroDeRequisicoes({ logger = console, agora = () => Date.now() } = {}) {
  return function registrarRequisicao(req, res, next) {
    const rota = (req.originalUrl ?? req.url ?? '').split('?')[0];
    if (!rota.startsWith('/api/') || rota === '/api/health') return next();
    const inicio = agora();
    res.on('finish', () => {
      logger.info(
        JSON.stringify({
          momento: new Date(agora()).toISOString(),
          metodo: req.method,
          rota,
          status: res.statusCode,
          ms: agora() - inicio,
          ip: req.ip,
          // Quem fez (quando autenticado): a escola e o usuário do token — nunca o token em si.
          escola: req.usuario?.escolaId ?? null,
          usuario: req.usuario?.id ?? null,
        }),
      );
    });
    return next();
  };
}
