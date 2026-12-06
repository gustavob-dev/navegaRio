// Critérios de "pronto" de J1, J2 e J3, conferidos de uma vez:
//   J1: rs.status() mostra 3 nós saudáveis
//   J2: posicoes aparece como "timeseries" no listCollections, com expireAfterSeconds de 90 dias
//   J3: getIndexes() bate com a Tabela 21 (I1–I8)
// Uso (Docker Compose, na raiz do repositório):
//   docker compose exec mongo1 mongosh "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/?replicaSet=rs0" --quiet --file /scripts/mongo/03-verificar-ambiente.js

const fs = require("fs");
const esquema = JSON.parse(fs.readFileSync(process.env.ESQUEMA_JSON || "/scripts/esquema.json", "utf8"));
const banco = db.getSiblingDB(process.env.MONGO_DB || esquema.banco);
let falhas = 0;
const ok = (cond, msg) => {
  print(`${cond ? "[OK]   " : "[FALHA]"} ${msg}`);
  if (!cond) falhas++;
};

// ---- J1: replica set
const st = rs.status();
print(`\nJ1 · replica set ${st.set}`);
for (const m of st.members) print(`   ${m.name.padEnd(14)} ${m.stateStr.padEnd(10)} health=${m.health}`);
const saudaveis = st.members.filter((m) => m.health === 1 && ["PRIMARY", "SECONDARY"].includes(m.stateStr));
ok(st.members.length === 3, "3 membros configurados");
ok(saudaveis.length === 3, "3 membros saudáveis");
ok(st.members.filter((m) => m.stateStr === "PRIMARY").length === 1, "exatamente 1 primário");

// ---- J2: coleções
print(`\nJ2 · coleções em ${banco.getName()}`);
const info = Object.fromEntries(banco.getCollectionInfos().map((c) => [c.name, c]));
for (const c of esquema.colecoes) ok(!!info[c.nome], `coleção ${c.nome} existe (tipo: ${info[c.nome] ? info[c.nome].type : "-"})`);
const pos = info.posicoes;
ok(pos && pos.type === "timeseries", "posicoes é do tipo timeseries");
if (pos && pos.options.timeseries) {
  const ts = pos.options.timeseries;
  ok(ts.timeField === "ts" && ts.metaField === "viagemId" && ts.granularity === "seconds",
    `timeField=${ts.timeField}, metaField=${ts.metaField}, granularity=${ts.granularity}`);
  ok(Number(pos.options.expireAfterSeconds) === 7776000, `expireAfterSeconds=${pos.options.expireAfterSeconds} (90 dias, RNF05)`);
}

// ---- J3: índices
print("\nJ3 · índices (Tabela 21)");
const mesmaChave = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const ix of esquema.indices) {
  const lista = banco.getCollection(ix.colecao).getIndexes();
  // Em time-series, getIndexes() mostra o índice na forma do usuário ({ viagemId: 1, ts: 1 }).
  const achado = lista.find((i) => mesmaChave(i.key, ix.chave));
  let extra = "";
  if (achado && ix.opcoes) {
    if (ix.opcoes.unique && !achado.unique) extra = " (deveria ser unique)";
    if (ix.opcoes.expireAfterSeconds !== undefined && achado.expireAfterSeconds !== ix.opcoes.expireAfterSeconds)
      extra = ` (expireAfterSeconds=${achado.expireAfterSeconds})`;
  }
  ok(!!achado && !extra, `${ix.id} ${ix.colecao} ${JSON.stringify(ix.chave)} -> ${achado ? achado.name : "AUSENTE"}${extra}`);
}
const posIdx = banco.posicoes.getIndexes().map((i) => i.key);
ok(!posIdx.some((k) => Object.values(k).includes("2dsphere")), "não há 2dsphere em posicoes (Doc. 4.4.1)");

print(falhas === 0 ? "\nAMBIENTE OK" : `\n${falhas} verificação(ões) falharam`);
