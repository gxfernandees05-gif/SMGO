import Link from 'next/link';
import { Suspense } from 'react';
import { AlertTriangle, Clock, FolderKanban } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { EtiquetaFase, EtiquetaRisco } from '@/components/comum/etiquetas';
import { FiltrosProjetos } from '@/components/projetos/filtros-projetos';
import { BotaoExportar } from '@/components/comum/botao-exportar';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { criarClienteServidor } from '@/lib/supabase/server';
import {
  formatarMoedaCompacta,
  formatarPercentual,
  formatarRelativo,
  rotuloSecretaria,
} from '@/lib/formatadores';
import { sanitizarTermoBusca } from '@/lib/busca';
import { comoAno, comoFase, comoRisco } from '@/lib/enums';

export const metadata = { title: 'Projetos e obras' };

const POR_PAGINA = 20;

type Busca = Promise<Record<string, string | string[] | undefined>>;

function texto(v: string | string[] | undefined): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/** Traduz o parâmetro `ordem` em (coluna, direção). */
function ordenacao(chave: string | undefined): { coluna: string; ascendente: boolean } {
  switch (chave) {
    case 'antigos':
      return { coluna: 'created_at', ascendente: true };
    case 'atualizados':
      return { coluna: 'ultima_atualizacao', ascendente: false };
    case 'atraso':
      return { coluna: 'dias_atraso', ascendente: false };
    case 'valor':
      return { coluna: 'valor_contratado', ascendente: false };
    case 'nome':
      return { coluna: 'nome', ascendente: true };
    default:
      return { coluna: 'created_at', ascendente: false };
  }
}

async function TabelaProjetos({ searchParams }: { searchParams: Busca }) {
  const params = await searchParams;
  const supabase = await criarClienteServidor();

  const pagina = Math.max(1, Number(texto(params.pagina) ?? '1'));
  const { coluna, ascendente } = ordenacao(texto(params.ordem));

  let consulta = supabase.from('vw_projetos_listagem').select('*', { count: 'exact' });

  const busca = texto(params.busca);
  if (busca) {
    // Sanitizar é obrigatório: `.or()` monta uma string de filtro, e vírgulas
    // ou parênteses no termo permitiriam ao usuário injetar novas condições.
    const termo = sanitizarTermoBusca(busca);
    if (termo) consulta = consulta.or(`nome.ilike.%${termo}%,codigo.ilike.%${termo}%`);
  }

  const fase = comoFase(texto(params.fase));
  if (fase) consulta = consulta.eq('fase', fase);

  const secretaria = texto(params.secretaria);
  if (secretaria) consulta = consulta.eq('secretaria_id', secretaria);

  const empresa = texto(params.empresa);
  if (empresa) consulta = consulta.eq('empresa_id', empresa);

  const bairro = texto(params.bairro);
  if (bairro) consulta = consulta.eq('bairro_id', bairro);

  const risco = comoRisco(texto(params.risco));
  if (risco) consulta = consulta.eq('risco', risco);

  const ano = comoAno(texto(params.ano));
  if (ano) {
    // Range em created_at, e não `extract(year ...)`: só o range usa o índice.
    consulta = consulta
      .gte('created_at', `${ano}-01-01T00:00:00Z`)
      .lt('created_at', `${ano + 1}-01-01T00:00:00Z`);
  }

  const inicio = (pagina - 1) * POR_PAGINA;

  const { data: projetos, count } = await consulta
    .order(coluna, { ascending: ascendente, nullsFirst: false })
    .range(inicio, inicio + POR_PAGINA - 1);

  const total = count ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  if (!projetos || projetos.length === 0) {
    return (
      <EstadoVazio
        icone={FolderKanban}
        titulo="Nenhum projeto encontrado"
        descricao="Ajuste os filtros ou aguarde o envio dos formulários pelas secretarias."
      />
    );
  }

  const paramsComPagina = (n: number) => {
    const novos = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === 'string' && k !== 'pagina') novos.set(k, v);
    }
    novos.set('pagina', String(n));
    return `?${novos.toString()}`;
  };

  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">Código</TableHead>
              <TableHead>Projeto</TableHead>
              <TableHead>Secretaria</TableHead>
              <TableHead>Fase</TableHead>
              <TableHead className="w-36">Execução</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead>Risco</TableHead>
              <TableHead>Atualizado</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {projetos.map((p) => {
              const percentual =
                p.fase === 'execucao' ? p.percentual_fisico : p.percentual_desenvolvimento;

              return (
                <TableRow key={p.id} className="hover:bg-accent/40">
                  <TableCell className="font-mono text-xs">
                    <Link href={`/admin/projetos/${p.id}`} className="hover:underline">
                      {p.codigo}
                    </Link>
                  </TableCell>

                  <TableCell className="max-w-72">
                    <Link href={`/admin/projetos/${p.id}`} className="block">
                      <p className="truncate text-sm font-medium hover:underline">{p.nome}</p>
                      <p className="text-muted-foreground truncate text-xs">
                        {p.bairro_nome ?? 'Bairro não informado'}
                      </p>
                    </Link>
                  </TableCell>

                  <TableCell className="text-muted-foreground text-xs">
                    {rotuloSecretaria(p.secretaria_sigla, p.secretaria_nome)}
                  </TableCell>

                  <TableCell>
                    <EtiquetaFase valor={p.fase} />
                  </TableCell>

                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Progress value={Number(percentual ?? 0)} className="h-1.5" />
                      <span className="text-muted-foreground w-10 text-right text-xs tabular-nums">
                        {formatarPercentual(percentual, 0)}
                      </span>
                    </div>
                  </TableCell>

                  <TableCell className="text-xs tabular-nums">
                    {formatarMoedaCompacta(p.valor_contratado ?? p.valor_estimado)}
                  </TableCell>

                  <TableCell>
                    <div className="flex items-center gap-1">
                      <EtiquetaRisco valor={p.risco} />
                      {p.atrasado && (
                        <Tooltip>
                          <TooltipTrigger render={<span />}>
                            <AlertTriangle className="size-3.5 text-red-400" />
                          </TooltipTrigger>
                          <TooltipContent>{p.dias_atraso} dias de atraso</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </TableCell>

                  <TableCell className="text-muted-foreground text-xs">
                    <div className="flex items-center gap-1">
                      {p.sem_atualizacao && <Clock className="size-3.5 text-amber-400" />}
                      {formatarRelativo(p.ultima_atualizacao)}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <p className="text-muted-foreground text-xs">
          {total} projeto(s) · página {pagina} de {totalPaginas}
        </p>

        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={pagina <= 1}
            render={<Link href={paramsComPagina(pagina - 1)} />}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pagina >= totalPaginas}
            render={<Link href={paramsComPagina(pagina + 1)} />}
          >
            Próxima
          </Button>
        </div>
      </div>
    </>
  );
}

export default async function PaginaProjetos({ searchParams }: { searchParams: Busca }) {
  const supabase = await criarClienteServidor();

  const [secretarias, empresas, bairros] = await Promise.all([
    supabase.from('secretarias').select('id, sigla, nome').eq('ativo', true).order('sigla'),
    supabase.from('empresas').select('id, razao_social').eq('ativo', true).order('razao_social'),
    supabase.from('bairros').select('id, nome').eq('ativo', true).order('nome'),
  ]);

  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 5 }, (_, i) => anoAtual - i);

  return (
    <>
      <CabecalhoPagina
        titulo="Projetos e obras"
        descricao="Todos os empreendimentos consolidados a partir dos formulários enviados."
        acoes={
          <Suspense fallback={null}>
            <BotaoExportar entidade="projetos" />
          </Suspense>
        }
      />

      <Suspense fallback={<Skeleton className="mb-4 h-24 w-full" />}>
        <FiltrosProjetos
          secretarias={(secretarias.data ?? []).map((s) => ({
            valor: s.id,
            rotulo: rotuloSecretaria(s.sigla, s.nome),
          }))}
          empresas={(empresas.data ?? []).map((e) => ({ valor: e.id, rotulo: e.razao_social }))}
          bairros={(bairros.data ?? []).map((b) => ({ valor: b.id, rotulo: b.nome }))}
          anos={anos}
        />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <TabelaProjetos searchParams={searchParams} />
      </Suspense>
    </>
  );
}
