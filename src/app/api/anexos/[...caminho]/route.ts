import { NextResponse, type NextRequest } from 'next/server';
import { comUsuario } from '@/lib/db';
import { sessaoAtual } from '@/lib/auth/sessao';
import { lerAnexo } from '@/lib/arquivos';

export const runtime = 'nodejs';

/**
 * Download de anexo. Espelha a antiga policy anexos_select: dono da submissão
 * referenciada pelo primeiro segmento do caminho, ou administrador.
 * (Anexos `publico/{token}/...` só são acessíveis ao admin — o remetente
 * anônimo não tem como voltar para baixá-los, como antes.)
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ caminho: string[] }> },
) {
  const sessao = await sessaoAtual();
  if (!sessao) return NextResponse.json({ erro: 'Não autenticado.' }, { status: 401 });

  const relativo = (await params).caminho.map(decodeURIComponent).join('/');

  const autorizado =
    (await comUsuario(sessao.userId, (db) =>
      db.valor<boolean>(
        'select public.is_admin() or public.storage_submission_owner($1) = auth.uid()',
        [relativo],
      ),
    )) === true;

  if (!autorizado) return NextResponse.json({ erro: 'Sem permissão.' }, { status: 403 });

  const conteudo = await lerAnexo(relativo).catch(() => null);
  if (!conteudo) return NextResponse.json({ erro: 'Arquivo não encontrado.' }, { status: 404 });

  const nome = relativo.split('/').pop() ?? 'arquivo';
  return new NextResponse(new Uint8Array(conteudo), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${nome}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
