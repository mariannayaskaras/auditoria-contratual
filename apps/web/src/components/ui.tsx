import type { ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

const CORES_BADGE: Record<string, string> = {
  ALTA: "bg-red-50 text-red-700 ring-red-200",
  MEDIA: "bg-amber-50 text-amber-800 ring-amber-200",
  BAIXA: "bg-slate-100 text-slate-600 ring-slate-200",
  ABERTA: "bg-blue-50 text-blue-700 ring-blue-200",
  CONFIRMADA: "bg-red-50 text-red-700 ring-red-200",
  REJEITADA: "bg-slate-100 text-slate-600 ring-slate-200",
  SUPERADA: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  PENDENTE: "bg-amber-50 text-amber-800 ring-amber-200",
  APROVADA: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  FALHA: "bg-red-50 text-red-700 ring-red-200",
  VIGENTE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  SUSPENSO: "bg-amber-50 text-amber-800 ring-amber-200",
  ENCERRADO: "bg-slate-200 text-slate-700 ring-slate-300",
  EXPIRADO: "bg-red-50 text-red-700 ring-red-200",
  NAO_INICIADO: "bg-slate-100 text-slate-600 ring-slate-200",
  IA: "bg-violet-50 text-violet-700 ring-violet-200",
  DETERMINISTICO: "bg-teal-50 text-teal-700 ring-teal-200",
};

export function Badge({ tom, children, className }: { tom: string; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap", CORES_BADGE[tom] ?? CORES_BADGE.BAIXA, className)}>
      {children}
    </span>
  );
}

export function Card({ titulo, acao, children, className, subtitulo }: { titulo?: ReactNode; subtitulo?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-xl border border-slate-200 bg-white shadow-sm", className)}>
      {(titulo || acao) && (
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{titulo}</h2>
            {subtitulo && <p className="mt-0.5 text-xs text-slate-500">{subtitulo}</p>}
          </div>
          {acao}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Kpi({ rotulo, valor, destaque, dica }: { rotulo: string; valor: ReactNode; destaque?: "risco" | "ok"; dica?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm" title={dica}>
      <div className="text-xs font-medium text-slate-500">{rotulo}</div>
      <div className={cx("mt-1 text-lg font-semibold tabular-nums", destaque === "risco" && "text-red-700", destaque === "ok" && "text-emerald-700")}>{valor}</div>
    </div>
  );
}

export function Esqueleto({ linhas = 3 }: { linhas?: number }) {
  return (
    <div className="animate-pulse space-y-2" aria-hidden>
      {Array.from({ length: linhas }).map((_, i) => (
        <div key={i} className="h-3 rounded bg-slate-200" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function Botao({
  children, variante = "primario", className, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variante?: "primario" | "perigo" | "secundario" | "sucesso" }) {
  const estilos = {
    primario: "bg-marca-600 text-white hover:bg-marca-700",
    perigo: "bg-white text-red-700 ring-1 ring-inset ring-red-300 hover:bg-red-50",
    sucesso: "bg-red-600 text-white hover:bg-red-700",
    secundario: "bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50",
  };
  return (
    <button
      {...props}
      className={cx("inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50", estilos[variante], className)}
    >
      {children}
    </button>
  );
}

export function Aviso({ tom = "info", children }: { tom?: "info" | "erro" | "alerta" | "ok"; children: ReactNode }) {
  const estilos = {
    info: "bg-blue-50 text-blue-800 ring-blue-200",
    erro: "bg-red-50 text-red-800 ring-red-200",
    alerta: "bg-amber-50 text-amber-900 ring-amber-200",
    ok: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  };
  return <div className={cx("rounded-lg px-3 py-2 text-sm ring-1 ring-inset", estilos[tom])}>{children}</div>;
}
