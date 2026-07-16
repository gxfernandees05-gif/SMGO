import { Network, Plus, Search } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { comUsuario } from '@/lib/db';
import { sanitizarTermoBusca } from '@/lib/busca';
import { exigirAdmin } from '@/lib/auth';
import { cn } from '@/lib/utils';
import type { Tables } from '@/types/database.types';
import { DialogoDepartamento } from './dialogo-departamento';
import { LinhaAcoesDepartamento } from './linha-acoes';

export const metadata = { title: 'Departamentos' };

type LinhaDepartamento = Tables<'departamentos'> & {
  secretarias: { nome: string; sigla: string } | null;
};

export default async function PaginaDepartamentos({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const perfil = await exigirAdmin();
  const { q } = await searchParams;

  const where: string[] = [];
  const params: unknown[] = [];
  if (q) {
    const termo = sanitizarTermoBusca(q);
    if (termo) {
      params.push(`%${termo}%`);
      where.push(`d.nome ilike $${params.length}`);
    }
  }

  const { secretarias, departamentos } = await comUsuario(perfil.id, async (db) => ({
    secretarias: await db.todas<Pick<Tables<'secretarias'>, 'id' | 'nome' | 'sigla'>>(
      'select id, nome, sigla from public.secretarias where ativo order by sigla',
    ),
    departamentos: await db.todas<LinhaDepartamento>(
      `select d.*,
              case when s.id is null then null
                   else json_build_object('nome', s.nome, 'sigla', s.sigla) end as secretarias
         from public.departamentos d
         left join public.secretarias s on s.id = d.secretaria_id
        ${where.length ? `where ${where.join(' and ')}` : ''}
        order by d.nome`,
      params,
    ),
  }));

  const listaSecretarias = secretarias;

  return (
    <>
      <CabecalhoPagina
        titulo="Departamentos"
        descricao="Subdivisões internas de cada secretaria."
        acoes={
          <DialogoDepartamento
            secretarias={listaSecretarias}
            trigger={
              <Button disabled={listaSecretarias.length === 0}>
                <Plus />
                Novo departamento
              </Button>
            }
          />
        }
      />

      <form className="relative mb-4 sm:max-w-xs">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input name="q" defaultValue={q ?? ''} className="pl-8" placeholder="Buscar por nome…" />
      </form>

      {!departamentos || departamentos.length === 0 ? (
        <EstadoVazio
          icone={Network}
          titulo="Nenhum departamento encontrado"
          descricao={
            listaSecretarias.length === 0
              ? 'Cadastre uma secretaria antes de criar departamentos.'
              : 'Cadastre o primeiro departamento vinculado a uma secretaria.'
          }
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Departamento</TableHead>
                <TableHead>Secretaria</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>

            <TableBody>
              {departamentos.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <p className="text-sm font-medium">{d.nome}</p>
                    {d.sigla && <p className="text-muted-foreground text-xs">{d.sigla}</p>}
                  </TableCell>

                  <TableCell className="text-sm">
                    {d.secretarias?.sigla ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>

                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(
                        'font-normal',
                        d.ativo
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : 'bg-muted text-muted-foreground border-border',
                      )}
                    >
                      {d.ativo ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </TableCell>

                  <TableCell className="text-right">
                    <LinhaAcoesDepartamento departamento={d} secretarias={listaSecretarias} />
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
