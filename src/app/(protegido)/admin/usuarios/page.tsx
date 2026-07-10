import { Users, UserPlus } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { criarClienteServidor } from '@/lib/supabase/server';
import { sanitizarTermoBusca } from '@/lib/busca';
import { exigirAdmin } from '@/lib/auth';
import { formatarDataHora, rotular } from '@/lib/formatadores';
import { formatarTelefone } from '@/lib/validadores';
import { cn } from '@/lib/utils';
import { DialogoUsuario } from './dialogo-usuario';
import { LinhaAcoesUsuario } from './linha-acoes';
import { FiltrosUsuarios } from './filtros';

export const metadata = { title: 'Usuários' };

const CORES_STATUS: Record<string, string> = {
  ativo: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  bloqueado: 'bg-red-500/10 text-red-400 border-red-500/20',
  pendente: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
};

type Busca = { q?: string; papel?: string; status?: string };

export default async function PaginaUsuarios({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirAdmin();
  const { q, papel, status } = await searchParams;
  const supabase = await criarClienteServidor();

  const [{ data: secretarias }, { data: departamentos }] = await Promise.all([
    supabase.from('secretarias').select('id, nome, sigla').eq('ativo', true).order('sigla'),
    supabase.from('departamentos').select('id, nome, secretaria_id').eq('ativo', true).order('nome'),
  ]);

  let query = supabase
    .from('profiles')
    .select('*, secretarias(nome, sigla), departamentos(nome)')
    .order('nome_completo');

  if (papel === 'admin' || papel === 'usuario') query = query.eq('role', papel);
  if (status === 'ativo' || status === 'bloqueado' || status === 'pendente') query = query.eq('status', status);
  if (q) {
    const termo = sanitizarTermoBusca(q);
    if (termo) query = query.or(`nome_completo.ilike.%${termo}%,email.ilike.%${termo}%`);
  }

  const { data: usuarios } = await query;

  const listaSecretarias = secretarias ?? [];
  const listaDepartamentos = departamentos ?? [];

  return (
    <>
      <CabecalhoPagina
        titulo="Usuários"
        descricao="Gerencie os servidores com acesso ao sistema, seus papéis e status."
        acoes={
          <DialogoUsuario
            secretarias={listaSecretarias}
            departamentos={listaDepartamentos}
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
                    {u.telefone && (
                      <p className="text-muted-foreground text-xs">{formatarTelefone(u.telefone)}</p>
                    )}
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
                    {u.secretarias?.sigla ?? <span className="text-muted-foreground">—</span>}
                    {u.departamentos?.nome && (
                      <p className="text-muted-foreground text-xs">{u.departamentos.nome}</p>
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
                    <LinhaAcoesUsuario
                      usuario={u}
                      secretarias={listaSecretarias}
                      departamentos={listaDepartamentos}
                    />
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
