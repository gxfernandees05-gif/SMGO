import { Building2, Plus, Search } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { comUsuario } from '@/lib/db';
import { sanitizarTermoBusca } from '@/lib/busca';
import { exigirAdmin } from '@/lib/auth';
import { formatarTelefone } from '@/lib/validadores';
import { cn } from '@/lib/utils';
import type { Tables } from '@/types/database.types';
import { DialogoSecretaria } from './dialogo-secretaria';
import { LinhaAcoesSecretaria } from './linha-acoes';

export const metadata = { title: 'Secretarias' };

export default async function PaginaSecretarias({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const perfil = await exigirAdmin();
  const { q } = await searchParams;

  let filtro = '';
  const params: unknown[] = [];
  if (q) {
    const termo = sanitizarTermoBusca(q);
    if (termo) {
      params.push(`%${termo}%`);
      filtro = 'where (nome ilike $1 or sigla ilike $1)';
    }
  }

  const { secretarias } = await comUsuario(perfil.id, async (db) => ({
    secretarias: await db.todas<Tables<'secretarias'>>(
      `select * from public.secretarias ${filtro} order by nome`,
      params,
    ),
  }));

  return (
    <>
      <CabecalhoPagina
        titulo="Secretarias"
        descricao="Cadastro das secretarias municipais vinculadas às obras."
        acoes={
          <DialogoSecretaria
            trigger={
              <Button>
                <Plus />
                Nova secretaria
              </Button>
            }
          />
        }
      />

      <form className="relative mb-4 sm:max-w-xs">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input name="q" defaultValue={q ?? ''} className="pl-8" placeholder="Buscar por nome ou sigla…" />
      </form>

      {!secretarias || secretarias.length === 0 ? (
        <EstadoVazio
          icone={Building2}
          titulo="Nenhuma secretaria encontrada"
          descricao="Cadastre a primeira secretaria para começar a vincular obras e usuários."
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Secretaria</TableHead>
                <TableHead>Responsável</TableHead>
                <TableHead>Contato</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>

            <TableBody>
              {secretarias.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <p className="text-sm font-medium">{s.nome}</p>
                    <p className="text-muted-foreground text-xs">{s.sigla}</p>
                  </TableCell>

                  <TableCell className="text-sm">
                    {s.responsavel ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>

                  <TableCell className="text-muted-foreground text-xs">
                    {s.email && <p>{s.email}</p>}
                    {s.telefone && <p>{formatarTelefone(s.telefone)}</p>}
                    {!s.email && !s.telefone && '—'}
                  </TableCell>

                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(
                        'font-normal',
                        s.ativo
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : 'bg-muted text-muted-foreground border-border',
                      )}
                    >
                      {s.ativo ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </TableCell>

                  <TableCell className="text-right">
                    <LinhaAcoesSecretaria secretaria={s} />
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
