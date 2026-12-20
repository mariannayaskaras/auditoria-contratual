export class ErroApi extends Error {
  constructor(public status: number, message: string, public detalhes?: unknown) {
    super(message);
  }
}

/** Todas as chamadas passam pelo BFF do Next (/api/bff), que injeta o token da sessão. */
export async function api<T>(caminho: string, init?: { method?: "GET" | "POST"; body?: unknown }): Promise<T> {
  const r = await fetch(`/api/bff/${caminho.replace(/^\//, "")}`, {
    method: init?.method ?? "GET",
    headers: { "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && typeof window !== "undefined") window.location.href = "/login";
  if (!r.ok) {
    const msg = Array.isArray(dados?.erros)
      ? dados.erros.map((e: { mensagem: string }) => e.mensagem).join("; ")
      : dados?.message ?? `Erro ${r.status}`;
    throw new ErroApi(r.status, typeof msg === "string" ? msg : JSON.stringify(msg), dados);
  }
  return dados as T;
}

export interface EventoSse {
  evento: string;
  dados: Record<string, unknown>;
}

/**
 * Lê um stream SSE via fetch + ReadableStream (EventSource não suporta POST
 * nem cabeçalhos). Chama onEvento a cada evento recebido.
 */
export async function stream(
  caminho: string,
  init: { method?: "GET" | "POST"; body?: unknown; signal?: AbortSignal },
  onEvento: (e: EventoSse) => void,
): Promise<void> {
  const r = await fetch(`/api/bff/${caminho.replace(/^\//, "")}`, {
    method: init.method ?? "GET",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
    cache: "no-store",
  });
  if (!r.ok || !r.body) {
    const dados = await r.json().catch(() => ({}));
    throw new ErroApi(r.status, dados?.message ?? `Erro ${r.status}`);
  }
  const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    buffer += value;
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const bloco = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const evento = /^event: (.*)$/m.exec(bloco)?.[1] ?? "message";
      const linha = /^data: (.*)$/m.exec(bloco)?.[1];
      if (linha) onEvento({ evento, dados: JSON.parse(linha) });
    }
  }
}
