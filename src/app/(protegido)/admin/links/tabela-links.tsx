'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Ban, Check, Copy, Loader2, Mail, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { alternarLinkPublico, enviarLinkPorEmail } from '@/app/actions/links';
import { formatarData } from '@/lib/formatadores';

export type LinkLinha = {
  id: string;
  token: string;
  ativo: boolean;
  descricao: string | null;
  expira_em: string | null;
  max_usos: number | null;
  usos: number;
  created_at: string;
  form_nome: string;
  secretaria_sigla: string;
  envios: number;
};

/** Situação efetiva do link: `ativo` sozinho não conta a história toda. */
function situacao(l: LinkLinha): { rotulo: string; cor: string } {
  if (!l.ativo) return { rotulo: 'Revogado', cor: 'bg-red-500/10 text-red-400 border-red-500/20' };
  if (l.expira_em && new Date(l.expira_em) <= new Date())
    return { rotulo: 'Expirado', cor: 'bg-amber-500/10 text-amber-400 border-amber-500/20' };
  if (l.max_usos !== null && l.usos >= l.max_usos)
    return { rotulo: 'Esgotado', cor: 'bg-amber-500/10 text-amber-400 border-amber-500/20' };
  return { rotulo: 'Ativo', cor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' };
}

export function TabelaLinks({ links, baseUrl }: { links: LinkLinha[]; baseUrl: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [copiado, setCopiado] = useState<string | null>(null);

  const [envio, setEnvio] = useState<{ id: string; formNome: string } | null>(null);
  const [emailDestino, setEmailDestino] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviarPorEmail = () => {
    if (!envio) return;
    if (!emailDestino.trim()) {
      toast.error('Informe o e-mail.');
      return;
    }
    setEnviando(true);
    void enviarLinkPorEmail(envio.id, emailDestino.trim()).then((r) => {
      setEnviando(false);
      if (r.ok) {
        toast.success(`Link enviado para ${emailDestino.trim()}.`);
        setEnvio(null);
        setEmailDestino('');
      } else {
        toast.error(r.erro);
      }
    });
  };

  const copiar = async (token: string) => {
    await navigator.clipboard.writeText(`${baseUrl}/f/${token}`);
    setCopiado(token);
    toast.success('Link copiado.');
    setTimeout(() => setCopiado(null), 2000);
  };

  const alternar = (id: string, ativo: boolean) =>
    iniciar(async () => {
      const r = await alternarLinkPublico(id, ativo);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success(ativo ? 'Link reativado.' : 'Link revogado.');
      router.refresh();
    });

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Formulário</TableHead>
            <TableHead>Secretaria</TableHead>
            <TableHead>Situação</TableHead>
            <TableHead>Envios</TableHead>
            <TableHead>Expira</TableHead>
            <TableHead>Criado</TableHead>
            <TableHead className="w-32" />
          </TableRow>
        </TableHeader>

        <TableBody>
          {links.map((l) => {
            const s = situacao(l);

            return (
              <TableRow key={l.id}>
                <TableCell className="max-w-64">
                  <p className="truncate text-sm font-medium">{l.form_nome}</p>
                  {l.descricao && (
                    <p className="text-muted-foreground truncate text-xs">{l.descricao}</p>
                  )}
                  <p className="text-muted-foreground font-mono text-[10px]">
                    /f/{l.token.slice(0, 8)}…{l.token.slice(-4)}
                  </p>
                </TableCell>

                <TableCell>
                  <Badge variant="secondary">{l.secretaria_sigla}</Badge>
                </TableCell>

                <TableCell>
                  <Badge variant="outline" className={s.cor}>
                    {s.rotulo}
                  </Badge>
                </TableCell>

                <TableCell className="text-sm tabular-nums">
                  {l.envios}
                  {l.max_usos !== null && (
                    <span className="text-muted-foreground text-xs"> / {l.max_usos}</span>
                  )}
                </TableCell>

                <TableCell className="text-muted-foreground text-xs">
                  {l.expira_em ? formatarData(l.expira_em) : 'nunca'}
                </TableCell>

                <TableCell className="text-muted-foreground text-xs">
                  {formatarData(l.created_at)}
                </TableCell>

                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => copiar(l.token)}
                      aria-label="Copiar link"
                      disabled={!l.ativo}
                    >
                      {copiado === l.token ? (
                        <Check className="size-4 text-emerald-500" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setEnvio({ id: l.id, formNome: l.form_nome });
                        setEmailDestino('');
                      }}
                      aria-label="Enviar por e-mail"
                      disabled={!l.ativo}
                    >
                      <Mail className="size-4" />
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => alternar(l.id, !l.ativo)}
                      disabled={pendente}
                      aria-label={l.ativo ? 'Revogar link' : 'Reativar link'}
                    >
                      {pendente ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : l.ativo ? (
                        <Ban className="text-destructive size-4" />
                      ) : (
                        <RotateCcw className="size-4" />
                      )}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog open={envio !== null} onOpenChange={(v) => !v && setEnvio(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enviar link por e-mail</DialogTitle>
            <DialogDescription>
              O responsável recebe um convite com o link de <strong>{envio?.formNome}</strong>. No
              modo de teste do Resend, só é possível enviar para o e-mail da sua própria conta.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="email-envio-linha">E-mail do destinatário</Label>
            <Input
              id="email-envio-linha"
              type="email"
              value={emailDestino}
              onChange={(e) => setEmailDestino(e.target.value)}
              placeholder="responsavel@secretaria.gov.br"
              onKeyDown={(e) => e.key === 'Enter' && enviarPorEmail()}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEnvio(null)} disabled={enviando}>
              Cancelar
            </Button>
            <Button onClick={enviarPorEmail} disabled={enviando || !emailDestino.trim()}>
              {enviando ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Mail className="mr-1.5 size-4" />}
              Enviar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
