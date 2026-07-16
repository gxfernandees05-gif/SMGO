'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, MessageSquare, Send } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { listarComentarios, publicarComentario } from '@/app/actions/consultas';
import { formatarRelativo } from '@/lib/formatadores';

export function Comentarios({ projetoId }: { projetoId: string }) {
  const queryClient = useQueryClient();
  const [texto, setTexto] = useState('');

  const chave = ['comentarios', projetoId];

  const { data, isLoading } = useQuery({
    queryKey: chave,
    queryFn: () => listarComentarios(projetoId),
  });

  const publicar = useMutation({
    mutationFn: async (conteudo: string) => {
      // A action roda como o usuário logado e o RLS exige
      // usuario_id = auth.uid(); 0 linhas inseridas vira erro aqui.
      const r = await publicarComentario(projetoId, conteudo);
      if (!r.ok) throw new Error(r.erro ?? 'Falha ao comentar.');
    },
    onSuccess: () => {
      setTexto('');
      queryClient.invalidateQueries({ queryKey: chave });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Falha ao comentar.'),
  });

  const enviar = () => {
    const conteudo = texto.trim();
    if (!conteudo) return;
    publicar.mutate(conteudo);
  };

  return (
    <Card>
      <CardContent className="space-y-5 p-5">
        <div className="space-y-2">
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escreva um comentário sobre este projeto…"
            rows={3}
            maxLength={2000}
            onKeyDown={(e) => {
              // Ctrl/Cmd+Enter envia, como em ferramentas de issue tracking.
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') enviar();
            }}
          />
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground text-xs">Ctrl + Enter para enviar</span>
            <Button size="sm" onClick={enviar} disabled={!texto.trim() || publicar.isPending}>
              {publicar.isPending ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <Send className="mr-1.5 size-3.5" />
              )}
              Comentar
            </Button>
          </div>
        </div>

        {isLoading && (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        )}

        {!isLoading && (data?.length ?? 0) === 0 && (
          <div className="text-muted-foreground flex flex-col items-center gap-2 py-8 text-center">
            <MessageSquare className="size-7 opacity-40" />
            <p className="text-sm">Nenhum comentário ainda.</p>
          </div>
        )}

        <ul className="space-y-4">
          {(data ?? []).map((c) => {
            const nome = c.profiles?.nome_completo || c.profiles?.email || 'Usuário';

            return (
              <li key={c.id} className="flex gap-3">
                <Avatar className="size-7 shrink-0">
                  <AvatarFallback className="text-[10px]">
                    {nome.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-medium">{nome}</span>
                    <span className="text-muted-foreground text-[11px]">
                      {formatarRelativo(c.created_at)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm whitespace-pre-wrap">{c.texto}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
