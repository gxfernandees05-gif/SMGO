import { ShieldAlert } from 'lucide-react';
import { sair } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';

export default function PaginaBloqueado() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <div className="bg-destructive/10 text-destructive mx-auto mb-5 flex size-12 items-center justify-center rounded-xl">
          <ShieldAlert className="size-6" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight">Conta bloqueada</h1>
        <p className="text-muted-foreground mt-2 text-sm text-pretty">
          Seu acesso ao sistema foi suspenso. Entre em contato com o administrador da Secretaria
          Municipal de Grandes Obras para regularizar a situação.
        </p>

        <form action={sair} className="mt-6">
          <Button type="submit" variant="outline">
            Sair
          </Button>
        </form>
      </div>
    </main>
  );
}
