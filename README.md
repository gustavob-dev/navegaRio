# NavegaRio

Rastreamento colaborativo de embarcações e alertas de perigo nos rios do Amazonas
(Sistemas de Banco de Dados II · UFAM). MongoDB em replica set, API Node.js/Express e frontend React + Leaflet.

## Como rodar localmente

Pré-requisitos: **Docker Desktop** aberto e **Node.js 22.9 ou mais novo** (`node -v`).

**1. Arquivo hosts (uma vez só).** O replica set se anuncia como `mongo1`, `mongo2` e `mongo3`.
Abra o Bloco de Notas como administrador, abra `C:\Windows\System32\drivers\etc\hosts` e adicione no fim:

```
127.0.0.1 mongo1 mongo2 mongo3
```

**2. Banco (replica set + coleções + índices).** Na raiz do projeto:

```powershell
docker compose up -d
docker compose logs mongo-init
```

O log do `mongo-init` deve terminar com `AMBIENTE OK`.

**3. Configuração da API.** Copie `api/.env.example` para `api/.env` e preencha o `JWT_SECRET`
(32 caracteres ou mais). Para gerar um:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

A API e todos os scripts usam as mesmas variáveis de conexão: `MONGO_URI` e `DB_NAME`.
O valor do exemplo já aponta para o replica set do Docker.

**4. Dependências, dados de exemplo e API.** Na pasta `api/`:

```powershell
npm install
npm run db:seed
npm run dev
```

`npm run dev` reinicia a API a cada alteração no código (`npm start` roda sem reiniciar).
Confira em <http://localhost:3000/api/health>: `{"status":"ok","banco":"conectado"}`.

**5. Frontend.** Em outro terminal, na pasta `frontend/`:

```powershell
npm install
npm run dev
```

Abra <http://localhost:5173>. O mapa é a tela inicial e funciona sem login: a lista ao lado (no celular,
o painel de baixo) mostra as embarcações em trânsito. Clique em uma delas, no mapa ou na lista, para ver
trajeto, destino, chegada prevista e perigos próximos. Para reportar ou confirmar perigos, use
**Embarcar nesta viagem** com uma conta do seed.

### Contas criadas pelo seed

| Perfil | E-mail | Senha |
|---|---|---|
| Passageiro | `passageiro@navegario.com.br` | `Passageiro@123` |
| Passageiro 2 | `passageiro2@navegario.com.br` | `Passageiro@123` |
| Simulador | `simulador@navegario.com.br` | `Simulador@123` |
| Administrador | `admin@navegario.am.gov.br` | `Admin@123` |

O seed também cria a viagem `MAO-PIN` (Manaus → Parintins, em trânsito) e um alerta de banco de areia,
reportado pelo primeiro passageiro.

### Viagens ilustrativas

Para o mapa não ficar com um barco só, o seed cria três viagens **fictícias**, marcadas com
`demonstracao: true` no banco e com o aviso "Viagem ilustrativa" na interface:

| Código | Embarcação | Percurso | Situação |
|---|---|---|---|
| `DEMO-MAO-ITA` | Expresso Encontro das Águas | Manaus → Itacoatiara | Em trânsito, sinal recente (1 min) |
| `DEMO-PIN-BRR` | Recreio Médio Amazonas | Parintins → Barreirinha | Em trânsito, sem sinal há ~40 min |
| `DEMO-MPU-ANA` | Barco Regional Solimões | Manacapuru → Anamã | Programada, sem nenhuma posição |

- Os percursos seguem a linha central dos rios no OpenStreetMap, em `[longitude, latitude]`.
- Os horários são relativos ao momento em que o seed roda, dentro da janela de 6 horas do trajeto.
  Rodar `npm run db:seed` de novo renova as posições sem duplicar nada: usuários, alertas e outras
  viagens são preservados.
- **Limitação:** a lista do mapa usa `GET /api/viagens?status=em_transito`, então a viagem programada
  (`DEMO-MPU-ANA`) não aparece na interface, e não dá para escolhê-la no embarque pela tela. Ela existe
  para testar a API (detalhe com `ultimaPosicao: null` e `previsao: null`).
- O simulador continua usando a `MAO-PIN`. As viagens ilustrativas ficam paradas até o próximo seed.

### Como gerar um token

Rotas protegidas recebem `Authorization: Bearer <token>`. Com a API rodando, na pasta `api/`:

```powershell
npm run token
npm run token -- --perfil=passageiro2
npm run token -- --perfil=simulador
npm run token -- --perfil=admin
```

O comando imprime só o token, pronto para colar nas variáveis do `docs/requisicoes-teste.http`.
Para guardá-lo numa variável do PowerShell: `$token = npm run -s token -- --perfil=passageiro2`.

- **Passageiro e simulador** recebem o token pelo fluxo real, `POST /api/embarque`, na viagem `MAO-PIN`.
  Para outra viagem, use `--viagem=<_id ou código>`. Para outra conta, use `--email=... --senha=...`.
- **Administrador** não embarca, e a API não tem login de administrador. Por isso o script confere a
  senha no banco e assina o token com o `JWT_SECRET` do `api/.env`. Use só em desenvolvimento.
- Também dá para chamar `POST /api/embarque` direto: veja o exemplo "G3 — Embarque" no `.http`.

### Como rodar o simulador de GPS

Com a API rodando, na pasta `api/`:

```powershell
npm run simulador
```

O simulador faz o embarque com a conta `simulador@navegario.com.br`, parte da última posição da viagem
`MAO-PIN` e segue rumo a Parintins. Ele manda uma posição a cada 2 s, 30 vezes, a 60 km/h simulados.

Para ficar sempre abaixo do limite da RN02 (80 km/h), o relógio simulado começa na última posição
registrada, no máximo 20 minutos atrás, e anda mais rápido que o real até alcançar a hora atual.
Nesses primeiros envios, cada ponto avança cerca de 1 km, e dá para ver o barco andar no mapa.
Depois, o barco segue na velocidade real. Como os pontos ficam com horário recente, o aviso de
"sem sinal" (mais de 15 minutos sem posição) some do painel.

| Opção | Padrão | O que faz |
|---|---|---|
| `--passos=N` | 30 | Quantidade de posições enviadas |
| `--intervalo=ms` | 2000 | Tempo entre os envios |
| `--velocidade=km/h` | 60 | Velocidade simulada (máximo 78) |
| `--invalido` | — | Ao final, envia um salto de ~55 km, que a API recusa com `422 RN02_VELOCIDADE_INCOMPATIVEL` |
| `--token=<JWT>` | — | Usa um token já gerado em vez de embarcar sozinho |
| `--url=` | `API_URL` | Endereço da API |

Exemplo: `npm run simulador -- --passos=60 --intervalo=1000 --invalido`.

### Roteiro de teste da demo

1. Sem login, confira que o mapa mostra três embarcações. Clique em **Expresso Encontro das Águas**
   (sinal recente) e depois em **Recreio Médio Amazonas** (aviso de sinal antigo, marcador tracejado).
2. Volte com **Todas as viagens**, escolha **N/M Rio Sereno** e clique em **Embarcar nesta viagem**.
   Entre como `passageiro@...`. O painel passa a mostrar "Você está embarcado nesta viagem".
3. Rode `npm run simulador`. O barco anda, o trajeto cresce e o aviso de sinal antigo some. Se você
   arrastar o mapa, ele para de seguir o barco; use **Centralizar no barco** para voltar.
4. Clique em **Reportar perigo**, marque o ponto no mapa, escolha o tipo, descreva e envie. Tentar
   confirmar o próprio perigo mostra "Você reportou este perigo".
5. Clique em **Sair**, embarque de novo como `passageiro2@...` e clique em **Confirmar perigo**. O
   contador sobe e a validade é renovada por mais 48 horas. Uma segunda confirmação é recusada.

## Contrato da API

A API do NavegaRio roda localmente em `http://localhost:3000`. Os endpoints usam o prefixo `/api`. Requisições com corpo JSON devem enviar `Content-Type: application/json`. Rotas protegidas recebem o token no cabeçalho `Authorization: Bearer <token>`.

### Endpoints e responsáveis

| Método e endpoint | Finalidade | Acesso previsto | Responsável | Situação |
|---|---|---|---|---|
| `GET /api/health` | Verificar se a API alcança o MongoDB | Público | Gustavo | Disponível |
| `POST /api/embarque` | Vincular o usuário à viagem e emitir o token | Passageiro ou simulador | Gustavo | Disponível |
| `POST /api/posicoes` | Q1 · Registrar uma posição GPS | Passageiro ou simulador embarcado | Julio | Disponível · exige token |
| `GET /api/viagens/:id` | Q2 · Consultar última posição e previsão de chegada | Consulta pública | Gustavo | Disponível |
| `GET /api/viagens?status=em_transito` | Q2 · Listar viagens em trânsito para o mapa | Consulta pública | Gustavo | Disponível |
| `GET /api/viagens/:id/alertas?raio=5000` | Q3 · Consultar perigos ativos próximos à embarcação | Consulta pública | Julio | Disponível |
| `POST /api/alertas` | Q4a · Reportar um perigo | Passageiro embarcado | Julio | Disponível · exige token |
| `POST /api/alertas/:id/confirmacoes` | Q4b · Confirmar o alerta de outro usuário | Passageiro | Julio | Disponível · exige token |
| `DELETE /api/alertas/:id` | Q4c · Remover um alerta indevido | Administrador | Julio | Disponível · exige token |
| `GET /api/viagens/:id/trajeto` | Q5 · Pontos das últimas 6 horas, do mais antigo ao mais recente | Consulta pública do mapa | Gustavo | Disponível |
| `/api/admin/embarcacoes` e `/api/admin/viagens` | CRUD de embarcações e viagens | Administrador | Adriano | Disponível · exige token |

### Entregas de cadastro, seed, simulador e testes (A1–A5)

- **A1 — Seed inicial:** `api/scripts/seed.js` (`npm run db:seed`), populando usuários, embarcação, viagem e alerta inicial de forma idempotente.
- **A2 — CRUD administrativo:** `api/src/modulos/cadastro/cadastro.rotas.js`, com criação, listagem, consulta, atualização e remoção de embarcações e viagens, coberto por `api/test/cadastro.test.js`.
- **A3 — Simulador de GPS:** `api/scripts/simulador.js` (`npm run simulador`), que embarca sozinho e envia coordenadas via `POST /api/posicoes` respeitando a RN02.
- **A4 — Coleção de requisições:** `docs/requisicoes-teste.http`, com exemplos prontos para testar os endpoints da API.
- **A5 — Documentação:** contrato e entregas atualizados neste `README.md`.

### Convenções para o frontend e o simulador

- **IDs:** nos caminhos com `:id`, envie o identificador MongoDB como texto hexadecimal de 24 caracteres.
- **Coordenadas:** envie longitude primeiro e latitude depois. Exemplo de corpo para `POST /api/posicoes`: `{"coords":[-59.3420,-3.2050]}`. O campo `ts` é opcional. Quando omitido, a API usa o horário atual.
- **Raio dos alertas:** o parâmetro `raio` é expresso em metros. O padrão é `5000` e o máximo aplicado é `10000`.
- **Lista do mapa:** cada item de `GET /api/viagens?status=em_transito` traz também `percurso`
  (`{"origem":"Manaus","destino":"Parintins"}`) e `demonstracao` (`true` nas viagens ilustrativas), para a
  lista mostrar origem → destino sem buscar o detalhe de cada barco.
- **Token:** a ingestão obtém a viagem pelo token do embarque. O cliente envia as coordenadas no corpo e o token no cabeçalho.
- **Erros:** o frontend pode usar `erro.codigo` para decidir o comportamento e `erro.mensagem` para exibir a explicação. Por exemplo, uma chamada protegida sem token retorna HTTP `401` com `{"erro":{"codigo":"NAO_AUTENTICADO","mensagem":"token ausente ou inválido"}}`.

### Fluxo de trabalho da equipe

1. Cada integrante desenvolve em uma branch própria e abre um Pull Request para `main`.
2. Na descrição do PR, informe a tarefa, os endpoints afetados e como testar. Para uma nova rota, inclua um exemplo de requisição e o resultado esperado.
3. Para mudanças na API, execute `npm test` na pasta `api/`. Para mudanças no frontend, execute `npm run lint` e `npm run build` na pasta `frontend/`.
