import { haversineKm } from '../../compartilhado/geo.js';

export function calcularPrevisao(viagem) {
  const posicao = viagem.ultimaPosicao;
  const origem = posicao?.localizacao?.coordinates;
  const destino = viagem.rota?.destino?.localizacao?.coordinates;
  const fator = viagem.rota?.fatorSinuosidade;

  if (!origem || !destino || !posicao.ts || !Number.isFinite(fator) || fator <= 0) {
    return null;
  }

  const velocidades = (viagem.ultimasVelocidades ?? [])
    .slice(-10)
    .filter(valor => Number.isFinite(valor) && valor > 0);

  const velocidadeMediaKmh = velocidades.length > 0
    ? velocidades.reduce((soma, valor) => soma + valor, 0) / velocidades.length
    : viagem.embarcacao?.velocidadeCruzeiroKmh;

  if (!Number.isFinite(velocidadeMediaKmh) || velocidadeMediaKmh <= 0) {
    return null;
  }

  const distanciaRestanteKm = haversineKm(origem, destino) * fator;
  const duracaoMs = (distanciaRestanteKm / velocidadeMediaKmh) * 3_600_000;
  const chegadaMs = new Date(posicao.ts).getTime() + duracaoMs;

  if (!Number.isFinite(chegadaMs)) {
    return null;
  }

  return {
    distanciaRestanteKm,
    velocidadeMediaKmh,
    minutosRestantes: Math.round(duracaoMs / 60_000),
    previsaoChegada: new Date(chegadaMs).toISOString(),
  };
}