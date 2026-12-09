// Gera um token JWT para testar a API (requisições .http, curl, simulador).
//
// Uso (na pasta api/, com o MongoDB, o seed e a API rodando):
//   npm run token                          # passageiro do seed, embarcado na viagem MAO-PIN
//   npm run token -- --perfil=passageiro2  # segundo passageiro (para confirmar alertas do primeiro)
//   npm run token -- --perfil=simulador    # conta técnica do simulador
//   npm run token -- --perfil=admin        # administrador (CRUD e DELETE /api/alertas/:id)
//   npm run token -- --email=x@y.com --senha=... --viagem=<id ou código>
//
// Passageiro e simulador recebem o token pelo fluxo real: POST /api/embarque na API.
// A API não tem login de administrador; para ele, este script confere a senha no banco e
// assina o token localmente com o JWT_SECRET do api/.env (uso apenas em desenvolvimento).
//
// Só o token vai para a saída padrão; as mensagens vão para stderr. No PowerShell:
//   $token = npm run -s token -- --perfil=passageiro2

import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

/** Contas criadas pelo seed (api/scripts/seed.js). */
export const CONTAS_SEED = {
  passageiro: { email: "passageiro@navegario.com.br", senha: "Passageiro@123" },
  passageiro2: { email: "passageiro2@navegario.com.br", senha: "Passageiro@123" },
  simulador: { email: "simulador@navegario.com.br", senha: "Simulador@123" },
  admin: { email: "admin@navegario.am.gov.br", senha: "Admin@123" },
};

export const VIAGEM_PADRAO = "MAO-PIN";

export function urlDaApi() {
  return (process.env.API_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, "");
}

export function lerOpcoes(argv) {
  const opcoes = {};
  for (const item of argv) {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(item);
    if (m) opcoes[m[1]] = m[2] ?? true;
  }
  return opcoes;
}

async function chamar(url, metodo, caminho, corpo) {
  let resposta;
  try {
    resposta = await fetch(`${url}${caminho}`, {
      method: metodo,
      headers: corpo ? { "Content-Type": "application/json" } : {},
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new Error(`não consegui falar com a API em ${url}. Ela está rodando (npm run dev)?`);
  }
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = dados?.erro ? `${dados.erro.codigo}: ${dados.erro.mensagem}` : `HTTP ${resposta.status}`;
    throw new Error(`${metodo} ${caminho} falhou (${erro})`);
  }
  return dados;
}

/** Aceita o _id da viagem ou o código (ex.: MAO-PIN) de uma viagem em trânsito. */
export async function resolverViagemId(url, viagem = VIAGEM_PADRAO) {
  if (/^[a-f\d]{24}$/i.test(viagem)) return viagem;
  const viagens = await chamar(url, "GET", "/api/viagens?status=em_transito");
  const achada = viagens.find((v) => v.codigo === viagem);
  if (!achada) {
    const codigos = viagens.map((v) => v.codigo).join(", ") || "nenhuma";
    throw new Error(`viagem ${viagem} não está em trânsito (em trânsito: ${codigos}). Rodou o npm run db:seed?`);
  }
  return achada._id;
}

/** Embarque digital (G3): devolve { token, viagemId }. */
export async function embarcar({ url = urlDaApi(), email, senha, viagem = VIAGEM_PADRAO }) {
  const viagemId = await resolverViagemId(url, viagem);
  return chamar(url, "POST", "/api/embarque", { email, senha, viagemId });
}

async function senhaConfere(senha, senhaHash) {
  if (typeof senhaHash !== "string") return false;
  if (senhaHash.startsWith("scrypt$")) {
    const [, salt, hashHex] = senhaHash.split("$");
    const esperado = Buffer.from(hashHex ?? "", "hex");
    const calculado = await promisify(scrypt)(senha, salt, esperado.length || 64);
    return esperado.length > 0 && timingSafeEqual(calculado, esperado);
  }
  const { default: bcrypt } = await import("bcryptjs");
  return bcrypt.compare(senha, senhaHash);
}

async function tokenAdministrador({ email, senha }) {
  const [{ MongoClient }, { default: jwt }, { config }] = await Promise.all([
    import("mongodb"),
    import("jsonwebtoken"),
    import("../src/config.js"),
  ]);
  if (!config.jwtSecret || config.jwtSecret.trim().length < 32) {
    throw new Error("defina JWT_SECRET (32+ caracteres) no api/.env, o mesmo usado pela API");
  }
  const client = await MongoClient.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  try {
    const usuario = await client
      .db(config.dbName)
      .collection("usuarios")
      .findOne({ email }, { projection: { perfil: 1, senhaHash: 1 } });
    if (!usuario || !(await senhaConfere(senha, usuario.senhaHash))) throw new Error("email ou senha inválidos");
    if (usuario.perfil !== "administrador") throw new Error(`${email} não é administrador`);
    const token = jwt.sign({ uid: usuario._id.toHexString(), perfil: "administrador" }, config.jwtSecret, {
      algorithm: "HS256",
      expiresIn: config.jwtExpires,
    });
    return { token };
  } finally {
    await client.close();
  }
}

async function principal() {
  const opcoes = lerOpcoes(process.argv.slice(2));
  const perfil = opcoes.perfil ?? "passageiro";
  const conta = CONTAS_SEED[perfil];
  if (!conta && !opcoes.email) {
    throw new Error(`perfil desconhecido: ${perfil}. Use ${Object.keys(CONTAS_SEED).join(", ")} ou --email/--senha`);
  }
  const email = opcoes.email ?? conta.email;
  const senha = opcoes.senha ?? conta.senha;

  const resultado =
    perfil === "admin" && !opcoes.viagem
      ? await tokenAdministrador({ email, senha })
      : await embarcar({ email, senha, viagem: opcoes.viagem ?? VIAGEM_PADRAO });

  console.error(`Token de ${email}${resultado.viagemId ? ` (viagem ${resultado.viagemId})` : ""}:`);
  console.log(resultado.token);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  principal().catch((err) => {
    console.error(`Erro: ${err.message}`);
    process.exitCode = 1;
  });
}
