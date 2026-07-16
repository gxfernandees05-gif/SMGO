import Link from 'next/link';
import { Suspense } from 'react';
import { Eye, Globe, Inbox, Lock } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { EtiquetaSubmissao } from '@/components/comum/etiquetas';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import type { Enums } from '@/types/database.types';
import { BotaoExportar } from '@/components/comum/botao-exportar';
import { formatarDataHora, rotuloSecretaria } from '@/lib/formatadores';
import { AcoesModeracao } from './acoes-moderacao';

export const metadata = { title: 'Submissões' };

const POR_PAGINA = 25;

type Busca = Promise<Record<string, string | string[] | undefined>>;

/** Linha de `vw_submissoes_listagem` com os campos que a tabela consome. */
type LinhaSubmissao = {
  id: string;
  protocolo: string | null;
  status: Enums<'submission_status'>;
  form_nome: string;
  form_versao: number;
  anonima: boolean;
  secretaria_nome: string | null;
  secretaria_sigla: string | null;
  autor_nome: string | null;
  autor_email: string | null;
  projeto_id: string | null;
  projeto_codigo: string | null;
  percentual_preenchimento: number | null;
  motivo_devolucao: string | null;
  submitted_at: string | null;
  total_registros: number;
};

export default async function PaginaAdminSubmissoes({ searchParams }: { searchParams: Busca }) {
  const params = await searchParams;
  const perfil = await exigirAdmin();

  const pagina = Math.max(1, Number(typeof params.pagina === 'string' ? params.pagina : '1'));
  const inicio = (pagina - 1) * POR_PAGINA;

  const { submissoes, pendentes } = await comUsuario(perfil.id, async (db) => ({
    submissoes: await db.todas<LinhaSubmissao>(
      // Pendentes de análise primeiro: é o que exige ação.
      `select *, count(*) over() as total_registros
         from public.vw_submissoes_listagem
        where status <> 'rascunho'
        order by status asc, submitted_at desc
        limit $1 offset $2`,
      [POR_PAGINA, inicio],
    ),
    pendentes: await db.valor<number>(
      "select count(*)::int from public.submissions where status = 'em_analise'",
    ),
  }));

  const total = submissoes[0]?.total_registros ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  if (submissoes.length === 0) {
    return (
      <>
        <CabecalhoPagina titulo="Submissões" />
        <EstadoVazio
          icone={Inbox}
          titulo="Nenhum formulário enviado"
          descricao="As submissões das secretarias aparecerão aqui assim que forem enviadas."
        />
      </>
    );
  }

  return (
    <>
      <CabecalhoPagina
        titulo="Submissões"
        descricao={
          (pendentes ?? 0) > 0
            ? `${pendentes} aguardando análise. Nada entra no painel antes da aprovação.`
            : `${total} formulário(s) recebidos.`
        }
        acoes={
          <Suspense fallback={null}>
            <BotaoExportar entidade="submissoes" />
          </Suspense>
        }
      />

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Protocolo</TableHead>
              <TableHead>Formulário</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead>Secretaria</TableHead>
              <TableHead>Quem preencheu</TableHead>
              <TableHead>Projeto</TableHead>
              <TableHead className="w-28">Preench.</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Recebido</TableHead>
              <TableHead className="w-44" />
            </TableRow>
          </TableHeader>

          <TableBody>
            {submissoes.map((s) => (
              <TableRow key={s.id} className="hover:bg-accent/40">
                <TableCell className="font-mono text-xs">
                  <Link href={`/admin/submissoes/${s.id}`} className="hover:underline">
                    {s.protocolo}
                  </Link>
                </TableCell>

                <TableCell className="max-w-48">
                  <p className="truncate text-sm">{s.form_nome}</p>
                  <p className="text-muted-foreground text-xs">versão {s.form_versao}</p>
                </TableCell>

                <TableCell>
                  <Tooltip>
                    <TooltipTrigger render={<span />}>
                      {s.anonima ? (
                        <Badge variant="outline" className="gap-1 border-amber-500/20 bg-amber-500/10 text-amber-400">
                          <Globe className="size-3" />
                          Link
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1">
                          <Lock className="size-3" />
                          Login
                        </Badge>
                      )}
                    </TooltipTrigger>
                    <TooltipContent>
                      {s.anonima
                        ? 'Enviado por link público. A identidade não é verificada.'
                        : 'Enviado por usuário autenticado.'}
                    </TooltipContent>
                  </Tooltip>
                </TableCell>

                <TableCell className="text-muted-foreground text-xs">
                  {rotuloSecretaria(s.secretaria_sigla, s.secretaria_nome)}
                </TableCell>

                <TableCell className="max-w-40">
                  <p className="truncate text-xs">{s.autor_nome || '—'}</p>
                  <p className="text-muted-foreground truncate text-[11px]">{s.autor_email}</p>
                </TableCell>

                <TableCell>
                  {s.projeto_id ? (
                    <Link
                      href={`/admin/projetos/${s.projeto_id}`}
                      className="font-mono text-xs hover:underline"
                    >
                      {s.projeto_codigo}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground text-xs">—</span>
                  )}
                </TableCell>

                <TableCell>
                  <div className="flex items-center gap-2">
                    <Progress value={s.percentual_preenchimento ?? 0} className="h-1.5" />
                    <span className="text-muted-foreground w-8 text-right text-xs tabular-nums">
                      {Math.round(s.percentual_preenchimento ?? 0)}%
                    </span>
                  </div>
                </TableCell>

                <TableCell>
                  <EtiquetaSubmissao valor={s.status} />
                  {s.motivo_devolucao && (
                    <p className="text-muted-foreground mt-0.5 max-w-32 truncate text-[11px]">
                      {s.motivo_devolucao}
                    </p>
                  )}
                </TableCell>

                <TableCell className="text-muted-foreground text-xs">
                  {formatarDataHora(s.submitted_at)}
                </TableCell>

                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="outline" size="sm" render={<Link href={`/admin/submissoes/${s.id}`} />}>
                      <Eye className="mr-1 size-3.5" />
                      Visualizar
                    </Button>
                    {(s.status === 'em_analise' || s.status === 'enviado') && s.id && (
                      <AcoesModeracao submissionId={s.id} protocolo={s.protocolo ?? ''} />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <p className="text-muted-foreground text-xs">
          Página {pagina} de {totalPaginas}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={pagina <= 1} render={<Link href={`?pagina=${pagina - 1}`} />}>
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pagina >= totalPaginas}
            render={<Link href={`?pagina=${pagina + 1}`} />}
          >
            Próxima
          </Button>
        </div>
      </div>
    </>
  );
}
