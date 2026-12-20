"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LinhaDoTempo, VisaoContrato } from "@/components/linha-do-tempo";
import { Shell } from "@/components/shell";
import { Aviso, Badge, Botao, Card, cx, Esqueleto, Kpi } from "@/components/ui";
import { useStreamIA } from "@/components/use-stream";
import { api } from "@/lib/api";
import { brl, dataBR } from "@/lib/formato";

export default function Contrato() {
  const { cd } = useParams<{ cd: string }>();
  const [competencia, setCompetencia] = useState("");
  const [visao, setVisao] = useState<VisaoContrato | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const q = competencia ? `?competencia=${competencia}` : "";
    api<VisaoContrato>(`contracts/${cd}/timeline${q}`)
      .then((v) => {
        setVisao(v);
        if (!competencia) setCompetencia(v.competencia);
      })
      .catch((e) => setErro(e.message));
  }, [cd, competencia]);

  if (erro && !visao) return <Shell><Aviso tom="erro">{erro === "Recurso não encontrado" ? "Contrato não encontrado ou fora da sua regional." : erro}</Aviso></Shell>;

  return (
    <Shell>
      <Link href="/contratos" className="text-sm text-marca-600 hover:underline">← Contratos</Link>
      {!visao ? (
        <div className="mt-4"><Esqueleto linhas={6} /></div>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold">{visao.contrato.cd_contrato}</h1>
              <p className="text-sm text-slate-500">
                {visao.contrato.cd_categoria} · Regional {visao.contrato.cd_regional} · Política <strong>{visao.contrato.politica.nome}</strong> ({visao.contrato.politica.deflator})
              </p>
            </div>
            <label className="text-sm">
              <span className="block text-xs font-medium text-slate-500">Competência (data de execução)</span>
              <input type="date" value={competencia} onChange={(e) => e.target.value && setCompetencia(e.target.value)} className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5" />
            </label>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <Kpi rotulo="Teto atual (inicial + aditivos)" valor={brl(visao.saldo.teto_atual)} />
            <Kpi rotulo="Consumido líquido" valor={brl(visao.saldo.consumido)} />
            <Kpi rotulo="Saldo" valor={brl(visao.saldo.saldo)} destaque={visao.saldo.saldo < 0 ? "risco" : "ok"} />
            <Kpi rotulo="% consumido" valor={`${visao.saldo.pct_consumido}%`} />
          </div>

          <Card titulo="Linha do tempo jurídica consolidada" subtitulo="Altere a competência para ver a versão contratual vigente em cada data" className="mt-4">
            <LinhaDoTempo visao={visao} />
          </Card>

          <div className="mt-4 grid gap-4 lg:grid-cols-5">
            <div className="space-y-4 lg:col-span-3">
              <Card titulo="Controle de saldo" subtitulo="Estornos compensados no documento original (retroativos)" acao={<Badge tom="DETERMINISTICO">sem IA</Badge>}>
                <div className="-mx-4 -my-4 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-left text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-medium">Documento</th><th className="px-3 py-2 font-medium">Data</th>
                        <th className="px-3 py-2 text-right font-medium">Faturado</th><th className="px-3 py-2 text-right font-medium">Estorno</th>
                        <th className="px-3 py-2 text-right font-medium">Acumulado</th><th className="px-3 py-2 text-right font-medium">Teto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {visao.saldo.documentos.map((d) => (
                        <tr key={d.nr_doc_miro} className={d.excedente > 0 ? "bg-red-50" : ""}>
                          <td className="px-3 py-2 font-medium">{d.nr_doc_miro}</td>
                          <td className="px-3 py-2">{dataBR(d.dt_referencia)}</td>
                          <td className="px-3 py-2 text-right">{brl(d.faturado)}</td>
                          <td className="px-3 py-2 text-right text-emerald-700">{d.estornado ? brl(d.estornado) : "—"}</td>
                          <td className={cx("px-3 py-2 text-right", d.excedente > 0 && "font-semibold text-red-700")}>{brl(d.acumulado)}</td>
                          <td className="px-3 py-2 text-right text-slate-500">{brl(d.teto)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card titulo="Histórico de preços (LPU)" subtitulo="dt_fim NULL da origem resolvido pela véspera do próximo reajuste">
                <table className="w-full text-xs">
                  <thead className="text-left text-slate-500"><tr><th className="py-1 font-medium">Item</th><th className="py-1 font-medium">Valor</th><th className="py-1 font-medium">Vigência resolvida</th><th className="py-1 font-medium">Origem</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {visao.precos.map((p) => (
                      <tr key={p.id_seq}>
                        <td className="py-1.5">{p.item}{p.nr_aditivo ? ` (aditivo ${p.nr_aditivo})` : ""}</td>
                        <td className="py-1.5 tabular-nums">{brl(p.valor)}</td>
                        <td className="py-1.5">{dataBR(p.inicio)} → {p.fim_resolvido ? dataBR(p.fim_resolvido) : "em aberto"}</td>
                        <td className="py-1.5 text-slate-500">id_seq {p.id_seq} · dt_fim {p.fim_origem ? dataBR(p.fim_origem) : <Badge tom="PENDENTE">NULL</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
            <div className="lg:col-span-2">
              <Assistente cd={cd} />
            </div>
          </div>
        </>
      )}
    </Shell>
  );
}

const SUGESTOES = ["Qual o saldo do contrato?", "O contrato estava vigente em 15/04/2025?", "Houve suspensão ou encerramento?", "Qual o histórico de preços?", "Quais alertas estão abertos?"];

function Assistente({ cd }: { cd: string }) {
  const [pergunta, setPergunta] = useState("");
  const [historico, setHistorico] = useState<{ pergunta: string; resposta: string; modelo?: string; degradado?: boolean }[]>([]);
  const [atual, setAtual] = useState<string | null>(null);
  const { estado, iniciar } = useStreamIA();
  const fimRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (atual && estado.status === "concluido") {
      setHistorico((h) => [...h, { pergunta: atual, resposta: estado.texto, modelo: estado.modelo, degradado: estado.degradado }]);
      setAtual(null);
    }
  }, [estado.status, estado.texto, estado.modelo, estado.degradado, atual]);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "nearest" });
  }, [estado.texto, historico.length]);

  function perguntar(p: string) {
    if (!p.trim() || atual) return;
    setAtual(p);
    setPergunta("");
    iniciar(`contracts/${cd}/ask`, { method: "POST", body: { pergunta: p } });
  }

  return (
    <Card titulo="Assistente do contrato" subtitulo="Responde com base no contexto determinístico do contrato" acao={<Badge tom="IA">IA</Badge>} className="flex h-full flex-col">
      <div className="max-h-[30rem] min-h-48 space-y-3 overflow-y-auto pr-1">
        {historico.length === 0 && !atual && (
          <div className="flex flex-wrap gap-1.5">
            {SUGESTOES.map((s) => (
              <button key={s} onClick={() => perguntar(s)} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 hover:bg-marca-50 hover:text-marca-700">{s}</button>
            ))}
          </div>
        )}
        {historico.map((h, i) => (
          <div key={i} className="space-y-1.5">
            <div className="ml-8 rounded-lg bg-marca-600 px-3 py-2 text-sm text-white">{h.pergunta}</div>
            <div className="mr-4 whitespace-pre-wrap rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-800">{h.resposta}</div>
            <div className="text-[10px] text-slate-400">{h.degradado ? "modo degradado · " : ""}{h.modelo}</div>
          </div>
        ))}
        {atual && (
          <div className="space-y-1.5">
            <div className="ml-8 rounded-lg bg-marca-600 px-3 py-2 text-sm text-white">{atual}</div>
            <div className={cx("mr-4 whitespace-pre-wrap rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-800", estado.status === "transmitindo" && "cursor-ia")}>
              {estado.texto || <span className="flex items-center gap-2 text-xs text-violet-700"><span className="h-2 w-2 animate-ping rounded-full bg-violet-500" />Consultando…</span>}
            </div>
            {estado.erro && <Aviso tom="erro">{estado.erro}</Aviso>}
          </div>
        )}
        <div ref={fimRef} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); perguntar(pergunta); }} className="mt-3 flex gap-2">
        <input value={pergunta} onChange={(e) => setPergunta(e.target.value)} maxLength={500} placeholder="Pergunte sobre vigência, saldo, preços…" className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <Botao type="submit" disabled={!!atual || pergunta.trim().length < 3}>Enviar</Botao>
      </form>
    </Card>
  );
}
