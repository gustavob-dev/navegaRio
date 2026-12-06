// J2 + J3 — Cria as coleções (posicoes como time-series) e os índices I1–I8.
// Doc. 4.3.4 e 4.4.1. A definição fica em db/esquema.json, a mesma usada pelos testes da API.
// Executado pelo serviço mongo-init, conectado ao replica set:
//   mongosh "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/?replicaSet=rs0" --file /scripts/mongo/02-criar-esquema.js
// É idempotente: coleções existentes são mantidas e createIndex com a mesma definição não faz nada.

const fs = require("fs");
const caminho = process.env.ESQUEMA_JSON || "/scripts/esquema.json";
const esquema = JSON.parse(fs.readFileSync(caminho, "utf8"));
const banco = db.getSiblingDB(process.env.MONGO_DB || esquema.banco);

const existentes = new Set(banco.getCollectionNames());
for (const c of esquema.colecoes) {
  if (existentes.has(c.nome)) {
    print(`[esquema] coleção ${c.nome}: já existe`);
    continue;
  }
  banco.createCollection(c.nome, c.opcoes || {});
  print(`[esquema] coleção ${c.nome}: criada${c.opcoes && c.opcoes.timeseries ? " (time-series)" : ""}`);
}

for (const ix of esquema.indices) {
  if (ix.automatico) {
    print(`[esquema] ${ix.id} ${ix.colecao} ${JSON.stringify(ix.chave)}: automático`);
    continue;
  }
  const nome = banco.getCollection(ix.colecao).createIndex(ix.chave, ix.opcoes || {});
  print(`[esquema] ${ix.id} ${ix.colecao} ${JSON.stringify(ix.chave)}: ${nome}`);
}

print("[esquema] concluído");
