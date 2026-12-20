import { cookies } from "next/headers";
import { apiUrl, COOKIE_SESSAO } from "@/lib/servidor";

/**
 * Sessão do BFF: o JWT emitido pelo NestJS fica em cookie httpOnly + SameSite,
 * inacessível ao JavaScript do navegador (mitiga roubo de token via XSS).
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const r = await fetch(`${apiUrl()}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) return Response.json({ message: dados.message ?? "Falha no login" }, { status: r.status });
  (await cookies()).set(COOKIE_SESSAO, dados.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 8 * 60 * 60,
  });
  return Response.json({ usuario: dados.usuario });
}

export async function GET() {
  const token = (await cookies()).get(COOKIE_SESSAO)?.value;
  if (!token) return Response.json({ usuario: null }, { status: 401 });
  const r = await fetch(`${apiUrl()}/auth/me`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!r.ok) {
    (await cookies()).delete(COOKIE_SESSAO);
    return Response.json({ usuario: null }, { status: 401 });
  }
  return Response.json({ usuario: await r.json() });
}

export async function DELETE() {
  (await cookies()).delete(COOKIE_SESSAO);
  return new Response(null, { status: 204 });
}
