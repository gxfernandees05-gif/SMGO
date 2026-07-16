import { z } from 'zod';

/**
 * Variáveis de ambiente validadas na inicialização. Falhar aqui, com mensagem
 * clara, é muito melhor do que descobrir um `undefined` no meio de uma query.
 *
 * As `NEXT_PUBLIC_*` precisam ser referenciadas literalmente (process.env.X)
 * para o Next inliná-las no bundle do cliente.
 */
const esquemaPublico = z.object({
  NEXT_PUBLIC_SITE_URL: z.string().url().optional(),
});

const esquemaServidor = z.object({
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL é obrigatória (ex.: postgres://smgo:senha@localhost:5432/smgo)')
    .refine(
      (v) => v.startsWith('postgres://') || v.startsWith('postgresql://'),
      'DATABASE_URL deve ser uma URL postgres:// ou postgresql://',
    ),

  // Assina o cookie de sessão (HMAC). Vazar este segredo permite forjar
  // sessões de qualquer usuário — trate como a antiga service_role key.
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET deve ter ao menos 32 caracteres (ex.: openssl rand -base64 32)'),

  // Diretório dos anexos. No Docker é um volume; fora dele, ./uploads.
  UPLOADS_DIR: z.string().min(1).default('./uploads'),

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
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  },
  'público',
);

/**
 * Só pode ser chamado em código de servidor. DATABASE_URL e SESSION_SECRET
 * nunca devem chegar ao cliente.
 */
export function envServidor() {
  if (typeof window !== 'undefined') {
    throw new Error('envServidor() foi chamado no navegador. Segredos nunca devem ir para o cliente.');
  }
  return ler(
    esquemaServidor,
    {
      DATABASE_URL: process.env.DATABASE_URL,
      SESSION_SECRET: process.env.SESSION_SECRET,
      UPLOADS_DIR: process.env.UPLOADS_DIR,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      RESEND_FROM: process.env.RESEND_FROM,
    },
    'servidor',
  );
}

export const siteUrl = env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
