'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { criarClienteNavegador } from '@/lib/supabase/client';
import { formatarRelativo } from '@/lib/formatadores';
import { cn } from '@/lib/utils';

export function Notificacoes() {
  const supabase = useMemo(() => criarClienteNavegador(), []);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notificacoes'],
    refetchInterval: 60_000,
    queryFn: async () => {
      // O RLS já entrega só o que este usuário pode ver (as suas + broadcasts
      // administrativos), então não há filtro por usuario_id aqui.
      const { data, error } = await supabase
        .from('notificacoes')
        .select('id, tipo, titulo, mensagem, link, lida, created_at')
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) throw error;
      return data;
    },
  });

  const marcarLida = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('notificacoes')
        .update({ lida: true, lida_em: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notificacoes'] }),
  });

  const marcarTodas = useMutation({
    mutationFn: async () => {
      const naoLidas = (data ?? []).filter((n) => !n.lida).map((n) => n.id);
      if (naoLidas.length === 0) return;

      const { error } = await supabase
        .from('notificacoes')
        .update({ lida: true, lida_em: new Date().toISOString() })
        .in('id', naoLidas);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notificacoes'] }),
  });

  const naoLidas = (data ?? []).filter((n) => !n.lida).length;

  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon" className="relative" aria-label="Notificações" />}
      >
        <Bell className="size-4" />
        {naoLidas > 0 && (
          <Badge
            variant="destructive"
            className="absolute -top-0.5 -right-0.5 size-4 justify-center rounded-full p-0 text-[10px] tabular-nums"
          >
            {naoLidas > 9 ? '9+' : naoLidas}
          </Badge>
        )}
      </PopoverTrigger>

      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-medium">Notificações</p>
          {naoLidas > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => marcarTodas.mutate()}
              disabled={marcarTodas.isPending}
            >
              <CheckCheck className="mr-1 size-3.5" />
              Marcar todas
            </Button>
          )}
        </div>

        <ScrollArea className="h-80">
          {isLoading && (
            <div className="space-y-2 p-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          )}

          {!isLoading && (data?.length ?? 0) === 0 && (
            <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              <Bell className="size-8 opacity-40" />
              <p className="text-sm">Nenhuma notificação.</p>
            </div>
          )}

          <ul className="divide-border divide-y">
            {(data ?? []).map((n) => {
              const conteudo = (
                <div
                  className={cn(
                    'hover:bg-accent/50 flex gap-2.5 px-3 py-2.5 transition-colors',
                    !n.lida && 'bg-primary/5',
                  )}
                >
                  <span
                    className={cn(
                      'mt-1.5 size-1.5 shrink-0 rounded-full',
                      n.lida ? 'bg-transparent' : 'bg-primary',
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{n.titulo}</p>
                    <p className="text-muted-foreground line-clamp-2 text-xs">{n.mensagem}</p>
                    <p className="text-muted-foreground mt-1 text-[11px]">{formatarRelativo(n.created_at)}</p>
                  </div>
                </div>
              );

              return (
                <li key={n.id} onClick={() => !n.lida && marcarLida.mutate(n.id)}>
                  {n.link ? <Link href={n.link}>{conteudo}</Link> : conteudo}
                </li>
              );
            })}
          </ul>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
