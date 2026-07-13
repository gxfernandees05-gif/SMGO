'use client';

import Link from 'next/link';
import { ArrowRight, FileText, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

/**
 * Botão "Formulários" na página do projeto: abre o formulário para preencher
 * dentro do sistema — atualizar a fase atual ou avançar para a próxima.
 */
export function FormulariosProjeto({ projetoId, fase }: { projetoId: string; fase: string }) {
  const indice = ORDEM_FASES.indexOf(fase as (typeof ORDEM_FASES)[number]);
  const temFaseAtual = indice >= 0;
  const proximaFase = indice >= 0 ? ORDEM_FASES[indice + 1] : undefined;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <FileText className="mr-1.5 size-4" />
        Formulários
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Preencher no sistema</DropdownMenuLabel>
        <DropdownMenuSeparator />

        {temFaseAtual && (
          <DropdownMenuItem
            nativeButton={false}
            render={<Link href={`/admin/projetos/${projetoId}/preencher/atualizar`} />}
          >
            <RefreshCw className="mr-2 size-4" />
            <div>
              <p className="text-sm">Atualizar a fase atual</p>
              <p className="text-muted-foreground text-xs">Corrigir ou completar {ROTULO_FASE[fase] ?? fase}</p>
            </div>
          </DropdownMenuItem>
        )}

        {proximaFase ? (
          <DropdownMenuItem
            nativeButton={false}
            render={<Link href={`/admin/projetos/${projetoId}/preencher/proxima`} />}
          >
            <ArrowRight className="mr-2 size-4" />
            <div>
              <p className="text-sm">Avançar para {ROTULO_FASE[proximaFase]}</p>
              <p className="text-muted-foreground text-xs">Informações Gerais já preenchidas</p>
            </div>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled>
            <span className="text-muted-foreground text-xs">Já está na última fase</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
