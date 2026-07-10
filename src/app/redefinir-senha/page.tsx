'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { Loader2, TriangleAlert } from 'lucide-react';

import { redefinirSenha, type EstadoLogin } from '@/app/actions/auth';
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
      Salvar nova senha
    </Button>
  );
}

export default function PaginaRedefinirSenha() {
  const [estado, acao] = useActionState<EstadoLogin, FormData>(redefinirSenha, {});

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Nova senha</CardTitle>
            <CardDescription>Escolha uma senha com pelo menos 8 caracteres.</CardDescription>
          </CardHeader>

          <CardContent>
            <form action={acao} className="space-y-4">
              {estado.erro && (
                <Alert variant="destructive">
                  <TriangleAlert className="size-4" />
                  <AlertDescription>{estado.erro}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="senha">Nova senha</Label>
                <Input id="senha" name="senha" type="password" autoComplete="new-password" required minLength={8} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmacao">Confirme a senha</Label>
                <Input
                  id="confirmacao"
                  name="confirmacao"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                />
              </div>

              <Botao />
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
