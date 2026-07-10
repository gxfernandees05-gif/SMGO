'use client';

import { useActionState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Suspense } from 'react';
import { HardHat, Loader2, TriangleAlert } from 'lucide-react';
import { useFormStatus } from 'react-dom';

import { entrar, type EstadoLogin } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';

function BotaoEntrar() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending && <Loader2 className="mr-2 size-4 animate-spin" />}
      Entrar
    </Button>
  );
}

function Formulario() {
  const parametros = useSearchParams();
  const proximo = parametros.get('proximo') ?? '';

  const [estado, acao] = useActionState<EstadoLogin, FormData>(entrar, {});

  return (
    <form action={acao} className="space-y-4">
      <input type="hidden" name="proximo" value={proximo} />

      {estado.erro && (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" />
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">E-mail institucional</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="nome@prefeitura.gov.br"
          required
          autoFocus
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="senha">Senha</Label>
          <Link href="/esqueci-senha" className="text-muted-foreground hover:text-foreground text-xs">
            Esqueci minha senha
          </Link>
        </div>
        <Input id="senha" name="senha" type="password" autoComplete="current-password" required />
      </div>

      <BotaoEntrar />
    </form>
  );
}

export default function PaginaLogin() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="bg-primary/10 text-primary mb-4 flex size-12 items-center justify-center rounded-xl">
            <HardHat className="size-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">SMGO</h1>
          <p className="text-muted-foreground mt-1 text-sm text-balance">
            Secretaria Municipal de Grandes Obras
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Acessar o sistema</CardTitle>
            <CardDescription>Use suas credenciais institucionais.</CardDescription>
          </CardHeader>
          <CardContent>
            {/* useSearchParams exige Suspense em páginas estáticas. */}
            <Suspense fallback={<div className="h-56" />}>
              <Formulario />
            </Suspense>
          </CardContent>
        </Card>

        <p className="text-muted-foreground mt-6 text-center text-xs">
          Acesso restrito a servidores autorizados. Todas as ações são registradas.
        </p>
      </div>
    </main>
  );
}
