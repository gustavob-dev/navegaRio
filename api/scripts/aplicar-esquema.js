// Aplica e confere coleções e índices (J2/J3) a partir da máquina host, sem mongosh.
// Uso: MONGODB_URI="mongodb://mongo1:27017,mongo2:27018,mongo3:27019/navegario?replicaSet=rs0" npm run db:esquema

import { MongoClient } from "mongodb";
import { aplicarEsquema, esquema, verificarEsquema } from "../src/banco/esquema.js";

const uri = process.env.MONGODB_URI || "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/?replicaSet=rs0";
const client = await MongoClient.connect(uri);
try {
  const db = client.db(process.env.MONGO_DB || esquema.banco);
  await aplicarEsquema(db);
  const problemas = await verificarEsquema(db);
  if (problemas.length) {
    console.error("Problemas no esquema:\n- " + problemas.join("\n- "));
    process.exitCode = 1;
  } else {
    console.log(`Esquema OK em ${db.databaseName}: ${esquema.colecoes.length} coleções, índices I1–I8 conferidos.`);
  }
} finally {
  await client.close();
}
