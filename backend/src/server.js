import { once } from 'node:events';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { conectar, desconectar } from './db.js';

async function iniciar() {
  const db = await conectar();

  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json());

  app.get('/api/health', async (_req, res) => {
    try {
      await db.command({ ping: 1 });
      res.json({ status: 'ok', banco: 'conectado' });
    } catch {
      res.status(503).json({ status: 'indisponivel', banco: 'sem resposta' });
    }
  });

  const servidor = app.listen(config.port);
  await once(servidor, 'listening');
  console.log(`NavegaRio em http://localhost:${config.port}/api/health`);

  function encerrar() {
    servidor.close(async () => {
      await desconectar();
    });
  }

  process.once('SIGINT', encerrar);
  process.once('SIGTERM', encerrar);
}

iniciar().catch(async (erro) => {
  console.error('Falha ao iniciar a API:', erro.message);
  await desconectar();
  process.exitCode = 1;
});