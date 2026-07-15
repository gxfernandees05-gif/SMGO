'use client';

import { useMemo, useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, CloudUpload, Loader2, Send, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';
import { useAutosave } from '@/hooks/use-autosave';
import { enviarSubmissao, salvarRascunho } from '@/app/actions/submissoes';
import { formatarRelativo } from '@/lib/formatadores';

type Props = {
  formId: string;
  formVersionId: string;
  formNome: string;
  schema: SchemaFormulario;
  submissionId?: string;
  dadosIniciais?: ValoresFormulario;
  projetoId?: string | null;
  redirecionarPara?: string;
  /**
   * Quando definido, o campo de secretaria fica travado nesta opção — o usuário
   * de secretaria não escolhe outra. O servidor também reforça isso.
   */
  secretariaTravada?: { id: string; rotulo: string } | null;
};

function Autosave({ estado, salvoEm }: { estado: string; salvoEm: Date | null }) {
  if (estado === 'salvando')
    return (
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Loader2 className="size-3.5 animate-spin" /> Salvando…
      </span>
    );
  if (estado === 'erro')
    return (
      <span className="text-destructive flex items-center gap-1.5 text-xs">
        <TriangleAlert className="size-3.5" /> Falha ao salvar
      </span>
    );
  if (estado === 'salvo' && salvoEm)
    return (
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Check className="size-3.5 text-emerald-500" /> Salvo {formatarRelativo(salvoEm)}
      </span>
    );
  return (
    <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
      <CloudUpload className="size-3.5" /> Salvamento automático
    </span>
  );
}

/**
 * Preenchimento guiado (passo a passo): uma seção por vez, com progresso.
 * Compartilha validação, autosave e envio com o formulário de página única.
 */
export function FormularioGuiado({
  formId,
  formVersionId,
  formNome,
  schema,
  submissionId: submissionIdInicial,
  dadosIniciais,
  projetoId,
  redirecionarPara,
  secretariaTravada,
}: Props) {
  const router = useRouter();

  // Campo de secretaria travado: exibe apenas a secretaria do próprio perfil.
  const opcoesExternas = secretariaTravada
    ? { secretarias: [{ valor: secretariaTravada.id, rotulo: secretariaTravada.rotulo }] }
    : undefined;
  const [submissionId, setSubmissionId] = useState(submissionIdInicial);
  const [passo, setPasso] = useState(0);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, iniciarEnvio] = useTransition();

  const esquema = useMemo(() => construirEsquema(schema), [schema]);

  // Data de preenchimento é sempre a data de hoje (local) e não é editável.
  const [hoje] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const iniciaisComData = { ...(dadosIniciais ?? {}), data_preenchimento: hoje } as ValoresFormulario;

  const {
    control,
    formState: { errors },
    setError,
    setValue,
    getValues,
    trigger,
  } = useForm<Record<string, unknown>>({
    resolver: zodResolver(esquema as never),
    defaultValues: valoresIniciais(schema, iniciaisComData),
    mode: 'onBlur',
  });

  const valores = useWatch({ control }) as ValoresFormulario;

  const { estado, salvoEm } = useAutosave({
    valores,
    habilitado: true,
    aoSalvar: async (v) => {
      const r = await salvarRascunho({ formId, formVersionId, submissionId, dados: v, projetoId });
      if (!r.ok) throw new Error(r.erro);
      if (!submissionId) setSubmissionId(r.dados.submissionId);
    },
  });

  // As seções são os passos. Cada uma tem ao menos um campo sempre visível nos
  // formulários oficiais, então não há passo vazio.
  const secoes = useMemo(() => [...schema.secoes].sort((a, b) => a.ordem - b.ordem), [schema]);
  const total = secoes.length;
  const secaoAtual = secoes[passo];

  const camposVisiveis = [...secaoAtual.campos]
    .sort((a, b) => a.ordem - b.ordem)
    .filter((c) => campoVisivel(c, valores));

  // Campo de empresa da seção (para o CNPJ preencher automaticamente).
  const campoEmpresa = camposVisiveis.find((c) => c.config.fonte === 'empresas');
  // Campo de endereço (para o mapa preencher a rua ao marcar o ponto).
  const campoEndereco = camposVisiveis.find(
    (c) => c.chave === 'endereco_referencia' || c.mapeia_projeto === 'endereco',
  );

  const ehUltimo = passo === total - 1;

  const avancar = async () => {
    // Valida só os campos visíveis deste passo antes de seguir.
    const chaves = camposVisiveis.map((c) => c.chave);
    const ok = await trigger(chaves);
    if (!ok) {
      toast.error('Verifique os campos destacados antes de continuar.');
      return;
    }
    if (ehUltimo) {
      setConfirmando(true);
    } else {
      setPasso((p) => Math.min(p + 1, total - 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const voltar = () => {
    setPasso((p) => Math.max(p - 1, 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const executarEnvio = () => {
    if (!submissionId) {
      toast.error('Aguarde o salvamento antes de enviar.');
      return;
    }
    iniciarEnvio(async () => {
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
        setConfirmando(false);
        return;
      }
      toast.success(`Formulário enviado. Protocolo ${r.dados.protocolo}.`);
      router.push(redirecionarPara ?? `/minhas-submissoes/${submissionId}`);
      router.refresh();
    });
  };

  return (
    <div className="mx-auto max-w-3xl">
      {/* Cabeçalho */}
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">{formNome}</h1>
        <Autosave estado={estado} salvoEm={salvoEm} />
      </div>

      {/* Barra de passos */}
      <div className="mt-3 flex gap-1.5">
        {secoes.map((s, i) => (
          <span
            key={s.id}
            className={`h-1.5 flex-1 rounded-full ${
              i < passo ? 'bg-emerald-500' : i === passo ? 'bg-primary' : 'bg-muted'
            }`}
          />
        ))}
      </div>

      <Card className="mt-5">
        <CardContent className="p-6">
          <p className="text-muted-foreground text-xs tracking-wide uppercase">
            Passo {passo + 1} de {total}
          </p>
          <h2 className="mt-1 mb-1 text-base font-semibold">{secaoAtual.titulo}</h2>
          {secaoAtual.descricao && (
            <p className="text-muted-foreground mb-4 text-sm">{secaoAtual.descricao}</p>
          )}

          <div className="mt-4 grid grid-cols-12 gap-x-4 gap-y-5">
            {camposVisiveis.map((campo) => (
              <CampoDinamico
                key={campo.id}
                campo={campo}
                control={control}
                errors={errors}
                caminhoBase={submissionId}
                opcoesExternas={opcoesExternas}
                desabilitado={
                  (Boolean(secretariaTravada) && campo.config.fonte === 'secretarias') ||
                  campo.chave === 'data_preenchimento'
                }
                permitirCriarEmpresa
                aoEncontrarEmpresa={
                  campo.tipo === 'cnpj' && campoEmpresa
                    ? (id) => setValue(campoEmpresa.chave, id, { shouldValidate: true, shouldDirty: true })
                    : undefined
                }
                aoResolverEndereco={
                  campo.tipo === 'coordenadas' && campoEndereco
                    ? (end) => setValue(campoEndereco.chave, end, { shouldValidate: true, shouldDirty: true })
                    : undefined
                }
              />
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Navegação */}
      <div className="mt-5 flex items-center justify-between gap-3 pb-10">
        <Button variant="ghost" onClick={voltar} disabled={passo === 0 || enviando}>
          <ArrowLeft className="mr-1.5 size-4" />
          Voltar
        </Button>

        <Button onClick={avancar} disabled={enviando}>
          {enviando ? (
            <Loader2 className="mr-1.5 size-4 animate-spin" />
          ) : ehUltimo ? (
            <Send className="mr-1.5 size-4" />
          ) : null}
          {ehUltimo ? 'Revisar e enviar' : 'Continuar'}
          {!ehUltimo && <ArrowRight className="ml-1.5 size-4" />}
        </Button>
      </div>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar este formulário?</AlertDialogTitle>
            <AlertDialogDescription>
              Depois do envio não será possível editar. Um protocolo será gerado e as informações
              entram no sistema.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={enviando}>Revisar</AlertDialogCancel>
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
    </div>
  );
}
