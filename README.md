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
| `/api/admin/embarcacoes` e `/api/admin/viagens` | CRUD de embarcações e viagens | Administrador | Adriano | Proteção registrada · CRUD planejado |

### Convenções para o frontend e o simulador

- **IDs:** nos caminhos com `:id`, envie o identificador MongoDB como texto hexadecimal de 24 caracteres.
- **Coordenadas:** envie longitude primeiro e latitude depois. Exemplo de corpo para `POST /api/posicoes`: `{"coords":[-59.3420,-3.2050]}`. O campo `ts` é opcional. Quando omitido, a API usa o horário atual.
- **Raio dos alertas:** o parâmetro `raio` é expresso em metros. O padrão é `5000` e o máximo aplicado é `10000`.
- **Token:** a ingestão obtém a viagem pelo token do embarque. O cliente envia as coordenadas no corpo e o token no cabeçalho.
- **Erros:** o frontend pode usar `erro.codigo` para decidir o comportamento e `erro.mensagem` para exibir a explicação. Por exemplo, uma chamada protegida sem token retorna HTTP `401` com `{"erro":{"codigo":"NAO_AUTENTICADO","mensagem":"token ausente ou inválido"}}`.

### Fluxo de trabalho da equipe

1. Cada integrante desenvolve em uma branch própria e abre um Pull Request para `main`.
2. Na descrição do PR, informe a tarefa, os endpoints afetados e como testar. Para uma nova rota, inclua um exemplo de requisição e o resultado esperado.
3. Para mudanças na API, execute `npm test` dentro de `api/` e registre o resultado no PR.
4. Outro integrante revisa o PR antes do merge. Gustavo acompanha a integração e revisa as entregas de frontend e cadastro com Eduardo e Adriano.
5. Quando mudar um caminho, campo ou regra de acesso, atualize este contrato no mesmo PR.