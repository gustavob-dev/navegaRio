// Acompanha ao vivo as gravações em viagens e alertas (change stream; exige o replica set rs0).
// A coleção posicoes é time-series e não aceita change stream; cada ponto aceito aparece aqui
// como atualização de viagens.ultimaPosicao.
// Uso: docker exec -it navegario-mongo1-1 mongosh "mongodb://mongo1:27017/navegario?replicaSet=rs0" --quiet --file /scripts/mongo/acompanhar-ao-vivo.js

c = db.watch([{ $match: { "ns.coll": { $in: ["viagens", "alertas"] }, operationType: { $in: ["insert", "update"] } } }])
c.disableBlockWarnings()
print("Aguardando alterações em viagens e alertas... (Ctrl+C para parar)")
while (c.hasNext()) {
  const e = c.next()
  const d = e.updateDescription?.updatedFields ?? e.fullDocument
  const hora = new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Manaus" })
  if (e.ns.coll === "viagens" && d.ultimaPosicao) print(hora, "| viagens | nova posição", EJSON.stringify(d.ultimaPosicao.localizacao.coordinates), "|", d.ultimaPosicao.velocidadeKmh, "km/h")
  if (e.ns.coll === "alertas") print(hora, "| alertas |", e.operationType === "insert" ? "novo perigo: " + d.tipo : "confirmação recebida", "| confirmações:", d.totalConfirmacoes, "| expira:", (d.expiraEm ? d.expiraEm.toLocaleString("pt-BR", { timeZone: "America/Manaus" }) : ""))
}
