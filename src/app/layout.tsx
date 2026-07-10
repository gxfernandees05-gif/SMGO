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
    // `dark` já no HTML e suppressHydrationWarning: o next-themes ajusta a
    // classe antes da hidratação, e o React reclamaria da divergência.
    <html lang="pt-BR" className={`${inter.variable} dark h-full`} suppressHydrationWarning>
      <body className="bg-background text-foreground min-h-full font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
