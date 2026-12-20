"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

export interface Usuario {
  id: string;
  email: string;
  nome: string;
  papel: "ADMIN" | "AUDITOR" | "LEITOR";
  regionais: string[];
}

interface Sessao {
  usuario: Usuario | null;
  carregando: boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: () => Promise<void>;
  podeDecidir: boolean;
}

const Ctx = createContext<Sessao | null>(null);

export function ProvedorSessao({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    fetch("/api/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setUsuario(d.usuario ?? null))
      .catch(() => setUsuario(null))
      .finally(() => setCarregando(false));
  }, []);

  useEffect(() => {
    if (!carregando && !usuario && pathname !== "/login") router.replace("/login");
  }, [carregando, usuario, pathname, router]);

  const entrar = useCallback(async (email: string, senha: string) => {
    const r = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, senha }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.message ?? "Falha no login");
    setUsuario(d.usuario);
  }, []);

  const sair = useCallback(async () => {
    await fetch("/api/session", { method: "DELETE" });
    setUsuario(null);
    router.replace("/login");
  }, [router]);

  return (
    <Ctx.Provider value={{ usuario, carregando, entrar, sair, podeDecidir: usuario?.papel === "ADMIN" || usuario?.papel === "AUDITOR" }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSessao() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSessao fora do ProvedorSessao");
  return c;
}
