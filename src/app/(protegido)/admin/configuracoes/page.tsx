import { Database, HardDriveDownload, Info, ShieldCheck } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { criarClienteServidor } from '@/lib/supabase/server';
import { formatarDataHora } from '@/lib/formatadores';
import { FormularioConfiguracoes } from './formulario-configuracoes';

export const metadata = { title: 'Configurações' };

export default async function PaginaConfiguracoes() {
  const supabase = await criarClienteServidor();

  const { data: configuracoes } = await supabase
    .from('configuracoes')
    .select('*')
    .order('categoria')
    .order('chave');

  const { data: ultimaAlteracao } = await supabase
    .from('configuracoes')
    .select('updated_at')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <>
      <CabecalhoPagina
        titulo="Configurações"
        descricao="Parâmetros operacionais do sistema. Toda alteração é registrada na auditoria."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <FormularioConfiguracoes configuracoes={configuracoes ?? []} />
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <ShieldCheck className="size-4" />
                Segurança
              </CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground space-y-2 text-xs">
              <p>Row Level Security ativo em todas as tabelas.</p>
              <p>Histórico e auditoria são append-only — nem o administrador pode alterá-los.</p>
              <p>Versões publicadas de formulário são imutáveis.</p>
              <p>Rate limit de 10 tentativas por minuto nas rotas de autenticação.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <HardDriveDownload className="size-4" />
                Backups
              </CardTitle>
              <CardDescription className="text-xs">
                Gerenciados pela infraestrutura do Supabase.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Alert>
                <Info className="size-4" />
                <AlertTitle className="text-xs">Onde configurar</AlertTitle>
                <AlertDescription className="text-xs">
                  Backups automáticos diários (PITR nos planos pagos) ficam em{' '}
                  <span className="font-mono">Dashboard → Database → Backups</span>. O sistema não
                  executa backup por conta própria: delegar isso ao provedor evita cópias
                  inconsistentes feitas pela aplicação.
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <Database className="size-4" />
                Estado
              </CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground space-y-1 text-xs">
              <p>{configuracoes?.length ?? 0} parâmetros configurados.</p>
              {ultimaAlteracao?.updated_at && (
                <p>Última alteração: {formatarDataHora(ultimaAlteracao.updated_at)}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
