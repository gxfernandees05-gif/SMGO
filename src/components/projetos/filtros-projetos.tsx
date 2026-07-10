'use client';

import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, useTransition } from 'react';
import { Search, X } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export type OpcaoFiltro = { valor: string; rotulo: string };

type Props = {
  secretarias: OpcaoFiltro[];
  empresas: OpcaoFiltro[];
  bairros: OpcaoFiltro[];
  anos: number[];
};

const FASES: OpcaoFiltro[] = [
  { valor: 'planejamento', rotulo: 'Planejamento' },
  { valor: 'licitacao', rotulo: 'Licitação' },
  { valor: 'execucao', rotulo: 'Execução' },
  { valor: 'concluido', rotulo: 'Concluído' },
  { valor: 'paralisado', rotulo: 'Paralisado' },
  { valor: 'cancelado', rotulo: 'Cancelado' },
];

const RISCOS: OpcaoFiltro[] = [
  { valor: 'nenhum', rotulo: 'Sem risco' },
  { valor: 'baixo', rotulo: 'Baixo' },
  { valor: 'medio', rotulo: 'Médio' },
  { valor: 'alto', rotulo: 'Alto' },
];

const ORDENACAO: OpcaoFiltro[] = [
  { valor: 'recentes', rotulo: 'Mais recentes' },
  { valor: 'antigos', rotulo: 'Mais antigos' },
  { valor: 'atualizados', rotulo: 'Atualizados recentemente' },
  { valor: 'atraso', rotulo: 'Maior atraso' },
  { valor: 'valor', rotulo: 'Maior valor' },
  { valor: 'nome', rotulo: 'Nome (A–Z)' },
];

const TODOS = '__todos__';

export function FiltrosProjetos({ secretarias, empresas, bairros, anos }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const parametros = useSearchParams();
  const [, iniciarTransicao] = useTransition();

  const [busca, setBusca] = useState(parametros.get('busca') ?? '');

  const atualizar = useCallback(
    (chave: string, valor: string | null) => {
      const novos = new URLSearchParams(parametros.toString());

      if (!valor || valor === TODOS) novos.delete(chave);
      else novos.set(chave, valor);

      // Trocar um filtro invalida a página corrente.
      novos.delete('pagina');

      iniciarTransicao(() => router.replace(`${pathname}?${novos.toString()}`, { scroll: false }));
    },
    [parametros, pathname, router],
  );

  // Busca instantânea com debounce: evita uma navegação por tecla digitada.
  useEffect(() => {
    const atual = parametros.get('busca') ?? '';
    if (busca === atual) return;

    const timer = setTimeout(() => atualizar('busca', busca || null), 350);
    return () => clearTimeout(timer);
  }, [busca, parametros, atualizar]);

  const temFiltros = Array.from(parametros.keys()).some((k) => k !== 'pagina');

  const limpar = () => {
    setBusca('');
    iniciarTransicao(() => router.replace(pathname, { scroll: false }));
  };

  const seletor = (chave: string, placeholder: string, opcoes: OpcaoFiltro[]) => (
    <Select
      value={parametros.get(chave) ?? TODOS}
      onValueChange={(v) => atualizar(chave, v)}
    >
      <SelectTrigger className="w-full sm:w-44">
        <SelectValue
          placeholder={placeholder}
          opcoes={[{ valor: TODOS, rotulo: placeholder }, ...opcoes]}
        />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{placeholder}</SelectItem>
        {opcoes.map((o) => (
          <SelectItem key={o.valor} value={o.valor}>
            {o.rotulo}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="mb-4 space-y-3">
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome ou código do projeto…"
          className="pl-9"
          aria-label="Buscar projetos"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {seletor('fase', 'Todas as fases', FASES)}
        {seletor('secretaria', 'Todas as secretarias', secretarias)}
        {seletor('empresa', 'Todas as empresas', empresas)}
        {seletor('bairro', 'Todos os bairros', bairros)}
        {seletor('risco', 'Todos os riscos', RISCOS)}
        {seletor(
          'ano',
          'Todos os anos',
          anos.map((a) => ({ valor: String(a), rotulo: String(a) })),
        )}
        {seletor('ordem', 'Mais recentes', ORDENACAO)}

        {temFiltros && (
          <Button variant="ghost" size="sm" onClick={limpar}>
            <X className="mr-1 size-3.5" />
            Limpar
          </Button>
        )}
      </div>
    </div>
  );
}
