'use client';

import { useEffect, useState } from 'react';
import { Controller, useWatch, type Control, type FieldErrors } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useOpcoesDinamicas } from '@/hooks/use-opcoes-dinamicas';
import { useEmpresaPorCnpj } from '@/hooks/use-empresa-cnpj';
import { CriarEmpresaDialog } from './criar-empresa-dialog';
import { apenasDigitos, formatarCnpj, formatarTelefone } from '@/lib/validadores';
import { parseMoedaBR, formatarMoedaEntrada } from '@/lib/formatadores';
import { chaveTextoLivre, type CampoFormulario, type Coordenadas, type ArquivoAnexado } from '@/lib/formularios/tipos';
import { CampoCoordenadas } from './campo-coordenadas';
import { CampoArquivo } from './campo-arquivo';

type Props = {
  campo: CampoFormulario;
  control: Control<Record<string, unknown>>;
  errors: FieldErrors<Record<string, unknown>>;
  desabilitado?: boolean;
  /** Prefixo do caminho no Storage. Ver CampoArquivo. */
  caminhoBase?: string;
  /**
   * Opções por fonte, já resolvidas. Usadas no fluxo PÚBLICO, onde o papel
   * `anon` não tem acesso às tabelas e as listas chegam pela RPC.
   * Quando ausente, o campo busca sozinho (fluxo autenticado).
   */
  opcoesExternas?: Record<string, Array<{ valor: string; rotulo: string }>>;
  /** Permite cadastrar uma nova empresa direto do campo (fonte: empresas). */
  permitirCriarEmpresa?: boolean;
  /**
   * Chamado quando um CNPJ digitado resolve para uma empresa existente — o
   * formulário usa para vincular automaticamente o campo de empresa.
   */
  aoEncontrarEmpresa?: (empresaId: string) => void;
  /** Chamado com a rua ao marcar um ponto no mapa (preenche o endereço). */
  aoResolverEndereco?: (endereco: string) => void;
};

const CLASSES_LARGURA: Record<CampoFormulario['largura'], string> = {
  full: 'col-span-12',
  half: 'col-span-12 md:col-span-6',
  third: 'col-span-12 md:col-span-4',
};

const CLASSES_COLUNAS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
};

/**
 * Campo de moeda.
 *
 * O valor do formulário é um `number`; o que a pessoa digita é texto pt-BR
 * ("1.234,56"). Reformatar a cada tecla atrapalharia a digitação — "1," viraria
 * "1" e o cursor pularia. Por isso o texto vive num estado local.
 *
 * Não pode ser `defaultValue`: quando um rascunho é carregado, o valor muda
 * DEPOIS da montagem, e um input não-controlado ignoraria a mudança (o Base UI
 * avisa exatamente sobre isso). O efeito abaixo ressincroniza só quando o valor
 * externo diverge do que o texto representa — o que nunca acontece por
 * digitação, então não há laço.
 */
function EntradaMoeda({
  id,
  valor,
  onChange,
  onBlur,
  desabilitado,
  invalido,
}: {
  id: string;
  valor: number | null;
  onChange: (v: number | null) => void;
  onBlur: () => void;
  desabilitado?: boolean;
  invalido?: boolean;
}) {
  // Exibe com separador de milhar: 50000 -> "50.000,00".
  const [texto, setTexto] = useState(() => formatarMoedaEntrada(valor));

  useEffect(() => {
    if (parseMoedaBR(texto) !== valor) setTexto(formatarMoedaEntrada(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  return (
    <div className="relative">
      <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm">
        R$
      </span>
      <Input
        id={id}
        inputMode="decimal"
        className="pl-9"
        placeholder="0,00"
        disabled={desabilitado}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          onChange(parseMoedaBR(e.target.value));
        }}
        onBlur={() => {
          // Ao sair do campo, normaliza para "50.000,00".
          const n = parseMoedaBR(texto);
          if (n !== null) setTexto(formatarMoedaEntrada(n));
          onBlur();
        }}
        aria-invalid={invalido}
      />
    </div>
  );
}

function MensagemErro({ erro }: { erro: unknown }) {
  const mensagem =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message?: unknown }).message ?? '')
      : '';

  if (!mensagem) return null;
  return <p className="text-destructive text-xs">{mensagem}</p>;
}

export function CampoDinamico({
  campo,
  control,
  errors,
  desabilitado,
  caminhoBase,
  opcoesExternas,
  permitirCriarEmpresa,
  aoEncontrarEmpresa,
  aoResolverEndereco,
}: Props) {
  const erro = errors[campo.chave];
  const opcaoLivre = campo.opcoes.find((o) => o.permite_texto_livre);
  const podeCriarEmpresa =
    Boolean(permitirCriarEmpresa) && campo.config.fonte === 'empresas' && !desabilitado;

  // Campo de CNPJ ligado a empresa: busca a empresa e preenche o nome sozinho.
  const ehCampoCnpjEmpresa = campo.tipo === 'cnpj' && Boolean(permitirCriarEmpresa) && !desabilitado;
  const valorCampo = useWatch({ control, name: campo.chave });
  const cnpjDigitos = ehCampoCnpjEmpresa ? apenasDigitos(String(valorCampo ?? '')) : '';
  const { data: empresaCnpj, isFetching: buscandoEmpresa } = useEmpresaPorCnpj(
    cnpjDigitos,
    ehCampoCnpjEmpresa,
  );

  useEffect(() => {
    if (ehCampoCnpjEmpresa && empresaCnpj?.id && aoEncontrarEmpresa) {
      aoEncontrarEmpresa(empresaCnpj.id);
    }
  }, [ehCampoCnpjEmpresa, empresaCnpj?.id, aoEncontrarEmpresa]);

  // No fluxo público as opções já vieram prontas; não há query a fazer.
  const externas = campo.config.fonte ? opcoesExternas?.[campo.config.fonte] : undefined;
  const { data: opcoesDinamicas, isLoading: buscando } = useOpcoesDinamicas(
    externas ? undefined : campo.config.fonte,
  );

  const carregandoOpcoes = !externas && buscando;

  const opcoes = campo.config.fonte
    ? (externas ?? opcoesDinamicas ?? []).map((o) => ({ ...o, permite_texto_livre: false }))
    : campo.opcoes;

  const colunas = CLASSES_COLUNAS[campo.config.colunas ?? 1] ?? CLASSES_COLUNAS[1];

  return (
    <div className={cn(CLASSES_LARGURA[campo.largura], 'space-y-2')}>
      <Label htmlFor={campo.chave} className="text-sm font-medium">
        {campo.label}
        {campo.obrigatorio && <span className="text-destructive ml-1">*</span>}
      </Label>

      {campo.ajuda && <p className="text-muted-foreground text-xs">{campo.ajuda}</p>}

      <Controller
        name={campo.chave}
        control={control}
        render={({ field }) => {
          switch (campo.tipo) {
            case 'texto_longo':
              return (
                <Textarea
                  id={campo.chave}
                  rows={campo.config.linhas ?? 4}
                  maxLength={campo.config.maxLength}
                  placeholder={campo.placeholder ?? ''}
                  disabled={desabilitado}
                  value={(field.value as string) ?? ''}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  aria-invalid={Boolean(erro)}
                />
              );

            case 'cnpj':
              return (
                <div>
                  <Input
                    id={campo.chave}
                    inputMode="numeric"
                    placeholder="00.000.000/0000-00"
                    disabled={desabilitado}
                    value={formatarCnpj((field.value as string) ?? '')}
                    // Guardamos formatado; o servidor normaliza para dígitos.
                    onChange={(e) => field.onChange(formatarCnpj(e.target.value))}
                    onBlur={field.onBlur}
                    aria-invalid={Boolean(erro)}
                  />

                  {/* Autopreenchimento por CNPJ (empresa já cadastrada). */}
                  {ehCampoCnpjEmpresa && cnpjDigitos.length === 14 && (
                    <>
                      {buscandoEmpresa ? (
                        <p className="text-muted-foreground mt-1.5 text-xs">Buscando empresa…</p>
                      ) : empresaCnpj ? (
                        <p className="mt-1.5 text-xs text-emerald-600">
                          ✓ {empresaCnpj.razao_social}
                          {empresaCnpj.nome_fantasia ? ` — ${empresaCnpj.nome_fantasia}` : ''}
                        </p>
                      ) : (
                        <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                          <span>Empresa não cadastrada.</span>
                          {permitirCriarEmpresa && aoEncontrarEmpresa && (
                            <CriarEmpresaDialog
                              cnpjInicial={formatarCnpj(cnpjDigitos)}
                              rotulo="Cadastrar esta empresa"
                              onCriada={aoEncontrarEmpresa}
                            />
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );

            case 'telefone':
              return (
                <Input
                  id={campo.chave}
                  inputMode="tel"
                  placeholder="(00) 00000-0000"
                  disabled={desabilitado}
                  value={formatarTelefone((field.value as string) ?? '')}
                  onChange={(e) => field.onChange(formatarTelefone(e.target.value))}
                  onBlur={field.onBlur}
                  aria-invalid={Boolean(erro)}
                />
              );

            case 'moeda':
              return (
                <EntradaMoeda
                  id={campo.chave}
                  valor={(field.value as number | null) ?? null}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  desabilitado={desabilitado}
                  invalido={Boolean(erro)}
                />
              );

            case 'percentual':
              return (
                <div className="relative">
                  <Input
                    id={campo.chave}
                    type="number"
                    inputMode="decimal"
                    className="pr-9"
                    min={campo.config.min ?? 0}
                    max={campo.config.max ?? 100}
                    step={campo.config.step ?? 0.01}
                    placeholder="0,00"
                    disabled={desabilitado}
                    value={(field.value as number | null) ?? ''}
                    onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                    onBlur={field.onBlur}
                    aria-invalid={Boolean(erro)}
                  />
                  <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm">
                    %
                  </span>
                </div>
              );

            case 'inteiro':
            case 'decimal':
              return (
                <Input
                  id={campo.chave}
                  type="number"
                  min={campo.config.min}
                  max={campo.config.max}
                  step={campo.tipo === 'inteiro' ? 1 : (campo.config.step ?? 0.01)}
                  placeholder={campo.placeholder ?? ''}
                  disabled={desabilitado}
                  value={(field.value as number | null) ?? ''}
                  onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                  onBlur={field.onBlur}
                  aria-invalid={Boolean(erro)}
                />
              );

            case 'data':
              return (
                <Input
                  id={campo.chave}
                  type="date"
                  disabled={desabilitado}
                  value={(field.value as string) ?? ''}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  aria-invalid={Boolean(erro)}
                />
              );

            case 'booleano':
              return (
                <div className="flex items-center gap-2 pt-1">
                  <Checkbox
                    id={campo.chave}
                    disabled={desabilitado}
                    checked={Boolean(field.value)}
                    onCheckedChange={(v) => field.onChange(v === true)}
                  />
                  <Label htmlFor={campo.chave} className="text-muted-foreground text-sm font-normal">
                    {campo.placeholder ?? 'Sim'}
                  </Label>
                </div>
              );

            case 'select': {
              if (carregandoOpcoes) return <Skeleton className="h-9 w-full" />;

              return (
                <div>
                  <Select
                    disabled={desabilitado}
                    value={(field.value as string) || undefined}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger id={campo.chave} className="w-full" aria-invalid={Boolean(erro)}>
                      {/* `opcoes` resolve o rótulo: sem isso o uuid apareceria cru. */}
                      <SelectValue placeholder={campo.placeholder ?? 'Selecione…'} opcoes={opcoes} />
                    </SelectTrigger>
                    <SelectContent>
                      {opcoes.map((o) => (
                        <SelectItem key={o.valor} value={o.valor}>
                          {o.rotulo}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {podeCriarEmpresa && (
                    <div className="mt-1.5">
                      <CriarEmpresaDialog onCriada={(id) => field.onChange(id)} />
                    </div>
                  )}
                </div>
              );
            }

            case 'radio':
              return (
                <RadioGroup
                  disabled={desabilitado}
                  value={(field.value as string) ?? ''}
                  onValueChange={field.onChange}
                  className={cn('grid gap-2', colunas)}
                >
                  {opcoes.map((o) => (
                    <div key={o.valor} className="flex items-center gap-2">
                      <RadioGroupItem value={o.valor} id={`${campo.chave}-${o.valor}`} />
                      <Label
                        htmlFor={`${campo.chave}-${o.valor}`}
                        className="cursor-pointer text-sm font-normal"
                      >
                        {o.rotulo}
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              );

            case 'checkbox': {
              const marcados = (field.value as string[]) ?? [];

              return (
                <div className={cn('grid gap-2', colunas)}>
                  {opcoes.map((o) => (
                    <div key={o.valor} className="flex items-center gap-2">
                      <Checkbox
                        id={`${campo.chave}-${o.valor}`}
                        disabled={desabilitado}
                        checked={marcados.includes(o.valor)}
                        onCheckedChange={(v) =>
                          field.onChange(
                            v === true
                              ? [...marcados, o.valor]
                              : marcados.filter((m) => m !== o.valor),
                          )
                        }
                      />
                      <Label
                        htmlFor={`${campo.chave}-${o.valor}`}
                        className="cursor-pointer text-sm font-normal"
                      >
                        {o.rotulo}
                      </Label>
                    </div>
                  ))}
                </div>
              );
            }

            case 'coordenadas':
              return (
                <CampoCoordenadas
                  valor={(field.value as Coordenadas | null) ?? null}
                  onChange={field.onChange}
                  desabilitado={desabilitado}
                  aoEndereco={aoResolverEndereco}
                />
              );

            case 'arquivo':
              return (
                <CampoArquivo
                  valor={(field.value as ArquivoAnexado[]) ?? []}
                  onChange={field.onChange}
                  config={campo.config}
                  caminhoBase={caminhoBase}
                  desabilitado={desabilitado}
                />
              );

            default:
              return (
                <Input
                  id={campo.chave}
                  maxLength={campo.config.maxLength}
                  placeholder={campo.placeholder ?? ''}
                  disabled={desabilitado}
                  value={(field.value as string) ?? ''}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  aria-invalid={Boolean(erro)}
                />
              );
          }
        }}
      />

      <MensagemErro erro={erro} />

      {/* Caixa de texto que acompanha a opção "Outro". */}
      {opcaoLivre && (
        <Controller
          name={campo.chave}
          control={control}
          render={({ field: campoPrincipal }) => {
            const selecionado = campoPrincipal.value;
            const marcou = Array.isArray(selecionado)
              ? selecionado.includes(opcaoLivre.valor)
              : selecionado === opcaoLivre.valor;

            if (!marcou) return <span className="hidden" />;

            return (
              <Controller
                name={chaveTextoLivre(campo.chave)}
                control={control}
                render={({ field }) => (
                  <div className="space-y-1 pt-1">
                    <Input
                      placeholder={`Especifique: ${opcaoLivre.rotulo}`}
                      maxLength={200}
                      disabled={desabilitado}
                      value={(field.value as string) ?? ''}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                    <MensagemErro erro={errors[chaveTextoLivre(campo.chave)]} />
                  </div>
                )}
              />
            );
          }}
        />
      )}
    </div>
  );
}
