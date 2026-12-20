import "server-only";

export const COOKIE_SESSAO = "auditoria_sessao";

export function apiUrl(): string {
  const url = process.env.API_URL;
  if (!url) throw new Error("API_URL não configurada");
  return url.replace(/\/$/, "");
}
