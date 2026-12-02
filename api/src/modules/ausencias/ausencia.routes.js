import express from 'express';
import { asyncHandler } from '../../shared/asyncHandler.js';

/** A coordenação registra e remove ausências; o professor consulta as dele (o serviço filtra). */
export function ausenciaRoutes({ controller, authenticate, authorize }) {
  const router = express.Router();
  const coordenacao = authorize('coordenacao');
  router.use(authenticate);
  router.get('/', authorize('coordenacao', 'professor'), asyncHandler(controller.listar));
  router.post('/', coordenacao, asyncHandler(controller.criar));
  router.delete('/:id', coordenacao, asyncHandler(controller.remover));
  return router;
}
