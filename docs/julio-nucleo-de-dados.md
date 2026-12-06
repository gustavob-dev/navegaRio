# Núcleo de dados e consultas críticas (Julio: J1–J7)

Este documento cobre o que foi entregue nas tarefas J1 a J7 e como o resto do time usa.

| Tarefa | Entrega | Arquivos |
| --- | --- | --- |
| J1 | Replica set MongoDB 7 (1 primário + 2 secundários) com `rs.initiate` automático | `docker-compose.yml`, `db/mongo/01-iniciar-replica-set.js` |
| J2 | Coleções, com `posicoes` time-series (`ts`, `viagemId`, `seconds`, 90 dias) | `db/esquema.json`, `db/mongo/02-criar-esquema.js` |
| J3 | Índices I1–I8 da Tabela 21 | `db/esquema.json`, `db/mongo/02-criar-esquema.js`, `db/mongo/03-verificar-ambiente.js` |
| J4 | Q1 — `POST /api/posicoes` (Haversine, 80 km/h, fora de ordem, `w:1`) | `api/src/modulos/ingestao/` |
| J5 | Q3 — `GET /api/viagens/:id/alertas?raio=` (`$near`, teto 10 km, `majority`) | `api/src/modulos/alertas/` |
| J6 | Q4 — reportar, confirmar e remover alertas (`w:majority`, confirmação atômica) | `api/src/modulos/alertas/` |
| J7 | Verificação dos RNF: carga, p95 da Q3, `explain` de Q3/Q5, `rs.stepDown()` | `api/scripts/verificar-rnf.js`, `db/mongo/verificacao/`, `docs/verificacao/` |

`db/esquema.json` é a fonte única de coleções e índices: o script mongosh do Compose e os
testes da API leem o mesmo arquivo.

## Subir o banco (J1–J3)

```powershell
docker compose up -d
```

```powershell
docker compose logs mongo-init
```

O serviço `mongo-init` roda uma vez: inicia o replica set, cria coleções e índices e confere
tudo. A última linha do log deve ser `AMBIENTE OK`. Para conferir de novo a qualquer momento:

```powershell
docker compose exec mongo1 mongosh "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/?replicaSet=rs0" --quiet --file /scripts/mongo/03-verificar-ambiente.js
```

Para zerar o banco: `docker compose down -v`.

### Acesso pela máquina host

O replica set anuncia os membros como `mongo1:27017`, `mongo2:27018` e `mongo3:27019`. Dentro
da rede do Compose (API, simulador) isso já funciona. Na máquina host (testes manuais, Compass,
scripts de verificação), adicione uma linha ao arquivo hosts
(`C:\Windows\System32\drivers\etc\hosts`, editado como administrador):

```
127.0.0.1 mongo1 mongo2 mongo3
```

URI: `mongodb://mongo1:27017,mongo2:27018,mongo3:27019/navegario?replicaSet=rs0`

Sem mexer no hosts, dá para falar só com o mongo1 usando
`mongodb://localhost:27017/navegario?directConnection=true` (sem failover e sem leitura nos
secundários; serve para olhar dados, não para a verificação do J7).

## Como a API monta os módulos (para o G1)

Os módulos não abrem conexão nem validam token: recebem o `db` e o middleware de autenticação.

```js
import express from "express";
import { criarRotasIngestao } from "./modulos/ingestao/index.js";
import { criarRotasAlertas } from "./modulos/alertas/index.js";
import { tratarErros } from "./compartilhado/erros.js";

app.use(express.json());
app.use("/api", criarRotasIngestao({ db, autenticar }));
app.use("/api", criarRotasAlertas({ db, autenticar }));
// ... rotas de Viagens, Embarque e Cadastro
app.use(tratarErros); // por último
```

**Contrato com o embarque (G3):** o `autenticar` deve preencher
`req.auth = { uid, perfil, viagemId }` a partir do token emitido no embarque, com `uid` e
`viagemId` como texto de ObjectId e `perfil` em `passageiro | administrador | simulador`. Sem
token, basta não preencher `req.auth` (a rota responde 401). As rotas checam o perfil pela
Tabela 4 com `exigirPerfil` (`api/src/compartilhado/autorizacao.js`).

`db` deve vir de um `MongoClient` conectado ao replica set. O `writeConcern` e o `readConcern`
de cada operação já estão definidos dentro dos serviços (Doc. 4.1.2), então a conexão pode
usar os padrões do driver.

## Endpoints

Todos os erros têm o formato `{ "erro": { "codigo", "mensagem", "detalhes"? } }`.

### `POST /api/posicoes` — Q1 (passageiro, simulador)

```json
{ "coords": [-59.3420, -3.2050], "ts": "2026-11-04T14:30:10Z" }
```

`ts` é opcional (usa a hora do servidor). `viagemId` e o usuário vêm do token.

| Status | Código | Quando |
| --- | --- | --- |
| 201 | | `{ viagemId, ts, localizacao, velocidadeKmh, posicaoAtualAtualizada }` |
| 400 | `COORDENADAS_INVALIDAS`, `TS_INVALIDO` | entrada inválida |
| 409 | `SEM_EMBARQUE` | token sem `viagemId` |
| 409 | `VIAGEM_NAO_EM_TRANSITO` | viagem não está `em_transito` |
| 409 | `PONTO_FORA_DE_ORDEM` | `ts` igual ou anterior à última posição aceita |
| 422 | `RN02_VELOCIDADE_INCOMPATIVEL` | velocidade > 80 km/h (detalhes trazem a velocidade) |
| 422 | `TS_NO_FUTURO` | `ts` mais de 2 min à frente do servidor |

`velocidadeKmh` é `null` no primeiro ponto da viagem.

### `GET /api/viagens/:id/alertas?raio=<metros>` — Q3 (público)

`raio` em **metros**; padrão 5000; acima de 10000 vira 10000 (RN03). Resposta:

```json
{
  "viagemId": "...", "centro": { "type": "Point", "coordinates": [-59.342, -3.205] },
  "raioPedidoM": 20000, "raioAplicadoM": 10000,
  "alertas": [ { "_id": "...", "tipo": "banco_de_areia", "descricao": "...", "localizacao": {...},
                 "expiraEm": "...", "totalConfirmacoes": 1, "distanciaM": 2604 } ]
}
```

Ordenados do mais próximo ao mais distante, no máximo 50, sem `reportadoPor` nem
`confirmacoes` (privacidade). Viagem sem posição: `centro: null` e lista vazia.
Erros: 400 `ID_INVALIDO`/`RAIO_INVALIDO`, 404 `VIAGEM_NAO_ENCONTRADA`.

### `POST /api/alertas` — Q4a (passageiro embarcado)

```json
{ "tipo": "area_rasa", "descricao": "Trecho raso perto da ilha", "coords": [-59.3195, -3.2120],
  "atributos": { "profundidadeEstimadaM": 1.2 } }
```

`tipo`: `banco_de_areia | tronco | area_rasa`. `atributos` é opcional (RNF06): até 10 campos
de texto, número ou booleano, gravados no próprio documento. 201 devolve o alerta com
`expiraEm = agora + 48 h`. Erros: 400 `TIPO_INVALIDO`/`DESCRICAO_INVALIDA`/`ATRIBUTOS_INVALIDOS`,
409 `SEM_EMBARQUE`.

### `POST /api/alertas/:id/confirmacoes` — Q4b (passageiro)

Sem corpo. 200: `{ _id, expiraEm, totalConfirmacoes }` com `expiraEm` renovado para agora + 48 h.
Nada é alterado quando a confirmação é recusada:

| Status | Código | Quando |
| --- | --- | --- |
| 404 | `ALERTA_NAO_ENCONTRADO` | não existe ou já venceu (não "ressuscita") |
| 409 | `AUTOCONFIRMACAO` | o autor tentou confirmar o próprio alerta |
| 409 | `CONFIRMACAO_DUPLICADA` | o usuário já confirmou |

### `DELETE /api/alertas/:id` — Q4c (administrador)

204 ou 404 `ALERTA_NAO_ENCONTRADO`.

## Testes

Os testes sobem um replica set MongoDB 7.0 real de 3 nós em memória
(`mongodb-memory-server`), aplicam `db/esquema.json` e exercitam as rotas por HTTP. Na
primeira execução o pacote baixa o binário do MongoDB.

```powershell
cd api; npm install; npm test
```

Cobrem os critérios de "pronto" de J2–J6: `posicoes` time-series e índices I1–I8; ponto válido
grava nas duas coleções e ponto absurdo retorna 422; raio de 20 km vira 10 km e alerta vencido
não aparece; Q3 usa `GEO_NEAR_2DSPHERE` no I4; confirmação recusada retorna 404/409 sem alterar
o documento.

## Verificação dos RNF (J7)

Roteiro e critérios em [docs/verificacao/README.md](verificacao/README.md).

## Decisões tomadas na implementação

- **Ponto com `ts` no futuro (> 2 min) é rejeitado com 422.** Sem isso, um celular com relógio
  adiantado gravaria uma `ultimaPosicao` "do futuro" e todos os pontos seguintes da viagem
  seriam recusados como fora de ordem.
- **Confirmação via `findOneAndUpdate`.** É a mesma escrita atômica num único documento da
  seção 4.2.5, com os mesmos filtros; só devolve o `expiraEm` e o total para a interface.
  Quando nada casa, uma leitura extra (fora do caminho de sucesso) diz se é 404 ou 409.
- **Limite de 50 confirmações embutidas.** Como no documento, `$slice: -50` descarta as mais
  antigas; um usuário cuja confirmação saiu do array poderia confirmar de novo. Aceito na PoC,
  porque só acontece em alertas com mais de 50 confirmações.
