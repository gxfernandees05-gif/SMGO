import { PainelDashboard } from '@/components/dashboard/painel-dashboard';

export const metadata = { title: 'Dashboard' };

// Dados operacionais mudam a cada envio de formulário; revalidação curta
// mantém o painel atual sem consultar o banco a cada navegação.
export const revalidate = 60;

export default function PaginaDashboardAdmin() {
  return <PainelDashboard modo="admin" />;
}
