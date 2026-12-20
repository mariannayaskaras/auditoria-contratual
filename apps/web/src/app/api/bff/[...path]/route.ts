import { cookies } from "next/headers";
import { apiUrl, COOKIE_SESSAO } from "@/lib/servidor";

/**
 * Proxy do BFF: anexa o token da sessão (cookie httpOnly) e repassa a resposta
 * SEM bufferizar — o corpo é um stream, então os eventos SSE da IA chegam ao
 * navegador token a token. Só caminhos de recursos conhecidos são encaminhados.
 */
const PERMITIDOS = /^(exceptions|contracts|extractions|admin)(\/[\w.-]+)*$/;

async function encaminhar(request: Request, ctx: RouteContext<"/api/bff/[...path]">) {
  const { path } = await ctx.params;
  const caminho = path.join("/");
  if (!PERMITIDOS.test(caminho)) return Response.json({ message: "Rota não permitida" }, { status: 404 });

  const token = (await cookies()).get(COOKIE_SESSAO)?.value;
  if (!token) return Response.json({ message: "Sessão expirada" }, { status: 401 });

  const url = new URL(request.url);
  const upstream = await fetch(`${apiUrl()}/${caminho}${url.search}`, {
    method: request.method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: request.headers.get("accept") ?? "application/json",
    },
    body: request.method === "GET" ? undefined : await request.text(),
    cache: "no-store",
    signal: request.signal, // cliente fechou a aba -> cancela a chamada (e a IA) no backend
  });

  const headers = new Headers({ "Content-Type": upstream.headers.get("content-type") ?? "application/json" });
  if (headers.get("Content-Type")?.includes("text/event-stream")) {
    headers.set("Cache-Control", "no-cache, no-transform");
    headers.set("X-Accel-Buffering", "no");
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export const GET = encaminhar;
export const POST = encaminhar;
