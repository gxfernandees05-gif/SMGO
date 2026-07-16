import { BookOpen, Database, Download, FileText, HardDriveDownload, Info, ShieldCheck } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import { formatarDataHora } from '@/lib/formatadores';
import type { Tables } from '@/types/database.types';
import { FormularioConfiguracoes } from './formulario-configuracoes';
import { RestaurarBackup } from './restaurar-backup';

export const metadata = { title: 'Configurações' };

export default async function PaginaConfiguracoes() {
  const perfil = await exigirAdmin();

  const { configuracoes, ultimaAlteracao } = await comUsuario(perfil.id, async (db) => ({
    configuracoes: await db.todas<Tables<'configuracoes'>>(
      'select * from public.configuracoes order by categoria, chave',
    ),
    ultimaAlteracao: await db.uma<{ updated_at: string }>(
      'select updated_at from public.configuracoes order by updated_at desc limit 1',
    ),
  }));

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
                <BookOpen className="size-4" />
                Manual do sistema
              </CardTitle>
              <CardDescription className="text-xs">
                Documentação completa de todas as funções (usuário e admin), em PDF.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" variant="outline" render={<a href="/api/manual" download />}>
                <FileText className="size-4" />
                Baixar manual (PDF)
              </Button>
            </CardContent>
          </Card>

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
                Baixar backup completo (ZIP)
              </Button>

              <RestaurarBackup />

              <p className="text-muted-foreground text-xs">
                Backup completo em ZIP: <span className="font-mono">dados.json</span> (todas as
                tabelas — secretarias, projetos, formulários, envios, empresas, usuários, links,
                histórico e configurações) <strong>+ os anexos do Storage</strong>. Guarde em local
                seguro — contém dados sensíveis.
              </p>

              <Alert>
                <Info className="size-4" />
                <AlertTitle className="text-xs">Backup da infraestrutura</AlertTitle>
                <AlertDescription className="text-xs">
                  Além deste, há backups automáticos diários (PITR nos planos pagos) do provedor em{' '}
                  <span className="font-mono">Dashboard → Database → Backups</span>.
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
