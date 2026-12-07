// J2 + J3 em Node: aplica e confere coleções e índices a partir de db/esquema.json,
// a mesma definição usada pelo script mongosh do docker-compose (db/mongo/02-criar-esquema.js).

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const caminho = fileURLToPath(new URL("../../../db/esquema.json", import.meta.url));
export const esquema = JSON.parse(readFileSync(caminho, "utf8"));

/** Cria as coleções que faltam e os índices não automáticos. Idempotente. */
export async function aplicarEsquema(db) {
  const existentes = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const c of esquema.colecoes) {
    if (!existentes.has(c.nome)) await db.createCollection(c.nome, c.opcoes || {});
  }
  for (const ix of esquema.indices) {
    if (!ix.automatico) await db.collection(ix.colecao).createIndex(ix.chave, ix.opcoes || {});
  }
}

/** Confere o esquema contra a Tabela 21. Devolve a lista de problemas (vazia = ok). */
export async function verificarEsquema(db) {
  const problemas = [];
  const infos = Object.fromEntries((await db.listCollections().toArray()).map((c) => [c.name, c]));
  for (const c of esquema.colecoes) if (!infos[c.nome]) problemas.push(`coleção ${c.nome} ausente`);
  if (infos.posicoes && infos.posicoes.type !== "timeseries") problemas.push("posicoes não é timeseries");

  for (const ix of esquema.indices) {
    if (!infos[ix.colecao]) continue;
    const lista = await db.collection(ix.colecao).indexes();
    const achado = lista.find((i) => JSON.stringify(i.key) === JSON.stringify(ix.chave));
    if (!achado) problemas.push(`${ix.id} ausente em ${ix.colecao}`);
    else if (ix.opcoes?.unique && !achado.unique) problemas.push(`${ix.id} deveria ser unique`);
    else if (ix.opcoes?.expireAfterSeconds !== undefined && achado.expireAfterSeconds !== ix.opcoes.expireAfterSeconds)
      problemas.push(`${ix.id} com expireAfterSeconds errado`);
  }
  return problemas;
}
