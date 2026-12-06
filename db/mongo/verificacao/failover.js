// J7 — RNF03: derrubar o primário (rs.stepDown()) durante a carga. Doc. 4.4.3 e Tabela 16.
// Critério: novo primário eleito; nenhum alerta confirmado perdido; a Q2 continua respondendo.
//
// 1) Em um terminal, deixe a carga rodando (api/): node scripts/verificar-rnf.js --duracao=120
// 2) Em outro terminal:
//   docker compose exec mongo1 mongosh "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/navegario?replicaSet=rs0" --quiet --file /scripts/mongo/verificacao/failover.js

const primarioDe = () => {
  const h = db.hello();
  return h.primary || null;
};

const antes = primarioDe();
const alertasAntes = db.alertas.find({}, { _id: 1 }).readConcern("majority").toArray().map((a) => String(a._id));
const viagem = db.viagens.findOne({ status: "em_transito", ultimaPosicao: { $ne: null } }, { _id: 1 });
print(`Primário atual: ${antes}`);
print(`Alertas confirmados pela maioria antes do failover: ${alertasAntes.length}`);

const t0 = Date.now();
try {
  // O primário deixa de aceitar escritas e fica 60 s sem poder ser reeleito.
  db.adminCommand({ replSetStepDown: 60, secondaryCatchUpPeriodSecs: 10 });
} catch (e) {
  // Esperado: o servidor fecha as conexões ao rebaixar-se.
  print(`(conexão encerrada pelo stepDown: ${e.codeName || e.message})`);
}

let depois = null;
let q2Falhas = 0;
let q2Ok = 0;
while (Date.now() - t0 < 60_000) {
  try {
    // Q2 com primaryPreferred: deve continuar respondendo durante a eleição (Tabela 16)
    if (viagem) {
      db.viagens.find({ _id: viagem._id }, { ultimaPosicao: 1 }).readPref("primaryPreferred").toArray();
      q2Ok++;
    }
  } catch (e) {
    q2Falhas++;
  }
  try {
    depois = primarioDe();
  } catch (e) {
    depois = null;
  }
  if (depois && depois !== antes) break;
  sleep(250);
}
const eleicaoMs = Date.now() - t0;

if (!depois || depois === antes) {
  print("[FALHA] nenhum novo primário eleito em 60 s");
} else {
  print(`[OK]   novo primário: ${depois} (eleição observada em ~${(eleicaoMs / 1000).toFixed(1)} s)`);
}

const alertasDepois = new Set(db.alertas.find({}, { _id: 1 }).readConcern("majority").toArray().map((a) => String(a._id)));
// Alertas podem sumir legitimamente pelo TTL ou por remoção do administrador; o script de carga não faz isso.
const perdidos = alertasAntes.filter((id) => !alertasDepois.has(id));
print(`${perdidos.length === 0 ? "[OK]  " : "[FALHA]"} alertas perdidos após o failover: ${perdidos.length}`);
print(`${q2Falhas === 0 ? "[OK]  " : "[AVISO]"} Q2 (primaryPreferred) durante a eleição: ${q2Ok} respostas, ${q2Falhas} falhas`);

print("\nEstado final do replica set:");
rs.status().members.forEach((m) => print(`   ${m.name.padEnd(14)} ${m.stateStr}`));
