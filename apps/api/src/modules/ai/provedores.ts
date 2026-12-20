import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';

export interface PedidoIA {
  sistema: string;
  usuario: string;
  /** Resposta determinística usada pelo mock e como fallback (modo degradado). */
  fallback: () => string;
}

export interface PedidoJsonIA<T> {
  sistema: string;
  usuario: string;
  esquema: object;
  fallback: () => T;
}

export interface ProvedorIA {
  readonly nome: string;
  gerarStream(pedido: PedidoIA, signal: AbortSignal): AsyncIterable<string>;
  gerarJson<T>(pedido: PedidoJsonIA<T>, signal: AbortSignal): Promise<T>;
}

const esperar = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Error('abortado'));
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), reject(new Error('abortado'))), { once: true });
  });

/**
 * Provedor MOCK: determinístico e sem custo. Simula a latência real de um LLM
 * (o desafio pede 5–6 s): ~1,5 s até o primeiro token e o restante em streaming.
 */
export class MockProvider implements ProvedorIA {
  readonly nome = 'mock-gemini';
  constructor(private readonly latenciaMs = env().AI_MOCK_LATENCY_MS) {}

  async *gerarStream(pedido: PedidoIA, signal: AbortSignal): AsyncIterable<string> {
    const texto = pedido.fallback();
    const pedacos = texto.match(/\S+\s*/g) ?? [texto];
    const primeiroToken = Math.round(this.latenciaMs * 0.27);
    await esperar(primeiroToken, signal);
    const porPedaco = Math.max(5, Math.floor((this.latenciaMs - primeiroToken) / pedacos.length));
    for (const p of pedacos) {
      yield p;
      await esperar(porPedaco, signal);
    }
  }

  async gerarJson<T>(pedido: PedidoJsonIA<T>): Promise<T> {
    return pedido.fallback();
  }
}

/** Gemini real — via API key (AI Studio) ou Vertex AI (ADC no GCP). */
export class GeminiProvider implements ProvedorIA {
  readonly nome: string;
  private readonly client: GoogleGenAI;
  private readonly modelo: string;

  constructor() {
    const cfg = env();
    this.modelo = cfg.GEMINI_MODEL;
    this.nome = `${cfg.AI_PROVIDER}:${cfg.GEMINI_MODEL}`;
    this.client =
      cfg.AI_PROVIDER === 'vertex'
        ? new GoogleGenAI({ vertexai: true, project: cfg.GOOGLE_CLOUD_PROJECT, location: cfg.GOOGLE_CLOUD_LOCATION })
        : new GoogleGenAI({ apiKey: cfg.GEMINI_API_KEY });
  }

  async *gerarStream(pedido: PedidoIA, signal: AbortSignal): AsyncIterable<string> {
    const stream = await this.client.models.generateContentStream({
      model: this.modelo,
      contents: pedido.usuario,
      config: { systemInstruction: pedido.sistema, temperature: 0.2, abortSignal: signal },
    });
    for await (const chunk of stream) {
      if (chunk.text) yield chunk.text;
    }
  }

  async gerarJson<T>(pedido: PedidoJsonIA<T>, signal: AbortSignal): Promise<T> {
    const r = await this.client.models.generateContent({
      model: this.modelo,
      contents: pedido.usuario,
      config: {
        systemInstruction: pedido.sistema,
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: pedido.esquema,
        abortSignal: signal,
      },
    });
    return JSON.parse(r.text ?? '{}') as T;
  }
}

export function criarProvedor(): ProvedorIA {
  return env().AI_PROVIDER === 'mock' ? new MockProvider() : new GeminiProvider();
}
