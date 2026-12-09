// A1 — Seed inicial para a demo (Doc. 4.3):
//   - Usuários (administrador, dois passageiros, simulador) com senhaHash
//   - Embarcação N/M Rio Sereno (índice único: inscricao)
//   - Viagem MAO-PIN (Manaus -> Parintins, em_transito)
//   - Alerta inicial de banco de areia na rota (expiraEm +48 h)
//   - Viagens ILUSTRATIVAS (DEMO-*) para a demonstração do mapa: ver seed-demonstracao.js

import { scryptSync, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { MongoClient, ObjectId } from "mongodb";
import { config } from "../src/config.js";
import { aplicarEsquema } from "../src/banco/esquema.js";
import { semearViagensDemonstracao } from "./seed-demonstracao.js";

function gerarSenhaHash(senhaPlana) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(senhaPlana, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

const MANAUS = [-60.0253, -3.1385];
const PARINTINS = [-56.736, -2.6283];
const POSICAO_ATUAL = [-58.4442, -3.1431];
const ALERTA_BANCO_AREIA = [-58.425, -3.141];

export async function executarSeed(db) {
  await aplicarEsquema(db);

  const agora = new Date();
  const ha10Min = new Date(agora.getTime() - 10 * 60 * 1000);
  const expira48h = new Date(agora.getTime() + 48 * 3600 * 1000);

  const usuariosSeed = [
    {
      nome: "Administrador NavegaRio",
      email: "admin@navegario.am.gov.br",
      perfil: "administrador",
      senhaHash: gerarSenhaHash("Admin@123"),
      viagemAtualId: null,
      criadoEm: agora,
    },
    {
      nome: "Passageiro Exemplo",
      email: "passageiro@navegario.com.br",
      perfil: "passageiro",
      senhaHash: gerarSenhaHash("Passageiro@123"),
      viagemAtualId: null,
      criadoEm: agora,
    },
    {
      // Segundo passageiro: confirma o alerta do primeiro (Q4b não aceita autoconfirmação).
      chave: "passageiro2",
      nome: "Passageira Exemplo 2",
      email: "passageiro2@navegario.com.br",
      perfil: "passageiro",
      senhaHash: gerarSenhaHash("Passageiro@123"),
      viagemAtualId: null,
      criadoEm: agora,
    },
    {
      nome: "Conta Técnica Simulador",
      email: "simulador@navegario.com.br",
      perfil: "simulador",
      senhaHash: gerarSenhaHash("Simulador@123"),
      viagemAtualId: null,
      criadoEm: agora,
    },
  ];

  const usuariosIds = {};
  for (const { chave, ...u } of usuariosSeed) {
    const res = await db.collection("usuarios").findOneAndUpdate(
      { email: u.email },
      { $setOnInsert: { _id: new ObjectId(), ...u } },
      { upsert: true, returnDocument: "after", writeConcern: { w: "majority" } },
    );
    usuariosIds[chave ?? u.perfil] = res._id;
  }

  const embarcacaoDoc = await db.collection("embarcacoes").findOneAndUpdate(
    { inscricao: "AM-001-2026" },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        nome: "N/M Rio Sereno",
        inscricao: "AM-001-2026",
        tipo: "recreio",
        capacidadePassageiros: 180,
        velocidadeCruzeiroKmh: 22,
        ativa: true,
        criadoEm: agora,
      },
    },
    { upsert: true, returnDocument: "after", writeConcern: { w: "majority" } },
  );

  const pontoInicial = {
    localizacao: { type: "Point", coordinates: POSICAO_ATUAL },
    ts: ha10Min,
    velocidadeKmh: 21.5,
    origem: "simulador",
  };

  const viagemDoc = await db.collection("viagens").findOneAndUpdate(
    { codigo: "MAO-PIN" },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        codigo: "MAO-PIN",
        status: "em_transito",
        embarcacao: {
          _id: embarcacaoDoc._id,
          nome: embarcacaoDoc.nome,
          inscricao: embarcacaoDoc.inscricao,
          tipo: embarcacaoDoc.tipo,
          velocidadeCruzeiroKmh: embarcacaoDoc.velocidadeCruzeiroKmh,
        },
        rota: {
          origem: { nome: "Manaus", localizacao: { type: "Point", coordinates: MANAUS } },
          destino: { nome: "Parintins", localizacao: { type: "Point", coordinates: PARINTINS } },
          fatorSinuosidade: 1.15,
        },
        partidaPrevista: new Date(agora.getTime() - 6 * 3600 * 1000),
        ultimaPosicao: pontoInicial,
        ultimasVelocidades: [21.5],
        criadoEm: agora,
      },
    },
    { upsert: true, returnDocument: "after", writeConcern: { w: "majority" } },
  );

  await db.collection("usuarios").updateMany(
    { _id: { $in: [usuariosIds.passageiro, usuariosIds.passageiro2, usuariosIds.simulador] } },
    { $set: { viagemAtualId: viagemDoc._id } },
    { writeConcern: { w: "majority" } },
  );

  const jaTemPosicao = await db.collection("posicoes").findOne({ viagemId: viagemDoc._id });
  if (!jaTemPosicao) {
    await db.collection("posicoes").insertOne(
      {
        viagemId: viagemDoc._id,
        usuarioId: usuariosIds.simulador,
        origem: "simulador",
        localizacao: pontoInicial.localizacao,
        velocidadeKmh: pontoInicial.velocidadeKmh,
        ts: pontoInicial.ts,
      },
      { writeConcern: { w: 1 } },
    );
  }

  const alertaDoc = await db.collection("alertas").findOneAndUpdate(
    { tipo: "banco_de_areia", viagemId: viagemDoc._id },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        tipo: "banco_de_areia",
        descricao: "Banco de areia sinalizado próximo ao canal principal",
        profundidadeEstimadaM: 1.4,
        localizacao: { type: "Point", coordinates: ALERTA_BANCO_AREIA },
        viagemId: viagemDoc._id,
        reportadoPor: usuariosIds.passageiro,
        criadoEm: agora,
        expiraEm: expira48h,
        confirmacoes: [],
        totalConfirmacoes: 0,
      },
    },
    { upsert: true, returnDocument: "after", writeConcern: { w: "majority" } },
  );

  const demonstracao = await semearViagensDemonstracao(db, agora);

  return {
    banco: db.databaseName,
    usuarios: usuariosIds,
    embarcacaoId: embarcacaoDoc._id,
    viagemId: viagemDoc._id,
    alertaId: alertaDoc._id,
    demonstracao,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Mesma conexão da API: MONGO_URI e DB_NAME do api/.env (npm run db:seed).
  const client = await MongoClient.connect(config.mongoUri);
  try {
    const db = client.db(config.dbName);
    const resumo = await executarSeed(db);
    console.log("Seed concluído com sucesso!", resumo);
  } finally {
    await client.close();
  }
}