'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { HardHat, Loader2, Save, Send } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { todosOsCampos, type ValoresFormulario } from '@/lib/formularios/tipos';
import { enviarFormularioPublico, type FormularioPublico as Dados } from '@/app/actions/publico';

/**
 * Rascunho no navegador.
 *
 * O fluxo público não tem usuário, então não há onde guardar rascunho no banco:
 * `submissions.created_by` é nulo e uma submissão anônima nunca é rascunho.
 * O localStorage cobre o caso real — a pessoa fecha a aba no meio de um
 * formulário de 34 campos e volta depois.
 */
function chaveRascunho(token: string) {
  return `smgo:rascunho:${token}`;
}

function lerRascunho(token: string): ValoresFormulario | null {
  if (typeof window === 'undefined') return null;
  try {
    const bruto = window.localStorage.getItem(chaveRascunho(token));
    return bruto ? (JSON.parse(bruto) as ValoresFormulario) : null;
  } catch {
    return null;
  }
}

export function FormularioPublico({ token, dados }: { token: string; dados: Dados }) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, iniciarEnvio] = useTransition();
  const [salvoEm, setSalvoEm] = useState<Date | null>(null);

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');

  const schema = dados.schema;
  const campos = useMemo(() => todosOsCampos(schema), [schema]);
  const esquema = useMemo(() => construirEsquema(schema), [schema]);

  const iniciais = useMemo(() => {
    // Prefill (Informações Gerais da fase anterior) é a base; o rascunho local,
    // se existir, tem prioridade — a pessoa pode ter começado a editar.
    const salvos = { ...dados.prefill, ...(lerRascunho(token) ?? {}) };
    // A secretaria vem do link e não é escolha de quem preenche.
    const campoSecretaria = campos.find((c) => c.config.fonte === 'secretarias');
    if (campoSecretaria) salvos[campoSecretaria.chave] = dados.secretaria.id;
    return valoresIniciais(schema, salvos);
  }, [schema, campos, token, dados.secretaria.id, dados.prefill]);

  const {
    control,
    handleSubmit,
    formState: { errors },
    setError,
    getValues,
  } = useForm<Record<string, unknown>>({
    resolver: zodResolver(esquema as never),
    defaultValues: iniciais,
    mode: 'onBlur',
  });

  const valores = useWatch({ control }) as ValoresFormulario;
  const serializado = JSON.stringify(valores);

  // Rascunho local, com debounce. Não sai do navegador.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        window.localStorage.setItem(chaveRascunho(token), serializado);
        setSalvoEm(new Date());
      } catch {
        // Modo privativo ou cota estourada: seguir sem rascunho é aceitável.
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [serializado, token]);

  const opcoesExternas = useMemo(
    () => ({
      bairros: dados.opcoes.bairros,
      empresas: dados.opcoes.empresas,
      secretarias: dados.opcoes.secretarias,
    }),
    [dados.opcoes],
  );

  const secoes = useMemo(() => [...schema.secoes].sort((a, b) => a.ordem - b.ordem), [schema]);

  const visiveis = campos.filter((c) => campoVisivel(c, valores));
  const obrigatorios = visiveis.filter((c) => c.obrigatorio);
  const preenchidos = obrigatorios.filter((c) => {
    const v = valores[c.chave];
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'string') return v.trim() !== '';
    return v !== null && v !== undefined;
  });
  const progresso = obrigatorios.length ? Math.round((preenchidos.length / obrigatorios.length) * 100) : 0;

  const abrirConfirmacao = () => {
    if (!nome.trim()) return toast.error('Informe seu nome.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast.error('Informe um e-mail válido.');
    setConfirmando(true);
  };

  const executarEnvio = () => {
    iniciarEnvio(async () => {
      const r = await enviarFormularioPublico({
        token,
        dados: getValues(),
        nome: nome.trim(),
        email: email.trim(),
      });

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

      // Enviado com sucesso: o rascunho local perdeu a função.
      try {
        window.localStorage.removeItem(chaveRascunho(token));
      } catch {}

      router.push(`/f/${token}/enviado?protocolo=${encodeURIComponent(r.dados.protocolo)}`);
    });
  };

  return (
    <form onSubmit={handleSubmit(abrirConfirmacao)} className="mx-auto max-w-4xl space-y-6 p-4 lg:p-6">
      <header className="border-b pb-4">
        <div className="mb-3 flex items-center gap-2.5">
          <div className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg">
            <HardHat className="size-4" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold">SMGO</p>
            <p className="text-muted-foreground text-[11px]">Secretaria Municipal de Grandes Obras</p>
          </div>
        </div>

        <h1 className="text-xl font-semibold tracking-tight">{dados.form_nome}</h1>

        {dados.projeto && (
          <p className="text-muted-foreground mt-1 text-sm">
            Continuação do projeto{' '}
            <strong className="text-foreground">{dados.projeto.nome}</strong>{' '}
            <span className="font-mono text-xs">({dados.projeto.codigo})</span>. As Informações
            Gerais já vêm preenchidas — confira e ajuste se necessário.
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{dados.secretaria.sigla}</Badge>
          <Badge variant="outline" className="text-xs">
            versão {dados.versao}
          </Badge>
          {salvoEm && (
            <span className="text-muted-foreground flex items-center gap-1 text-xs">
              <Save className="size-3" /> rascunho salvo neste navegador
            </span>
          )}
        </div>

        <div className="mt-3 max-w-xs">
          <div className="text-muted-foreground mb-1 flex justify-between text-xs">
            <span>Campos obrigatórios</span>
            <span>
              {preenchidos.length}/{obrigatorios.length}
            </span>
          </div>
          <Progress value={progresso} className="h-1.5" />
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quem está preenchendo</CardTitle>
          <CardDescription>
            Usado para contato caso a Secretaria de Grandes Obras precise confirmar alguma informação.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="_nome">
              Seu nome <span className="text-destructive">*</span>
            </Label>
            <Input id="_nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="_email">
              Seu e-mail <span className="text-destructive">*</span>
            </Label>
            <Input
              id="_email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nome@marica.rj.gov.br"
            />
          </div>
        </CardContent>
      </Card>

      {secoes.map((secao, i) => {
        const camposVisiveis = [...secao.campos]
          .sort((a, b) => a.ordem - b.ordem)
          .filter((c) => campoVisivel(c, valores));

        if (camposVisiveis.length === 0) return null;

        return (
          <Card key={secao.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="bg-primary/10 text-primary flex size-6 items-center justify-center rounded text-xs font-semibold">
                  {i + 1}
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
                    opcoesExternas={opcoesExternas}
                    caminhoBase={`publico/${token}`}
                    // A secretaria é determinada pelo link, não por quem preenche.
                    desabilitado={campo.config.fonte === 'secretarias'}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}

      <Alert>
        <AlertDescription className="text-xs">
          Após o envio, sua resposta passa por conferência da Secretaria Municipal de Grandes Obras
          antes de ser incorporada ao painel de projetos. Você receberá um número de protocolo.
        </AlertDescription>
      </Alert>

      <div className="flex justify-end pb-10">
        <Button type="submit" size="lg" disabled={enviando}>
          {enviando ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Send className="mr-1.5 size-4" />}
          Enviar formulário
        </Button>
      </div>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar este formulário?</AlertDialogTitle>
            <AlertDialogDescription>
              Não será possível editar depois do envio. Um protocolo será gerado e a Secretaria de
              Grandes Obras fará a conferência antes de publicar no painel.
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
    </form>
  );
}
