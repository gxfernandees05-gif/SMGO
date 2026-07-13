import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Providers } from '@/components/providers';
import './globals.css';

const inter = Inter({
  variable: '--font-sans',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'SMGO — Secretaria Municipal de Grandes Obras',
    template: '%s · SMGO',
  },
  description:
    'Sistema de gestão de formulários institucionais, projetos e obras da Secretaria Municipal de Grandes Obras.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // Tema claro institucional (padrão SOMAR). suppressHydrationWarning porque
    // o next-themes pode ajustar a classe antes da hidratação.
    <html lang="pt-BR" className={`${inter.variable} h-full`} suppressHydrationWarning>
      <body className="bg-background text-foreground min-h-full font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
