"use client";

import { useCallback, useEffect, useState } from "react";
import { useSessao } from "@/components/sessao";
import { Shell } from "@/components/shell";
import { Aviso, Badge, Botao, Card, Esqueleto } from "@/components/ui";
import { api } from "@/lib/api";
import { dataHoraBR, ROTULO_EVENTO } from "@/lib/formato";

interface Evento { tipo: string; dt_efeito: string; dt_fim?: string | null; vl_delta?: number | null; nr_aditivo?: number | null; trecho_literal: string; confianca: number }
interface Extracao {
  id: string;
  fonte_ref: string;
  status: string;
  modelo: string;
  prompt_versao: string;
  payload: { evento: Evento; fontes_corroborantes: string[] } | null;
  erro: string | null;
  tentativas: number;
  criado_em: string;
  revisado_em: string | null;
  revisado_por: string | null;
  cd_contrato: string;
  cd_regional: string;
  nm_arquivo: string | null;
  tp_documento: string | null;
}

export default function Extracoes() {
  const { usuario, podeDecidir } = useSessao();
  const [lista, setLista] = useState<Extracao[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ingestao, setIngestao] = useState<{ rodando: boolean; resultado?: string }>({ rodando: false });

  const carregar = useCallback(() => {
    api<Extracao[]>("extractions").then(setLista).catch((e) => setErro(e.message));
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function reprocessar() {
    setIngestao({ rodando: true });
    try {
      const r = await api<{ contratos: number; rejeitados: unknown[]; extracao: { documentosAvaliados: number; ignoradosSemMudanca: number; propostasCriadas: number }; auditoria: { geradas: number }[] }>("admin/ingest", { method: "POST" });
      setIngestao({
        rodando: false,
        resultado: `${r.contratos} contratos consolidados (${r.rejeitados.length} rejeitados) · ${r.extracao.documentosAvaliados} documentos avaliados, ${r.extracao.ignoradosSemMudanca} sem mudança (não enviados à IA), ${r.extracao.propostasCriadas} novas propostas · ${r.auditoria.reduce((a, x) => a + x.geradas, 0)} alertas vigentes`,
      });
      carregar();
    } catch (e) {
      setIngestao({ rodando: false, resultado: `Erro: ${(e as Error).message}` });
    }
  }

  const pendentes = lista?.filter((e) => e.status === "PENDENTE") ?? [];
  const revisadas = lista?.filter((e) => e.status !== "PENDENTE") ?? [];

  return (
    <Shell>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Extrações de IA aguardando validação</h1>
          <p className="max-w-3xl text-sm text-slate-500">
            A IA lê aditivos, termos e observações jurídicas (somente documentos novos ou alterados, por hash) e propõe eventos estruturados.
            Nada impacta a auditoria antes da aprovação humana.
          </p>
        </div>
        {usuario?.papel === "ADMIN" && (
          <Botao variante="secundario" disabled={ingestao.rodando} onClick={reprocessar}>{ingestao.rodando ? "Reprocessando…" : "Reprocessar ingestão"}</Botao>
        )}
      </div>
      {ingestao.resultado && <div className="mb-4"><Aviso tom={ingestao.resultado.startsWith("Erro") ? "erro" : "ok"}>{ingestao.resultado}</Aviso></div>}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {!lista && !erro && <Esqueleto linhas={5} />}

      {lista && pendentes.length === 0 && <Aviso tom="ok">Nenhuma extração pendente nas suas regionais.</Aviso>}
      <div className="grid gap-4 lg:grid-cols-2">
        {pendentes.map((e) => <CartaoExtracao key={e.id} e={e} podeDecidir={podeDecidir} aoDecidir={carregar} />)}
      </div>

      {revisadas.length > 0 && (
        <Card titulo="Histórico de revisões" className="mt-6">
          <ul className="divide-y divide-slate-100 text-sm">
            {revisadas.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 py-2">
                <Badge tom={e.status}>{e.status}</Badge>
                <span className="font-medium">{e.cd_contrato}</span>
                <span className="text-slate-600">{e.payload ? ROTULO_EVENTO[e.payload.evento.tipo] : e.erro}</span>
                <span className="text-slate-400">· {e.nm_arquivo ?? e.fonte_ref}</span>
                {e.revisado_por && <span className="text-slate-400">· {e.revisado_por} em {dataHoraBR(e.revisado_em)}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Shell>
  );
}

function CartaoExtracao({ e, podeDecidir, aoDecidir }: { e: Extracao; podeDecidir: boolean; aoDecidir: () => void }) {
  const ev = e.payload!.evento;
  const [campos, setCampos] = useState({ dt_efeito: ev.dt_efeito, dt_fim: ev.dt_fim ?? "", vl_delta: ev.vl_delta ?? "", nr_aditivo: ev.nr_aditivo ?? "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function decidir(aprovar: boolean) {
    setEnviando(true);
    setMsg(null);
    try {
      await api(`extractions/${e.id}/review`, {
        method: "POST",
        body: {
          aprovar,
          evento: aprovar
            ? {
                dt_efeito: campos.dt_efeito,
                dt_fim: campos.dt_fim || null,
                vl_delta: campos.vl_delta === "" ? null : Number(campos.vl_delta),
                nr_aditivo: campos.nr_aditivo === "" ? null : Number(campos.nr_aditivo),
              }
            : undefined,
        },
      });
      aoDecidir();
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const campo = (k: keyof typeof campos, rotulo: string, placeholder: string) => (
    <label className="text-xs">
      <span className="font-medium text-slate-500">{rotulo}</span>
      <input value={campos[k]} placeholder={placeholder} disabled={!podeDecidir} onChange={(x) => setCampos({ ...campos, [k]: x.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
    </label>
  );

  return (
    <Card
      titulo={<span className="flex items-center gap-2">{ROTULO_EVENTO[ev.tipo]} <Badge tom="PENDENTE">pendente</Badge></span>}
      subtitulo={`${e.cd_contrato} · ${e.cd_regional} · ${e.nm_arquivo ?? e.fonte_ref}`}
      acao={<Badge tom="IA">confiança {(ev.confianca * 100).toFixed(0)}%</Badge>}
    >
      <blockquote className="border-l-4 border-violet-300 bg-violet-50/50 p-2.5 font-serif text-sm italic text-slate-700">“{ev.trecho_literal}”</blockquote>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {campo("dt_efeito", ev.tipo === "SUSPENSAO" ? "Início da suspensão" : "Data de assinatura", "DD/MM/AAAA")}
        {ev.tipo !== "ADITIVO_VALOR" && campo("dt_fim", ev.tipo === "SUSPENSAO" ? "Fim da suspensão" : "Data de corte", "DD/MM/AAAA")}
        {ev.tipo === "ADITIVO_VALOR" && campo("vl_delta", "Valor do acréscimo (R$)", "0.00")}
        {ev.tipo === "ADITIVO_VALOR" && campo("nr_aditivo", "Nº do aditivo", "1")}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-slate-500">
        <span>Modelo {e.modelo} · prompt {e.prompt_versao} · {e.tentativas} tentativa(s)</span>
        {e.payload!.fontes_corroborantes.length > 0 && <Badge tom="VIGENTE">corroborado por {e.payload!.fontes_corroborantes.join(", ")}</Badge>}
      </div>
      {msg && <div className="mt-3"><Aviso tom="erro">{msg}</Aviso></div>}
      {podeDecidir ? (
        <div className="mt-4 flex gap-2">
          <Botao disabled={enviando} onClick={() => decidir(true)}>Aprovar e aplicar ao contrato</Botao>
          <Botao variante="secundario" disabled={enviando} onClick={() => decidir(false)}>Rejeitar</Botao>
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-500">Perfil somente leitura.</p>
      )}
    </Card>
  );
}
