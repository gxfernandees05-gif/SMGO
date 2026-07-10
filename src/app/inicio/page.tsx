import { redirect } from 'next/navigation';
import { exigirUsuario, rotaInicial } from '@/lib/auth';

/** Ponto de entrada neutro: manda cada papel para a sua área. */
export default async function PaginaInicio() {
  const perfil = await exigirUsuario();
  redirect(rotaInicial(perfil));
}
