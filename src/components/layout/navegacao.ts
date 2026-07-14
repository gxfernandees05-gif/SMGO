import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
  FileStack,
  FolderKanban,
  Users,
  Building2,
  Landmark,
  ScrollText,
  Settings,
  ClipboardList,
  Inbox,
  Map,
  Link2,
  CalendarClock,
} from 'lucide-react';

export type ItemNavegacao = {
  titulo: string;
  href: string;
  icone: LucideIcon;
  /** Casa apenas na rota exata (evita marcar "/admin" em "/admin/projetos"). */
  exato?: boolean;
};

export type GrupoNavegacao = {
  rotulo: string;
  itens: ItemNavegacao[];
};

export const NAVEGACAO_USUARIO: GrupoNavegacao[] = [
  {
    rotulo: 'Visão geral',
    itens: [{ titulo: 'Dashboard', href: '/dashboard', icone: LayoutDashboard, exato: true }],
  },
  {
    rotulo: 'Formulários',
    itens: [
      { titulo: 'Preencher', href: '/formularios', icone: ClipboardList, exato: true },
      { titulo: 'Minhas submissões', href: '/minhas-submissoes', icone: Inbox },
    ],
  },
  {
    rotulo: 'Acompanhamento',
    itens: [{ titulo: 'Projetos e obras', href: '/projetos', icone: FolderKanban }],
  },
];

export const NAVEGACAO_ADMIN: GrupoNavegacao[] = [
  {
    rotulo: 'Visão geral',
    itens: [
      { titulo: 'Dashboard', href: '/admin', icone: LayoutDashboard, exato: true },
      { titulo: 'Mapa', href: '/admin/mapa', icone: Map },
    ],
  },
  {
    rotulo: 'Gestão',
    itens: [
      { titulo: 'Projetos e obras', href: '/admin/projetos', icone: FolderKanban },
      { titulo: 'Submissões', href: '/admin/submissoes', icone: Inbox },
      { titulo: 'Formulários', href: '/admin/formularios', icone: FileStack },
      { titulo: 'Links públicos', href: '/admin/links', icone: Link2 },
      { titulo: 'Coletas', href: '/admin/coletas', icone: CalendarClock },
    ],
  },
  {
    rotulo: 'Cadastros',
    itens: [
      { titulo: 'Usuários', href: '/admin/usuarios', icone: Users },
      { titulo: 'Secretarias', href: '/admin/secretarias', icone: Landmark },
      { titulo: 'Empresas', href: '/admin/empresas', icone: Building2 },
    ],
  },
  {
    rotulo: 'Sistema',
    itens: [
      { titulo: 'Logs e auditoria', href: '/admin/logs', icone: ScrollText },
      { titulo: 'Configurações', href: '/admin/configuracoes', icone: Settings },
    ],
  },
];

export function rotaAtiva(pathname: string, item: ItemNavegacao): boolean {
  if (item.exato) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
