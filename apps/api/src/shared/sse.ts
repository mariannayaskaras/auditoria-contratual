import type { Request, Response } from 'express';

/**
 * Server-Sent Events sobre a resposta HTTP. Usamos fetch + ReadableStream no
 * front (EventSource não envia header Authorization). O AbortController é
 * disparado quando o cliente fecha a conexão, cancelando a chamada à IA.
 */
export function abrirSse(req: Request, res: Response) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  return {
    signal: controller.signal,
    enviar(evento: string, dados: unknown) {
      if (!res.writableEnded) res.write(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);
    },
    fechar() {
      if (!res.writableEnded) res.end();
    },
  };
}
