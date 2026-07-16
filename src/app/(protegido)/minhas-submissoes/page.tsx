import Link from 'next/link';
import { Inbox } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { EtiquetaSubmissao } from '@/components/comum/etiquetas';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import { formatarDataHora } from '@/lib/formatadores';

export const metadata = { title: 'Minhas submissões' };

type LinhaSubmissao = {
  id: string;
  protocolo: string;
  status: string;
  percentual_preenchimento: number;
  updated_at: string;
  form_nome: string;
  form_versao: number;
  form_slug: string;
};

export default async function PaginaMinhasSubmissoes() {
  const perfil = await exigirUsuario();

  const submissoes = await comUsuario(perfil.id, (db) =>
    db.todas<LinhaSubmissao>(
      `select id, protocolo, status, percentual_preenchimento, updated_at,
              form_nome, form_versao, form_slug
         from public.vw_submissoes_listagem
        where created_by = $1
        order by updated_at desc`,
      [perfil.id],
    ),
  );

  if (submissoes.length === 0) {
    return (
      <>
        <CabecalhoPagina titulo="Minhas submissões" />
        <EstadoVazio
          icone={Inbox}
          titulo="Você ainda não enviou nenhum formulário"
          descricao="Assim que preencher e enviar um formulário, ele aparecerá aqui com o número de protocolo."
          acao={
            <Button render={<Link href="/formularios" />}>
            Preencher um formulário
          </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <CabecalhoPagina
        titulo="Minhas submissões"
        descricao="Acompanhe os formulários que você preencheu e seus protocolos."
      />

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Protocolo</TableHead>
              <TableHead>Formulário</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead className="w-40">Preenchimento</TableHead>
              <TableHead>Atualizado</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>

          <TableBody>
            {submissoes.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-mono text-xs">
                  {s.status === 'rascunho' ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    s.protocolo
                  )}
                </TableCell>

                <TableCell>
                  <p className="text-sm font-medium">{s.form_nome}</p>
                  <p className="text-muted-foreground text-xs">versão {s.form_versao}</p>
                </TableCell>

                <TableCell>
                  <EtiquetaSubmissao valor={s.status} />
                </TableCell>

                <TableCell>
                  <div className="flex items-center gap-2">
                    <Progress value={s.percentual_preenchimento ?? 0} className="h-1.5" />
                    <span className="text-muted-foreground w-9 text-right text-xs tabular-nums">
                      {Math.round(s.percentual_preenchimento ?? 0)}%
                    </span>
                  </div>
                </TableCell>

                <TableCell className="text-muted-foreground text-xs">
                  {formatarDataHora(s.updated_at)}
                </TableCell>

                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" render={<Link href={
                        s.status === 'rascunho'
                          ? `/formularios/${s.form_slug}`
                          : `/minhas-submissoes/${s.id}`
                      } />}>
            {s.status === 'rascunho' ? 'Continuar' : 'Ver'}
          </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
