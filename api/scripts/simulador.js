// A3 — Simulador de GPS em Node.js:
// Faz o embarque com a conta técnica do seed, parte da última posição da viagem e segue rumo ao
// destino enviando posições para POST /api/posicoes, sempre abaixo do limite da RN02 (80 km/h).
//
// Exemplos de uso (na pasta api/, com a API rodando):
//   npm run simulador                                   # 30 passos a cada 2 s, 60 km/h
//   npm run simulador -- --passos=60 --intervalo=1000
//   npm run simulador -- --invalido                     # no fim, manda um ponto que a RN02 recusa
//   npm run simulador -- --token=<JWT>                  # usa um token já gerado (npm run token)
//
// Opções:
//   --url         endereço da API (padrão: API_URL ou http://localhost:3000)
//   --token       token de embarque (padrão: TOKEN_SIMULADOR; sem token, embarca sozinho)
//   --email/--senha  conta usada no embarque automático (padrão: simulador do seed)
//   --viagem      _id ou código da viagem (padrão: MAO-PIN)
//   --passos      quantidade de posições enviadas (30)
//   --intervalo   ms entre envios (2000)
//   --velocidade  km/h simulados (60; no máximo 78, margem para o limite de 80 km/h da RN02)
//   --acelerar    quanto o relógio simulado anda a cada envio, em múltiplos do intervalo (30)
//   --invalido    ao final, envia um ponto ~55 km adiante, que deve voltar 422 RN02
//
// Como o barco anda no mapa sem violar a RN02: cada posição leva um carimbo de tempo "ts" e a
// API calcula a velocidade pela distância e pelo tempo desde a posição anterior. O simulador
// mantém um relógio próprio que começa na última posição registrada (no máximo 20 min atrás)
// e avança "acelerar" vezes mais rápido que o real, sem nunca passar da hora atual. Enquanto há
// atraso para recuperar, cada passo cobre ~1 km (visível no mapa); depois o relógio alcança a
// hora real e o barco segue na velocidade real (60 km/h ≈ 33 m a cada 2 s). Os pontos ficam com
// horário recente, então o aviso de "sem sinal" (mais de 15 min sem posição) some.

import { CONTAS_SEED, VIAGEM_PADRAO, embarcar, lerOpcoes, urlDaApi } from "./gerar-token.js";

const MANAUS = [-60.0253, -3.1385];
const PARINTINS = [-56.736, -2.6283];
const ATRASO_MAXIMO_MS = 20 * 60 * 1000;
// Abaixo dos 80 km/h da RN02: o arredondamento das coordenadas não pode empurrar o ponto acima do limite.
const VELOCIDADE_MAXIMA_KMH = 78;

function lerArgumentos(argv) {
  const o = lerOpcoes(argv);
  const numero = (valor, padrao) => (valor === undefined || valor === true ? padrao : Number(valor));
  return {
    url: (o.url ?? urlDaApi()).replace(/\/$/, ""),
    token: o.token ?? process.env.TOKEN_SIMULADOR ?? "",
    email: o.email ?? CONTAS_SEED.simulador.email,
    senha: o.senha ?? CONTAS_SEED.simulador.senha,
    viagem: o.viagem ?? VIAGEM_PADRAO,
    passos: numero(o.passos, 30),
    intervaloMs: numero(o.intervalo, 2000),
    velocidadeKmh: numero(o.velocidade, 60),
    acelerar: numero(o.acelerar, 30),
    invalido: o.invalido === true,
  };
}

function haversineKm([lon1, lat1], [lon2, lat2]) {
  const rad = (g) => (g * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Anda "km" quilômetros de "origem" em direção a "destino" (trechos curtos: interpolação linear). */
function avancar(origem, destino, km) {
  const total = haversineKm(origem, destino);
  if (total === 0 || km >= total) return { coords: destino, chegou: true };
  const f = km / total;
  const coords = [origem[0] + (destino[0] - origem[0]) * f, origem[1] + (destino[1] - origem[1]) * f];
  return { coords: coords.map((c) => Number(c.toFixed(6))), chegou: false };
}

/** Lê o viagemId do payload do JWT (sem validar a assinatura: quem valida é a API). */
function viagemDoToken(token) {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).viagemId ?? null;
  } catch {
    return null;
  }
}

const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function requisitar(cfg, metodo, caminho, corpo) {
  const resposta = await fetch(`${cfg.url}${caminho}`, {
    method: metodo,
    headers: {
      ...(corpo ? { "Content-Type": "application/json" } : {}),
      ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dados = await resposta.json().catch(() => null);
  return { status: resposta.status, dados };
}

function descreverErro({ status, dados }) {
  return dados?.erro ? `${dados.erro.codigo}: ${dados.erro.mensagem}` : `HTTP ${status}`;
}

async function executarSimulador() {
  const cfg = lerArgumentos(process.argv.slice(2));
  if (!(cfg.velocidadeKmh > 0) || cfg.velocidadeKmh > VELOCIDADE_MAXIMA_KMH) {
    const usada = Math.min(Math.max(cfg.velocidadeKmh || 60, 1), VELOCIDADE_MAXIMA_KMH);
    console.warn(`Aviso: --velocidade=${cfg.velocidadeKmh} ajustada para ${usada} km/h (a RN02 recusa acima de 80; use --invalido para testá-la).`);
    cfg.velocidadeKmh = usada;
  }

  let viagemId;
  if (cfg.token) {
    viagemId = viagemDoToken(cfg.token);
    if (!viagemId) throw new Error("o token informado não tem viagemId; gere um token de embarque (npm run token -- --perfil=simulador)");
  } else {
    const embarque = await embarcar({ url: cfg.url, email: cfg.email, senha: cfg.senha, viagem: cfg.viagem });
    cfg.token = embarque.token;
    viagemId = embarque.viagemId;
    console.log(`Embarque feito como ${cfg.email} na viagem ${viagemId}.`);
  }

  const detalhe = await requisitar(cfg, "GET", `/api/viagens/${viagemId}`);
  if (detalhe.status !== 200) throw new Error(`não consegui ler a viagem ${viagemId} (${descreverErro(detalhe)})`);
  const viagem = detalhe.dados;
  const destino = viagem.destino?.localizacao?.coordinates ?? PARINTINS;

  // Ponto de partida: a última posição aceita pela API (sem histórico, Manaus).
  let posicao = viagem.ultimaPosicao?.localizacao?.coordinates ?? MANAUS;
  const ultimoTs = viagem.ultimaPosicao?.ts ? new Date(viagem.ultimaPosicao.ts).getTime() : Date.now() - cfg.intervaloMs;
  let relogio = Math.max(ultimoTs, Date.now() - ATRASO_MAXIMO_MS);

  console.log("Simulador GPS:", {
    viagem: viagem.codigo ?? viagemId,
    url: cfg.url,
    partida: posicao,
    destino,
    passos: cfg.passos,
    intervaloMs: cfg.intervaloMs,
    velocidadeKmh: cfg.velocidadeKmh,
    semSinalAntes: viagem.semSinal,
  });

  let aceitos = 0;
  for (let i = 1; i <= cfg.passos; i++) {
    const ts = Math.min(relogio + cfg.intervaloMs * cfg.acelerar, Date.now());
    const km = (cfg.velocidadeKmh * (ts - relogio)) / 3_600_000;
    const { coords, chegou } = avancar(posicao, destino, km);

    const r = await requisitar(cfg, "POST", "/api/posicoes", { coords, ts: new Date(ts).toISOString() });
    if (r.status === 201) {
      aceitos++;
      posicao = coords;
      relogio = ts;
      const v = r.dados?.velocidadeKmh;
      console.log(`[${i}/${cfg.passos}] ${JSON.stringify(coords)} +${km.toFixed(2)} km -> 201 (${v ?? "-"} km/h)`);
    } else {
      console.log(`[${i}/${cfg.passos}] ${JSON.stringify(coords)} -> ${r.status} ${descreverErro(r)}`);
      if (r.status === 401 || r.status === 403) break;
    }

    if (chegou) {
      console.log("Chegou ao destino.");
      break;
    }
    if (i < cfg.passos) await dormir(cfg.intervaloMs);
  }

  const depois = await requisitar(cfg, "GET", `/api/viagens/${viagemId}`);
  console.log(`Posições aceitas: ${aceitos}. Sem sinal agora: ${depois.dados?.semSinal}.`);

  if (cfg.invalido) {
    // ~55 km adiante no mesmo instante: velocidade muito acima de 80 km/h.
    const { coords } = avancar(posicao, destino, 55);
    const ts = new Date(Math.max(Date.now(), relogio + 1000)).toISOString();
    console.log("Enviando ponto inválido (salto de ~55 km) para testar a RN02...");
    const r = await requisitar(cfg, "POST", "/api/posicoes", { coords, ts });
    console.log(`[Ponto inválido] -> ${r.status} ${descreverErro(r)}`);
  }
}

executarSimulador().catch((err) => {
  console.error(`Erro no simulador: ${err.message}`);
  process.exitCode = 1;
});
