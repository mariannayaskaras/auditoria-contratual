"use client";

import { brl, dataBR, ROTULO_EVENTO, ROTULO_FONTE, ROTULO_VIGENCIA } from "@/lib/formato";
import { Badge, cx } from "./ui";

export interface Versao {
  versao: number;
  tipo: string;
  descricao: string;
  inicio: string;
  fim: string | null;
  dt_efeito: string;
  dt_fim_evento: string | null;
  teto: number;
  dt_fim_vigente: string;
  fonte_tipo: string;
  fonte_ref: string;
  data_inferida: boolean;
  clausula_literal: string | null;
}

export interface VisaoContrato {
  contrato: {
    cd_contrato: string;
    cd_categoria: string;
    cd_regional: string;
    politica: { codigo: string; nome: string; deflator: string };
    dt_inicio: string;
    dt_fim_original: string;
    dt_fim_vigente: string;
    dt_corte: string | null;
    teto_inicial: number;
  };
  competencia: string;
  estado_na_competencia: { status: string; motivo: string; versao: number; teto: number; dtFimVigente: string };
  versao_na_competencia: number | null;
  versoes: Versao[];
  faixas: { inicio: string; fim: string; status: string }[];
  saldo: {
    teto_atual: number;
    consumido: number;
    saldo: number;
    pct_consumido: number;
    documentos: { nr_doc_miro: string; dt_referencia: string; faturado: number; estornado: number; liquido: number; acumulado: number; teto: number; excedente: number }[];
  };
  precos: { id_seq: number; item: string; valor: number; inicio: string; fim_origem: string | null; fim_resolvido: string | null; nr_aditivo: number | null }[];
}

const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const COR_FAIXA: Record<string, string> = {
  VIGENTE: "bg-emerald-400",
  SUSPENSO: "bg-amber-400 bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(255,255,255,.35)_4px,rgba(255,255,255,.35)_8px)]",
  ENCERRADO: "bg-slate-400",
  EXPIRADO: "bg-red-300",
};
const COR_EVENTO: Record<string, string> = {
  ORIGINAL: "bg-marca-600",
  ADITIVO_VALOR: "bg-blue-500",
  REAJUSTE_LPU: "bg-indigo-500",
  PRORROGACAO: "bg-emerald-600",
  SUSPENSAO: "bg-amber-500",
  ENCERRAMENTO: "bg-slate-700",
};

/**
 * Linha do tempo jurídica: barra proporcional com as faixas de status,
 * marcadores de cada evento e o cursor da COMPETÊNCIA. A versão contratual
 * vigente na competência é destacada nos cartões abaixo.
 */
export function LinhaDoTempo({ visao, compacta = false }: { visao: VisaoContrato; compacta?: boolean }) {
  const { contrato, faixas, versoes, competencia } = visao;
  const ultimoFim = faixas.length ? faixas[faixas.length - 1].fim : contrato.dt_fim_vigente;
  const inicio = ms(contrato.dt_inicio);
  const fimBruto = Math.max(ms(ultimoFim), ms(competencia), ms(contrato.dt_fim_vigente));
  const fim = fimBruto + (fimBruto - inicio) * 0.06;
  const pct = (iso: string) => Math.min(100, Math.max(0, ((ms(iso) - inicio) / (fim - inicio)) * 100));
  const vigente = visao.versao_na_competencia;
  const estado = visao.estado_na_competencia;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span>Competência <strong className="text-slate-900">{dataBR(competencia)}</strong>:</span>
        <Badge tom={estado.status}>{ROTULO_VIGENCIA[estado.status] ?? estado.status}</Badge>
        <span>{estado.motivo}</span>
      </div>

      <div className="relative mt-8 mb-9 select-none" aria-label="Linha do tempo do contrato">
        {/* marcadores de eventos */}
        {versoes.map((v) => (
          <div key={v.versao} className="group absolute -top-6 -translate-x-1/2" style={{ left: `${pct(v.inicio)}%` }}>
            <div className={cx("mx-auto h-3 w-3 rounded-full ring-2 ring-white", COR_EVENTO[v.tipo] ?? "bg-slate-500", vigente === v.versao && "ring-marca-600 ring-offset-1")} />
            <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 hidden w-56 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1.5 text-xs text-white shadow-lg group-hover:block">
              <div className="font-semibold">v{v.versao} · {ROTULO_EVENTO[v.tipo]}</div>
              <div className="text-white/80">{dataBR(v.inicio)} — {v.descricao}</div>
            </div>
          </div>
        ))}

        <div className="relative h-4 overflow-hidden rounded-full bg-slate-200">
          {faixas.map((f) => (
            <div
              key={f.inicio}
              title={`${ROTULO_VIGENCIA[f.status]}: ${dataBR(f.inicio)} a ${dataBR(f.fim)}`}
              className={cx("absolute inset-y-0", COR_FAIXA[f.status] ?? "bg-slate-300")}
              style={{ left: `${pct(f.inicio)}%`, width: `${Math.max(0.6, pct(f.fim) - pct(f.inicio))}%` }}
            />
          ))}
          {contrato.dt_fim_vigente !== contrato.dt_fim_original && (
            <div className="absolute inset-y-0 w-px bg-white/90" style={{ left: `${pct(contrato.dt_fim_original)}%` }} title={`Fim original ${dataBR(contrato.dt_fim_original)}`} />
          )}
        </div>

        {/* cursor da competência */}
        <div className="absolute -top-2 flex -translate-x-1/2 flex-col items-center" style={{ left: `${pct(competencia)}%` }}>
          <div className="h-8 w-0.5 bg-red-600" />
          <div className="whitespace-nowrap rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            competência {dataBR(competencia)}
          </div>
        </div>

        <div className="mt-1 flex justify-between text-[11px] text-slate-500">
          <span>{dataBR(contrato.dt_inicio)}</span>
          <span>
            fim vigente {dataBR(contrato.dt_fim_vigente)}
            {contrato.dt_corte && ` · corte ${dataBR(contrato.dt_corte)}`}
          </span>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-3 text-[11px] text-slate-500">
        {Object.entries({ VIGENTE: "Vigente", SUSPENSO: "Suspenso", ENCERRADO: "Encerrado (pós-corte)" }).map(([k, r]) => (
          <span key={k} className="flex items-center gap-1"><span className={cx("inline-block h-2.5 w-4 rounded-sm", COR_FAIXA[k])} />{r}</span>
        ))}
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-4 rounded-sm bg-slate-200" />Fora da vigência</span>
      </div>

      <ol className={cx("grid gap-2", compacta ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3")}>
        {versoes.map((v) => {
          const ativa = v.versao === vigente;
          return (
            <li key={v.versao} className={cx("rounded-lg border p-3 text-sm", ativa ? "border-marca-600 bg-marca-50 ring-1 ring-marca-600" : "border-slate-200 bg-white")}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className={cx("h-2.5 w-2.5 rounded-full", COR_EVENTO[v.tipo])} />v{v.versao} · {ROTULO_EVENTO[v.tipo]}
                </span>
                {ativa && <Badge tom="ABERTA">vigente na competência</Badge>}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {dataBR(v.inicio)} → {v.fim ? dataBR(v.fim) : "atual"} · teto {brl(v.teto)} · fim {dataBR(v.dt_fim_vigente)}
              </div>
              <p className="mt-1.5 text-xs text-slate-700">{v.descricao}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                <Badge tom={v.fonte_tipo === "EXTRACAO_IA" ? "IA" : "DETERMINISTICO"}>{ROTULO_FONTE[v.fonte_tipo] ?? v.fonte_tipo}</Badge>
                {v.data_inferida && <Badge tom="PENDENTE">data inferida</Badge>}
              </div>
              {v.clausula_literal && !compacta && (
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer text-marca-600">Cláusula literal</summary>
                  <blockquote className="mt-1 border-l-2 border-slate-300 pl-2 italic text-slate-600">{v.clausula_literal}</blockquote>
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
