import Link from 'next/link';
import { ArrowRight, CalendarClock, ClipboardList, FolderKanban, Plus, RefreshCw } from 'lucide-react';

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

type Tarefa = {
  chave: string;
  titulo: string;
  descricao: string;
  href: string;
  tipo: 'novo' | 'atualizar' | 'proxima';
  fechaEm: string | null;
  diasRestantes: number;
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
      {dias} {dias === 1 ? 'dia restante' : 'dias restantes'}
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

  const tarefas: Tarefa[] = [];

  // Novo projeto: se a coleta de Planejamento estiver aberta.
  const formPlan = formPorFase.get('planejamento');
  const coletaPlan = coletaPorFase.get('planejamento');
  if (coletaPlan && formPlan) {
    tarefas.push({
      chave: 'novo',
      tipo: 'novo',
      titulo: 'Cadastrar novo projeto',
      descricao: 'Iniciar um projeto da sua secretaria (fase Planejamento).',
      href: `/formularios/${formPlan.slug}`,
      fechaEm: coletaPlan.fecha_em,
      diasRestantes: coletaPlan.dias_restantes ?? 0,
    });
  }

  // Para cada projeto da secretaria: atualizar a fase atual e/ou avançar.
  for (const p of projetos.data ?? []) {
    const idx = ORDEM_FASES.indexOf(p.fase as (typeof ORDEM_FASES)[number]);
    if (idx < 0) continue;

    const coletaAtual = coletaPorFase.get(p.fase);
    if (coletaAtual) {
      tarefas.push({
        chave: `atu-${p.id}`,
        tipo: 'atualizar',
        titulo: `Atualizar ${p.nome}`,
        descricao: `${p.codigo} · ${ROTULO_FASE[p.fase] ?? p.fase}`,
        href: `/formularios/p/${p.id}/atualizar`,
        fechaEm: coletaAtual.fecha_em,
        diasRestantes: coletaAtual.dias_restantes ?? 0,
      });
    }

    const prox = ORDEM_FASES[idx + 1];
    const coletaProx = prox ? coletaPorFase.get(prox) : undefined;
    if (prox && coletaProx) {
      tarefas.push({
        chave: `avc-${p.id}`,
        tipo: 'proxima',
        titulo: `Avançar ${p.nome} para ${ROTULO_FASE[prox]}`,
        descricao: `${p.codigo} · Informações Gerais já preenchidas`,
        href: `/formularios/p/${p.id}/proxima`,
        fechaEm: coletaProx.fecha_em,
        diasRestantes: coletaProx.dias_restantes ?? 0,
      });
    }
  }

  // Mais urgentes primeiro.
  tarefas.sort((a, b) => a.diasRestantes - b.diasRestantes);

  return (
    <>
      <CabecalhoPagina
        titulo="Preenchimento"
        descricao={`Bem-vindo, ${perfil.nome_completo || perfil.email}. Estes são os formulários abertos para a sua secretaria — o prazo de cada um está no cartão.`}
      />

      {tarefas.length === 0 ? (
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
        <div className="space-y-2.5">
          {tarefas.map((t) => (
            <Link
              key={t.chave}
              href={t.href}
              className="group hover:border-primary/30 hover:bg-accent/40 flex flex-col gap-3 rounded-xl border p-4 transition-colors sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div
                  className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
                    t.tipo === 'novo'
                      ? 'bg-muted text-muted-foreground'
                      : t.tipo === 'atualizar'
                        ? 'bg-amber-500/10 text-amber-600'
                        : 'bg-primary/10 text-primary'
                  }`}
                >
                  {t.tipo === 'novo' ? (
                    <Plus className="size-5" />
                  ) : t.tipo === 'atualizar' ? (
                    <RefreshCw className="size-5" />
                  ) : (
                    <FolderKanban className="size-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{t.titulo}</p>
                  <p className="text-muted-foreground truncate text-xs">{t.descricao}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pl-[52px] sm:justify-end sm:pl-0">
                <Prazo fechaEm={t.fechaEm} dias={t.diasRestantes} />
                <span className="text-primary inline-flex shrink-0 items-center gap-1 text-sm font-medium">
                  Preencher
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      <p className="text-muted-foreground mt-6 flex items-center gap-1.5 text-xs">
        <ClipboardList className="size-3.5" />
        O preenchimento é guiado, salvo automaticamente, e gera um protocolo ao enviar.
      </p>
    </>
  );
}
