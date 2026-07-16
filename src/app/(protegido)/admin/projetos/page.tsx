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
import { comUsuario } from '@/lib/db';
import { exigirAdmin, type Perfil } from '@/lib/auth';
import type { Enums } from '@/types/database.types';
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

// Filtros de id vêm da URL; um valor fora do formato uuid faria a query falhar.
// Ignorar o filtro inválido reproduz o comportamento antigo (lista vazia/sem filtro).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Busca = Promise<Record<string, string | string[] | undefined>>;

/** Linha de `vw_projetos_listagem` com os campos que a tabela consome. */
type LinhaProjeto = {
  id: string;
  codigo: string;
  nome: string;
  fase: Enums<'projeto_fase'>;
  risco: Enums<'nivel_risco'>;
  bairro_nome: string | null;
  secretaria_nome: string | null;
  secretaria_sigla: string | null;
  percentual_desenvolvimento: number | null;
  percentual_fisico: number | null;
  valor_estimado: number | null;
  valor_contratado: number | null;
  dias_atraso: number;
  atrasado: boolean;
  sem_atualizacao: boolean;
  ultima_atualizacao: string;
  total_registros: number;
};

function texto(v: string | string[] | undefined): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function uuid(v: string | string[] | undefined): string | undefined {
  const t = texto(v);
  return t && UUID_RE.test(t) ? t : undefined;
}

/** Traduz o parâmetro `ordem` em (coluna, direção). Whitelist fechada: só estas colunas entram no SQL. */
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

async function TabelaProjetos({ perfil, searchParams }: { perfil: Perfil; searchParams: Busca }) {
  const params = await searchParams;

  const pagina = Math.max(1, Number(texto(params.pagina) ?? '1'));
  const { coluna, ascendente } = ordenacao(texto(params.ordem));

  // Filtros dinâmicos: condições e parâmetros andam juntos; nada de entrada
  // do usuário interpolada na string SQL.
  const where: string[] = [];
  const parametros: unknown[] = [];

  const busca = texto(params.busca);
  if (busca) {
    // Sanitizar continua obrigatório: remove os curingas do LIKE para que o
    // termo seja tratado como texto literal.
    const termo = sanitizarTermoBusca(busca);
    if (termo) {
      parametros.push(`%${termo}%`);
      where.push(`(nome ilike $${parametros.length} or codigo ilike $${parametros.length})`);
    }
  }

  const fase = comoFase(texto(params.fase));
  if (fase) {
    parametros.push(fase);
    where.push(`fase = $${parametros.length}`);
  }

  const secretaria = uuid(params.secretaria);
  if (secretaria) {
    parametros.push(secretaria);
    where.push(`secretaria_id = $${parametros.length}`);
  }

  const empresa = uuid(params.empresa);
  if (empresa) {
    parametros.push(empresa);
    where.push(`empresa_id = $${parametros.length}`);
  }

  const bairro = uuid(params.bairro);
  if (bairro) {
    parametros.push(bairro);
    where.push(`bairro_id = $${parametros.length}`);
  }

  const risco = comoRisco(texto(params.risco));
  if (risco) {
    parametros.push(risco);
    where.push(`risco = $${parametros.length}`);
  }

  const ano = comoAno(texto(params.ano));
  if (ano) {
    // Range em created_at, e não `extract(year ...)`: só o range usa o índice.
    parametros.push(`${ano}-01-01T00:00:00Z`, `${ano + 1}-01-01T00:00:00Z`);
    where.push(`created_at >= $${parametros.length - 1} and created_at < $${parametros.length}`);
  }

  const inicio = (pagina - 1) * POR_PAGINA;
  parametros.push(POR_PAGINA, inicio);

  const projetos = await comUsuario(perfil.id, (db) =>
    db.todas<LinhaProjeto>(
      // `coluna` vem da whitelist de ordenacao(); nunca da URL diretamente.
      `select *, count(*) over() as total_registros
         from public.vw_projetos_listagem
        ${where.length ? `where ${where.join(' and ')}` : ''}
        order by ${coluna} ${ascendente ? 'asc' : 'desc'} nulls last
        limit $${parametros.length - 1} offset $${parametros.length}`,
      parametros,
    ),
  );

  const total = projetos[0]?.total_registros ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  if (projetos.length === 0) {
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
  const perfil = await exigirAdmin();

  const { secretarias, empresas, bairros } = await comUsuario(perfil.id, async (db) => ({
    secretarias: await db.todas<{ id: string; sigla: string; nome: string }>(
      'select id, sigla, nome from public.secretarias where ativo order by sigla',
    ),
    empresas: await db.todas<{ id: string; razao_social: string }>(
      'select id, razao_social from public.empresas where ativo order by razao_social',
    ),
    bairros: await db.todas<{ id: string; nome: string }>(
      'select id, nome from public.bairros where ativo order by nome',
    ),
  }));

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
          secretarias={secretarias.map((s) => ({
            valor: s.id,
            rotulo: rotuloSecretaria(s.sigla, s.nome),
          }))}
          empresas={empresas.map((e) => ({ valor: e.id, rotulo: e.razao_social }))}
          bairros={bairros.map((b) => ({ valor: b.id, rotulo: b.nome }))}
          anos={anos}
        />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <TabelaProjetos perfil={perfil} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
