import { NextResponse } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { gerarManualPdf } from '@/lib/exportacao/manual';

export const dynamic = 'force-dynamic';

export async function GET() {
  await exigirAdmin();

  const dataGeracao = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  const pdf = gerarManualPdf(dataGeracao);

  return new NextResponse(new Uint8Array(pdf), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="manual-smgo.pdf"',
      'Cache-Control': 'no-store',
    },
  });
}
