import Link from 'next/link';
import { History, ScrollText, Search } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { exigirAdmin, type Perfil } from '@/lib/auth';
import { comUsuario } from '@/lib/db';
import { formatarDataHora } from '@/lib/formatadores';
import { sanitizarTermoBusca } from '@/lib/busca';
import { comoAcaoAuditoria, comoAcaoHistorico } from '@/lib/enums';
import type { Tables } from '@/types/database.types';

export const metadata = { title: 'Logs e auditoria' };

const POR_PAGINA = 25;

type Aba = 'auditoria' | 'historico';

const ROTULOS_AUDIT: Record<string, string> = {
  login: 'Login',
  logout: 'Logout',
  criacao: 'Criação',
  alteracao: 'Alteração',
  exclusao: 'Exclusão',
  download: 'Download',
  exportacao: 'Exportação',
  upload: 'Upload',
  publicacao: 'Publicação',
};

const ROTULOS_HIST: Record<string, string> = {
  insert: 'Inclusão',
  update: 'Alteração',
  delete: 'Exclusão',
};

type ParamsBusca = {
  aba?: string;
  q?: string;
  acao?: string;
  de?: string;
  ate?: string;
  pagina?: string;
};

export default async function PaginaLogs({
  searchParams,
}: {
  searchParams: Promise<ParamsBusca>;
}) {
  const perfil = await exigirAdmin();
  const sp = await searchParams;

  const aba: Aba = sp.aba === 'historico' ? 'historico' : 'auditoria';
  const q = sp.q?.trim() ?? '';
  const acao = sp.acao?.trim() ?? '';
  const de = sp.de?.trim() ?? '';
  const ate = sp.ate?.trim() ?? '';
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const inicio = (pagina - 1) * POR_PAGINA;

  // "Usuário" busca por e-mail/nome no cadastro e restringe pelas linhas cujo
  // autor bate — mais barato do que um ilike por join em cada página de log.
  // Sanitizar continua valendo: tira os curingas do LIKE para que o termo
  // seja tratado como texto literal (o parâmetro $1 já impede injeção de SQL).
  const termoBusca = sanitizarTermoBusca(q);
  let idsUsuarios: string[] | null = null;
  if (termoBusca) {
    const perfis = await comUsuario(perfil.id, (db) =>
      db.todas<{ id: string }>(
        'select id from public.profiles where email ilike $1 or nome_completo ilike $1',
        [`%${termoBusca}%`],
      ),
    );
    idsUsuarios = perfis.map((p) => p.id);
  }

  const construirHref = (overrides: Partial<ParamsBusca>) => {
    const base: ParamsBusca = { aba, q, acao, de, ate, pagina: String(pagina) };
    const combinado = { ...base, ...overrides };
    const params = new URLSearchParams();
    for (const [chave, valor] of Object.entries(combinado)) {
      if (valor) params.set(chave, valor);
    }
    return `?${params.toString()}`;
  };

  return (
    <>
      <CabecalhoPagina
        titulo="Logs e auditoria"
        descricao="Trilha imutável de eventos do sistema e do histórico de alterações. Somente leitura."
      />

      <Tabs value={aba} className="gap-4">
        <TabsList>
          <TabsTrigger value="auditoria" nativeButton={false} render={<Link href={construirHref({ aba: 'auditoria', acao: '', pagina: '1' })} />}>
            <ScrollText />
            Auditoria
          </TabsTrigger>
          <TabsTrigger value="historico" nativeButton={false} render={<Link href={construirHref({ aba: 'historico', acao: '', pagina: '1' })} />}>
            <History />
            Histórico de alterações
          </TabsTrigger>
        </TabsList>

        <FiltrosLogs aba={aba} q={q} acao={acao} de={de} ate={ate} />

        <TabsContent value={aba} className="mt-2">
          {aba === 'auditoria' ? (
            <AbaAuditoria
              perfil={perfil}
              filtros={{ acao, de, ate, idsUsuarios }}
              deslocamento={inicio}
              pagina={pagina}
              construirHref={construirHref}
            />
          ) : (
            <AbaHistorico
              perfil={perfil}
              filtros={{ acao, de, ate, idsUsuarios }}
              deslocamento={inicio}
              pagina={pagina}
              construirHref={construirHref}
            />
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}

type FiltrosLog = {
  acao: string;
  de: string;
  ate: string;
  idsUsuarios: string[] | null;
};

type Autor = { nome_completo: string; email: string } | null;

/**
 * Monta o WHERE comum às duas abas (ação, autor, período). A ação já chega
 * validada pelo enum — nunca vem crua da URL. `alias` é literal interno,
 * jamais entrada do usuário.
 */
function montarFiltros(alias: string, acaoValida: string | undefined, filtros: FiltrosLog) {
  const where: string[] = [];
  const params: unknown[] = [];

  if (acaoValida) {
    params.push(acaoValida);
    where.push(`${alias}.acao = $${params.length}`);
  }
  if (filtros.idsUsuarios) {
    params.push(filtros.idsUsuarios);
    where.push(`${alias}.usuario_id = any($${params.length})`);
  }
  if (filtros.de) {
    params.push(filtros.de);
    where.push(`${alias}.created_at >= $${params.length}`);
  }
  if (filtros.ate) {
    params.push(`${filtros.ate}T23:59:59.999Z`);
    where.push(`${alias}.created_at <= $${params.length}`);
  }

  return { whereSql: where.length ? `where ${where.join(' and ')}` : '', params };
}

function FiltrosLogs({
  aba,
  q,
  acao,
  de,
  ate,
}: {
  aba: Aba;
  q: string;
  acao: string;
  de: string;
  ate: string;
}) {
  const opcoesAcao = aba === 'auditoria' ? ROTULOS_AUDIT : ROTULOS_HIST;

  return (
    <form method="get" className="grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-5">
      <input type="hidden" name="aba" value={aba} />

      <div className="flex flex-col gap-1.5 lg:col-span-2">
        <Label htmlFor="q">Usuário</Label>
        <Input id="q" name="q" defaultValue={q} placeholder="E-mail ou nome" />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="acao">Ação</Label>
        <select
          id="acao"
          name="acao"
          defaultValue={acao}
          className="border-input dark:bg-input/30 h-8 rounded-lg border bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="">Todas</option>
          {Object.entries(opcoesAcao).map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="de">De</Label>
        <Input id="de" name="de" type="date" defaultValue={de} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ate">Até</Label>
        <Input id="ate" name="ate" type="date" defaultValue={ate} />
      </div>

      <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-5">
        <Button type="submit" size="sm">
          <Search />
          Filtrar
        </Button>
        <Button type="button" variant="ghost" size="sm" render={<Link href={`?aba=${aba}`} />}>
          Limpar
        </Button>
      </div>
    </form>
  );
}

type LinhaAuditoria = Tables<'auditoria'> & { autor: Autor; total_registros: number };

async function AbaAuditoria({
  perfil,
  filtros,
  deslocamento,
  pagina,
  construirHref,
}: {
  perfil: Perfil;
  filtros: FiltrosLog;
  deslocamento: number;
  pagina: number;
  construirHref: (o: Partial<ParamsBusca>) => string;
}) {
  const { whereSql, params } = montarFiltros('a', comoAcaoAuditoria(filtros.acao), filtros);
  params.push(POR_PAGINA, deslocamento);

  const linhas = await comUsuario(perfil.id, (db) =>
    db.todas<LinhaAuditoria>(
      `select a.*,
              case when p.id is null then null
                   else json_build_object('nome_completo', p.nome_completo, 'email', p.email) end as autor,
              count(*) over() as total_registros
         from public.auditoria a
         left join public.profiles p on p.id = a.usuario_id
        ${whereSql}
        order by a.created_at desc
        limit $${params.length - 1} offset $${params.length}`,
      params,
    ),
  );

  const total = linhas[0]?.total_registros ?? 0;

  if (linhas.length === 0) {
    return (
      <EstadoVazio
        icone={ScrollText}
        titulo="Nenhum evento de auditoria"
        descricao="Não há registros para os filtros selecionados."
      />
    );
  }

  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">Data</TableHead>
              <TableHead>Usuário</TableHead>
              <TableHead className="w-32">Ação</TableHead>
              <TableHead>Entidade</TableHead>
              <TableHead>Descrição</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.map((linha) => (
              <TableRow key={linha.id}>
                <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
                  {formatarDataHora(linha.created_at)}
                </TableCell>
                <TableCell>
                  <p className="text-sm">{linha.autor?.nome_completo ?? '—'}</p>
                  <p className="text-muted-foreground text-xs">{linha.usuario_email ?? linha.autor?.email ?? '—'}</p>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="font-normal">
                    {ROTULOS_AUDIT[linha.acao] ?? linha.acao}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm">{linha.entidade ?? '—'}</TableCell>
                <TableCell className="text-muted-foreground text-sm text-pretty">{linha.descricao ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Paginacao pagina={pagina} total={total} construirHref={construirHref} />
    </>
  );
}

type LinhaHistorico = Tables<'historico'> & { autor: Autor; total_registros: number };

async function AbaHistorico({
  perfil,
  filtros,
  deslocamento,
  pagina,
  construirHref,
}: {
  perfil: Perfil;
  filtros: FiltrosLog;
  deslocamento: number;
  pagina: number;
  construirHref: (o: Partial<ParamsBusca>) => string;
}) {
  const { whereSql, params } = montarFiltros('h', comoAcaoHistorico(filtros.acao), filtros);
  params.push(POR_PAGINA, deslocamento);

  const linhas = await comUsuario(perfil.id, (db) =>
    db.todas<LinhaHistorico>(
      `select h.*,
              case when p.id is null then null
                   else json_build_object('nome_completo', p.nome_completo, 'email', p.email) end as autor,
              count(*) over() as total_registros
         from public.historico h
         left join public.profiles p on p.id = h.usuario_id
        ${whereSql}
        order by h.created_at desc
        limit $${params.length - 1} offset $${params.length}`,
      params,
    ),
  );

  const total = linhas[0]?.total_registros ?? 0;

  if (linhas.length === 0) {
    return (
      <EstadoVazio
        icone={History}
        titulo="Nenhuma alteração registrada"
        descricao="Não há registros para os filtros selecionados."
      />
    );
  }

  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">Data</TableHead>
              <TableHead>Usuário</TableHead>
              <TableHead className="w-28">Ação</TableHead>
              <TableHead>Registro</TableHead>
              <TableHead>Campo</TableHead>
              <TableHead>Anterior</TableHead>
              <TableHead>Novo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.map((linha) => (
              <TableRow key={linha.id}>
                <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
                  {formatarDataHora(linha.created_at)}
                </TableCell>
                <TableCell>
                  <p className="text-sm">{linha.autor?.nome_completo ?? '—'}</p>
                  <p className="text-muted-foreground text-xs">{linha.autor?.email ?? '—'}</p>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="font-normal">
                    {ROTULOS_HIST[linha.acao] ?? linha.acao}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs">
                  <span className="font-medium">{linha.tabela}</span>
                  <span className="text-muted-foreground block font-mono">{linha.registro_id.slice(0, 8)}</span>
                </TableCell>
                <TableCell className="text-sm">{linha.campo ?? '—'}</TableCell>
                <TableCell className="text-muted-foreground max-w-40 truncate text-sm">
                  {linha.valor_antigo ?? '—'}
                </TableCell>
                <TableCell className="max-w-40 truncate text-sm">{linha.valor_novo ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Paginacao pagina={pagina} total={total} construirHref={construirHref} />
    </>
  );
}

function Paginacao({
  pagina,
  total,
  construirHref,
}: {
  pagina: number;
  total: number;
  construirHref: (o: Partial<ParamsBusca>) => string;
}) {
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="mt-3 flex items-center justify-between gap-3">
      <p className="text-muted-foreground text-sm">
        {total} registro(s) · página {pagina} de {totalPaginas}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={pagina <= 1}
          render={<Link href={construirHref({ pagina: String(pagina - 1) })} />}
        >
          Anterior
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={pagina >= totalPaginas}
          render={<Link href={construirHref({ pagina: String(pagina + 1) })} />}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}
