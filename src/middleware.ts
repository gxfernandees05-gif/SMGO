import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_SESSAO, verificarToken } from '@/lib/auth/token';
import { ipDaRequisicao, verificarLimite } from '@/lib/rate-limit';

const ROTAS_PUBLICAS = [
  '/login',
  '/esqueci-senha',
  '/redefinir-senha',
  '/bloqueado',
  '/auth',
  // Formulários por link público. O token na URL é a credencial; a validação
  // acontece no banco, dentro de funções SECURITY DEFINER.
  '/f',
];

/** Rotas de autenticação: alvo típico de força bruta. */
const ROTAS_SENSIVEIS = ['/login', '/esqueci-senha', '/redefinir-senha'];

const LIMITE_TENTATIVAS = 10;
const JANELA_MS = 60_000;

function ehPublica(pathname: string) {
  return ROTAS_PUBLICAS.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

function aplicarCabecalhosSeguranca(response: NextResponse) {
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-DNS-Prefetch-Control', 'off');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ---- Rate limit nas rotas de autenticação --------------------------------
  if (request.method === 'POST' && ROTAS_SENSIVEIS.some((r) => pathname.startsWith(r))) {
    const ip = ipDaRequisicao(request.headers);
    const { permitido, resetEm } = verificarLimite(`auth:${ip}`, LIMITE_TENTATIVAS, JANELA_MS);

    if (!permitido) {
      const segundos = Math.ceil((resetEm - Date.now()) / 1000);
      return new NextResponse(
        JSON.stringify({ erro: 'Muitas tentativas. Tente novamente em instantes.' }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': String(segundos) },
        },
      );
    }
  }

  // ---- Sessão --------------------------------------------------------------
  // Aqui só se verifica a ASSINATURA do cookie (Web Crypto, sem banco): o
  // middleware roda no runtime Edge e em toda requisição. Revogação (logout,
  // bloqueio) é conferida contra auth.sessions em obterPerfil(), no servidor.
  const cookie = request.cookies.get(COOKIE_SESSAO)?.value;
  const segredo = process.env.SESSION_SECRET;
  const sessao = cookie && segredo ? await verificarToken(cookie, segredo) : null;

  if (!sessao && !ehPublica(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    // Preserva o destino para redirecionar de volta após o login.
    url.searchParams.set('proximo', pathname);
    return aplicarCabecalhosSeguranca(NextResponse.redirect(url));
  }

  if (sessao && (pathname === '/login' || pathname === '/')) {
    const url = request.nextUrl.clone();
    url.pathname = '/inicio';
    return aplicarCabecalhosSeguranca(NextResponse.redirect(url));
  }

  // A verificação de PAPEL (admin vs usuário) fica nos layouts de servidor,
  // via exigirAdmin(). Fazê-la aqui custaria uma query ao banco em toda
  // requisição do middleware, e o layout já é uma barreira obrigatória.
  return aplicarCabecalhosSeguranca(NextResponse.next({ request }));
}

export const config = {
  matcher: [
    /*
     * Tudo, menos assets estáticos e imagens — que não precisam de sessão.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
