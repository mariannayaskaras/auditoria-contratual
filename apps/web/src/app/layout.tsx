import type { Metadata } from "next";
import { ProvedorSessao } from "@/components/sessao";
import "./globals.css";

export const metadata: Metadata = {
  title: "Auditoria Contratual — Cockpit",
  description: "Auditoria de medições e faturas contra contratos corporativos vivos",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="min-h-full font-sans">
        <ProvedorSessao>{children}</ProvedorSessao>
      </body>
    </html>
  );
}
