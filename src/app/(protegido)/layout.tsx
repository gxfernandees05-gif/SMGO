import { AppShell } from '@/components/layout/app-shell';
import { exigirUsuario } from '@/lib/auth';

/**
 * Barreira de autenticação de todas as rotas internas.
 * O middleware já redireciona quem não tem sessão; aqui garantimos o perfil
 * (e o bloqueio) também para navegações do lado do servidor.
 */
export default async function LayoutProtegido({ children }: { children: React.ReactNode }) {
  const perfil = await exigirUsuario();

  return <AppShell perfil={perfil}>{children}</AppShell>;
}
