import { Briefcase, Plus, Search } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { comUsuario } from '@/lib/db';
import { sanitizarTermoBusca } from '@/lib/busca';
import { exigirAdmin } from '@/lib/auth';
import { formatarCnpj, formatarTelefone } from '@/lib/validadores';
import { cn } from '@/lib/utils';
import type { Tables } from '@/types/database.types';
import { DialogoEmpresa } from './dialogo-empresa';
import { LinhaAcoesEmpresa } from './linha-acoes';

export const metadata = { title: 'Empresas' };

export default async function PaginaEmpresas({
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
      const condicoes = [`razao_social ilike $1`, `nome_fantasia ilike $1`];
      // CNPJ é armazenado só com dígitos; buscar pelos dígitos do termo.
      const digitos = termo.replace(/\D/g, '');
      if (digitos) {
        params.push(`%${digitos}%`);
        condicoes.push(`cnpj ilike $2`);
      }
      filtro = `where (${condicoes.join(' or ')})`;
    }
  }

  const { empresas } = await comUsuario(perfil.id, async (db) => ({
    empresas: await db.todas<Tables<'empresas'>>(
      `select * from public.empresas ${filtro} order by razao_social`,
      params,
    ),
  }));

  return (
    <>
      <CabecalhoPagina
        titulo="Empresas"
        descricao="Empresas contratadas e participantes de licitações."
        acoes={
          <DialogoEmpresa
            trigger={
              <Button>
                <Plus />
                Nova empresa
              </Button>
            }
          />
        }
      />

      <form className="relative mb-4 sm:max-w-xs">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input name="q" defaultValue={q ?? ''} className="pl-8" placeholder="Buscar por nome ou CNPJ…" />
      </form>

      {!empresas || empresas.length === 0 ? (
        <EstadoVazio
          icone={Briefcase}
          titulo="Nenhuma empresa encontrada"
          descricao="Cadastre a primeira empresa para vinculá-la a obras e licitações."
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead>CNPJ</TableHead>
                <TableHead>Contato</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>

            <TableBody>
              {empresas.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>
                    <p className="text-sm font-medium">{e.razao_social}</p>
                    {e.nome_fantasia && <p className="text-muted-foreground text-xs">{e.nome_fantasia}</p>}
                  </TableCell>

                  <TableCell className="font-mono text-xs">{formatarCnpj(e.cnpj)}</TableCell>

                  <TableCell className="text-muted-foreground text-xs">
                    {e.email && <p>{e.email}</p>}
                    {e.telefone && <p>{formatarTelefone(e.telefone)}</p>}
                    {!e.email && !e.telefone && '—'}
                  </TableCell>

                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(
                        'font-normal',
                        e.ativo
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : 'bg-muted text-muted-foreground border-border',
                      )}
                    >
                      {e.ativo ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </TableCell>

                  <TableCell className="text-right">
                    <LinhaAcoesEmpresa empresa={e} />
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
