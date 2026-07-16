import { NextResponse, type NextRequest } from 'next/server';
import { nanoid } from 'nanoid';
import { comAnon, comUsuario } from '@/lib/db';
import { sessaoAtual } from '@/lib/auth/sessao';
import {
  MIMES_PERMITIDOS,
  TAMANHO_MAXIMO_ANEXO,
  salvarAnexo,
} from '@/lib/arquivos';

export const runtime = 'nodejs';

/** Remove acentos e caracteres problemáticos do nome do arquivo. */
const MARCAS_COMBINANTES = /[̀-ͯ]/g;

function sanitizarNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(MARCAS_COMBINANTES, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN = /^[a-f0-9]{32}$/;

/**
 * Upload de anexo. Espelha as antigas policies do Storage:
 *  - `base` = id de submissão  → usuário ativo dono do RASCUNHO, ou admin;
 *  - `base` = `publico/{token}` → token de link público válido, sem login.
 */
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const arquivo = form?.get('arquivo');
  const base = String(form?.get('base') ?? '');

  if (!form || !(arquivo instanceof File)) {
    return NextResponse.json({ erro: 'Requisição inválida.' }, { status: 400 });
  }
  if (arquivo.size > TAMANHO_MAXIMO_ANEXO) {
    return NextResponse.json({ erro: 'Arquivo excede 25 MB.' }, { status: 413 });
  }
  if (arquivo.type && !MIMES_PERMITIDOS.has(arquivo.type)) {
    return NextResponse.json({ erro: 'Tipo de arquivo não permitido.' }, { status: 415 });
  }

  let autorizado = false;

  if (UUID.test(base)) {
    const sessao = await sessaoAtual();
    if (!sessao) return NextResponse.json({ erro: 'Não autenticado.' }, { status: 401 });

    // Mesma regra da policy anexos_insert: usuário ativo, dono do rascunho —
    // ou administrador. Roda como o usuário; is_admin()/auth.uid() valem.
    autorizado =
      (await comUsuario(sessao.userId, (db) =>
        db.valor<boolean>(
          `select public.is_ativo() and (
             public.is_admin()
             or exists (
               select 1 from public.submissions s
                where s.id = $1 and s.created_by = auth.uid() and s.status = 'rascunho'
             )
           )`,
          [base],
        ),
      )) === true;
  } else {
    const partes = base.split('/');
    if (partes.length === 2 && partes[0] === 'publico' && TOKEN.test(partes[1])) {
      // Mesma regra da policy anexos_insert_publico.
      autorizado =
        (await comAnon((db) =>
          db.valor<boolean>('select public.link_publico_valido($1)', [partes[1]]),
        )) === true;
    }
  }

  if (!autorizado) {
    return NextResponse.json({ erro: 'Sem permissão para anexar aqui.' }, { status: 403 });
  }

  const caminho = `${base}/${nanoid(12)}-${sanitizarNome(arquivo.name)}`;
  await salvarAnexo(caminho, Buffer.from(await arquivo.arrayBuffer()));

  return NextResponse.json({ caminho });
}
