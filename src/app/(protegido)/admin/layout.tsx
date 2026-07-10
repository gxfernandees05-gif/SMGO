import { exigirAdmin } from '@/lib/auth';

/**
 * Barreira de autorização da área administrativa.
 *
 * O middleware só garante que existe uma SESSÃO; a verificação de papel
 * acontece aqui, no servidor, antes de qualquer página de /admin renderizar.
 * Um usuário comum que digite /admin na barra é redirecionado.
 */
export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  await exigirAdmin();

  return <>{children}</>;
}
