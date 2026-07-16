import Link from 'next/link';
import { ChevronRight, FolderKanban } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { EtiquetaFase, EtiquetaRisco } from '@/components/comum/etiquetas';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import { formatarMoedaCompacta, formatarPercentual, formatarRelativo } from '@/lib/formatadores';

export const metadata = { title: 'Projetos e obras' };

type LinhaProjeto = {
  id: string;
  codigo: string;
  nome: string;
  fase: string;
  risco: string;
  dias_atraso: number | null;
  percentual_desenvolvimento: number | null;
  percentual_fisico: number | null;
  valor_contratado: number | null;
  ultima_atualizacao: string | null;
};

export default async function PaginaProjetosUsuario() {
  const perfil = await exigirUsuario();

  // A view é security_invoker: o RLS restringe a leitura à própria secretaria.
  const projetos = await comUsuario(perfil.id, (db) =>
    db.todas<LinhaProjeto>(
      `select id, codigo, nome, fase, risco, dias_atraso,
              percentual_desenvolvimento, percentual_fisico,
              valor_contratado, ultima_atualizacao
         from public.vw_projetos_listagem
        order by ultima_atualizacao desc`,
    ),
  );

  return (
    <>
      <CabecalhoPagina
        titulo="Projetos e obras"
        descricao="Acompanhe os projetos e obras vinculados à sua secretaria."
      />

      {projetos.length === 0 ? (
        <EstadoVazio
          icone={FolderKanban}
          titulo="Nenhum projeto"
          descricao="Sua secretaria ainda não possui projetos cadastrados no sistema."
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Projeto</TableHead>
                <TableHead>Fase</TableHead>
                <TableHead className="w-48">Progresso</TableHead>
                <TableHead className="text-right">Valor contratado</TableHead>
                <TableHead>Atualizado</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>

            <TableBody>
              {projetos.map((p) => {
                const percentual =
                  p.fase === 'execucao' ? p.percentual_fisico : p.percentual_desenvolvimento;

                return (
                  <TableRow key={p.id} className="hover:bg-accent/40">
                    <TableCell>
                      <Link href={`/projetos/${p.id}`} className="block">
                        <p className="text-sm font-medium">{p.nome}</p>
                        <p className="text-muted-foreground font-mono text-xs">{p.codigo}</p>
                      </Link>
                    </TableCell>

                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <EtiquetaFase valor={p.fase} />
                        {(p.dias_atraso ?? 0) > 0 && <EtiquetaRisco valor={p.risco} />}
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Progress value={Number(percentual ?? 0)} className="h-2 w-28" />
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {formatarPercentual(percentual)}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell className="text-right text-sm tabular-nums">
                      {formatarMoedaCompacta(p.valor_contratado)}
                    </TableCell>

                    <TableCell className="text-muted-foreground text-xs">
                      {formatarRelativo(p.ultima_atualizacao)}
                    </TableCell>

                    <TableCell>
                      <Link
                        href={`/projetos/${p.id}`}
                        className="text-muted-foreground hover:text-foreground flex justify-end"
                        aria-label={`Abrir ${p.nome}`}
                      >
                        <ChevronRight className="size-4" />
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
