import { Users, UserPlus } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { comUsuario } from '@/lib/db';
import { sanitizarTermoBusca } from '@/lib/busca';
import { exigirAdmin } from '@/lib/auth';
import { formatarDataHora, rotular, rotuloSecretaria } from '@/lib/formatadores';
import { cn } from '@/lib/utils';
import type { Tables } from '@/types/database.types';
import { DialogoUsuario } from './dialogo-usuario';
import { LinhaAcoesUsuario } from './linha-acoes';
import { FiltrosUsuarios } from './filtros';

export const metadata = { title: 'Usuários' };

type LinhaUsuario = Tables<'profiles'> & {
  secretarias: { nome: string; sigla: string } | null;
};

const CORES_STATUS: Record<string, string> = {
  ativo: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  bloqueado: 'bg-red-500/10 text-red-400 border-red-500/20',
  pendente: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
};

type Busca = { q?: string; papel?: string; status?: string };

export default async function PaginaUsuarios({ searchParams }: { searchParams: Promise<Busca> }) {
  const perfil = await exigirAdmin();
  const { q, papel, status } = await searchParams;

  const where: string[] = [];
  const params: unknown[] = [];
  if (papel === 'admin' || papel === 'usuario') {
    params.push(papel);
    where.push(`p.role = $${params.length}`);
  }
  if (status === 'ativo' || status === 'bloqueado' || status === 'pendente') {
    params.push(status);
    where.push(`p.status = $${params.length}`);
  }
  if (q) {
    const termo = sanitizarTermoBusca(q);
    if (termo) {
      params.push(`%${termo}%`);
      where.push(`(p.nome_completo ilike $${params.length} or p.email ilike $${params.length})`);
    }
  }

  const { secretarias, usuarios } = await comUsuario(perfil.id, async (db) => ({
    secretarias: await db.todas<Pick<Tables<'secretarias'>, 'id' | 'nome' | 'sigla'>>(
      'select id, nome, sigla from public.secretarias where ativo order by sigla',
    ),
    usuarios: await db.todas<LinhaUsuario>(
      `select p.*,
              case when s.id is null then null
                   else json_build_object('nome', s.nome, 'sigla', s.sigla) end as secretarias
         from public.profiles p
         left join public.secretarias s on s.id = p.secretaria_id
        ${where.length ? `where ${where.join(' and ')}` : ''}
        order by p.nome_completo`,
      params,
    ),
  }));

  const listaSecretarias = secretarias;

  return (
    <>
      <CabecalhoPagina
        titulo="Usuários"
        descricao="Gerencie os servidores com acesso ao sistema, seus papéis e status."
        acoes={
          <DialogoUsuario
            secretarias={listaSecretarias}
            trigger={
              <Button>
                <UserPlus />
                Novo usuário
              </Button>
            }
          />
        }
      />

      <div className="mb-4">
        <FiltrosUsuarios />
      </div>

      {!usuarios || usuarios.length === 0 ? (
        <EstadoVazio
          icone={Users}
          titulo="Nenhum usuário encontrado"
          descricao="Ajuste os filtros ou cadastre um novo servidor."
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Usuário</TableHead>
                <TableHead>Papel</TableHead>
                <TableHead>Secretaria</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Último acesso</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>

            <TableBody>
              {usuarios.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <p className="text-sm font-medium">{u.nome_completo || '—'}</p>
                    <p className="text-muted-foreground text-xs">{u.email}</p>
                  </TableCell>

                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(
                        'font-normal',
                        u.role === 'admin'
                          ? 'bg-violet-500/10 text-violet-400 border-violet-500/20'
                          : 'bg-muted text-muted-foreground border-border',
                      )}
                    >
                      {rotular(u.role)}
                    </Badge>
                  </TableCell>

                  <TableCell className="text-sm">
                    {u.secretarias ? (
                      rotuloSecretaria(u.secretarias.sigla, u.secretarias.nome)
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  <TableCell>
                    <Badge variant="outline" className={cn('font-normal', CORES_STATUS[u.status])}>
                      {rotular(u.status)}
                    </Badge>
                  </TableCell>

                  <TableCell className="text-muted-foreground text-xs">
                    {formatarDataHora(u.ultimo_login_em)}
                  </TableCell>

                  <TableCell className="text-right">
                    <LinhaAcoesUsuario usuario={u} secretarias={listaSecretarias} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
