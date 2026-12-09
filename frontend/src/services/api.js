const BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const API_URL = `${BASE_URL}/api`;

const CHAVE_TOKEN = 'navegario_token';
const CHAVE_SESSAO = 'navegario_sessao';

export function salvarSessao(token, sessao) {
  if (token) localStorage.setItem(CHAVE_TOKEN, token);
  if (sessao) localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
}

export function obterSessao() {
  try {
    const token = localStorage.getItem(CHAVE_TOKEN);
    const bruto = localStorage.getItem(CHAVE_SESSAO);
    if (!token || !bruto) return null;
    return { token, ...JSON.parse(bruto) };
  } catch {
    return null;
  }
}

/**
 * Lê o perfil gravado no token de embarque, só para decidir quais ações mostrar.
 * O token não é exibido; quem valida a assinatura e o perfil é a API.
 */
export function perfilDoToken(token) {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64)).perfil ?? null;
  } catch {
    return null;
  }
}

export function limparSessao() {
  localStorage.removeItem(CHAVE_TOKEN);
  localStorage.removeItem(CHAVE_SESSAO);
}

async function requisitar(caminho, opcoes = {}) {
  const token = localStorage.getItem(CHAVE_TOKEN);
  const headers = {
    ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...opcoes.headers,
  };

  let resposta;
  try {
    resposta = await fetch(`${API_URL}${caminho}`, {
      ...opcoes,
      headers,
    });
  } catch {
    const err = new Error('Não foi possível conectar ao servidor do NavegaRio.');
    err.codigo = 'SEM_CONEXAO';
    throw err;
  }

  if (resposta.status === 204) return null;

  const dados = await resposta.json().catch(() => null);

  if (!resposta.ok) {
    const msg =
      dados?.erro?.mensagem ||
      dados?.mensagem ||
      dados?.message ||
      `Erro HTTP ${resposta.status}`;
    const err = new Error(msg);
    err.codigo = dados?.erro?.codigo;
    err.status = resposta.status;
    throw err;
  }

  return dados;
}

export const api = {
  // POST /api/embarque -> { token, viagemId }
  embarcar({ email, senha, viagemId }) {
    return requisitar('/embarque', {
      method: 'POST',
      body: JSON.stringify({ email, senha, viagemId }),
    });
  },

  // GET /api/viagens?status=em_transito -> Array de viagens resumidas
  listarViagensEmTransito() {
    return requisitar('/viagens?status=em_transito');
  },

  // GET /api/viagens/:id -> Detalhe + destino + previsao + semSinal
  obterViagem(viagemId) {
    return requisitar(`/viagens/${viagemId}`);
  },

  // GET /api/viagens/:id/trajeto -> Array de pontos [{ ts, localizacao, velocidadeKmh }]
  obterTrajeto(viagemId) {
    return requisitar(`/viagens/${viagemId}/trajeto`);
  },

  // GET /api/viagens/:id/alertas?raio=... -> { viagemId, centro, raioPedidoM, raioAplicadoM, alertas }
  listarAlertas(viagemId, raioMetros = 5000) {
    return requisitar(`/viagens/${viagemId}/alertas?raio=${encodeURIComponent(raioMetros)}`);
  },

  // POST /api/alertas -> { tipo, descricao, coords: [lon, lat], atributos? }
  reportarAlerta({ tipo, descricao, coords, atributos }) {
    return requisitar('/alertas', {
      method: 'POST',
      body: JSON.stringify({
        tipo,
        descricao,
        coords,
        ...(atributos && Object.keys(atributos).length > 0 ? { atributos } : {}),
      }),
    });
  },

  // POST /api/alertas/:id/confirmacoes -> { _id, expiraEm, totalConfirmacoes }
  confirmarAlerta(alertaId) {
    return requisitar(`/alertas/${alertaId}/confirmacoes`, {
      method: 'POST',
    });
  },
};