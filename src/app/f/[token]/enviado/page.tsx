import { CheckCircle2, Clock } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

export const metadata = {
  title: 'Formulário enviado — SMGO',
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ protocolo?: string }>;
};

export default async function PaginaEnviado({ searchParams }: Props) {
  const { protocolo } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-5 flex size-12 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
          <CheckCircle2 className="size-6" />
        </div>

        <h1 className="text-2xl font-semibold tracking-tight">Formulário enviado</h1>
        <p className="text-muted-foreground mt-2 text-sm text-pretty">
          Obrigado. Suas informações foram registradas com sucesso.
        </p>

        {protocolo && (
          <Card className="mt-6">
            <CardContent className="p-5">
              <p className="text-muted-foreground text-xs">Número de protocolo</p>
              <p className="mt-1 font-mono text-xl font-semibold">{protocolo}</p>
              <p className="text-muted-foreground mt-2 text-xs">
                Guarde este número. Ele identifica o seu envio.
              </p>
            </CardContent>
          </Card>
        )}

        <div className="text-muted-foreground mt-6 flex items-start gap-2 rounded-lg border p-3 text-left text-xs">
          <Clock className="mt-0.5 size-3.5 shrink-0" />
          <p className="text-pretty">
            O envio está <strong className="text-foreground">aguardando conferência</strong> da
            Secretaria Municipal de Grandes Obras. Após a validação, o projeto passa a integrar o
            painel de acompanhamento. Se algo precisar de ajuste, entraremos em contato pelo e-mail
            informado.
          </p>
        </div>

        <p className="text-muted-foreground mt-8 text-xs">
          Secretaria Municipal de Grandes Obras
        </p>
      </div>
    </main>
  );
}
