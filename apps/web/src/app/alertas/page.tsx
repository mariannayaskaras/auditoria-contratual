"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { Aviso, Badge, Card, Esqueleto, Kpi } from "@/components/ui";
import { api } from "@/lib/api";
import { brl, dataBR, ROTULO_TIPO } from "@/lib/formato";

interface Item {
  id: string;
  tipo: string;
  severidade: string;
  titulo: string;
  status: string;
  competencia: string | null;
  vl_impacto: string;
  cd_contrato: string;
  cd_regional: string;
  politica: string;
  nr_doc_miro: string | null;
}
interface Resposta {
  resumo: { abertas: number; confirmadas: number; rejeitadas: number; impacto_aberto: string; impacto_confirmado: string };
  itens: Item[];
}

const FILTROS_STATUS = [
  { v: "ABERTA", r: "Abertos" },
  { v: "", r: "Todos" },
  { v: "CONFIRMADA", r: "Confirmados" },
  { v: "REJEITADA", r: "Rejeitados" },
  { v: "SUPERADA", r: "Superados" },
];

export default function Alertas() {
  const [status, setStatus] = useState("ABERTA");
  const [severidade, setSeveridade] = useState("");
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const qs = new URLSearchParams();
    if (status) qs.set("status", status);
    if (severidade) qs.set("severidade", severidade);
    setDados(null);
    api<Resposta>(`exceptions?${qs}`).then(setDados).catch((e) => setErro(e.message));
  }, [status, severidade]);

  return (
    <Shell>
      <div className="mb-5">
        <h1 className="text-xl font-semibold">Exceções de auditoria</h1>
        <p className="text-sm text-slate-500">Divergências entre medição, faturamento SAP e a versão contratual vigente na competência.</p>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Kpi rotulo="Alertas abertos" valor={dados?.resumo.abertas ?? "…"} />
        <Kpi rotulo="Impacto em aberto" valor={dados ? brl(dados.resumo.impacto_aberto) : "…"} destaque="risco" />
        <Kpi rotulo="Confirmados (glosa)" valor={dados ? `${dados.resumo.confirmadas} · ${brl(dados.resumo.impacto_confirmado)}` : "…"} />
        <Kpi rotulo="Rejeitados (falso positivo)" valor={dados?.resumo.rejeitadas ?? "…"} />
      </div>

      <Card
        titulo="Fila de análise"
        subtitulo="Ordenada por status, severidade e impacto financeiro"
        acao={
          <div className="flex flex-wrap gap-2">
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
              {FILTROS_STATUS.map((f) => (
                <button key={f.v} onClick={() => setStatus(f.v)} className={`rounded-md px-2.5 py-1 ${status === f.v ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>
                  {f.r}
                </button>
              ))}
            </div>
            <select value={severidade} onChange={(e) => setSeveridade(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs">
              <option value="">Toda severidade</option>
              <option value="ALTA">Alta</option>
              <option value="MEDIA">Média</option>
              <option value="BAIXA">Baixa</option>
            </select>
          </div>
        }
      >
        {erro && <Aviso tom="erro">{erro}</Aviso>}
        {!dados && !erro && <Esqueleto linhas={6} />}
        {dados && dados.itens.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Nenhum alerta neste filtro.</p>}
        {dados && dados.itens.length > 0 && (
          <div className="-mx-4 -my-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Severidade</th>
                  <th className="px-4 py-2 font-medium">Alerta</th>
                  <th className="px-4 py-2 font-medium">Contrato</th>
                  <th className="px-4 py-2 font-medium">Competência</th>
                  <th className="px-4 py-2 text-right font-medium">Impacto</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dados.itens.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3"><Badge tom={i.severidade}>{i.severidade}</Badge></td>
                    <td className="px-4 py-3">
                      <Link href={`/alertas/${i.id}`} className="font-medium text-marca-600 hover:underline">{ROTULO_TIPO[i.tipo] ?? i.tipo}</Link>
                      <div className="text-xs text-slate-500">{i.titulo}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/contratos/${i.cd_contrato}`} className="hover:underline">{i.cd_contrato}</Link>
                      <div className="text-xs text-slate-500">{i.cd_regional} · {i.politica}</div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{dataBR(i.competencia)}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{brl(i.vl_impacto)}</td>
                    <td className="px-4 py-3"><Badge tom={i.status}>{i.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Shell>
  );
}
