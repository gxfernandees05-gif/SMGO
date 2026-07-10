'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  Area,
  ComposedChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { CartaoGrafico, SemDados, TooltipCustomizado, propsEixo } from './base';
import { CORES_FASE, CORES_RISCO, corCategorica, GRADE } from './paleta';
import { formatarCompetencia, formatarMoedaCompacta, rotular } from '@/lib/formatadores';

type PorFase = { fase: string; total: number };
type PorSecretaria = {
  secretaria: string;
  sigla: string;
  total: number;
  planejamento: number;
  licitacao: number;
  execucao: number;
  concluido: number;
};
type Evolucao = { competencia: string; projetos_criados: number; submissoes_enviadas: number };
type PorRisco = { risco: string; total: number };
type PorBairro = { bairro: string; total: number };
type Ranking = { sigla: string; nome: string; valor_total: number; media_execucao: number };

export function GraficoPorFase({ dados }: { dados: PorFase[] }) {
  if (dados.length === 0) {
    return (
      <CartaoGrafico titulo="Projetos por fase">
        <SemDados />
      </CartaoGrafico>
    );
  }

  return (
    <CartaoGrafico titulo="Projetos por fase" descricao="Distribuição do portfólio">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={dados}
            dataKey="total"
            nameKey="fase"
            innerRadius="55%"
            outerRadius="80%"
            paddingAngle={2}
            stroke="none"
          >
            {dados.map((d) => (
              <Cell key={d.fase} fill={CORES_FASE[d.fase] ?? '#64748b'} />
            ))}
          </Pie>
          <Tooltip content={<TooltipCustomizado />} />
          <Legend
            verticalAlign="bottom"
            iconType="circle"
            iconSize={8}
            formatter={(v) => <span className="text-muted-foreground text-xs">{rotular(String(v))}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </CartaoGrafico>
  );
}

export function GraficoPorSecretaria({ dados }: { dados: PorSecretaria[] }) {
  const comProjetos = dados.filter((d) => d.total > 0).slice(0, 10);

  if (comProjetos.length === 0) {
    return (
      <CartaoGrafico titulo="Projetos por secretaria">
        <SemDados />
      </CartaoGrafico>
    );
  }

  return (
    <CartaoGrafico
      titulo="Projetos por secretaria"
      descricao="Empilhado por fase · 10 maiores"
      altura={320}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={comProjetos} margin={{ left: -20, right: 8, top: 8 }}>
          <CartesianGrid stroke={GRADE} vertical={false} />
          <XAxis dataKey="sigla" {...propsEixo} />
          <YAxis allowDecimals={false} {...propsEixo} />
          <Tooltip
            content={<TooltipCustomizado />}
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            formatter={(v) => <span className="text-muted-foreground text-xs">{rotular(String(v))}</span>}
          />
          <Bar dataKey="planejamento" stackId="f" fill={CORES_FASE.planejamento} name="planejamento" />
          <Bar dataKey="licitacao" stackId="f" fill={CORES_FASE.licitacao} name="licitacao" />
          <Bar dataKey="execucao" stackId="f" fill={CORES_FASE.execucao} name="execucao" />
          <Bar dataKey="concluido" stackId="f" fill={CORES_FASE.concluido} name="concluido" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </CartaoGrafico>
  );
}

export function GraficoEvolucao({ dados }: { dados: Evolucao[] }) {
  const serie = dados.map((d) => ({ ...d, mes: formatarCompetencia(d.competencia) }));

  return (
    <CartaoGrafico titulo="Evolução mensal" descricao="Últimos 12 meses" altura={280}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={serie} margin={{ left: -20, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="grad-submissoes" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRADE} vertical={false} />
          <XAxis dataKey="mes" {...propsEixo} />
          <YAxis allowDecimals={false} {...propsEixo} />
          <Tooltip content={<TooltipCustomizado />} cursor={{ stroke: GRADE }} />
          <Legend
            iconType="circle"
            iconSize={8}
            formatter={(v) => <span className="text-muted-foreground text-xs">{String(v)}</span>}
          />
          <Area
            type="monotone"
            dataKey="submissoes_enviadas"
            name="Submissões"
            stroke="#38bdf8"
            strokeWidth={2}
            fill="url(#grad-submissoes)"
          />
          <Line
            type="monotone"
            dataKey="projetos_criados"
            name="Projetos criados"
            stroke="#a78bfa"
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </CartaoGrafico>
  );
}

export function GraficoPorRisco({ dados }: { dados: PorRisco[] }) {
  if (dados.length === 0) {
    return (
      <CartaoGrafico titulo="Projetos por risco">
        <SemDados />
      </CartaoGrafico>
    );
  }

  return (
    <CartaoGrafico titulo="Projetos por risco" descricao="Classificação informada nas obras">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid stroke={GRADE} horizontal={false} />
          <XAxis type="number" allowDecimals={false} {...propsEixo} />
          <YAxis
            type="category"
            dataKey="risco"
            width={70}
            tickFormatter={(v) => rotular(String(v))}
            {...propsEixo}
          />
          <Tooltip content={<TooltipCustomizado />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
          <Bar dataKey="total" name="Projetos" radius={[0, 3, 3, 0]}>
            {dados.map((d) => (
              <Cell key={d.risco} fill={CORES_RISCO[d.risco] ?? '#64748b'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </CartaoGrafico>
  );
}

export function GraficoPorBairro({ dados }: { dados: PorBairro[] }) {
  const top = [...dados].sort((a, b) => b.total - a.total).slice(0, 8);

  if (top.length === 0) {
    return (
      <CartaoGrafico titulo="Projetos por bairro">
        <SemDados />
      </CartaoGrafico>
    );
  }

  return (
    <CartaoGrafico titulo="Projetos por bairro" descricao="8 bairros com mais projetos">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={top} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid stroke={GRADE} horizontal={false} />
          <XAxis type="number" allowDecimals={false} {...propsEixo} />
          <YAxis type="category" dataKey="bairro" width={110} {...propsEixo} />
          <Tooltip content={<TooltipCustomizado />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
          <Bar dataKey="total" name="Projetos" radius={[0, 3, 3, 0]}>
            {top.map((_, i) => (
              <Cell key={i} fill={corCategorica(i)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </CartaoGrafico>
  );
}

export function GraficoRankingSecretarias({ dados }: { dados: Ranking[] }) {
  const top = dados.filter((d) => d.valor_total > 0).slice(0, 8);

  if (top.length === 0) {
    return (
      <CartaoGrafico titulo="Ranking de secretarias">
        <SemDados mensagem="Nenhum valor contratado registrado." />
      </CartaoGrafico>
    );
  }

  return (
    <CartaoGrafico titulo="Ranking de secretarias" descricao="Por valor contratado">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={top} margin={{ left: -10, right: 8, top: 8 }}>
          <CartesianGrid stroke={GRADE} vertical={false} />
          <XAxis dataKey="sigla" {...propsEixo} />
          <YAxis tickFormatter={(v) => formatarMoedaCompacta(Number(v))} {...propsEixo} />
          <Tooltip
            content={
              <TooltipCustomizado
                formatador={(valor, nome) =>
                  nome === 'Valor contratado' ? formatarMoedaCompacta(Number(valor)) : String(valor)
                }
              />
            }
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
          />
          <Bar dataKey="valor_total" name="Valor contratado" radius={[3, 3, 0, 0]}>
            {top.map((_, i) => (
              <Cell key={i} fill={corCategorica(i)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </CartaoGrafico>
  );
}
