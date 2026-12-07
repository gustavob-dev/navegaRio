// J1 — Inicia o replica set "rs0" (1 primário + 2 secundários). Doc. 3.2.3 e 4.1.2.
// Executado pelo serviço mongo-init do docker-compose, conectado diretamente ao mongo1:
//   mongosh --host mongo1 --port 27017 --file /scripts/mongo/01-iniciar-replica-set.js
// É idempotente: se o replica set já existir, apenas espera o primário.

const config = {
  _id: "rs0",
  members: [
    // mongo1 tem prioridade maior para ser o primário na subida (facilita a demo);
    // após um rs.stepDown() qualquer nó pode assumir.
    { _id: 0, host: "mongo1:27017", priority: 2 },
    { _id: 1, host: "mongo2:27018", priority: 1 },
    { _id: 2, host: "mongo3:27019", priority: 1 },
  ],
};

function replicaSetIniciado() {
  try {
    rs.status();
    return true;
  } catch (e) {
    // NotYetInitialized (codigo 94) => ainda não houve rs.initiate()
    if (e.code === 94 || /no replset config/i.test(String(e.message))) return false;
    throw e;
  }
}

if (replicaSetIniciado()) {
  print("[rs] replica set rs0 já iniciado");
} else {
  print("[rs] executando rs.initiate()...");
  rs.initiate(config);
}

// Espera até haver um primário e os 3 membros saudáveis (máx. ~90 s).
const limite = Date.now() + 90_000;
for (;;) {
  let st;
  try {
    st = rs.status();
  } catch (e) {
    st = null;
  }
  const membros = st ? st.members : [];
  const primario = membros.find((m) => m.stateStr === "PRIMARY");
  const saudaveis = membros.filter((m) => m.health === 1 && ["PRIMARY", "SECONDARY"].includes(m.stateStr));
  if (primario && saudaveis.length === 3) {
    print(`[rs] OK: primário = ${primario.name}; membros saudáveis = ${saudaveis.length}/3`);
    break;
  }
  if (Date.now() > limite) {
    printjson(membros.map((m) => ({ name: m.name, state: m.stateStr, health: m.health })));
    throw new Error("[rs] tempo esgotado esperando o replica set ficar saudável");
  }
  sleep(1000);
}
