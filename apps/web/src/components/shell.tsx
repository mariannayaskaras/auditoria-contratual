"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useSessao } from "./sessao";
import { Badge, cx, Esqueleto } from "./ui";

const NAV = [
  { href: "/alertas", rotulo: "Alertas" },
  { href: "/contratos", rotulo: "Contratos" },
  { href: "/extracoes", rotulo: "Extrações IA" },
];

export function Shell({ children }: { children: ReactNode }) {
  const { usuario, carregando, sair } = useSessao();
  const pathname = usePathname();

  if (carregando || !usuario) {
    return (
      <div className="mx-auto max-w-7xl p-8">
        <Esqueleto linhas={4} />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="bg-marca-900 text-white">
        <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
          <Link href="/alertas" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-white/10 text-sm">AC</span>
            Auditoria Contratual
          </Link>
          <nav className="flex gap-1">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cx("rounded-md px-3 py-1.5 text-sm text-white/80 hover:bg-white/10 hover:text-white", pathname.startsWith(n.href) && "bg-white/15 text-white")}
              >
                {n.rotulo}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <div className="text-right leading-tight">
              <div className="font-medium">{usuario.nome}</div>
              <div className="text-xs text-white/60">
                {usuario.papel} · {usuario.regionais.join(", ")}
              </div>
            </div>
            <button onClick={sair} className="rounded-md px-2.5 py-1.5 text-white/80 ring-1 ring-white/20 hover:bg-white/10">
              Sair
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-slate-400">
        Cálculos financeiros, vigência e saldo: motor determinístico <Badge tom="DETERMINISTICO">sem IA</Badge> · Textos gerados:{" "}
        <Badge tom="IA">IA, sujeitos a revisão humana</Badge>
      </footer>
    </div>
  );
}
