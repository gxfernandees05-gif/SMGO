'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Loader2, Mail, Plus } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { criarLinkPublico, enviarLinkPorEmail } from '@/app/actions/links';

type Opcao = { id: string; nome: string; sigla?: string };

export function DialogoNovoLink({
  forms,
  secretarias,
  baseUrl,
}: {
  forms: Opcao[];
  secretarias: Opcao[];
  baseUrl: string;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciar] = useTransition();

  const [formId, setFormId] = useState('');
  const [secretariaId, setSecretariaId] = useState('');
  const [descricao, setDescricao] = useState('');
  const [expiraEm, setExpiraEm] = useState('');
  const [maxUsos, setMaxUsos] = useState('');
  const [email, setEmail] = useState('');

  const [criado, setCriado] = useState<{ id: string; token: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [enviandoEmail, setEnviandoEmail] = useState(false);

  const url = criado ? `${baseUrl}/f/${criado.token}` : '';

  const criar = () => {
    if (!formId || !secretariaId) {
      toast.error('Escolha o formulário e a secretaria.');
      return;
    }

    iniciar(async () => {
      const r = await criarLinkPublico({
        form_id: formId,
        secretaria_id: secretariaId,
        descricao: descricao || undefined,
        expira_em: expiraEm || undefined,
        max_usos: maxUsos ? Number(maxUsos) : undefined,
      });

      if (!r.ok) {
        toast.error(r.erro);
        return;
      }

      setCriado(r.dados);
      router.refresh();

      // Se um e-mail foi informado, já dispara o convite.
      if (email.trim()) {
        const envio = await enviarLinkPorEmail(r.dados.id, email.trim());
        if (envio.ok) toast.success(`Link enviado para ${email.trim()}.`);
        else toast.error(`Link criado, mas o e-mail falhou: ${envio.erro}`);
      }
    });
  };

  const enviarEmail = () => {
    if (!criado) return;
    if (!email.trim()) {
      toast.error('Informe o e-mail do destinatário.');
      return;
    }
    setEnviandoEmail(true);
    void enviarLinkPorEmail(criado.id, email.trim()).then((r) => {
      setEnviandoEmail(false);
      if (r.ok) toast.success(`Link enviado para ${email.trim()}.`);
      else toast.error(r.erro);
    });
  };

  const copiar = async () => {
    await navigator.clipboard.writeText(url);
    setCopiado(true);
    toast.success('Link copiado.');
    setTimeout(() => setCopiado(false), 2000);
  };

  const fechar = () => {
    setAberto(false);
    // Só limpa depois da animação de saída, para não piscar o formulário.
    setTimeout(() => {
      setCriado(null);
      setFormId('');
      setSecretariaId('');
      setDescricao('');
      setExpiraEm('');
      setMaxUsos('');
      setEmail('');
    }, 200);
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? setAberto(true) : fechar())}>
      <DialogTrigger render={<Button />}>
        <Plus className="mr-1.5 size-4" />
        Novo link
      </DialogTrigger>

      <DialogContent>
        {criado ? (
          <>
            <DialogHeader>
              <DialogTitle>Link criado</DialogTitle>
              <DialogDescription>
                Envie este endereço ao responsável. Quem o tiver pode preencher o formulário em nome
                da secretaria — trate-o como uma senha.
              </DialogDescription>
            </DialogHeader>

            <div className="flex gap-2">
              <Input readOnly value={url} className="font-mono text-xs" />
              <Button variant="outline" size="icon" onClick={copiar} aria-label="Copiar link">
                {copiado ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
              </Button>
            </div>

            <div className="space-y-2 border-t pt-3">
              <Label htmlFor="email-envio">Enviar por e-mail (opcional)</Label>
              <div className="flex gap-2">
                <Input
                  id="email-envio"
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
              <DialogTitle>Novo link público</DialogTitle>
              <DialogDescription>
                Um link por formulário e secretaria. Os envios entram em análise antes de alimentar o
                painel.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Formulário</Label>
                <Select value={formId || undefined} onValueChange={(v) => setFormId(v ?? '')}>
                  <SelectTrigger className="w-full">
                    <SelectValue
                      placeholder="Selecione…"
                      opcoes={forms.map((f) => ({ valor: f.id, rotulo: f.nome }))}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {forms.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Secretaria</Label>
                <Select value={secretariaId || undefined} onValueChange={(v) => setSecretariaId(v ?? '')}>
                  <SelectTrigger className="w-full">
                    <SelectValue
                      placeholder="Selecione…"
                      opcoes={secretarias.map((s) => ({ valor: s.id, rotulo: `${s.sigla} — ${s.nome}` }))}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {secretarias.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.sigla} — {s.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="descricao">Descrição (opcional)</Label>
                <Input
                  id="descricao"
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Ex.: Levantamento 2026 — Obras de drenagem"
                  maxLength={200}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="email-criar">E-mail do responsável (opcional)</Label>
                <Input
                  id="email-criar"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Se preenchido, o link é enviado por e-mail ao criar"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="expira">Expira em (opcional)</Label>
                  <Input
                    id="expira"
                    type="date"
                    value={expiraEm}
                    onChange={(e) => setExpiraEm(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="max">Máximo de envios (opcional)</Label>
                  <Input
                    id="max"
                    type="number"
                    min={1}
                    value={maxUsos}
                    onChange={(e) => setMaxUsos(e.target.value)}
                    placeholder="ilimitado"
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={fechar} disabled={pendente}>
                Cancelar
              </Button>
              <Button onClick={criar} disabled={pendente}>
                {pendente && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Criar link
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
