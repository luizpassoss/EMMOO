/** `servico(req)` devolve o serviço da escola de quem fez a requisição (ver middlewares/auth.js). */
export function createAusenciaController(servico) {
  return {
    async listar(req, res) {
      res.json(await servico(req).listar(req.query ?? {}, req.usuario));
    },
    async criar(req, res) {
      res.status(201).json(await servico(req).criar(req.body ?? {}));
    },
    async remover(req, res) {
      res.json(await servico(req).remover(req.params.id));
    },
  };
}
