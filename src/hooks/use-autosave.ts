'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type EstadoAutosave = 'ocioso' | 'salvando' | 'salvo' | 'erro';

type Opcoes<T> = {
  valores: T;
  aoSalvar: (valores: T) => Promise<void>;
  atrasoMs?: number;
  habilitado?: boolean;
};

/**
 * Salva com debounce sempre que `valores` muda.
 *
 * Detalhes que importam:
 *  - a primeira renderização não dispara salvamento (senão todo formulário
 *    aberto criaria um rascunho vazio);
 *  - `aoSalvar` fica numa ref, então trocar a identidade da função entre
 *    renders não reinicia o timer;
 *  - salvamentos não se sobrepõem: se um já está em voo, o próximo aguarda.
 */
export function useAutosave<T>({ valores, aoSalvar, atrasoMs = 1500, habilitado = true }: Opcoes<T>) {
  const [estado, setEstado] = useState<EstadoAutosave>('ocioso');
  const [salvoEm, setSalvoEm] = useState<Date | null>(null);

  const aoSalvarRef = useRef(aoSalvar);
  aoSalvarRef.current = aoSalvar;

  const primeiraRenderizacao = useRef(true);
  const emVoo = useRef(false);
  const serializado = JSON.stringify(valores);

  const salvarAgora = useCallback(async (v: T) => {
    if (emVoo.current) return;
    emVoo.current = true;
    setEstado('salvando');

    try {
      await aoSalvarRef.current(v);
      setEstado('salvo');
      setSalvoEm(new Date());
    } catch {
      setEstado('erro');
    } finally {
      emVoo.current = false;
    }
  }, []);

  useEffect(() => {
    if (!habilitado) return;

    if (primeiraRenderizacao.current) {
      primeiraRenderizacao.current = false;
      return;
    }

    const timer = setTimeout(() => void salvarAgora(valores), atrasoMs);
    return () => clearTimeout(timer);
    // `serializado` é a dependência real: compara o CONTEÚDO, não a referência
    // do objeto, que muda a cada tecla digitada no react-hook-form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serializado, habilitado, atrasoMs, salvarAgora]);

  return { estado, salvoEm, salvarAgora };
}
