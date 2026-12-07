// Funções geográficas usadas pelos módulos de Ingestão de GPS (Q1) e Alertas (Q3).
// Coordenadas sempre no formato GeoJSON: [longitude, latitude].

import { ErroHttp } from "./erros.js";

const RAIO_TERRA_KM = 6371;
const rad = (g) => (g * Math.PI) / 180;

/** Distância em km entre dois pontos [lon, lat] (fórmula de Haversine). Doc. 4.2.1. */
export function haversineKm([lon1, lat1], [lon2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO_TERRA_KM * Math.asin(Math.sqrt(a));
}

/**
 * Valida e devolve um par [longitude, latitude] numérico.
 * Aceita `[lon, lat]` ou `{ type: "Point", coordinates: [lon, lat] }`.
 */
export function lerCoordenadas(valor, campo = "coords") {
  const c = Array.isArray(valor) ? valor : valor && valor.type === "Point" ? valor.coordinates : null;
  if (!Array.isArray(c) || c.length !== 2) {
    throw new ErroHttp(400, "COORDENADAS_INVALIDAS", `${campo} deve ser [longitude, latitude]`);
  }
  const [lon, lat] = c.map(Number);
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) {
    throw new ErroHttp(400, "COORDENADAS_INVALIDAS", `${campo} fora do intervalo válido (lon -180..180, lat -90..90)`);
  }
  return [lon, lat];
}

export const ponto = (coords) => ({ type: "Point", coordinates: coords });
