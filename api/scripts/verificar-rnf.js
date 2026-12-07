// J7 — Verificação dos RNF (Doc. 4.4.3, Tabela 23), contra o replica set real.
//
//  1. Carga de ingestão (RNF01): N dispositivos virtuais enviando pontos pela mesma função da Q1
//     (registrarPosicao: RN02 + insert w:1 + update da viagem). Mede pontos/s e erros.
//  2. Latência da Q3 (RNF04): executa a Q3 (buscarAlertasNoRaio) com 5 km e 10 km enquanto a carga
//     roda e calcula p50/p95/máx. Meta: p95 ≤ 200 ms.
//  3. Salva as evidências em docs/verificacao/evidencias/rnf-<data>.json.
//
// Durante a carga dá para rodar o failover (RNF03) em outro terminal: db/mongo/verificacao/failover.js
//
// Uso (na pasta api/):
//   $env:MONGODB_URI="mongodb://mongo1:27017,mongo2:27018,mongo3:27019/navegario?replicaSet=rs0"
//   node scripts/verificar-rnf.js --dispositivos=1000 --duracao=60 --concorrencia=50
//   node scripts/verificar-rnf.js --limpar        # remove só os dados criados por este script
//
// Opções: --dispositivos (500)  --duracao em s (60)  --concorrencia (32)  --taxa alvo em pontos/s (0 = máximo)
//         --alertas (300)  --consultas da Q3 (2000)  --limpar

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MongoClient, ObjectId } from "mongodb";
import { registrarPosicao } from "../src/modulos/ingestao/index.js";
import { buscarAlertasNoRaio, reportarAlerta } from "../src/modulos/alertas/index.js";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v === undefined ? true : v];
  }),
);
const num = (k, padrao) => (args[k] === undefined ? padrao : Number(args[k]));
const cfg = {
  dispositivos: num("dispositivos", 500),
  duracaoS: num("duracao", 60),
  concorrencia: num("concorrencia", 32),
  taxa: num("taxa", 0),
  alertas: num("alertas", 300),
  consultas: num("consultas", 2000),
};

const PREFIXO = "CARGA-RNF-";
const MANAUS = [-60.0253, -3.1385];
const PARINTINS = [-56.736, -2.6283];
const uri = process.env.MONGODB_URI || "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/navegario?replicaSet=rs0";

const client = await MongoClient.connect(uri, { retryWrites: true, maxPoolSize: Math.max(100, cfg.concorrencia * 2) });
const db = client.db(process.env.MONGO_DB || "navegario");
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const percentil = (ord, p) => (ord.length ? ord[Math.min(ord.length - 1, Math.ceil((p / 100) * ord.length) - 1)] : null);
const interpolar = (f) => [MANAUS[0] + (PARINTINS[0] - MANAUS[0]) * f, MANAUS[1] + (PARINTINS[1] - MANAUS[1]) * f];

async function limpar() {
  const ids = await db.collection("viagens").distinct("_id", { codigo: { $regex: `^${PREFIXO}` } });
  // Em time-series (MongoDB 7), deleteMany pode filtrar pelo metaField (viagemId).
  const p = ids.length ? await db.collection("posicoes").deleteMany({ viagemId: { $in: ids } }) : { deletedCount: 0 };
  const v = await db.collection("viagens").deleteMany({ codigo: { $regex: `^${PREFIXO}` } });
  const a = await db.collection("alertas").deleteMany({ cargaRnf: true });
  console.log(`limpeza: ${v.deletedCount} viagens, ${p.deletedCount} posições, ${a.deletedCount} alertas de teste removidos`);
}

if (args.limpar) {
  await limpar();
  await client.close();
  process.exit(0);
}

console.log("Configuração:", cfg);

// ---------- preparação: viagens em trânsito (1 dispositivo por viagem) e alertas ao longo da rota
const inicio = new Date(Date.now() - 24 * 3600 * 1000); // ts simulados começam ontem e avançam 10 s por ponto
const dispositivos = [];
const viagensDocs = [];
for (let i = 0; i < cfg.dispositivos; i++) {
  const _id = new ObjectId();
  const f = Math.random() * 0.9;
  viagensDocs.push({
    _id,
    codigo: `${PREFIXO}${String(i).padStart(5, "0")}`,
    status: "em_transito",
    embarcacao: { _id: new ObjectId(), nome: `Barco de carga ${i}`, tipo: "recreio", velocidadeCruzeiroKmh: 20 },
    rota: {
      origem: { nome: "Manaus", localizacao: { type: "Point", coordinates: MANAUS } },
      destino: { nome: "Parintins", localizacao: { type: "Point", coordinates: PARINTINS } },
      fatorSinuosidade: 1.15,
    },
    ultimaPosicao: null,
    ultimasVelocidades: [],
  });
  dispositivos.push({ viagemId: _id, usuarioId: new ObjectId(), f, ts: inicio.getTime() });
}
await db.collection("viagens").insertMany(viagensDocs, { ordered: false });

for (let i = 0; i < cfg.alertas; i++) {
  const [lon, lat] = interpolar(Math.random());
  await reportarAlerta(db, {
    tipo: ["banco_de_areia", "tronco", "area_rasa"][i % 3],
    descricao: "alerta de teste de carga",
    coords: [lon + (Math.random() - 0.5) * 0.1, lat + (Math.random() - 0.5) * 0.1],
    viagemId: dispositivos[i % dispositivos.length].viagemId,
    usuarioId: new ObjectId(),
    atributos: { cargaRnf: true }, // RNF06: atributo extra sem migração; também marca para limpeza
  });
}
console.log(`preparado: ${cfg.dispositivos} viagens em trânsito e ${cfg.alertas} alertas`);

// ---------- 1) carga de ingestão (Q1)
// Distância de Manaus a Parintins ≈ 375 km; a 20 km/h, 10 s equivalem a ~0,056 km.
const PASSO_F = (20 / 3600) * 10 / 375;
const latIngestao = [];
const erros = {};
let enviados = 0;
let aceitos = 0;
let cursor = 0;
const fimCarga = Date.now() + cfg.duracaoS * 1000;
const t0 = Date.now();

async function trabalhador() {
  while (Date.now() < fimCarga) {
    if (cfg.taxa > 0) {
      const esperado = ((Date.now() - t0) / 1000) * cfg.taxa;
      if (enviados >= esperado) {
        await dormir(5);
        continue;
      }
    }
    const d = dispositivos[cursor++ % dispositivos.length];
    if (d.ocupado) {
      await dormir(1);
      continue;
    }
    d.ocupado = true;
    d.ts += 10_000;
    d.f = Math.min(d.f + PASSO_F, 1);
    const ini = performance.now();
    enviados++;
    try {
      await registrarPosicao(db, { viagemId: d.viagemId, usuarioId: d.usuarioId, origem: "simulador", coords: interpolar(d.f), ts: new Date(d.ts) });
      aceitos++;
      latIngestao.push(performance.now() - ini);
    } catch (e) {
      const cod = e.codigo || e.codeName || e.name;
      erros[cod] = (erros[cod] || 0) + 1;
    } finally {
      d.ocupado = false;
    }
  }
}

// ---------- 2) Q3 durante a carga (RNF04)
const latQ3 = { 5000: [], 10000: [] };
let execQ3 = 0;
async function consultasQ3() {
  await dormir(3000); // aquecimento: deixa as viagens receberem a primeira posição
  while (execQ3 < cfg.consultas && Date.now() < fimCarga + 30_000) {
    const raio = execQ3 % 2 === 0 ? 5000 : 10000;
    const d = dispositivos[Math.floor(Math.random() * dispositivos.length)];
    const ini = performance.now();
    try {
      await buscarAlertasNoRaio(db, d.viagemId, raio);
      latQ3[raio].push(performance.now() - ini);
    } catch (e) {
      erros[`Q3:${e.codigo || e.name}`] = (erros[`Q3:${e.codigo || e.name}`] || 0) + 1;
    }
    execQ3++;
  }
}

const progresso = setInterval(() => {
  const s = (Date.now() - t0) / 1000;
  console.log(`  ${s.toFixed(0)} s · aceitos ${aceitos} (${(aceitos / s).toFixed(0)}/s) · Q3 ${execQ3} · erros ${JSON.stringify(erros)}`);
}, 5000);

await Promise.all([...Array.from({ length: cfg.concorrencia }, trabalhador), consultasQ3(), consultasQ3()]);
clearInterval(progresso);
const duracaoReal = (Date.now() - t0) / 1000;

const resumo = (arr) => {
  const o = [...arr].sort((a, b) => a - b);
  const r = (n) => (n === null ? null : Math.round(n * 10) / 10);
  return { n: o.length, p50: r(percentil(o, 50)), p95: r(percentil(o, 95)), max: r(o[o.length - 1] ?? null) };
};

// explain da Q3 com a coleção carregada (estágio GEO_NEAR_2DSPHERE / índice I4)
const dExplain = await db
  .collection("viagens")
  .findOne({ codigo: { $regex: `^${PREFIXO}` }, ultimaPosicao: { $ne: null } }, { projection: { ultimaPosicao: 1 } });
const planoQ3 = await db
  .collection("alertas")
  .find({ localizacao: { $near: { $geometry: dExplain.ultimaPosicao.localizacao, $maxDistance: 10000 } }, expiraEm: { $gt: new Date() } })
  .limit(50)
  .explain("executionStats");

const q3Todos = resumo([...latQ3[5000], ...latQ3[10000]]);
const relatorio = {
  executadoEm: new Date().toISOString(),
  uri: uri.replace(/\/\/[^@]*@/, "//***@"),
  configuracao: cfg,
  RNF01_ingestao: {
    meta: "1.000 pontos/s sustentados sem erro (pico com 10.000 dispositivos)",
    duracaoS: Math.round(duracaoReal),
    enviados,
    aceitos,
    pontosPorSegundo: Math.round(aceitos / duracaoReal),
    latenciaMs: resumo(latIngestao),
    erros,
  },
  RNF04_q3: {
    meta: "p95 ≤ 200 ms",
    raio5km: resumo(latQ3[5000]),
    raio10km: resumo(latQ3[10000]),
    geral: q3Todos,
    atendeMeta: q3Todos.p95 !== null && q3Todos.p95 <= 200,
    explain: {
      usaGeoNear2dsphere: JSON.stringify(planoQ3.queryPlanner.winningPlan).includes("GEO_NEAR_2DSPHERE"),
      indice: JSON.stringify(planoQ3.queryPlanner.winningPlan).match(/I4_alertas_geo/)?.[0] ?? null,
      nReturned: planoQ3.executionStats.nReturned,
      totalDocsExamined: planoQ3.executionStats.totalDocsExamined,
      executionTimeMillis: planoQ3.executionStats.executionTimeMillis,
    },
  },
};

console.log("\n===== RESULTADO =====");
console.log(JSON.stringify(relatorio, null, 2));

const pasta = fileURLToPath(new URL("../../docs/verificacao/evidencias/", import.meta.url));
mkdirSync(pasta, { recursive: true });
const arquivo = `${pasta}rnf-${relatorio.executadoEm.replace(/[:.]/g, "-")}.json`;
writeFileSync(arquivo, JSON.stringify(relatorio, null, 2));
console.log(`\nEvidência salva em ${arquivo}`);
console.log("Os dados de teste continuam no banco (para o explain da Q5). Remova com: node scripts/verificar-rnf.js --limpar");

await client.close();
