'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { useFormStatus } from 'react-dom';
import { ArrowLeft, Loader2, MailCheck, TriangleAlert } from 'lucide-react';

import { solicitarRedefinicao, type EstadoRedefinicao } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';

function Botao() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending && <Loader2 className="mr-2 size-4 animate-spin" />}
      Enviar link de redefinição
    </Button>
  );
}

export default function PaginaEsqueciSenha() {
  const [estado, acao] = useActionState<EstadoRedefinicao, FormData>(solicitarRedefinicao, {});
  const enviado = estado.enviado === true;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Redefinir senha</CardTitle>
            <CardDescription>
              Informe seu e-mail institucional e enviaremos um link para criar uma nova senha.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form action={acao} className="space-y-4">
              {estado.erro && (
                <Alert variant="destructive">
                  <TriangleAlert className="size-4" />
                  <AlertDescription>{estado.erro}</AlertDescription>
                </Alert>
              )}

              {enviado && (
                <Alert>
                  <MailCheck className="size-4" />
                  <AlertDescription>
                    Se houver uma conta com esse e-mail, o link chegará em instantes.
                  </AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" name="email" type="email" required autoFocus />
              </div>

              <Botao />
            </form>
          </CardContent>
        </Card>

        <Link
          href="/login"
          className="text-muted-foreground hover:text-foreground mt-6 flex items-center justify-center gap-1.5 text-sm"
        >
          <ArrowLeft className="size-3.5" />
          Voltar ao login
        </Link>
      </div>
    </main>
  );
}
