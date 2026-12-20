"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { Aviso, Badge, Esqueleto } from "@/components/ui";
import { api } from "@/lib/api";
import { brl, dataBR, ROTULO_VIGENCIA } from "@/lib/formato";

interface Contrato {
  cd_contrato: string;
  cd_categoria: string;
  cd_regional: string;
  politica: string;
  status_hoje: string;
  dt_inicio: string;
  dt_fim_vigente: string;
  teto_atual: number;
  consumido: number;
  saldo: number;
  pct_consumido: number;
  alertas_abertos: number;
  extracoes_pendentes: number;
}

export default function Contratos() {
  const [lista, setLista] = useState<Contrato[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    api<Contrato[]>("contracts").then(setLista).catch((e) => setErro(e.message));
  }, []);

  return (
    <Shell>
      <h1 className="text-xl font-semibold">Contratos</h1>
      <p className="mb-5 text-sm text-slate-500">Estado jurídico e saldo calculados a partir da linha do tempo consolidada.</p>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {!lista && !erro && <Esqueleto linhas={5} />}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {lista?.map((c) => {
          const pct = Math.min(100, c.pct_consumido);
          return (
            <Link key={c.cd_contrato} href={`/contratos/${c.cd_contrato}`} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-marca-600 hover:shadow">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{c.cd_contrato}</span>
                <Badge tom={c.status_hoje}>{ROTULO_VIGENCIA[c.status_hoje]}</Badge>
              </div>
              <div className="mt-0.5 text-xs text-slate-500">{c.cd_categoria} · {c.cd_regional} · {c.politica}</div>
              <div className="mt-3 text-xs text-slate-500">Vigência {dataBR(c.dt_inicio)} → {dataBR(c.dt_fim_vigente)}</div>
              <div className="mt-3">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Consumido {brl(c.consumido)} de {brl(c.teto_atual)}</span>
                  <span className={c.saldo < 0 ? "font-semibold text-red-700" : "text-slate-700"}>{c.pct_consumido}%</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full ${c.saldo < 0 ? "bg-red-500" : pct > 80 ? "bg-amber-500" : "bg-marca-600"}`} style={{ width: `${Math.max(pct, 1)}%` }} />
                </div>
                <div className={`mt-1 text-xs ${c.saldo < 0 ? "font-medium text-red-700" : "text-slate-500"}`}>Saldo {brl(c.saldo)}</div>
              </div>
              <div className="mt-3 flex gap-2">
                {c.alertas_abertos > 0 ? <Badge tom="ALTA">{c.alertas_abertos} alerta(s) aberto(s)</Badge> : <Badge tom="VIGENTE">sem alertas</Badge>}
                {c.extracoes_pendentes > 0 && <Badge tom="PENDENTE">{c.extracoes_pendentes} extração(ões) p/ validar</Badge>}
              </div>
            </Link>
          );
        })}
      </div>
    </Shell>
  );
}
