// J2 e J3: coleções e índices batem com a Tabela 21 (Doc. 4.3.4 e 4.4.1).

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { iniciarBanco } from "./apoio.js";
import { aplicarEsquema, verificarEsquema } from "../src/banco/esquema.js";

let ctx;
before(async () => (ctx = await iniciarBanco()));
after(async () => ctx && ctx.encerrar());

test("posicoes é time-series com ts/viagemId/seconds e retenção de 90 dias", async () => {
  const [info] = await ctx.db.listCollections({ name: "posicoes" }).toArray();
  assert.equal(info.type, "timeseries");
  const { timeField, metaField, granularity } = info.options.timeseries;
  assert.deepEqual({ timeField, metaField, granularity }, { timeField: "ts", metaField: "viagemId", granularity: "seconds" });
  assert.equal(Number(info.options.expireAfterSeconds), 7776000);
});

test("getIndexes() bate com a Tabela 21 (I1–I8) e aplicar de novo é idempotente", async () => {
  await aplicarEsquema(ctx.db);
  assert.deepEqual(await verificarEsquema(ctx.db), []);

  const alertas = await ctx.db.collection("alertas").indexes();
  assert.ok(alertas.find((i) => i.name === "I4_alertas_geo" && i.key.localizacao === "2dsphere"));
  assert.ok(alertas.find((i) => i.name === "I5_alertas_ttl" && i.expireAfterSeconds === 0));
  const pos = await ctx.db.collection("posicoes").indexes();
  assert.ok(pos.find((i) => JSON.stringify(i.key) === JSON.stringify({ viagemId: 1, ts: 1 })), "I3 automático");
  assert.ok(!pos.some((i) => Object.values(i.key).includes("2dsphere")), "sem 2dsphere em posicoes");
});

test("I7 e I8 são únicos", async () => {
  await ctx.db.collection("usuarios").insertOne({ email: "a@exemplo.com" });
  await assert.rejects(ctx.db.collection("usuarios").insertOne({ email: "a@exemplo.com" }), { code: 11000 });
  await ctx.db.collection("embarcacoes").insertOne({ inscricao: "021-000123-4" });
  await assert.rejects(ctx.db.collection("embarcacoes").insertOne({ inscricao: "021-000123-4" }), { code: 11000 });
});
