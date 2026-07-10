/**
 * Rate limit por janela fixa, em memória.
 *
 * LIMITAÇÃO CONHECIDA: o estado vive no processo. Em serverless (Vercel) cada
 * instância tem o seu contador, então o limite efetivo é
 * `limite × nº de instâncias`. Isso freia força bruta ingênua, mas não é uma
 * defesa distribuída. Para isso, troque o Map por Upstash Redis / Vercel KV —
 * a assinatura de `verificarLimite` foi mantida compatível de propósito.
 */
type Janela = { contador: number; expiraEm: number };

const baldes = new Map<string, Janela>();

// Evita crescimento ilimitado do Map em processos de longa duração.
const LIMPEZA_A_CADA = 5 * 60 * 1000;
let ultimaLimpeza = 0;

function limparExpirados(agora: number) {
  if (agora - ultimaLimpeza < LIMPEZA_A_CADA) return;
  ultimaLimpeza = agora;

  for (const [chave, janela] of baldes) {
    if (janela.expiraEm <= agora) baldes.delete(chave);
  }
}

export type ResultadoLimite = {
  permitido: boolean;
  restantes: number;
  resetEm: number;
};

export function verificarLimite(chave: string, limite: number, janelaMs: number): ResultadoLimite {
  const agora = Date.now();
  limparExpirados(agora);

  const atual = baldes.get(chave);

  if (!atual || atual.expiraEm <= agora) {
    baldes.set(chave, { contador: 1, expiraEm: agora + janelaMs });
    return { permitido: true, restantes: limite - 1, resetEm: agora + janelaMs };
  }

  atual.contador += 1;

  return {
    permitido: atual.contador <= limite,
    restantes: Math.max(0, limite - atual.contador),
    resetEm: atual.expiraEm,
  };
}

/** IP do cliente a partir dos cabeçalhos de proxy. */
export function ipDaRequisicao(headers: Headers): string {
  const xff = headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return headers.get('x-real-ip') ?? '127.0.0.1';
}
