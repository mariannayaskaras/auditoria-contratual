"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { stream } from "@/lib/api";

export interface EstadoStream {
  texto: string;
  status: "ocioso" | "aguardando" | "transmitindo" | "concluido" | "erro";
  modelo?: string;
  degradado?: boolean;
  motivo?: string;
  erro?: string;
}

/** Consome um endpoint SSE da IA sem bloquear o restante da tela. */
export function useStreamIA() {
  const [estado, setEstado] = useState<EstadoStream>({ texto: "", status: "ocioso" });
  const abortRef = useRef<AbortController | null>(null);

  const iniciar = useCallback(async (caminho: string, init: { method?: "GET" | "POST"; body?: unknown } = {}) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setEstado({ texto: "", status: "aguardando" });
    try {
      await stream(caminho, { ...init, signal: ac.signal }, ({ evento, dados }) => {
        if (evento === "meta") {
          setEstado((s) => ({ ...s, modelo: String(dados.modelo), degradado: Boolean(dados.degradado), motivo: dados.motivo as string | undefined }));
        } else if (evento === "token") {
          setEstado((s) => ({ ...s, status: "transmitindo", texto: s.texto + String(dados.t) }));
        } else if (evento === "erro") {
          setEstado((s) => ({ ...s, status: "erro", erro: String(dados.mensagem) }));
        } else if (evento === "fim") {
          setEstado((s) => ({ ...s, status: "concluido" }));
        }
      });
      setEstado((s) => (s.status === "erro" ? s : { ...s, status: "concluido" }));
    } catch (e) {
      if (ac.signal.aborted) return;
      setEstado((s) => ({ ...s, status: "erro", erro: (e as Error).message }));
    }
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);
  return { estado, iniciar };
}
