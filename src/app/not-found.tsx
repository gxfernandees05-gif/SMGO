import Link from 'next/link';
import { FileQuestion } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function NaoEncontrado() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <div className="bg-muted text-muted-foreground mx-auto mb-5 flex size-12 items-center justify-center rounded-xl">
          <FileQuestion className="size-6" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight">Página não encontrada</h1>
        <p className="text-muted-foreground mt-2 text-sm text-pretty">
          O endereço não existe ou você não tem permissão para acessá-lo.
        </p>

        <Button className="mt-6" render={<Link href="/inicio" />}>
          Voltar ao início
        </Button>
      </div>
    </main>
  );
}
