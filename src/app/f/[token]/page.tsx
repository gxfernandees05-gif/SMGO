import { LinkIcon, TriangleAlert } from 'lucide-react';

import { FormularioPublico } from '@/components/formularios/formulario-publico';
import { carregarFormularioPublico } from '@/app/actions/publico';

export const metadata = {
  title: 'Formulário — SMGO',
  robots: { index: false, follow: false },
};

// O token é secreto; nada aqui pode ser cacheado por um CDN compartilhado.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

function LinkInvalido({ motivo }: { motivo: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <div className="bg-destructive/10 text-destructive mx-auto mb-5 flex size-12 items-center justify-center rounded-xl">
          <TriangleAlert className="size-6" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight">Link indisponível</h1>
        <p className="text-muted-foreground mt-2 text-sm text-pretty">{motivo}</p>

        <p className="text-muted-foreground mt-6 flex items-center justify-center gap-1.5 text-xs">
          <LinkIcon className="size-3.5" />
          Solicite um novo link à Secretaria Municipal de Grandes Obras.
        </p>
      </div>
    </main>
  );
}

export default async function PaginaFormularioPublico({ params }: Props) {
  const { token } = await params;

  const resultado = await carregarFormularioPublico(token);

  // A própria função do banco explica o motivo: revogado, expirado, esgotado
  // ou inexistente. Repassamos sem inventar.
  if (!resultado.ok) return <LinkInvalido motivo={resultado.erro} />;

  return <FormularioPublico token={token} dados={resultado.dados} />;
}
