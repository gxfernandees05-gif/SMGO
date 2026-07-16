import { MapPinOff } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { MapaProjetosLazy } from '@/components/mapa/mapa-projetos-lazy';
import type { ProjetoMapa } from '@/components/mapa/mapa-projetos';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';

export const metadata = { title: 'Mapa' };
export const revalidate = 60;

export default async function PaginaMapa() {
  const perfil = await exigirAdmin();

  const { projetos, totalProjetos } = await comUsuario(perfil.id, async (db) => ({
    projetos: await db.todas<ProjetoMapa>('select * from public.vw_projetos_mapa'),
    totalProjetos: await db.valor<number>(
      'select count(*)::int from public.projetos where ativo',
    ),
  }));

  const georreferenciados = projetos.length;
  const total = totalProjetos ?? 0;

  return (
    <>
      <CabecalhoPagina
        titulo="Mapa de projetos"
        descricao={
          total > 0
            ? `${georreferenciados} de ${total} projetos possuem coordenadas cadastradas.`
            : undefined
        }
      />

      {georreferenciados === 0 ? (
        <EstadoVazio
          icone={MapPinOff}
          titulo="Nenhum projeto georreferenciado"
          descricao="Os projetos aparecerão no mapa assim que as coordenadas forem informadas no formulário."
        />
      ) : (
        <MapaProjetosLazy projetos={projetos} altura={620} />
      )}
    </>
  );
}
