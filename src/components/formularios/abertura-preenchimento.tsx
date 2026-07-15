'use client';

import { useState, useTransition } from 'react';
import { FileClock, Loader2, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormularioGuiado } from './formulario-guiado';
import { excluirRascunho } from '@/app/actions/submissoes';
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';

type Props = {
  formId: string;
  formVersionId: string;
  formNome: string;
  schema: SchemaFormulario;
  projetoId?: string | null;
  redirecionarPara?: string;
  secretariaTravada?: { id: string; rotulo: string } | null;
  /** Rascunho em andamento do usuário para esta versão, se houver. */
  rascunho?: { id: string; dados: ValoresFormulario } | null;
  /** Valores para um preenchimento novo (sem rascunho): prefill da fase/secretaria. */
  iniciaisFresh: ValoresFormulario;
};

/**
 * Ao abrir um formulário com rascunho em andamento, oferece continuar de onde
 * parou ou excluir o rascunho e começar de novo. Sem rascunho, abre direto.
 */
export function AberturaPreenchimento({
  rascunho,
  iniciaisFresh,
  ...guiado
}: Props) {
  const [modo, setModo] = useState<'perguntar' | 'continuar' | 'novo'>(
    rascunho ? 'perguntar' : 'novo',
  );
  const [excluindo, iniciar] = useTransition();

  function excluir() {
    if (!rascunho) return;
    iniciar(async () => {
      const r = await excluirRascunho(rascunho.id);
      if (r.ok) {
        toast.success('Rascunho excluído. Comece o preenchimento do zero.');
        setModo('novo');
      } else {
        toast.error(r.erro);
      }
    });
  }

  if (modo === 'perguntar' && rascunho) {
    return (
      <Card className="mx-auto max-w-2xl">
        <CardContent className="p-6">
          <div className="flex items-start gap-3">
            <div className="bg-amber-500/10 text-amber-600 flex size-10 shrink-0 items-center justify-center rounded-lg">
              <FileClock className="size-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">Rascunho em andamento</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Você já iniciou o preenchimento de <strong>{guiado.formNome}</strong>. Deseja
                continuar de onde parou ou excluir o rascunho e começar de novo?
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={excluir} disabled={excluindo} className="text-destructive">
              {excluindo ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Excluir rascunho
            </Button>
            <Button onClick={() => setModo('continuar')} disabled={excluindo}>
              <Pencil className="size-4" />
              Continuar preenchimento
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <FormularioGuiado
      {...guiado}
      submissionId={modo === 'continuar' ? rascunho?.id : undefined}
      dadosIniciais={modo === 'continuar' ? rascunho?.dados : iniciaisFresh}
    />
  );
}
