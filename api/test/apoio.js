// Apoio dos testes: sobe um replica set MongoDB 7 real (mongodb-memory-server), aplica o
// esquema de db/esquema.json e monta as rotas de Q1/Q3/Q4 num app Express de teste.

import express from "express";
import { MongoClient, ObjectId } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { aplicarEsquema } from "../src/banco/esquema.js";
import { criarRotasIngestao } from "../src/modulos/ingestao/index.js";
import { criarRotasAlertas } from "../src/modulos/alertas/index.js";
import { tratarErros } from "../src/compartilhado/erros.js";

export const VERSAO_MONGO = process.env.MONGOMS_VERSION || "7.0.14"; // igual a config.mongodbMemoryServer.version do package.json

export async function iniciarBanco() {
  const rs = await MongoMemoryReplSet.create({
    binary: { version: VERSAO_MONGO },
    replSet: { count: 3, storageEngine: "wiredTiger" },
  });
  await rs.waitUntilRunning();
  const client = await MongoClient.connect(rs.getUri());
  const db = client.db("navegario_teste");
  await aplicarEsquema(db);
  return {
    rs,
    client,
    db,
    async encerrar() {
      await client.close();
      await rs.stop();
    },
  };
}

/**
 * Autenticação de teste: lê o "token" dos cabeçalhos. A autenticação real é a G3.
 *   x-teste-uid, x-teste-perfil, x-teste-viagem
 */
export function autenticarTeste(req, res, next) {
  const uid = req.get("x-teste-uid");
  if (uid) req.auth = { uid, perfil: req.get("x-teste-perfil"), viagemId: req.get("x-teste-viagem") || undefined };
  next();
}

export function criarApp(db) {
  const app = express();
  app.use(express.json());
  app.use("/api", criarRotasIngestao({ db, autenticar: autenticarTeste }));
  app.use("/api", criarRotasAlertas({ db, autenticar: autenticarTeste }));
  app.use(tratarErros);
  return app;
}

// ---- documentos de exemplo da seção 4.3 (só o necessário para as consultas)

export const MANAUS = [-60.0253, -3.1385];
export const PARINTINS = [-56.736, -2.6283];

export async function criarViagem(db, extra = {}) {
  const doc = {
    _id: new ObjectId(),
    codigo: `TESTE-${Math.random().toString(36).slice(2, 8)}`,
    status: "em_transito",
    embarcacao: { _id: new ObjectId(), nome: "N/M Rio Sereno", tipo: "recreio", velocidadeCruzeiroKmh: 20 },
    rota: {
      origem: { nome: "Manaus", localizacao: { type: "Point", coordinates: MANAUS } },
      destino: { nome: "Parintins", localizacao: { type: "Point", coordinates: PARINTINS } },
      fatorSinuosidade: 1.15,
    },
    partidaPrevista: new Date("2026-11-04T10:00:00Z"),
    ultimaPosicao: null,
    ultimasVelocidades: [],
    ...extra,
  };
  await db.collection("viagens").insertOne(doc);
  return doc;
}

export const passageiro = (uid, viagemId) => ({
  "x-teste-uid": uid.toString(),
  "x-teste-perfil": "passageiro",
  ...(viagemId ? { "x-teste-viagem": viagemId.toString() } : {}),
});
export const administrador = (uid) => ({ "x-teste-uid": uid.toString(), "x-teste-perfil": "administrador" });
