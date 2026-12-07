// J7 — explain("executionStats") da Q3 e da Q5 (Doc. 4.4.3, Tabela 23: RNF04 e RNF02).
// Rode com a coleção carregada (depois de api/scripts/verificar-rnf.js ou do simulador):
//   docker compose exec mongo1 mongosh "mongodb://mongo1:27017,mongo2:27018,mongo3:27019/navegario?replicaSet=rs0" --quiet --file /scripts/mongo/verificacao/explain-q3-q5.js
// Para guardar a evidência, redirecione a saída para docs/verificacao/evidencias/explain-q3-q5.txt.

const viagem = db.viagens.findOne({ status: "em_transito", ultimaPosicao: { $ne: null } }, { ultimaPosicao: 1, codigo: 1 });
if (!viagem) throw new Error("nenhuma viagem em trânsito com posição; rode o simulador ou verificar-rnf.js antes");

const estagios = (plano) => {
  const lista = [];
  (function andar(p) {
    if (!p) return;
    lista.push(p.stage + (p.indexName ? `(${p.indexName})` : ""));
    andar(p.inputStage);
    (p.inputStages || []).forEach(andar);
  })(plano);
  return lista.join(" <- ");
};

print(`Viagem usada: ${viagem.codigo} (${viagem._id})`);
print(`Documentos: alertas=${db.alertas.estimatedDocumentCount()}  posicoes≈${db.posicoes.countDocuments({})}\n`);

// ---------- Q3 (RNF04): $near com teto de 10 km, deve usar GEO_NEAR_2DSPHERE no índice I4
for (const raio of [5000, 10000]) {
  const e = db.alertas
    .find({
      localizacao: { $near: { $geometry: viagem.ultimaPosicao.localizacao, $maxDistance: raio } },
      expiraEm: { $gt: new Date() },
    }, { tipo: 1, descricao: 1, localizacao: 1, expiraEm: 1, totalConfirmacoes: 1 })
    .limit(50)
    .readConcern("majority")
    .explain("executionStats");
  const plano = JSON.stringify(e.queryPlanner.winningPlan);
  print(`Q3 raio ${raio / 1000} km`);
  print(`  plano:              ${estagios(e.queryPlanner.winningPlan)}`);
  print(`  GEO_NEAR_2DSPHERE:  ${plano.includes("GEO_NEAR_2DSPHERE") ? "SIM" : "NÃO"}   índice I4: ${plano.includes("I4_alertas_geo") ? "SIM" : "NÃO"}`);
  print(`  nReturned=${e.executionStats.nReturned}  totalKeysExamined=${e.executionStats.totalKeysExamined}  totalDocsExamined=${e.executionStats.totalDocsExamined}  executionTimeMillis=${e.executionStats.executionTimeMillis}\n`);
}

// ---------- Q5 (RNF02): últimas 6 h da viagem, deve usar o índice I3 { viagemId: 1, ts: 1 }
const e5 = db.posicoes
  .find({ viagemId: viagem._id, ts: { $gte: new Date(viagem.ultimaPosicao.ts.getTime() - 6 * 3600 * 1000) } },
        { _id: 0, ts: 1, localizacao: 1, velocidadeKmh: 1 })
  .sort({ ts: 1 })
  .readPref("secondaryPreferred")
  .explain("executionStats");
const plano5 = JSON.stringify(e5);
const total = db.posicoes.countDocuments({});
const naViagem = db.posicoes.countDocuments({ viagemId: viagem._id });
print("Q5 trajeto das últimas 6 h");
print(`  usa índice (IXSCAN): ${plano5.includes("IXSCAN") ? "SIM" : "NÃO"}   COLLSCAN: ${plano5.includes("COLLSCAN") ? "SIM (ruim)" : "NÃO"}`);
print(`  pontos da viagem=${naViagem}  pontos na coleção=${total}`);
const st = e5.executionStats || {};
print(`  nReturned=${st.nReturned}  totalDocsExamined=${st.totalDocsExamined} (buckets lidos)  executionTimeMillis=${st.executionTimeMillis}`);
print(`  servidor que respondeu: ${(e5.serverInfo || {}).host}:${(e5.serverInfo || {}).port}  (secondaryPreferred)`);
print("  Critério: documentos examinados proporcionais aos pontos da janela, não ao tamanho da coleção.");
