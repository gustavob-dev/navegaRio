# J7 — Verificação dos RNF (Doc. 4.4.3)

Roteiro para gerar as evidências da Tabela 23. Os arquivos gerados ficam em `evidencias/`
e devem ser commitados para a demo.

Pré-requisitos: ambiente no ar (`docker compose up -d`) e a máquina host resolvendo
`mongo1`, `mongo2` e `mongo3` (ver [julio-nucleo-de-dados.md](../julio-nucleo-de-dados.md#acesso-pela-máquina-host)).

A conexão vem do `api/.env` (`MONGO_URI` e `DB_NAME`, os mesmos da API); sem `.env`, os
scripts usam o replica set do docker-compose.

## 1. Ambiente (J1–J3)

```powershell
docker compose exec mongo1 mongosh "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/?replicaSet=rs0" --quiet --file /scripts/mongo/03-verificar-ambiente.js > docs/verificacao/evidencias/ambiente.txt
```

Critério: termina com `AMBIENTE OK` (3 nós saudáveis, `posicoes` time-series, I1–I8).

## 2. RNF01 + RNF04 — carga de ingestão e latência da Q3

Na pasta `api/`:

```powershell
npm run verificar:rnf -- --dispositivos=1000 --duracao=60 --concorrencia=64
```

O script cria viagens `CARGA-RNF-*` e alertas marcados com `cargaRnf: true`, envia pontos pela
mesma função da Q1 (RN02 + `w:1`) e, ao mesmo tempo, executa a Q3 com 5 km e 10 km.
Gera `evidencias/rnf-<data>.json` com:

| Campo | Requisito | Critério de aceite |
| --- | --- | --- |
| `RNF01_ingestao.pontosPorSegundo` | RNF01 | ≥ 1.000/s sem erros (o pico real vem de 10.000 dispositivos) |
| `RNF04_q3.geral.p95` | RNF04 | ≤ 200 ms |
| `RNF04_q3.explain.usaGeoNear2dsphere` | RNF04 | `true`, índice `I4_alertas_geo` |

Para um teste mais fiel ao pico (10.000 dispositivos, 1 ponto/10 s), use
`--dispositivos=10000 --taxa=1000 --duracao=900`.

## 3. RNF02 / RNF04 — explain da Q3 e da Q5

Com os dados da carga ainda no banco:

```powershell
docker compose exec mongo1 mongosh "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/navegario?replicaSet=rs0" --quiet --file /scripts/mongo/verificacao/explain-q3-q5.js > docs/verificacao/evidencias/explain-q3-q5.txt
```

Critérios: Q3 com `GEO_NEAR_2DSPHERE` no índice I4; Q5 com `IXSCAN` (índice I3 sobre os
*buckets*) e documentos examinados proporcionais aos pontos da janela, não à coleção.

## 4. RNF03 — failover durante a carga

Terminal 1 (pasta `api/`): `npm run verificar:rnf -- --duracao=120`

Terminal 2, depois de uns 20 s:

```powershell
docker compose exec mongo1 mongosh "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/navegario?replicaSet=rs0" --quiet --file /scripts/mongo/verificacao/failover.js > docs/verificacao/evidencias/failover.txt
```

Critérios: novo primário eleito; `alertas perdidos após o failover: 0`; a Q2 continua
respondendo. No relatório da carga, erros durante a eleição devem ser poucos e transitórios
(o driver repete escritas com *retryable writes*).

## 5. Limpeza

```powershell
npm run verificar:rnf -- --limpar
```

## Resultados medidos

Preencher depois de rodar (Doc. 4.4.3 pede que os resultados fiquem registrados):

| Requisito | Medido | Atende? | Evidência |
| --- | --- | --- | --- |
| RNF01 | | | `evidencias/rnf-*.json` |
| RNF04 | | | `evidencias/rnf-*.json`, `explain-q3-q5.txt` |
| RNF02 | | | `explain-q3-q5.txt` |
| RNF03 | | | `failover.txt` |
