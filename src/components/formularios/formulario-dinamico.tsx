'use client';

import { useMemo, useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { Check, CloudUpload, Loader2, Send, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

import { CampoDinamico } from './campo-dinamico';
import { campoVisivel } from '@/lib/formularios/condicional';
import { construirEsquema, valoresIniciais } from '@/lib/formularios/zod';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';
import { useAutosave } from '@/hooks/use-autosave';
import { enviarSubmissao, salvarRascunho } from '@/app/actions/submissoes';
import { formatarRelativo } from '@/lib/formatadores';

type Props = {
  formId: string;
  formVersionId: string;
  formNome: string;
  versao: number;
  schema: SchemaFormulario;
  submissionId?: string;
  protocolo?: string;
  dadosIniciais?: ValoresFormulario;
  somenteLeitura?: boolean;
  /** Vincula a submissão a um projeto existente (atualização/avanço de fase). */
  projetoId?: string | null;
  /** Para onde ir após o envio. Padrão: a submissão do usuário. */
  redirecionarPara?: string;
};

function IndicadorAutosave({ estado, salvoEm }: { estado: string; salvoEm: Date | null }) {
  if (estado === 'salvando') {
    return (
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Loader2 className="size-3.5 animate-spin" /> Salvando…
      </span>
    );
  }
  if (estado === 'erro') {
    return (
      <span className="text-destructive flex items-center gap-1.5 text-xs">
        <TriangleAlert className="size-3.5" /> Falha ao salvar
      </span>
    );
  }
  if (estado === 'salvo' && salvoEm) {
    return (
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Check className="size-3.5 text-emerald-500" /> Salvo {formatarRelativo(salvoEm)}
      </span>
    );
  }
  return (
    <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
      <CloudUpload className="size-3.5" /> Salvamento automático
    </span>
  );
}

export function FormularioDinamico({
  formId,
  formVersionId,
  formNome,
  versao,
  schema,
  submissionId: submissionIdInicial,
  protocolo,
  dadosIniciais,
  somenteLeitura = false,
  projetoId,
  redirecionarPara,
}: Props) {
  const router = useRouter();
  const [submissionId, setSubmissionId] = useState(submissionIdInicial);
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);
  const [enviando, iniciarEnvio] = useTransition();

  const campos = useMemo(() => todosOsCampos(schema), [schema]);
  const esquema = useMemo(() => construirEsquema(schema), [schema]);

  const {
    control,
    handleSubmit,
    formState: { errors },
    setError,
    getValues,
  } = useForm<Record<string, unknown>>({
    resolver: zodResolver(esquema as never),
    defaultValues: valoresIniciais(schema, dadosIniciais),
    mode: 'onBlur',
  });

  // useWatch (em vez de watch()) re-renderiza somente o que observa —
  // necessário para reavaliar condicionais a cada digitação sem travar a UI.
  const valores = useWatch({ control }) as ValoresFormulario;

  const { estado, salvoEm } = useAutosave({
    valores,
    habilitado: !somenteLeitura,
    aoSalvar: async (v) => {
      const r = await salvarRascunho({
        formId,
        formVersionId,
        submissionId,
        dados: v,
        projetoId,
      });

      if (!r.ok) throw new Error(r.erro);
      // O id só existe depois do primeiro save — é ele que habilita o upload.
      if (!submissionId) setSubmissionId(r.dados.submissionId);
    },
  });

  const secoesOrdenadas = useMemo(
    () => [...schema.secoes].sort((a, b) => a.ordem - b.ordem),
    [schema],
  );

  const visiveis = useMemo(
    () => campos.filter((c) => campoVisivel(c, valores)),
    [campos, valores],
  );

  const obrigatoriosVisiveis = visiveis.filter((c) => c.obrigatorio);
  const preenchidos = obrigatoriosVisiveis.filter((c) => {
    const v = valores[c.chave];
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'string') return v.trim() !== '';
    return v !== null && v !== undefined;
  });

  const progresso = obrigatoriosVisiveis.length
    ? Math.round((preenchidos.length / obrigatoriosVisiveis.length) * 100)
    : 0;

  const confirmar = () => {
    if (!submissionId) {
      toast.error('Aguarde o salvamento do rascunho.');
      return;
    }
    setConfirmandoEnvio(true);
  };

  const executarEnvio = () => {
    if (!submissionId) return;

    iniciarEnvio(async () => {
      // Garante que o último keystroke chegou ao banco antes do envio: o
      // servidor valida o que ESTÁ gravado, não o que está na tela.
      const salvo = await salvarRascunho({ formId, formVersionId, submissionId, dados: getValues(), projetoId });
      if (!salvo.ok) {
        toast.error(salvo.erro);
        return;
      }

      const r = await enviarSubmissao(submissionId);

      if (!r.ok) {
        toast.error(r.erro);
        if (r.camposComErro) {
          for (const [chave, mensagem] of Object.entries(r.camposComErro)) {
            setError(chave, { type: 'server', message: mensagem });
          }
        }
        setConfirmandoEnvio(false);
        return;
      }

      toast.success(`Formulário enviado. Protocolo ${r.dados.protocolo}.`);
      router.push(redirecionarPara ?? `/minhas-submissoes/${submissionId}`);
      router.refresh();
    });
  };

  return (
    <form onSubmit={handleSubmit(confirmar)} className="space-y-6">
      {/* Cabeçalho fixo com progresso */}
      <div className="bg-background/80 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-10 -mx-1 border-b px-1 pt-1 pb-3 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{formNome}</h1>
            <div className="mt-1 flex items-center gap-2">
              <Badge variant="outline" className="text-xs">
                versão {versao}
              </Badge>
              {protocolo && (
                <Badge variant="secondary" className="font-mono text-xs">
                  {protocolo}
                </Badge>
              )}
              {!somenteLeitura && <IndicadorAutosave estado={estado} salvoEm={salvoEm} />}
            </div>
          </div>

          <div className="min-w-40 flex-1 sm:max-w-56">
            <div className="text-muted-foreground mb-1 flex justify-between text-xs">
              <span>Obrigatórios</span>
              <span>
                {preenchidos.length}/{obrigatoriosVisiveis.length}
              </span>
            </div>
            <Progress value={progresso} className="h-1.5" />
          </div>
        </div>
      </div>

      {secoesOrdenadas.map((secao, indice) => {
        const camposVisiveis = [...secao.campos]
          .sort((a, b) => a.ordem - b.ordem)
          .filter((c) => campoVisivel(c, valores));

        if (camposVisiveis.length === 0) return null;

        return (
          <Card key={secao.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="bg-primary/10 text-primary flex size-6 items-center justify-center rounded text-xs font-semibold">
                  {indice + 1}
                </span>
                {secao.titulo}
              </CardTitle>
              {secao.descricao && <CardDescription>{secao.descricao}</CardDescription>}
            </CardHeader>

            <CardContent>
              <div className="grid grid-cols-12 gap-x-4 gap-y-5">
                {camposVisiveis.map((campo) => (
                  <CampoDinamico
                    key={campo.id}
                    campo={campo}
                    control={control}
                    errors={errors}
                    desabilitado={somenteLeitura}
                    caminhoBase={submissionId}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}

      {!somenteLeitura && (
        <div className="flex justify-end gap-2 pb-8">
          <Button type="submit" disabled={enviando}>
            {enviando ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Send className="mr-1.5 size-4" />}
            Enviar formulário
          </Button>
        </div>
      )}

      <AlertDialog open={confirmandoEnvio} onOpenChange={setConfirmandoEnvio}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar este formulário?</AlertDialogTitle>
            <AlertDialogDescription>
              Após o envio o formulário não poderá mais ser editado. Um protocolo será gerado e a
              Secretaria de Grandes Obras será notificada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={enviando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                executarEnvio();
              }}
              disabled={enviando}
            >
              {enviando && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              Confirmar envio
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
