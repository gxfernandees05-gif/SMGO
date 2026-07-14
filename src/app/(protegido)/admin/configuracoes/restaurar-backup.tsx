'use client';

import { useState } from 'react';
import { Loader2, TriangleAlert, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

type Resultado = { tabela: string; registros: number; ok: boolean; erro?: string };

export function RestaurarBackup() {
  const [aberto, setAberto] = useState(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [confirmacao, setConfirmacao] = useState('');
  const [pendente, setPendente] = useState(false);
  const [resultados, setResultados] = useState<Resultado[] | null>(null);

  const podeRestaurar = Boolean(arquivo) && confirmacao.trim().toUpperCase() === 'RESTAURAR' && !pendente;

  function reset() {
    setArquivo(null);
    setConfirmacao('');
    setResultados(null);
    setPendente(false);
  }

  async function restaurar() {
    if (!arquivo) return;
    setPendente(true);
    setResultados(null);
    try {
      // Envia o arquivo bruto: o servidor entende ZIP (completo) ou JSON.
      const resp = await fetch('/api/backup/restaurar', { method: 'POST', body: arquivo });
      const dados = await resp.json();

      if (!resp.ok) {
        toast.error(dados.erro ?? 'Falha na restauração.');
        setPendente(false);
        return;
      }

      setResultados(dados.resultados as Resultado[]);
      const anexos = dados.anexosRestaurados ? `, ${dados.anexosRestaurados} anexo(s)` : '';
      if (dados.ok) toast.success(`Restauração concluída: ${dados.totalGravados} registro(s)${anexos}.`);
      else toast.error('Restauração concluída, mas com falhas em algumas tabelas.');
    } catch {
      toast.error('Erro ao restaurar o backup.');
    } finally {
      setPendente(false);
    }
  }

  return (
    <Dialog
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        if (!v) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" className="w-full">
            <Upload className="size-4" />
            Restaurar backup (importar JSON)
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Restaurar backup</DialogTitle>
          <DialogDescription>Importa um arquivo de backup (JSON) gerado pelo sistema.</DialogDescription>
        </DialogHeader>

        <Alert variant="destructive">
          <TriangleAlert className="size-4" />
          <AlertDescription className="text-xs">
            A restauração faz um <strong>merge por id</strong>: insere o que falta e atualiza o que já
            existe — <strong>não apaga</strong> os dados atuais. Pode acionar regras do sistema.
            Recomenda-se gerar um backup antes.
          </AlertDescription>
        </Alert>

        <div className="grid gap-2">
          <Label htmlFor="bk-arquivo">Arquivo de backup</Label>
          <Input
            id="bk-arquivo"
            type="file"
            accept=".zip,.json,application/zip,application/json"
            onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="bk-confirm">
            Digite <span className="font-mono font-semibold">RESTAURAR</span> para confirmar
          </Label>
          <Input
            id="bk-confirm"
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
            placeholder="RESTAURAR"
            autoComplete="off"
          />
        </div>

        {resultados && (
          <div className="max-h-52 overflow-y-auto rounded-md border text-xs">
            <ul className="divide-border divide-y">
              {resultados
                .filter((r) => r.registros > 0 || !r.ok)
                .map((r) => (
                  <li key={r.tabela} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                    <span className="font-mono">{r.tabela}</span>
                    {r.ok ? (
                      <span className="text-emerald-600 tabular-nums">{r.registros} ✓</span>
                    ) : (
                      <span className="text-destructive truncate">falha: {r.erro}</span>
                    )}
                  </li>
                ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Fechar</DialogClose>
          <Button onClick={restaurar} disabled={!podeRestaurar}>
            {pendente && <Loader2 className="size-4 animate-spin" />}
            Restaurar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
