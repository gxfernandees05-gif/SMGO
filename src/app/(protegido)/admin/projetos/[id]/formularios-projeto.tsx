'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, FileText, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

/**
 * Botão "Formulários" na página do projeto: abre um diálogo com as opções de
 * preencher dentro do sistema — atualizar a fase atual ou avançar para a
 * próxima. Cada opção navega para o formulário, vinculado ao projeto.
 */
export function FormulariosProjeto({ projetoId, fase }: { projetoId: string; fase: string }) {
  const [aberto, setAberto] = useState(false);

  const indice = ORDEM_FASES.indexOf(fase as (typeof ORDEM_FASES)[number]);
  const temFaseAtual = indice >= 0;
  const proximaFase = indice >= 0 ? ORDEM_FASES[indice + 1] : undefined;

  const cartao = 'hover:bg-accent flex items-start gap-3 rounded-lg border p-3 transition-colors';

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <FileText className="mr-1.5 size-4" />
        Formulários
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Preencher no sistema</DialogTitle>
          <DialogDescription>
            Atualize a fase atual ou avance para a próxima. As Informações Gerais já vêm preenchidas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {temFaseAtual && (
            <Link
              href={`/admin/projetos/${projetoId}/preencher/atualizar`}
              className={cartao}
              onClick={() => setAberto(false)}
            >
              <RefreshCw className="text-muted-foreground mt-0.5 size-4 shrink-0" />
              <div>
                <p className="text-sm font-medium">Atualizar a fase atual</p>
                <p className="text-muted-foreground text-xs">
                  Corrigir ou completar {ROTULO_FASE[fase] ?? fase}.
                </p>
              </div>
            </Link>
          )}

          {proximaFase ? (
            <Link
              href={`/admin/projetos/${projetoId}/preencher/proxima`}
              className={cartao}
              onClick={() => setAberto(false)}
            >
              <ArrowRight className="text-muted-foreground mt-0.5 size-4 shrink-0" />
              <div>
                <p className="text-sm font-medium">Avançar para {ROTULO_FASE[proximaFase]}</p>
                <p className="text-muted-foreground text-xs">Informações Gerais já preenchidas.</p>
              </div>
            </Link>
          ) : (
            <p className="text-muted-foreground rounded-lg border border-dashed p-3 text-xs">
              Este projeto já está na última fase (Execução) ou concluído — não há próxima fase.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
