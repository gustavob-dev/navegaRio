// Aplica e confere coleções e índices (J2/J3) a partir da máquina host, sem mongosh.
// Uso (na pasta api/): npm run db:esquema   (conexão: MONGO_URI e DB_NAME do api/.env)

import { MongoClient } from "mongodb";
import { config } from "../src/config.js";
import { aplicarEsquema, esquema, verificarEsquema } from "../src/banco/esquema.js";

const client = await MongoClient.connect(config.mongoUri);
try {
  const db = client.db(config.dbName);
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
