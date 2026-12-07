// Módulo de Alertas (Doc. 3.1.3): Q3 e Q4.
export { criarRotasAlertas } from "./alertas.rotas.js";
export {
  buscarAlertasNoRaio,
  reportarAlerta,
  confirmarAlerta,
  removerAlerta,
  normalizarRaio,
  RAIO_PADRAO_M,
  RAIO_MAXIMO_M,
  TIPOS_PERIGO,
} from "./alertas.servico.js";
