import { z } from 'zod';

/**
 * Variáveis de ambiente validadas na inicialização. Falhar aqui, com mensagem
 * clara, é muito melhor do que descobrir um `undefined` no meio de uma query.
 *
 * As `NEXT_PUBLIC_*` precisam ser referenciadas literalmente (process.env.X)
 * para o Next inliná-las no bundle do cliente.
 */
/**
 * Uma chave secreta (`sb_secret_…`, ou um JWT com `role: service_role`) numa
 * variável `NEXT_PUBLIC_*` seria embutida no bundle enviado ao navegador. Como
 * ela ignora o RLS, isso entrega o banco inteiro. Falhar aqui, alto e claro, é
 * a única resposta aceitável.
 */
function ehChaveSecreta(valor: string): boolean {
  if (valor.startsWith('sb_secret_')) return true;

  if (valor.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(
        Buffer.from(valor.split('.')[1], 'base64').toString('utf8'),
      ) as { role?: string };
      return payload.role === 'service_role';
    } catch {
      return false;
    }
  }

  return false;
}

const esquemaPublico = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .url('NEXT_PUBLIC_SUPABASE_URL deve ser uma URL válida (ex.: https://abcdefgh.supabase.co)')
    .refine(
      (v) => !v.startsWith('sb_'),
      'NEXT_PUBLIC_SUPABASE_URL recebeu uma CHAVE, não uma URL. A Project URL está em Project Settings → General.',
    ),

  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .min(1, 'NEXT_PUBLIC_SUPABASE_ANON_KEY é obrigatória')
    .refine(
      (v) => !ehChaveSecreta(v),
      'NEXT_PUBLIC_SUPABASE_ANON_KEY contém a CHAVE SECRETA. Ela iria para o navegador e ignora o RLS. Use a publishable/anon aqui, e rotacione a secreta imediatamente.',
    ),

  NEXT_PUBLIC_SITE_URL: z.string().url().optional(),
});

const esquemaServidor = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .min(1, 'SUPABASE_SERVICE_ROLE_KEY é obrigatória no servidor')
    .refine(
      (v) => !v.startsWith('sb_publishable_'),
      'SUPABASE_SERVICE_ROLE_KEY recebeu a chave PUBLISHABLE. Use a secret key (Project Settings → API Keys → Reveal).',
    ),

  // Envio de e-mail é OPCIONAL: sem a chave, o app funciona normalmente e as
  // ações de e-mail retornam um erro claro ("configure RESEND_API_KEY").
  RESEND_API_KEY: z.string().optional(),
  // Remetente. No modo teste do Resend, use 'onboarding@resend.dev'. Com um
  // domínio verificado, troque para o endereço oficial.
  RESEND_FROM: z.string().optional(),
});

function ler<T extends z.ZodTypeAny>(esquema: T, valores: unknown, contexto: string): z.infer<T> {
  const r = esquema.safeParse(valores);
  if (!r.success) {
    const problemas = r.error.issues.map((i) => `  · ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuração de ambiente inválida (${contexto}):\n${problemas}\n\nVerifique o arquivo .env.local.`);
  }
  return r.data;
}

export const env = ler(
  esquemaPublico,
  {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  },
  'público',
);

/**
 * Só pode ser chamado em código de servidor. A service_role ignora RLS —
 * vazá-la para o cliente comprometeria o sistema inteiro.
 */
export function envServidor() {
  if (typeof window !== 'undefined') {
    throw new Error('envServidor() foi chamado no navegador. A service_role key nunca deve ir para o cliente.');
  }
  return ler(
    esquemaServidor,
    {
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      RESEND_FROM: process.env.RESEND_FROM,
    },
    'servidor',
  );
}

export const siteUrl =
  env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
