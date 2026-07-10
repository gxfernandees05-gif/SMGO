import { MapPinOff } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { MapaProjetosLazy } from '@/components/mapa/mapa-projetos-lazy';
import { criarClienteServidor } from '@/lib/supabase/server';

export const metadata = { title: 'Mapa' };
export const revalidate = 60;

export default async function PaginaMapa() {
  const supabase = await criarClienteServidor();

  const { data: projetos } = await supabase.from('vw_projetos_mapa').select('*');
  const { count: totalProjetos } = await supabase
    .from('projetos')
    .select('*', { count: 'exact', head: true })
    .eq('ativo', true);

  const georreferenciados = projetos?.length ?? 0;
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
        <MapaProjetosLazy projetos={projetos ?? []} altura={620} />
      )}
    </>
  );
}
