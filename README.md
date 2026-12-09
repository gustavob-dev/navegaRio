## Contrato da API

A API do NavegaRio roda localmente em `http://localhost:3000`. Os endpoints usam o prefixo `/api`. Requisições com corpo JSON devem enviar `Content-Type: application/json`. Rotas protegidas recebem o token no cabeçalho `Authorization: Bearer <token>`.

### Endpoints e responsáveis

| Método e endpoint | Finalidade | Acesso previsto | Responsável | Situação |
|---|---|---|---|---|
| `GET /api/health` | Verificar se a API alcança o MongoDB | Público | Gustavo | Disponível |
| `POST /api/embarque` | Vincular o usuário à viagem e emitir o token | Passageiro ou simulador | Gustavo | Planejado · G3 |
| `POST /api/posicoes` | Q1 · Registrar uma posição GPS | Passageiro ou simulador embarcado | Julio | Disponível · exige token |
| `GET /api/viagens/:id` | Q2 · Consultar última posição e previsão de chegada | Consulta pública | Gustavo | Disponivel |
| `GET /api/viagens?status=em_transito` | Q2 · Listar viagens em trânsito para o mapa | Consulta pública | Gustavo | Disponivel |
| `GET /api/viagens/:id/alertas?raio=5000` | Q3 · Consultar perigos ativos próximos à embarcação | Consulta pública | Julio | Disponível |
| `POST /api/alertas` | Q4a · Reportar um perigo | Passageiro embarcado | Julio | Disponível · exige token |
| `POST /api/alertas/:id/confirmacoes` | Q4b · Confirmar o alerta de outro usuário | Passageiro | Julio | Disponível · exige token |
| `DELETE /api/alertas/:id` | Q4c · Remover um alerta indevido | Administrador | Julio | Disponível · exige token |
| `GET /api/viagens/:id/trajeto` | Q5 · Pontos das últimas 6 horas, do mais antigo ao mais recente | Consulta pública do mapa | Gustavo | Disponível |
| `/api/admin/embarcacoes` e `/api/admin/viagens` | CRUD de embarcações e viagens | Administrador | Adriano | Disponível · exige token |

### Entregas de cadastro, seed, simulador e testes (A1–A5)

- **A1 — Seed inicial:** `api/scripts/seed.js` (`npm run db:seed`), populando usuários, embarcação, viagem e alerta inicial de forma idempotente.
- **A2 — CRUD administrativo:** `api/src/modulos/cadastro/cadastro.rotas.js`, com criação, listagem, consulta, atualização e remoção de embarcações e viagens, coberto por `api/test/cadastro.test.js`.
- **A3 — Simulador de GPS:** `api/scripts/simulador.js`, enviando coordenadas em sequência via `POST /api/posicoes` com token de embarque.
- **A4 — Coleção de requisições:** `docs/requisicoes-teste.http`, com exemplos prontos para testar os endpoints da API.
- **A5 — Documentação:** contrato e entregas atualizados neste `README.md`.

### Convenções para o frontend e o simulador

- **IDs:** nos caminhos com `:id`, envie o identificador MongoDB como texto hexadecimal de 24 caracteres.
- **Coordenadas:** envie longitude primeiro e latitude depois. Exemplo de corpo para `POST /api/posicoes`: `{"coords":[-59.3420,-3.2050]}`. O campo `ts` é opcional. Quando omitido, a API usa o horário atual.
- **Raio dos alertas:** o parâmetro `raio` é expresso em metros. O padrão é `5000` e o máximo aplicado é `10000`.
- **Token:** a ingestão obtém a viagem pelo token do embarque. O cliente envia as coordenadas no corpo e o token no cabeçalho.
- **Erros:** o frontend pode usar `erro.codigo` para decidir o comportamento e `erro.mensagem` para exibir a explicação. Por exemplo, uma chamada protegida sem token retorna HTTP `401` com `{"erro":{"codigo":"NAO_AUTENTICADO","mensagem":"token ausente ou inválido"}}`.

### Fluxo de trabalho da equipe

1. Cada integrante desenvolve em uma branch própria e abre um Pull Request para `main`.
2. Na descrição do PR, informe a tarefa, os endpoints afetados e como testar. Para uma nova rota, inclua um exemplo de requisição e o resultado esperado.
3. Para mudanças na API, execute `npm test