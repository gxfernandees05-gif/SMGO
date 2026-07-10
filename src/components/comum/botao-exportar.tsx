'use client';

import { useSearchParams } from 'next/navigation';
import { Download, FileSpreadsheet, FileText, FileType } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

type Formato = 'csv' | 'xlsx' | 'pdf';

const OPCOES: { formato: Formato; rotulo: string; Icone: typeof FileText }[] = [
  { formato: 'csv', rotulo: 'CSV', Icone: FileText },
  { formato: 'xlsx', rotulo: 'Excel', Icone: FileSpreadsheet },
  { formato: 'pdf', rotulo: 'PDF', Icone: FileType },
];

/**
 * Dispara o download da rota de exportação preservando os filtros atuais da
 * URL. A rota devolve o arquivo com Content-Disposition, então basta navegar
 * para ela — o navegador cuida do "salvar como".
 */
export function BotaoExportar({ entidade }: { entidade: 'projetos' | 'submissoes' }) {
  const searchParams = useSearchParams();

  function baixar(formato: Formato) {
    const params = new URLSearchParams(searchParams.toString());
    params.set('formato', formato);
    window.location.assign(`/api/exportar/${entidade}?${params.toString()}`);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm">
            <Download />
            Exportar
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        {OPCOES.map(({ formato, rotulo, Icone }) => (
          <DropdownMenuItem key={formato} onClick={() => baixar(formato)}>
            <Icone />
            {rotulo}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
