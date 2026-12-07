// A3 — Simulador de GPS em Node.js:
// Percorre Manaus -> Parintins enviando posições para POST /api/posicoes,
// com intervalo configurável e opção de disparar ponto inválido (RN02).
//
// Exemplos de uso (na pasta api/):
//   node scripts/simulador.js --token=<JWT> --intervalo=1500
//   node scripts/simulador.js --token=<JWT> --invalido

const MANAUS = [-60.0253, -3.1385];
const PARINTINS = [-56.736, -2.6283];

function lerArgumentos(argv) {
  const args = {
    url: process.env.API_URL || "http://localhost:3000",
    token: process.env.TOKEN_SIMULADOR || "",
    intervaloMs: Number(process.env.INTERVALO_MS || 2000),
    passos: Number(process.env.PASSOS || 10),
    invalido: false,
    // Headers opcionais caso rode contra app de teste sem JWT
    testeUid: process.env.TESTE_UID || "",
    testePerfil: process.env.TESTE_PERFIL || "simulador",
    testeViagemId: process.env.TESTE_VIAGEM_ID || "",
  };

  for (const item of argv) {
    if (item.startsWith("--url=")) args.url = item.slice("--url=".length);
    else if (item.startsWith("--token=")) args.token = item.slice("--token=".length);
    else if (item.startsWith("--intervalo=")) args.intervaloMs = Number(item.slice("--intervalo=".length));
    else if (item.startsWith("--passos=")) args.passos = Number(item.slice("--passos=".length));
    else if (item === "--invalido") args.invalido = true;
    else if (item.startsWith("--testeUid=")) args.testeUid = item.slice("--testeUid=".length);
    else if (item.startsWith("--testePerfil=")) args.testePerfil = item.slice("--testePerfil=".length);
    else if (item.startsWith("--testeViagemId=")) args.testeViagemId = item.slice("--testeViagemId=".length);
  }

  return args;
}

function interpolarCoordenada(inicio, fim, proporcao) {
  const [lon1, lat1] = inicio;
  const [lon2, lat2] = fim;
  const lon = Number((lon1 + (lon2 - lon1) * proporcao).toFixed(6));
  const lat = Number((lat1 + (lat2 - lat1) * proporcao).toFixed(6));
  return [lon, lat];
}

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function enviarPosicao(cfg, payload) {
  const endpoint = `${cfg.url.replace(/\/$/, "")}/api/posicoes`;
  const headers = { "Content-Type": "application/json" };

  if (cfg.token) {
    headers.Authorization = `Bearer ${cfg.token}`;
  }
  if (cfg.testeUid) {
    headers["x-teste-uid"] = cfg.testeUid;
    headers["x-teste-perfil"] = cfg.testePerfil;
    if (cfg.testeViagemId) headers["x-teste-viagem"] = cfg.testeViagemId;
  }

  const resposta = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  const corpo = await resposta.text();
  return { status: resposta.status, corpo };
}

async function executarSimulador() {
  const cfg = lerArgumentos(process.argv.slice(2));

  if (!cfg.token && !cfg.testeUid) {
    console.error("Informe --token=<JWT> (ou defina TOKEN_SIMULADOR) para chamar POST /api/posicoes.");
    process.exitCode = 1;
    return;
  }

  console.log("Iniciando simulador GPS (Manaus -> Parintins):", {
    url: cfg.url,
    intervaloMs: cfg.intervaloMs,
    passos: cfg.passos,
    modoInvalido: cfg.invalido,
  });

  for (let i = 1; i <= cfg.passos; i++) {
    const proporcao = i / cfg.passos;
    const coords = interpolarCoordenada(MANAUS, PARINTINS, proporcao);

    const resultado = await enviarPosicao(cfg, {
      coords,
      ts: new Date().toISOString(),
    });

    console.log(`[Passo ${i}/${cfg.passos}] coords=${JSON.stringify(coords)} -> HTTP ${resultado.status}`, resultado.corpo);

    if (i < cfg.passos) {
      await dormir(cfg.intervaloMs);
    }
  }

  if (cfg.invalido) {
    console.log("Disparando ponto inválido para testar RN02 (ts no futuro)...");
    const pontoFuturo = {
      coords: PARINTINS,
      ts: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    };

    const invalidoRes = await enviarPosicao(cfg, pontoFuturo);
    console.log(`[Ponto Inválido RN02] -> HTTP ${invalidoRes.status}`, invalidoRes.corpo);
  }
}

executarSimulador().catch((err) => {
  console.error("Erro no simulador:", err);
  process.exitCode = 1;
});