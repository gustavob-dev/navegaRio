import { MongoClient } from 'mongodb';
import { config } from './config.js';

// Garantias de leitura/escrita por operação (Tabela 19 do documento).
export const PERFIS_ACESSO = {
  q1: { readPreference: 'primary', writeConcern: { w: 1 } },                      // ingestão
  q2: { readPreference: 'primaryPreferred' },                                      // última posição + ETA
  q3: { readPreference: 'primary', readConcern: { level: 'majority' } },           // perigos no raio
  q4: { readPreference: 'primary', writeConcern: { w: 'majority' } },              // alertas
  q5: { readPreference: 'secondaryPreferred' },                                    // trajetória
};

// Devolve a coleção já configurada com as garantias da consulta.
export function col(db, nome, perfil) {
  const opcoes = perfil ? PERFIS_ACESSO[perfil] : undefined;
  if (perfil && !opcoes) throw new Error(`perfil de acesso desconhecido: ${perfil}`);
  return db.collection(nome, opcoes);
}

let client;

export async function conectar() {
  client = new MongoClient(config.mongoUri, { retryWrites: true });
  await client.connect();
  return client.db(config.dbName);
}

export async function desconectar() {
  await client?.close();
}