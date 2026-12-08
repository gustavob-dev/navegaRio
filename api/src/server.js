import { once } from 'node:events';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { conectar, desconectar } from './db.js';
import { criarAutenticacao } from './compartilhado/autenticacao.js';
import { tratarErros } from './compartilhado/erros.js';
import { criarRotasAlertas } from './modulos/alertas/alertas.rotas.js';
import { criarRotasIngestao } from './modulos/ingestao/ingestao.rotas.js';
import { criarRotasViagens } from './modulos/viagens/viagens.rotas.js';
import { rotasCadastro } from './modulos/cadastro/cadastro.rotas.js';
import { exigirPerfil } from './compartilhado/autorizacao.js';
import { criarRotasEmbarque } from './modulos/viagens/embarque.rotas.js';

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
  
  const autenticar = criarAutenticacao(config.jwtSecret);

  app.use('/api', criarRotasIngestao({ db, autenticar }));
  app.use('/api', criarRotasAlertas({ db, autenticar }));

  app.use('/api/viagens', criarRotasViagens({ db, config }));
  app.use('/api/admin', autenticar, exigirPerfil('administrador'), rotasCadastro);
  app.use('/api', criarRotasEmbarque({ db, config }));
  app.use(tratarErros);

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