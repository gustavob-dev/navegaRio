// Configuração central: tudo que muda de ambiente para ambiente vem do .env.
const num = (v, padrao) => (v === undefined || v === '' ? padrao : Number(v));

export const config = {
  port: num(process.env.PORT, 3000),
  mongoUri: process.env.MONGO_URI ?? 'mongodb://localhost:27017',
  dbName: process.env.DB_NAME ?? 'navegario',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-troque',
  jwtExpires: process.env.JWT_EXPIRES ?? '12h',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',

  // Regras do documento
  semSinalMinutos: 15,      // seção 4.2.3: posição com mais de 15 min => "sem sinal"
  trajetoHorasPadrao: 6,    // Q5: últimas 6 horas
  trajetoHorasMax: 24,
};