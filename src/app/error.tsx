'use client';

import { useEffect } from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function Erro({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Em produção, encaminhe para o seu coletor (Sentry, Vercel Observability).
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <div className="bg-destructive/10 text-destructive mx-auto mb-5 flex size-12 items-center justify-center rounded-xl">
          <TriangleAlert className="size-6" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight">Algo deu errado</h1>
        <p className="text-muted-foreground mt-2 text-sm text-pretty">
          Ocorreu um erro inesperado. Nenhum dado foi perdido — rascunhos são salvos
          automaticamente.
        </p>

        {error.digest && (
          <p className="text-muted-foreground mt-3 font-mono text-xs">Código: {error.digest}</p>
        )}

        <Button onClick={reset} className="mt-6">
          <RotateCcw className="mr-1.5 size-4" />
          Tentar novamente
        </Button>
      </div>
    </main>
  );
}
