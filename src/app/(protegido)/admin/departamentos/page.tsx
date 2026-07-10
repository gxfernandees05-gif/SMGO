import { Network, Plus, Search } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { criarClienteServidor } from '@/lib/supabase/server';
import { sanitizarTermoBusca } from '@/lib/busca';
import { exigirAdmin } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { DialogoDepartamento } from './dialogo-departamento';
import { LinhaAcoesDepartamento } from './linha-acoes';

export const metadata = { title: 'Departamentos' };

export default async function PaginaDepartamentos({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await exigirAdmin();
  const { q } = await searchParams;
  const supabase = await criarClienteServidor();

  const { data: secretarias } = await supabase
    .from('secretarias')
    .select('id, nome, sigla')
    .eq('ativo', true)
    .order('sigla');

  let query = supabase
    .from('departamentos')
    .select('*, secretarias(nome, sigla)')
    .order('nome');
  if (q) {
    const termo = sanitizarTermoBusca(q);
    if (termo) query = query.ilike('nome', `%${termo}%`);
  }

  const { data: departamentos } = await query;
  const listaSecretarias = secretarias ?? [];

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
