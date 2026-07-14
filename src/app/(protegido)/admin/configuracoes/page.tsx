import { Database, Download, HardDriveDownload, Info, ShieldCheck } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { criarClienteServidor } from '@/lib/supabase/server';
import { formatarDataHora } from '@/lib/formatadores';
import { FormularioConfiguracoes } from './formulario-configuracoes';
import { RestaurarBackup } from './restaurar-backup';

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
                Backup do sistema
              </CardTitle>
              <CardDescription className="text-xs">
                Exporte todos os dados num único arquivo, gerado pela aplicação.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button className="w-full" render={<a href="/api/backup" download />}>
                <Download className="size-4" />
                Baixar backup geral (JSON)
              </Button>

              <RestaurarBackup />

              <p className="text-muted-foreground text-xs">
                Inclui secretarias, projetos, formulários e versões, envios, empresas, usuários,
                links, notificações, histórico e configurações. Guarde o arquivo em local seguro — ele
                contém dados sensíveis.
              </p>

              <Alert>
                <Info className="size-4" />
                <AlertTitle className="text-xs">Backup da infraestrutura</AlertTitle>
                <AlertDescription className="text-xs">
                  Além deste, há backups automáticos diários (PITR nos planos pagos) do provedor em{' '}
                  <span className="font-mono">Dashboard → Database → Backups</span>. O backup do
                  sistema é uma cópia lógica dos dados (não inclui os arquivos do Storage).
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
