import { PainelDashboard } from '@/components/dashboard/painel-dashboard';
import { exigirUsuario } from '@/lib/auth';

export const metadata = { title: 'Dashboard' };

export const revalidate = 60;

export default async function PaginaDashboardUsuario() {
  await exigirUsuario();
  return <PainelDashboard modo="secretaria" />;
}
