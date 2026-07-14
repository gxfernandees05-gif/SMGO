import Link from 'next/link';
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  FolderKanban,
  Gavel,
  HardHat,
  Plus,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirUsuario } from '@/lib/auth';
import { formatarData } from '@/lib/formatadores';

export const metadata = { title: 'Preenchimento' };

const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};
const ICONE_FASE: Record<string, LucideIcon> = {
  planejamento: ClipboardList,
  licitacao: Gavel,
  execucao: HardHat,
};

type Acao = {
  tipo: 'atualizar' | 'proxima';
  titulo: string;
  href: string;
  fechaEm: string | null;
  diasRestantes: number;
};

type ProjetoTarefa = {
  id: string;
  nome: string;
  codigo: string;
  fase: string;
  acoes: Acao[];
  urgencia: number;
};

function Prazo({ fechaEm, dias }: { fechaEm: string | null; dias: number }) {
  const cor =
    dias <= 1
      ? 'border-red-500/30 bg-red-500/10 text-red-600'
      : dias <= 3
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-600'
        : 'border-border bg-muted text-muted-foreground';

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${cor}`}
    >
      <CalendarClock className="size-3.5" />
      {fechaEm && `até ${formatarData(fechaEm)} · `}
      {dias} {dias === 1 ? 'dia' : 'dias'}
    </span>
  );
}

export default async function PaginaFormularios() {
  const perfil = await exigirUsuario();
  const supabase = await criarClienteServidor();

  const [coletas, forms, projetos] = await Promise.all([
    supabase.from('vw_coletas_abertas').select('*').order('fecha_em'),
    supabase.from('forms').select('id, slug, nome, fase_alvo').eq('ativo', true),
    supabase
      .from('projetos')
      .select('id, codigo, nome, fase')
      .eq('ativo', true)
      .order('created_at', { ascending: false }),
  ]);

  const abertas = coletas.data ?? [];
  const coletaPorFase = new Map(abertas.map((c) => [c.fase_alvo, c]));
  const formPorFase = new Map((forms.data ?? []).map((f) => [f.fase_alvo, f]));

  // Novo projeto: o usuário escolhe a fase inicial entre as que têm coleta
  // aberta (um projeto pode já nascer em Licitação ou Execução).
  const novasFases = ORDEM_FASES.map((fase) => {
    const form = formPorFase.get(fase);
    const coleta = coletaPorFase.get(fase);
    if (!form || !coleta) return null;
    return { fase, slug: form.slug, fechaEm: coleta.fecha_em, dias: coleta.dias_restantes ?? 0 };
  }).filter((f): f is NonNullable<typeof f> => f !== null);

  // Uma tarefa por projeto, com as ações disponíveis agrupadas.
  const projetosTarefas: ProjetoTarefa[] = [];
  for (const p of projetos.data ?? []) {
    const idx = ORDEM_FASES.indexOf(p.fase as (typeof ORDEM_FASES)[number]);
    if (idx < 0) continue;

    const acoes: Acao[] = [];

    const coletaAtual = coletaPorFase.get(p.fase);
    if (coletaAtual) {
      acoes.push({
        tipo: 'atualizar',
        titulo: 'Atualizar a fase atual',
        href: `/formularios/p/${p.id}/atualizar`,
        fechaEm: coletaAtual.fecha_em,
        diasRestantes: coletaAtual.dias_restantes ?? 0,
      });
    }

    const prox = ORDEM_FASES[idx + 1];
    const coletaProx = prox ? coletaPorFase.get(prox) : undefined;
    if (prox && coletaProx) {
      acoes.push({
        tipo: 'proxima',
        titulo: `Avançar para ${ROTULO_FASE[prox]}`,
        href: `/formularios/p/${p.id}/proxima`,
        fechaEm: coletaProx.fecha_em,
        diasRestantes: coletaProx.dias_restantes ?? 0,
      });
    }

    if (acoes.length > 0) {
      projetosTarefas.push({
        id: p.id,
        nome: p.nome,
        codigo: p.codigo,
        fase: p.fase,
        acoes,
        urgencia: Math.min(...acoes.map((a) => a.diasRestantes)),
      });
    }
  }

  // Mais urgentes primeiro.
  projetosTarefas.sort((a, b) => a.urgencia - b.urgencia);

  const nada = novasFases.length === 0 && projetosTarefas.length === 0;

  return (
    <>
      <CabecalhoPagina
        titulo="Preenchimento"
        descricao={`Bem-vindo, ${perfil.nome_completo || perfil.email}. Estes são os formulários abertos para a sua secretaria — o prazo de cada um está no cartão.`}
      />

      {nada ? (
        <EstadoVazio
          icone={abertas.length === 0 ? CalendarClock : ClipboardList}
          titulo={abertas.length === 0 ? 'Nenhuma coleta aberta' : 'Nada a preencher agora'}
          descricao={
            abertas.length === 0
              ? 'No momento não há formulário liberado para preenchimento. Você será avisado quando uma coleta abrir.'
              : 'A coleta aberta não corresponde à fase dos seus projetos. Aguarde uma coleta da fase correspondente.'
          }
        />
      ) : (
        <div className="space-y-5">
          {/* Novo projeto: escolha da fase inicial */}
          {novasFases.length > 0 && (
            <div className="rounded-xl border p-4">
              <div className="mb-3 flex items-center gap-3">
                <div className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
                  <Plus className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">Cadastrar novo projeto</p>
                  <p className="text-muted-foreground truncate text-xs">
                    Escolha a fase em que o projeto se encontra atualmente.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {novasFases.map((f) => {
                  const Icone = ICONE_FASE[f.fase] ?? ClipboardList;
                  return (
                    <Link
                      key={f.fase}
                      href={`/formularios/${f.slug}`}
                      className="group bg-card hover:border-primary/30 hover:bg-accent/40 flex flex-col gap-2 rounded-lg border px-3 py-2.5 transition-colors sm:flex-row sm:items-center sm:gap-3"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <div className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
                          <Icone className="size-4" />
                        </div>
                        <span className="truncate text-sm font-medium">
                          Iniciar em {ROTULO_FASE[f.fase] ?? f.fase}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 pl-[42px] sm:justify-end sm:pl-0">
                        <Prazo fechaEm={f.fechaEm} dias={f.dias} />
                        <span className="text-primary inline-flex shrink-0 items-center gap-1 text-sm font-medium">
                          Preencher
                          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Um cartão por projeto, com as ações agrupadas */}
          {projetosTarefas.length > 0 && (
            <div>
              <h2 className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
                Seus projetos
              </h2>
              <div className="space-y-3">
                {projetosTarefas.map((p) => (
                  <div key={p.id} className="rounded-xl border p-4">
                    <div className="mb-3 flex items-center gap-3">
                      <div className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
                        <FolderKanban className="size-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{p.nome}</p>
                        <p className="text-muted-foreground truncate text-xs">
                          <span className="font-mono">{p.codigo}</span> · Fase atual: {ROTULO_FASE[p.fase] ?? p.fase}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {p.acoes.map((a) => (
                        <Link
                          key={a.tipo}
                          href={a.href}
                          className="group bg-card hover:border-primary/30 hover:bg-accent/40 flex flex-col gap-2 rounded-lg border px-3 py-2.5 transition-colors sm:flex-row sm:items-center sm:gap-3"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <div
                              className={`flex size-8 shrink-0 items-center justify-center rounded-md ${
                                a.tipo === 'atualizar'
                                  ? 'bg-amber-500/10 text-amber-600'
                                  : 'bg-primary/10 text-primary'
                              }`}
                            >
                              {a.tipo === 'atualizar' ? (
                                <RefreshCw className="size-4" />
                              ) : (
                                <FolderKanban className="size-4" />
                              )}
                            </div>
                            <span className="truncate text-sm font-medium">{a.titulo}</span>
                          </div>
                          <div className="flex items-center justify-between gap-3 pl-[42px] sm:justify-end sm:pl-0">
                            <Prazo fechaEm={a.fechaEm} dias={a.diasRestantes} />
                            <span className="text-primary inline-flex shrink-0 items-center gap-1 text-sm font-medium">
                              Preencher
                              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                            </span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <p className="text-muted-foreground mt-6 flex items-center gap-1.5 text-xs">
        <ClipboardList className="size-3.5" />
        O preenchimento é guiado, salvo automaticamente, e gera um protocolo ao enviar.
      </p>
    </>
  );
}
