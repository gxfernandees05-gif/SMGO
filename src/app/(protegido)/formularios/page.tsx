import Link from 'next/link';
import { ArrowRight, ClipboardList, FileWarning } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirUsuario } from '@/lib/auth';
import { formatarRelativo } from '@/lib/formatadores';

export const metadata = { title: 'Formulários' };

export default async function PaginaFormularios() {
  const perfil = await exigirUsuario();
  const supabase = await criarClienteServidor();

  // O RLS já limita form_versions à versão publicada para o usuário comum,
  // mas o filtro explícito mantém a consulta correta também para o admin.
  const { data: formularios } = await supabase
    .from('forms')
    .select('id, slug, nome, descricao, fase_alvo, ordem, form_versions!inner(id, versao, status)')
    .eq('ativo', true)
    .eq('form_versions.status', 'publicada')
    .order('ordem');

  const { data: rascunhos } = await supabase
    .from('submissions')
    .select('id, form_id, form_version_id, percentual_preenchimento, updated_at')
    .eq('created_by', perfil.id)
    .eq('status', 'rascunho');

  const rascunhoPorForm = new Map((rascunhos ?? []).map((r) => [r.form_id, r]));

  if (!formularios || formularios.length === 0) {
    return (
      <>
        <CabecalhoPagina titulo="Formulários" />
        <EstadoVazio
          icone={FileWarning}
          titulo="Nenhum formulário publicado"
          descricao="Assim que a administração publicar uma versão, ela aparecerá aqui."
        />
      </>
    );
  }

  return (
    <>
      <CabecalhoPagina
        titulo="Formulários"
        descricao="Selecione um formulário para preencher. Seu progresso é salvo automaticamente."
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {formularios.map((form) => {
          const versao = form.form_versions[0];
          const rascunho = rascunhoPorForm.get(form.id);

          return (
            <Card key={form.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base leading-snug">{form.nome}</CardTitle>
                  <Badge variant="outline" className="shrink-0 text-xs">
                    v{versao.versao}
                  </Badge>
                </div>
                {form.descricao && <CardDescription className="text-pretty">{form.descricao}</CardDescription>}
              </CardHeader>

              <CardContent className="mt-auto space-y-4">
                {rascunho && (
                  <div className="space-y-1.5">
                    <div className="text-muted-foreground flex items-center justify-between text-xs">
                      <span>Rascunho em andamento</span>
                      <span className="tabular-nums">{Math.round(rascunho.percentual_preenchimento)}%</span>
                    </div>
                    <Progress value={rascunho.percentual_preenchimento} className="h-1.5" />
                    <p className="text-muted-foreground text-[11px]">
                      Editado {formatarRelativo(rascunho.updated_at)}
                    </p>
                  </div>
                )}

                <Button className="w-full" variant={rascunho ? 'default' : 'outline'} render={<Link href={`/formularios/${form.slug}`} />}>
            {rascunho ? 'Continuar preenchimento' : 'Iniciar preenchimento'}
                    <ArrowRight className="ml-1.5 size-4" />
          </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <p className="text-muted-foreground mt-6 flex items-center gap-1.5 text-xs">
        <ClipboardList className="size-3.5" />
        Cada envio gera um protocolo. Formulários enviados não podem ser editados.
      </p>
    </>
  );
}
