'use client';

import { useState, useTransition } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { salvarConfiguracao } from '@/app/actions/configuracoes';
import type { Tables } from '@/types/database.types';

type Config = Tables<'configuracoes'>;

/** jsonb -> texto editável. Strings perdem as aspas; o resto vira JSON. */
function paraTexto(valor: unknown): string {
  if (typeof valor === 'string') return valor;
  return JSON.stringify(valor);
}

export function FormularioConfiguracoes({ configuracoes }: { configuracoes: Config[] }) {
  const [pendente, iniciar] = useTransition();
  const [emEdicao, setEmEdicao] = useState<Record<string, string>>({});

  const porCategoria = configuracoes.reduce<Record<string, Config[]>>((acc, c) => {
    (acc[c.categoria] ??= []).push(c);
    return acc;
  }, {});

  const salvar = (chave: string) => {
    const valor = emEdicao[chave];
    if (valor === undefined) return;

    iniciar(async () => {
      const r = await salvarConfiguracao(chave, valor);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success('Configuração salva.');
      setEmEdicao((atual) => {
        const copia = { ...atual };
        delete copia[chave];
        return copia;
      });
    });
  };

  return (
    <div className="space-y-4">
      {Object.entries(porCategoria).map(([categoria, itens]) => (
        <Card key={categoria}>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium capitalize">{categoria}</CardTitle>
          </CardHeader>

          <CardContent className="space-y-4">
            {itens.map((c) => {
              const original = paraTexto(c.valor);
              const atual = emEdicao[c.chave] ?? original;
              const alterado = atual !== original;

              return (
                <div key={c.chave} className="space-y-1.5">
                  <Label htmlFor={c.chave} className="font-mono text-xs">
                    {c.chave}
                  </Label>
                  {c.descricao && <p className="text-muted-foreground text-xs">{c.descricao}</p>}

                  <div className="flex gap-2">
                    <Input
                      id={c.chave}
                      value={atual}
                      className="font-mono text-xs"
                      onChange={(e) =>
                        setEmEdicao((v) => ({ ...v, [c.chave]: e.target.value }))
                      }
                    />
                    <Button
                      size="sm"
                      variant={alterado ? 'default' : 'outline'}
                      disabled={!alterado || pendente}
                      onClick={() => salvar(c.chave)}
                    >
                      {pendente ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Check className="size-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
