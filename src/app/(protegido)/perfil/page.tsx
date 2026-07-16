import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import { formatarDataHora, rotular } from '@/lib/formatadores';
import { FormularioPerfil } from './formulario-perfil';

export const metadata = { title: 'Meu perfil' };

export default async function PaginaPerfil() {
  const perfil = await exigirUsuario();

  const secretaria = perfil.secretaria_id
    ? await comUsuario(perfil.id, (db) =>
        db.uma<{ nome: string; sigla: string }>(
          'select nome, sigla from public.secretarias where id = $1',
          [perfil.secretaria_id],
        ),
      )
    : null;

  return (
    <div className="mx-auto max-w-2xl">
      <CabecalhoPagina titulo="Meu perfil" descricao="Seus dados no sistema." />

      <div className="space-y-4">
        <FormularioPerfil perfil={perfil} />

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Vínculo institucional</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-muted-foreground text-xs">E-mail</dt>
                <dd className="mt-0.5">{perfil.email}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Papel</dt>
                <dd className="mt-0.5">
                  <Badge variant="secondary">{rotular(perfil.role)}</Badge>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Secretaria</dt>
                <dd className="mt-0.5">
                  {secretaria ? `${secretaria.sigla} — ${secretaria.nome}` : 'Não vinculado'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Último acesso</dt>
                <dd className="mt-0.5">{formatarDataHora(perfil.ultimo_login_em)}</dd>
              </div>
            </dl>

            <p className="text-muted-foreground mt-4 text-xs">
              Papel, situação e secretaria só podem ser alterados por um administrador.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
