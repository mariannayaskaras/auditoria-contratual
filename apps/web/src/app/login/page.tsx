"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSessao } from "@/components/sessao";
import { Aviso, Botao } from "@/components/ui";

export default function Login() {
  const { entrar, usuario } = useSessao();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (usuario) router.replace("/alertas");
  }, [usuario, router]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await entrar(email, senha);
      router.replace("/alertas");
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-marca-900 p-4">
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl md:grid md:grid-cols-2">
        <div className="bg-marca-700 p-8 text-white">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-white/10 font-semibold">AC</div>
          <h1 className="mt-6 text-2xl font-semibold leading-tight">Cockpit de Auditoria Contratual</h1>
          <p className="mt-3 text-sm text-white/75">
            Medições de campo e faturas SAP auditadas contra a versão contratual vigente na competência:
            aditivos, prorrogações, suspensões, encerramentos e estornos.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-white/80">
            <li>• Cálculos 100% determinísticos</li>
            <li>• IA para extração e redação, sempre com revisão humana</li>
            <li>• Isolamento estrito entre Regionais</li>
          </ul>
        </div>
        <form onSubmit={enviar} className="space-y-4 p-8">
          <h2 className="text-lg font-semibold">Entrar</h2>
          <label className="block text-sm">
            <span className="text-xs font-medium text-slate-500">E-mail</span>
            <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm">
            <span className="text-xs font-medium text-slate-500">Senha</span>
            <input type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          {erro && <Aviso tom="erro">{erro}</Aviso>}
          <Botao type="submit" disabled={enviando} className="w-full">{enviando ? "Entrando…" : "Entrar"}</Botao>
        </form>
      </div>
    </div>
  );
}
