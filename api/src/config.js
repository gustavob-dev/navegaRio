// Configuração central: tudo que muda de ambiente para ambiente vem do .env.
// A API e os scripts (seed, simulador, esquema, RNF) leem daqui, com os mesmos nomes:
// MONGO_URI e DB_NAME. Os scripts do npm carregam o api/.env com --env-file-if-exists.
const URI_REPLICA_SET = 'mongodb://mongo1:27017,mongo2:27018,mongo3:27019/?replicaSet=rs0';

const num = (v, padrao) => (v === undefined || v === '' ? padrao : Number(v));

export const config = {
  port: num(process.env.PORT, 3000),
  mongoUri: process.env.MONGO_URI || URI_REPLICA_SET,
  dbName: process.env.DB_NAME || 'navegario',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpires: process.env.JWT_EXPIRES ?? '12h',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',

  // Regras do documento
  semSinalMinutos: 15,      // seção 4.2.3: posição com mais de 15 min => "sem sinal"
  trajetoHorasPadrao: 6,    // Q5: últimas 6 horas
  trajetoHorasMax: 24,
};