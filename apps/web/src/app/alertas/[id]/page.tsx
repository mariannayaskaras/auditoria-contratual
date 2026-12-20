"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { LinhaDoTempo, VisaoContrato } from "@/components/linha-do-tempo";
import { useSessao } from "@/components/sessao";
import { Shell } from "@/components/shell";
import { Aviso, Badge, Botao, Card, cx, Esqueleto, Kpi } from "@/components/ui";
import { useStreamIA } from "@/components/use-stream";
import { api, ErroApi } from "@/lib/api";
import { brl, dataBR, dataHoraBR, ROTULO_TIPO } from "@/lib/formato";

interface Detalhe {
  id: string;
  cd_contrato: string;
  cd_regional: string;
  cd_categoria: string;
  tipo: string;
  severidade: string;
  titulo: string;
  status: string;
  versao: number;
  politica: string;
  regra_codigo: string;
  id_boletim: string | null;
  nr_doc_miro: string | null;
  competencia: string | null;
  vl_esperado: string | null;
  vl_cobrado: string | null;
  vl_impacto: string;
  memoria_calculo: { formula: string; passos: { descricao: string; valor: string }[]; conclusao: string };
  clausula: { idAnexo: string; nmArquivo: string; tpDocumento: string; trecho: string } | null;
  decisoes: { decisao: string; motivo_codigo: string | null; comentario: string | null; criado_em: string; usuario: string }[];
}

export default function Cockpit() {
  const { id } = useParams<{ id: string }>();
  const { podeDecidir } = useSessao();
  const [det, setDet] = useState<Detalhe | null>(null);
  const [visao, setVisao] = useState<VisaoContrato | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const { estado: minuta, iniciar: gerarMinuta } = useStreamIA();

  const carregar = useCallback(async () => {
    try {
      const d = await api<Detalhe>(`exceptions/${id}`);
      setDet(d);
      // Linha do tempo na competência do alerta (ou hoje, se não houver)
      const q = d.competencia ? `?competencia=${d.competencia}` : "";
      api<VisaoContrato>(`contracts/${d.cd_contrato}/timeline${q}`).then(setVisao).catch((e) => setErro(e.message));
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    carregar();
    // A minuta (IA, ~5-6 s) começa em paralelo e NÃO bloqueia os dados financeiros.
    gerarMinuta(`exceptions/${id}/notification-draft`);
  }, [id, carregar, gerarMinuta]);

  if (erro && !det) {
    return (
      <Shell>
        <Aviso tom="erro">{erro === "Recurso não encontrado" ? "Alerta não encontrado ou fora da sua regional." : erro}</Aviso>
      </Shell>
    );
  }

  return (
    <Shell>
      <Link href="/alertas" className="text-sm text-marca-600 hover:underline">← Voltar aos alertas</Link>

      {!det ? (
        <div className="mt-4"><Esqueleto linhas={5} /></div>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <Link href={`/contratos/${det.cd_contrato}`} className="font-medium text-slate-700 hover:underline">{det.cd_contrato}</Link>
                <span>· {det.cd_categoria} · Regional {det.cd_regional}</span>
                <Badge tom={det.severidade}>{det.severidade}</Badge>
                <Badge tom={det.status}>{det.status}</Badge>
              </div>
              <h1 className="mt-1 text-xl font-semibold">{ROTULO_TIPO[det.tipo] ?? det.tipo}</h1>
              <p className="text-sm text-slate-600">{det.titulo}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Kpi rotulo="Impacto financeiro" valor={brl(det.vl_impacto)} destaque="risco" />
            <Kpi rotulo="Valor esperado" valor={brl(det.vl_esperado)} />
            <Kpi rotulo="Valor cobrado" valor={brl(det.vl_cobrado)} />
            <Kpi rotulo="Competência" valor={dataBR(det.competencia)} dica="Data de execução do serviço" />
            <Kpi rotulo="Regra · política" valor={<span className="text-sm">{det.regra_codigo} · {det.politica}</span>} />
          </div>

          <Card titulo="Linha do tempo jurídica" subtitulo="Versão contratual vigente na competência destacada" className="mt-4">
            {visao ? <LinhaDoTempo visao={visao} compacta /> : <Esqueleto linhas={3} />}
          </Card>

          {/* Workspace lado a lado */}
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card titulo="Memória de cálculo" subtitulo="Motor determinístico — reproduzível" acao={<Badge tom="DETERMINISTICO">sem IA</Badge>}>
              <code className="block rounded-md bg-slate-50 p-2 text-[11px] leading-relaxed text-slate-700">{det.memoria_calculo.formula}</code>
              <table className="mt-3 w-full text-xs">
                <tbody className="divide-y divide-slate-100">
                  {det.memoria_calculo.passos.map((p, i) => (
                    <tr key={i}>
                      <td className="py-1.5 pr-2 text-slate-600">{p.descricao}</td>
                      <td className="py-1.5 text-right font-medium tabular-nums whitespace-nowrap">{p.valor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 rounded-md bg-red-50 p-2 text-xs font-medium text-red-800">{det.memoria_calculo.conclusao}</p>
            </Card>

            <Card titulo="Cláusula literal" subtitulo="Trecho localizado no GED (busca determinística)" acao={<Badge tom="DETERMINISTICO">fonte</Badge>}>
              {det.clausula ? (
                <>
                  <div className="text-xs text-slate-500">
                    <span className="font-medium text-slate-700">{det.clausula.nmArquivo}</span> · {det.clausula.tpDocumento} · {det.clausula.idAnexo}
                  </div>
                  <blockquote className="mt-2 border-l-4 border-marca-600 bg-marca-50/60 p-3 font-serif text-sm leading-relaxed text-slate-800">
                    “{det.clausula.trecho}”
                  </blockquote>
                </>
              ) : (
                <p className="text-sm text-slate-500">Nenhuma cláusula específica localizada nos anexos do contrato.</p>
              )}
            </Card>

            <Card
              titulo="Minuta de notificação"
              subtitulo={minuta.modelo ? `Gerada por ${minuta.modelo} · revisar antes de enviar` : "Gerada por IA · revisar antes de enviar"}
              acao={<Badge tom="IA">IA</Badge>}
            >
              {minuta.degradado && <div className="mb-2"><Aviso tom="alerta">{minuta.motivo}</Aviso></div>}
              {minuta.status === "aguardando" && (
                <div className="space-y-3">
                  <p className="flex items-center gap-2 text-xs text-violet-700">
                    <span className="h-2 w-2 animate-ping rounded-full bg-violet-500" /> Redigindo minuta… os dados ao lado já estão disponíveis.
                  </p>
                  <Esqueleto linhas={6} />
                </div>
              )}
              {minuta.erro && <Aviso tom="erro">{minuta.erro}</Aviso>}
              {minuta.texto && (
                <pre className={cx("max-h-[28rem] overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800", minuta.status === "transmitindo" && "cursor-ia")}>
                  {minuta.texto}
                </pre>
              )}
              {(minuta.status === "concluido" || minuta.status === "erro") && (
                <div className="mt-3 flex gap-2">
                  <Botao variante="secundario" onClick={() => navigator.clipboard.writeText(minuta.texto)}>Copiar</Botao>
                  <Botao variante="secundario" onClick={() => gerarMinuta(`exceptions/${id}/notification-draft`)}>Gerar novamente</Botao>
                </div>
              )}
            </Card>
          </div>

          <Decisao det={det} podeDecidir={podeDecidir} aoDecidir={carregar} />
        </>
      )}
    </Shell>
  );
}

function Decisao({ det, podeDecidir, aoDecidir }: { det: Detalhe; podeDecidir: boolean; aoDecidir: () => void }) {
  const [modo, setModo] = useState<"nenhum" | "rejeitar">("nenhum");
  const [motivos, setMotivos] = useState<{ codigo: string; rotulo: string }[]>([]);
  const [motivo, setMotivo] = useState("");
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ tom: "erro" | "ok" | "alerta"; texto: string } | null>(null);

  useEffect(() => {
    api<{ codigo: string; rotulo: string }[]>("exceptions/motivos-rejeicao").then(setMotivos).catch(() => undefined);
  }, []);

  async function enviar(decisao: "CONFIRMAR" | "REJEITAR") {
    setEnviando(true);
    setMsg(null);
    try {
      await api(`exceptions/${det.id}/decision`, {
        method: "POST",
        body: decisao === "CONFIRMAR" ? { decisao, versao: det.versao, comentario: comentario || undefined } : { decisao, versao: det.versao, motivo, comentario: comentario || undefined },
      });
      setMsg({ tom: "ok", texto: decisao === "CONFIRMAR" ? "Alerta confirmado: glosa registrada." : "Alerta rejeitado com feedback estruturado." });
      setModo("nenhum");
      aoDecidir();
    } catch (e) {
      const conflito = e instanceof ErroApi && e.status === 409;
      setMsg({ tom: conflito ? "alerta" : "erro", texto: (e as Error).message });
      if (conflito) aoDecidir();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card titulo="Decisão humana" subtitulo="Toda decisão é registrada com autor, data e justificativa" className="mt-4">
      {msg && <div className="mb-3"><Aviso tom={msg.tom}>{msg.texto}</Aviso></div>}
      {det.status !== "ABERTA" ? (
        <p className="text-sm text-slate-600">Este alerta está <Badge tom={det.status}>{det.status}</Badge> e não aceita nova decisão.</p>
      ) : !podeDecidir ? (
        <Aviso tom="info">Seu perfil é somente leitura: apenas auditores podem decidir alertas.</Aviso>
      ) : modo === "nenhum" ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1 text-sm">
            <span className="text-xs font-medium text-slate-500">Comentário (opcional)</span>
            <input value={comentario} onChange={(e) => setComentario(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Ex.: glosar na próxima medição" />
          </label>
          <Botao variante="sucesso" disabled={enviando} onClick={() => enviar("CONFIRMAR")}>Confirmar alerta e glosar</Botao>
          <Botao variante="perigo" disabled={enviando} onClick={() => setModo("rejeitar")}>Rejeitar alerta…</Botao>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-medium">Por que este alerta não procede? <span className="font-normal text-slate-500">(o feedback calibra as regras)</span></p>
          <div className="grid gap-2 sm:grid-cols-2">
            {motivos.map((m) => (
              <label key={m.codigo} className={cx("flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm", motivo === m.codigo ? "border-marca-600 bg-marca-50" : "border-slate-200 hover:bg-slate-50")}>
                <input type="radio" name="motivo" checked={motivo === m.codigo} onChange={() => setMotivo(m.codigo)} />
                {m.rotulo}
              </label>
            ))}
          </div>
          <label className="block text-sm">
            <span className="text-xs font-medium text-slate-500">Justificativa {motivo === "OUTRO" ? "(obrigatória, mín. 10 caracteres)" : "(opcional)"}</span>
            <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <div className="flex gap-2">
            <Botao variante="perigo" disabled={!motivo || enviando} onClick={() => enviar("REJEITAR")}>Confirmar rejeição</Botao>
            <Botao variante="secundario" onClick={() => setModo("nenhum")}>Cancelar</Botao>
          </div>
        </div>
      )}

      {det.decisoes.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Histórico</h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {det.decisoes.map((d, i) => (
              <li key={i} className="flex flex-wrap gap-2">
                <Badge tom={d.decisao === "CONFIRMAR" ? "CONFIRMADA" : "REJEITADA"}>{d.decisao}</Badge>
                <span className="text-slate-700">{d.usuario}</span>
                <span className="text-slate-400">{dataHoraBR(d.criado_em)}</span>
                {d.motivo_codigo && <span className="text-slate-600">· {d.motivo_codigo}</span>}
                {d.comentario && <span className="italic text-slate-600">“{d.comentario}”</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
