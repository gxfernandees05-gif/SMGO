import Link from 'next/link';
import { ArrowRight, CalendarClock, ClipboardList, FolderKanban, Plus, RefreshCw } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Badge } from '@/components/ui/badge';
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
};

export default async function PaginaFormularios() {
  const perfil = await exigirUsuario();
  const supabase = await criarClienteServidor();

  const [coletas, forms, projetos] = await Promise.all([
    supabase.from('vw_coletas_abertas').select('*').order('fecha_em'),
    supabase.from('forms').select('id, slug, nome, fase_alvo').eq('ativo', true),
    supabase.from('projetos').select('id, codigo, nome, fase').eq('ativo', true).order('created_at', { ascending: false }),
  ]);

  const abertas = coletas.data ?? [];
  const coletaPorFase = new Map(abertas.map((c) => [c.fase_alvo, c]));
  const formPorFase = new Map((forms.data ?? []).map((f) => [f.fase_alvo, f]));

  const tarefas: Tarefa[] = [];

  // Novo projeto: se a coleta de Planejamento estiver aberta.
  const formPlan = formPorFase.get('planejamento');
  if (coletaPorFase.has('planejamento') && formPlan) {
    tarefas.push({
      chave: 'novo',
      tipo: 'novo',
      titulo: 'Cadastrar novo projeto',
      descricao: 'Iniciar um projeto da sua secretaria (fase Planejamento).',
      href: `/formularios/${formPlan.slug}`,
    });
  }

  // Para cada projeto da secretaria: atualizar a fase atual e/ou avançar.
  for (const p of projetos.data ?? []) {
    const idx = ORDEM_FASES.indexOf(p.fase as (typeof ORDEM_FASES)[number]);
    if (idx < 0) continue;

    if (coletaPorFase.has(p.fase)) {
      tarefas.push({
        chave: `atu-${p.id}`,
        tipo: 'atualizar',
        titulo: `Atualizar ${p.nome}`,
        descricao: `${p.codigo} · ${ROTULO_FASE[p.fase] ?? p.fase}`,
        href: `/formularios/p/${p.id}/atualizar`,
      });
    }

    const prox = ORDEM_FASES[idx + 1];
    if (prox && coletaPorFase.has(prox)) {
      tarefas.push({
        chave: `avc-${p.id}`,
        tipo: 'proxima',
        titulo: `Avançar ${p.nome} para ${ROTULO_FASE[prox]}`,
        descricao: `${p.codigo} · Informações Gerais já preenchidas`,
        href: `/formularios/p/${p.id}/proxima`,
      });
    }
  }

  return (
    <>
      <CabecalhoPagina
        titulo="Preenchimento"
        descricao={`Bem-vindo, ${perfil.nome_completo || perfil.email}. Aqui estão os formulários abertos para preenchimento.`}
      />

      {abertas.length === 0 ? (
        <EstadoVazio
          icone={CalendarClock}
          titulo="Nenhuma coleta aberta"
          descricao="No momento não há formulário liberado para preenchimento. Você será avisado quando uma coleta abrir."
        />
      ) : (
        <>
          {/* Coletas abertas */}
          <div className="mb-6 space-y-3">
            {abertas.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4"
              >
                <div>
                  <span className="flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-500 uppercase">
                    <span className="size-1.5 rounded-full bg-amber-500" /> Coleta aberta
                  </span>
                  <p className="mt-1 font-semibold">{c.nome}</p>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {c.form_nome} · até {formatarData(c.fecha_em)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-2xl leading-none font-bold text-amber-500 tabular-nums">
                    {c.dias_restantes}
                  </p>
                  <p className="text-muted-foreground text-[11px] tracking-wide uppercase">
                    {c.dias_restantes === 1 ? 'dia restante' : 'dias restantes'}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Tarefas */}
          {tarefas.length === 0 ? (
            <EstadoVazio
              icone={ClipboardList}
              titulo="Nada a preencher agora"
              descricao="A coleta aberta não corresponde à fase dos seus projetos. Se precisar cadastrar um projeto novo, aguarde uma coleta de Planejamento."
            />
          ) : (
            <div className="space-y-2.5">
              {tarefas.map((t) => (
                <Link
                  key={t.chave}
                  href={t.href}
                  className="hover:bg-accent/40 flex items-center gap-3 rounded-xl border p-4 transition-colors"
                >
                  <div
                    className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
                      t.tipo === 'novo'
                        ? 'bg-muted text-muted-foreground'
                        : t.tipo === 'atualizar'
                          ? 'bg-amber-500/10 text-amber-500'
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
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.titulo}</p>
                    <p className="text-muted-foreground truncate text-xs">{t.descricao}</p>
                  </div>
                  <Badge variant="outline" className="shrink-0">
                    Preencher
                    <ArrowRight className="ml-1 size-3" />
                  </Badge>
                </Link>
              ))}
            </div>
          )}
        </>
      )}

      <p className="text-muted-foreground mt-6 flex items-center gap-1.5 text-xs">
        <ClipboardList className="size-3.5" />
        O preenchimento é guiado, salvo automaticamente, e gera um protocolo ao enviar.
      </p>
    </>
  );
}
