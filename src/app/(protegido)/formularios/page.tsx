import { CalendarClock, ClipboardList } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { NovoProjetoDialog, type FaseNovoProjeto } from '@/components/formularios/novo-projeto-dialog';
import {
  ProjetoAcoesDialog,
  type AcaoProjeto,
  type ProjetoTarefa,
} from '@/components/formularios/projeto-acoes-dialog';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';

export const metadata = { title: 'Preenchimento' };

const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

type ColetaAberta = { fase_alvo: string | null; fecha_em: string; dias_restantes: number };
type FormAtivo = { id: string; slug: string; nome: string; fase_alvo: string | null };
type ProjetoAtivo = { id: string; codigo: string; nome: string; fase: string };

export default async function PaginaFormularios() {
  const perfil = await exigirUsuario();

  // O RLS restringe a leitura aos projetos da secretaria do usuário.
  const { abertas, forms, projetos } = await comUsuario(perfil.id, async (db) => ({
    abertas: await db.todas<ColetaAberta>(
      'select fase_alvo, fecha_em, dias_restantes from public.vw_coletas_abertas order by fecha_em',
    ),
    forms: await db.todas<FormAtivo>('select id, slug, nome, fase_alvo from public.forms where ativo'),
    projetos: await db.todas<ProjetoAtivo>(
      'select id, codigo, nome, fase from public.projetos where ativo order by created_at desc',
    ),
  }));

  const coletaPorFase = new Map(abertas.map((c) => [c.fase_alvo, c]));
  const formPorFase = new Map(forms.map((f) => [f.fase_alvo, f]));

  // Novo projeto: um card por fase no seletor. O projeto nasce na fase escolhida;
  // fases sem coleta aberta ficam desabilitadas.
  const fasesNovo: FaseNovoProjeto[] = ORDEM_FASES.map((fase) => {
    const form = formPorFase.get(fase);
    const coleta = coletaPorFase.get(fase);
    return {
      fase,
      rotulo: ROTULO_FASE[fase] ?? fase,
      slug: form?.slug ?? null,
      aberto: Boolean(form && coleta),
      fechaEm: coleta?.fecha_em ?? null,
      dias: coleta?.dias_restantes ?? 0,
    };
  });
  const temNovo = fasesNovo.some((f) => f.aberto);

  // Um cartão por projeto; as ações abrem num seletor. O projeto só entra na
  // lista se tiver ao menos uma ação com coleta aberta.
  const projetosTarefas: ProjetoTarefa[] = [];
  for (const p of projetos) {
    const idx = ORDEM_FASES.indexOf(p.fase as (typeof ORDEM_FASES)[number]);
    if (idx < 0) continue;

    const acoes: AcaoProjeto[] = [];

    const cAtual = coletaPorFase.get(p.fase);
    acoes.push({
      tipo: 'atualizar',
      titulo: 'Atualizar a fase atual',
      href: `/formularios/p/${p.id}/atualizar`,
      aberto: Boolean(cAtual),
      fechaEm: cAtual?.fecha_em ?? null,
      dias: cAtual?.dias_restantes ?? 0,
    });

    const prox = ORDEM_FASES[idx + 1];
    if (prox) {
      const cProx = coletaPorFase.get(prox);
      acoes.push({
        tipo: 'proxima',
        titulo: `Avançar para ${ROTULO_FASE[prox]}`,
        href: `/formularios/p/${p.id}/proxima`,
        aberto: Boolean(cProx),
        fechaEm: cProx?.fecha_em ?? null,
        dias: cProx?.dias_restantes ?? 0,
      });
    }

    if (acoes.some((a) => a.aberto)) {
      projetosTarefas.push({
        id: p.id,
        nome: p.nome,
        codigo: p.codigo,
        faseRotulo: ROTULO_FASE[p.fase] ?? p.fase,
        acoes,
      });
    }
  }

  // Mais urgentes (menor prazo entre as ações abertas) primeiro.
  const menorPrazo = (t: ProjetoTarefa) =>
    Math.min(...t.acoes.filter((a) => a.aberto).map((a) => a.dias));
  projetosTarefas.sort((a, b) => menorPrazo(a) - menorPrazo(b));

  const nada = !temNovo && projetosTarefas.length === 0;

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
          {/* Novo projeto: cartão que abre o seletor de fase */}
          {temNovo && <NovoProjetoDialog fases={fasesNovo} />}

          {/* Um cartão por projeto; ações num seletor */}
          {projetosTarefas.length > 0 && (
            <div>
              <h2 className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
                Seus projetos
              </h2>
              <div className="space-y-3">
                {projetosTarefas.map((p) => (
                  <ProjetoAcoesDialog key={p.id} projeto={p} />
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
