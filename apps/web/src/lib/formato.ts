const fmtBRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const brl = (v: number | string | null | undefined) =>
  v === null || v === undefined || v === "" ? "—" : fmtBRL.format(Number(v));

export const dataBR = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

export const dataHoraBR = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

export const ROTULO_TIPO: Record<string, string> = {
  EXECUCAO_FORA_VIGENCIA: "Execução fora da vigência",
  EXECUCAO_DURANTE_SUSPENSAO: "Execução durante suspensão",
  EXECUCAO_POS_ENCERRAMENTO: "Execução após encerramento",
  PRECO_DIVERGENTE: "Preço divergente da LPU",
  QUANTIDADE_EXCEDENTE: "Quantidade excedente",
  GLOSA_SLA_NAO_APLICADA: "Glosa de SLA não aplicada",
  FATURA_SEM_BOLETIM: "Fatura sem boletim",
  SALDO_EXCEDIDO: "Saldo contratual excedido",
  APROVACAO_TARDIA: "Aprovação tardia de boletim",
};

export const ROTULO_EVENTO: Record<string, string> = {
  ORIGINAL: "Contrato original",
  ADITIVO_VALOR: "Aditivo de valor",
  REAJUSTE_LPU: "Reajuste de LPU",
  PRORROGACAO: "Prorrogação",
  SUSPENSAO: "Suspensão",
  ENCERRAMENTO: "Encerramento antecipado",
};

export const ROTULO_VIGENCIA: Record<string, string> = {
  VIGENTE: "Vigente",
  SUSPENSO: "Suspenso",
  ENCERRADO: "Encerrado",
  EXPIRADO: "Fora da vigência",
  NAO_INICIADO: "Não iniciado",
};

export const ROTULO_FONTE: Record<string, string> = {
  ORIGEM_MESTRE: "tb_contratos_mestre",
  ORIGEM_LPU: "tb_itens_lpu_origem",
  EXTRACAO_IA: "Extração IA validada",
};
