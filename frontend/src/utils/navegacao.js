export const CENTRO_PADRAO_MAPA = [-3.0, -58.5]; // Trecho Manaus ↔ Parintins
export const ZOOM_PADRAO = 7;
export const ZOOM_BARCO = 11;

export const RAIO_PADRAO_M = 5000; // RF01: padrão da API
export const RAIO_MAXIMO_M = 10000; // RN03: teto aplicado pela API
export const LIMITE_SEM_SINAL_MIN = 15; // seção 4.2.3: mais de 15 min => "sem sinal"

/** Tipos de perigo aceitos por POST /api/alertas (TIPOS_PERIGO no backend). */
export const TIPOS_PERIGO = [
  { valor: 'banco_de_areia', rotulo: 'Banco de areia' },
  { valor: 'tronco', rotulo: 'Tronco ou galhada' },
  { valor: 'area_rasa', rotulo: 'Área rasa' },
];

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
  return TIPOS_PERIGO.find((t) => t.valor === tipo)?.rotulo || tipo;
}

function data(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "14h32" */
export function formatarHora(iso) {
  const d = data(iso);
  if (!d) return '';
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}h${m}`;
}

/** Mantido para compatibilidade: horário curto. */
export function formatarHorarioISO(iso) {
  return formatarHora(iso) || 'Não disponível';
}

function mesmoDia(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "14h32", "amanhã às 08h10" ou "sex., 12/12 às 08h10" (horário local). */
export function formatarDataHora(iso, agora = new Date()) {
  const d = data(iso);
  if (!d) return '';
  const hora = formatarHora(iso);
  if (mesmoDia(d, agora)) return `hoje às ${hora}`;
  const amanha = new Date(agora);
  amanha.setDate(agora.getDate() + 1);
  if (mesmoDia(d, amanha)) return `amanhã às ${hora}`;
  const ontem = new Date(agora);
  ontem.setDate(agora.getDate() - 1);
  if (mesmoDia(d, ontem)) return `ontem às ${hora}`;
  const dia = d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
  return `${dia} às ${hora}`;
}

/** 95 -> "1 h 35 min" */
export function formatarDuracao(minutos) {
  if (!Number.isFinite(minutos)) return '';
  const total = Math.max(0, Math.round(minutos));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** 3327 -> "3,3 km"; 420 -> "420 m" */
export function formatarDistancia(metros) {
  if (!Number.isFinite(metros)) return '';
  if (metros < 1000) return `${Math.round(metros)} m`;
  return `${(metros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
}

export function minutosDesde(iso, agora = Date.now()) {
  const d = data(iso);
  return d ? Math.max(0, Math.round((agora - d.getTime()) / 60000)) : null;
}

/**
 * Estado do sinal a partir do que a API devolve (semSinal já aplica os 15 min no servidor):
 *  - "sem_posicao": a viagem ainda não recebeu a primeira posição;
 *  - "antigo": última posição com mais de 15 min;
 *  - "recente": posição dentro dos 15 min.
 */
export function estadoSinal(viagem) {
  if (!viagem?.ultimaPosicao?.ts) return 'sem_posicao';
  return viagem.semSinal ? 'antigo' : 'recente';
}

export function descreverSinal(viagem) {
  const estado = estadoSinal(viagem);
  const hora = formatarHora(viagem?.ultimaPosicao?.ts);
  if (estado === 'sem_posicao') return 'Aguardando a primeira posição';
  if (estado === 'antigo') return `Sem atualização desde ${hora}`;
  return `Último sinal às ${hora}`;
}

export function rotuloStatus(status) {
  return { em_transito: 'Em trânsito', programada: 'Programada', concluida: 'Concluída', cancelada: 'Cancelada' }[status] || status || '';
}

/** "Manaus → Parintins" quando a API informa o percurso. */
export function formatarPercurso(viagem) {
  const origem = viagem?.percurso?.origem;
  const destino = viagem?.percurso?.destino ?? viagem?.destino?.nome;
  if (origem && destino) return `${origem} → ${destino}`;
  if (destino) return `Destino: ${destino}`;
  return '';
}

export function nomeEmbarcacao(viagem) {
  return viagem?.embarcacao?.nome || viagem?.codigo || 'Embarcação';
}

const MENSAGENS_CONFIRMACAO = {
  AUTOCONFIRMACAO: 'Você reportou este perigo. Outro passageiro precisa confirmá-lo.',
  CONFIRMACAO_DUPLICADA: 'Você já confirmou este perigo.',
  ALERTA_NAO_ENCONTRADO: 'Este alerta venceu ou foi removido.',
  NAO_AUTENTICADO: 'Sua sessão expirou. Faça o embarque novamente.',
  PERFIL_SEM_PERMISSAO: 'Só passageiros podem confirmar perigos.',
  SEM_CONEXAO: 'Sem conexão com o servidor. Tente de novo.',
};

export function mensagemErroConfirmacao(err) {
  return MENSAGENS_CONFIRMACAO[err?.codigo] || err?.message || 'Não foi possível confirmar o perigo.';
}
