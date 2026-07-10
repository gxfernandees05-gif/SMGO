import type { LucideIcon } from 'lucide-react';

export function EstadoVazio({
  icone: Icone,
  titulo,
  descricao,
  acao,
}: {
  icone: LucideIcon;
  titulo: string;
  descricao?: string;
  acao?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-16 text-center">
      <div className="bg-muted text-muted-foreground mb-4 flex size-12 items-center justify-center rounded-full">
        <Icone className="size-5" />
      </div>
      <h3 className="text-sm font-medium">{titulo}</h3>
      {descricao && <p className="text-muted-foreground mt-1 max-w-sm text-sm text-pretty">{descricao}</p>}
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
