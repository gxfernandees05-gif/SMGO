'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { atualizarMeuPerfil } from '@/app/actions/perfil';
import { formatarTelefone } from '@/lib/validadores';
import type { Perfil } from '@/lib/auth';

export function FormularioPerfil({ perfil }: { perfil: Perfil }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();

  const [nome, setNome] = useState(perfil.nome_completo);
  const [cargo, setCargo] = useState(perfil.cargo ?? '');
  const [telefone, setTelefone] = useState(perfil.telefone ?? '');

  const alterado =
    nome !== perfil.nome_completo ||
    cargo !== (perfil.cargo ?? '') ||
    telefone !== (perfil.telefone ?? '');

  const salvar = () =>
    iniciar(async () => {
      const r = await atualizarMeuPerfil({ nome_completo: nome, cargo, telefone });
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success('Perfil atualizado.');
      router.refresh();
    });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">Dados pessoais</CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="nome">Nome completo</Label>
          <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="cargo">Cargo</Label>
            <Input id="cargo" value={cargo} onChange={(e) => setCargo(e.target.value)} maxLength={80} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="telefone">Telefone</Label>
            <Input
              id="telefone"
              value={formatarTelefone(telefone)}
              onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
              placeholder="(00) 00000-0000"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button onClick={salvar} disabled={!alterado || pendente}>
            {pendente ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Save className="mr-1.5 size-4" />
            )}
            Salvar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
