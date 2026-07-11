'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, LinkIcon, Loader2, Mail, RefreshCw, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { criarLinkDoProjeto, enviarLinkPorEmail } from '@/app/actions/links';

const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

/**
 * Gera links amarrados ao projeto a partir da própria página dele:
 *   · Atualizar a fase atual (mesmo formulário).
 *   · Avançar para a próxima fase (próximo formulário), levando as
 *     Informações Gerais pré-preenchidas.
 */
export function GerarLinkProjeto({
  projetoId,
  fase,
  baseUrl,
}: {
  projetoId: string;
  fase: string;
  baseUrl: string;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciar] = useTransition();

  const [criado, setCriado] = useState<{ id: string; token: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [email, setEmail] = useState('');
  const [enviandoEmail, setEnviandoEmail] = useState(false);

  const url = criado ? `${baseUrl}/f/${criado.token}` : '';

  const proximaFase =
    fase === 'planejamento' ? 'licitacao' : fase === 'licitacao' ? 'execucao' : null;
  const temFaseAtual = ['planejamento', 'licitacao', 'execucao'].includes(fase);

  const gerar = (tipo: 'atualizar' | 'proxima') =>
    iniciar(async () => {
      const r = await criarLinkDoProjeto(projetoId, tipo);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setCriado(r.dados);
      router.refresh();
    });

  const copiar = async () => {
    await navigator.clipboard.writeText(url);
    setCopiado(true);
    toast.success('Link copiado.');
    setTimeout(() => setCopiado(false), 2000);
  };

  const enviarEmail = () => {
    if (!criado || !email.trim()) {
      toast.error('Informe o e-mail.');
      return;
    }
    setEnviandoEmail(true);
    void enviarLinkPorEmail(criado.id, email.trim()).then((r) => {
      setEnviandoEmail(false);
      if (r.ok) toast.success(`Link enviado para ${email.trim()}.`);
      else toast.error(r.erro);
    });
  };

  const fechar = () => {
    setAberto(false);
    setTimeout(() => {
      setCriado(null);
      setEmail('');
    }, 200);
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? setAberto(true) : fechar())}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <LinkIcon className="mr-1.5 size-4" />
        Gerar link
      </DialogTrigger>

      <DialogContent>
        {criado ? (
          <>
            <DialogHeader>
              <DialogTitle>Link gerado</DialogTitle>
              <DialogDescription>
                Envie ao responsável. O envio por este link atualiza este projeto (após análise),
                não cria outro, e já traz as Informações Gerais preenchidas.
              </DialogDescription>
            </DialogHeader>

            <div className="flex gap-2">
              <Input readOnly value={url} className="font-mono text-xs" />
              <Button variant="outline" size="icon" onClick={copiar} aria-label="Copiar link">
                {copiado ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
              </Button>
            </div>

            <div className="space-y-2 border-t pt-3">
              <Label htmlFor="email-proj">Enviar por e-mail (opcional)</Label>
              <div className="flex gap-2">
                <Input
                  id="email-proj"
                  type="email"
                  placeholder="responsavel@secretaria.gov.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button variant="outline" onClick={enviarEmail} disabled={enviandoEmail || !email.trim()}>
                  {enviandoEmail ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
                </Button>
              </div>
            </div>

            <DialogFooter>
              <Button onClick={fechar}>Concluir</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Gerar link do projeto</DialogTitle>
              <DialogDescription>
                Um link amarrado a este projeto. Quem preencher atualiza o projeto (após análise) em
                vez de criar um novo.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              {temFaseAtual && (
                <button
                  type="button"
                  onClick={() => gerar('atualizar')}
                  disabled={pendente}
                  className="hover:bg-accent flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:opacity-50"
                >
                  <RefreshCw className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Atualizar a fase atual</p>
                    <p className="text-muted-foreground text-xs">
                      Corrigir ou completar os dados de {ROTULO_FASE[fase] ?? fase}.
                    </p>
                  </div>
                </button>
              )}

              {proximaFase ? (
                <button
                  type="button"
                  onClick={() => gerar('proxima')}
                  disabled={pendente}
                  className="hover:bg-accent flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:opacity-50"
                >
                  <ArrowRight className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Avançar para {ROTULO_FASE[proximaFase]}</p>
                    <p className="text-muted-foreground text-xs">
                      Abre o formulário de {ROTULO_FASE[proximaFase]} com as Informações Gerais já
                      preenchidas.
                    </p>
                  </div>
                </button>
              ) : (
                <p className="text-muted-foreground rounded-lg border border-dashed p-3 text-xs">
                  Este projeto já está na última fase (Execução) ou concluído — não há próxima fase a
                  gerar.
                </p>
              )}

              {pendente && (
                <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <Loader2 className="size-3.5 animate-spin" /> Gerando…
                </p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
