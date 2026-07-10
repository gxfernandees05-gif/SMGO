'use client';

import { useMemo, useRef, useState } from 'react';
import { nanoid } from 'nanoid';
import { Upload, X, FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { criarClienteNavegador } from '@/lib/supabase/client';
import { formatarBytes } from '@/lib/formatadores';
import type { ArquivoAnexado, ConfigCampo } from '@/lib/formularios/tipos';

const TAMANHO_MAXIMO = 25 * 1024 * 1024;

type Props = {
  valor: ArquivoAnexado[];
  onChange: (valor: ArquivoAnexado[]) => void;
  config: ConfigCampo;
  /**
   * Prefixo do caminho no bucket. É ele que as policies do Storage inspecionam:
   *   `{submission_id}`   -> fluxo autenticado (dono da submissão)
   *   `publico/{token}`   -> fluxo por link público (token válido)
   * Ausente = ainda não há onde gravar.
   */
  caminhoBase?: string;
  desabilitado?: boolean;
};

/** Remove acentos e caracteres que o Storage rejeita no nome do objeto. */
const MARCAS_COMBINANTES = /[̀-ͯ]/g;

function sanitizarNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(MARCAS_COMBINANTES, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function CampoArquivo({ valor, onChange, config, caminhoBase, desabilitado }: Props) {
  const supabase = useMemo(() => criarClienteNavegador(), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);

  const maxArquivos = config.maxArquivos ?? 10;
  const aceita = config.accept?.join(',');

  const enviar = async (arquivos: FileList) => {
    // O prefixo do path é o que as policies do Storage inspecionam para
    // decidir se este upload é permitido. Sem ele, não há onde gravar.
    if (!caminhoBase) {
      toast.error('Salve o rascunho antes de anexar arquivos.');
      return;
    }

    if (valor.length + arquivos.length > maxArquivos) {
      toast.error(`Máximo de ${maxArquivos} arquivos.`);
      return;
    }

    setEnviando(true);
    const novos: ArquivoAnexado[] = [];

    try {
      for (const arquivo of Array.from(arquivos)) {
        if (arquivo.size > TAMANHO_MAXIMO) {
          toast.error(`"${arquivo.name}" excede 25 MB.`);
          continue;
        }

        const caminho = `${caminhoBase}/${nanoid(12)}-${sanitizarNome(arquivo.name)}`;

        const { error } = await supabase.storage.from('anexos').upload(caminho, arquivo, {
          contentType: arquivo.type,
          upsert: false,
        });

        if (error) {
          toast.error(`Falha ao enviar "${arquivo.name}": ${error.message}`);
          continue;
        }

        novos.push({
          storage_path: caminho,
          nome: arquivo.name,
          tamanho: arquivo.size,
          mime: arquivo.type,
        });
      }

      if (novos.length > 0) {
        onChange([...valor, ...novos]);
        toast.success(`${novos.length} arquivo(s) anexado(s).`);
      }
    } finally {
      setEnviando(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const remover = async (arquivo: ArquivoAnexado) => {
    // Só o admin pode apagar no Storage (policy anexos_delete). Para o usuário,
    // desvincular do formulário é o que importa; o objeto órfão é coletado
    // depois pela rotina de manutenção.
    onChange(valor.filter((a) => a.storage_path !== arquivo.storage_path));
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        multiple={config.multiplo ?? false}
        accept={aceita}
        className="hidden"
        onChange={(e) => e.target.files && enviar(e.target.files)}
      />

      <Button
        type="button"
        variant="outline"
        disabled={desabilitado || enviando || valor.length >= maxArquivos}
        onClick={() => inputRef.current?.click()}
      >
        {enviando ? (
          <Loader2 className="mr-1.5 size-4 animate-spin" />
        ) : (
          <Upload className="mr-1.5 size-4" />
        )}
        {enviando ? 'Enviando…' : 'Anexar arquivo'}
      </Button>

      {!caminhoBase && (
        <p className="text-muted-foreground text-xs">
          Os anexos ficam disponíveis após o primeiro salvamento do rascunho.
        </p>
      )}

      {valor.length > 0 && (
        <ul className="divide-border divide-y rounded-md border">
          {valor.map((a) => (
            <li key={a.storage_path} className="flex items-center gap-2 px-3 py-2 text-sm">
              <FileText className="text-muted-foreground size-4 shrink-0" />
              <span className="flex-1 truncate">{a.nome}</span>
              <span className="text-muted-foreground shrink-0 text-xs">{formatarBytes(a.tamanho)}</span>
              {!desabilitado && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-6 shrink-0"
                  aria-label={`Remover ${a.nome}`}
                  onClick={() => remover(a)}
                >
                  <X className="size-3.5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
