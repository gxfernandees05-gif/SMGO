'use client';

import { Download, Eye, FileText, GitCompareArrows } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { EtiquetaSubmissao } from '@/components/comum/etiquetas';
import { formatarData } from '@/lib/formatadores';
import type { EnvioHistorico } from '@/lib/formularios/historico-envios';

/**
 * Histórico de envios de um projeto: cada envio com PDF (passado e atual) e,
 * quando é uma atualização, o detalhe do que mudou em relação ao anterior.
 */
export function ListaEnvios({
  itens,
  verBase,
}: {
  itens: EnvioHistorico[];
  /** Se definido, mostra um botão para abrir o envio no sistema (ex.: /admin/submissoes). */
  verBase?: string;
}) {
  if (itens.length === 0) {
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">Nenhum envio registrado.</p>
    );
  }

  return (
    <ul className="divide-border divide-y">
      {itens.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
            <FileText className="size-4" />
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {e.formNome} <span className="text-muted-foreground font-normal">· {e.fase}</span>
            </p>
            <p className="text-muted-foreground truncate text-xs">
              {e.protocolo && <span className="font-mono">{e.protocolo}</span>}
              {e.protocolo && e.versao != null && ' · '}
              {e.versao != null && `versão ${e.versao}`}
              {e.submittedAt && ` · ${formatarData(e.submittedAt)}`}
            </p>
          </div>

          <EtiquetaSubmissao valor={e.status} />

          {e.alteracoes && e.alteracoes.length > 0 && (
            <Dialog>
              <DialogTrigger
                render={
                  <Button variant="outline" size="sm">
                    <GitCompareArrows className="mr-1.5 size-3.5" />
                    {e.alteracoes.length} alteraç{e.alteracoes.length === 1 ? 'ão' : 'ões'}
                  </Button>
                }
              />
              <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle>Alterações neste envio</DialogTitle>
                  <DialogDescription>
                    {e.formNome} · {e.fase} · em relação ao envio anterior.
                  </DialogDescription>
                </DialogHeader>
                <ul className="divide-border max-h-[60vh] divide-y overflow-y-auto">
                  {e.alteracoes.map((a, i) => (
                    <li key={i} className="py-2.5">
                      <p className="text-xs font-medium">{a.campo}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-muted-foreground line-through">{a.antes}</span>
                        <span className="text-muted-foreground">→</span>
                        <span className="text-foreground font-medium">{a.depois}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              </DialogContent>
            </Dialog>
          )}

          {e.alteracoes && e.alteracoes.length === 0 && (
            <Badge variant="secondary" className="text-[11px]">
              Sem mudanças
            </Badge>
          )}

          {verBase && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Ver formulário"
              title="Ver formulário"
              render={<a href={`${verBase}/${e.id}`} />}
            >
              <Eye className="size-4" />
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            aria-label="Baixar PDF"
            title="Baixar PDF"
            render={<a href={`/api/exportar/submissao?id=${e.id}`} />}
          >
            <Download className="size-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}
