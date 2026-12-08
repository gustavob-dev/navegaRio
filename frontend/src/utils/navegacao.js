export const CENTRO_PADRAO_MAPA = [-3.0, -58.5]; // Trecho Manaus ↔ Parintins

/**
 * Converte qualquer formato de ponto do backend para [lat, lng] do Leaflet.
 * Aceita: { localizacao: { coordinates: [lon, lat] } }, { coordinates: [lon, lat] }, { coords: [lon, lat] } ou [lon, lat].
 */
export function paraCoordsLeaflet(entrada) {
  if (!entrada) return null;

  const raw =
    entrada.localizacao?.coordinates ||
    entrada.coordinates ||
    entrada.coords ||
    (Array.isArray(entrada) ? entrada : null);

  if (!Array.isArray(raw) || raw.length < 2) return null;

  const lon = Number(raw[0]);
  const lat = Number(raw[1]);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return [lat, lon];
}

/**
 * Converte [lat, lng] do Leaflet para [lon, lat] exigido pelo backend em POST /api/alertas.
 */
export function paraCoordsBackend(latLng) {
  if (!Array.isArray(latLng) || latLng.length < 2) return null;
  return [Number(latLng[1]), Number(latLng[0])];
}

export function formatarTipoPerigo(tipo) {
  const mapa = {
    banco_de_areia: 'Banco de areia',
    tronco: 'Tronco / galhada',
    area_rasa: 'Área rasa',
  };
  return mapa[tipo] || tipo;
}

export function formatarHorarioISO(iso) {
  if (!iso) return 'Não disponível';
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return String(iso);
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}