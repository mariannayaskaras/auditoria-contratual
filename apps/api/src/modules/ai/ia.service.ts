import { Inject, Injectable, Logger } from '@nestjs/common';
import { env } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import { PedidoIA, PedidoJsonIA, ProvedorIA } from './provedores';

export const PROVEDOR_IA = Symbol('PROVEDOR_IA');

/** Circuit breaker simples: após N falhas seguidas, abre por um tempo e usa fallback direto. */
export class CircuitBreaker {
  private falhas = 0;
  private abertoAte = 0;
  constructor(private readonly limite = 3, private readonly janelaMs = 60_000, private readonly agora = () => Date.now()) {}

  get aberto(): boolean {
    return this.agora() < this.abertoAte;
  }
  sucesso() {
    this.falhas = 0;
  }
  falha() {
    this.falhas++;
    if (this.falhas >= this.limite) {
      this.abertoAte = this.agora() + this.janelaMs;
      this.falhas = 0;
    }
  }
}

export interface MetaStream {
  modelo: string;
  degradado: boolean;
  motivo?: string;
}

export interface RegistroInteracao {
  usuarioId?: string | null;
  contratoId?: string | null;
  tipo: 'ASK' | 'MINUTA' | 'EXTRACAO';
  entrada: string;
}

/**
 * Fachada resiliente sobre o provedor de IA:
 *  - timeout por chamada; retry com backoff exponencial em chamadas JSON;
 *  - circuit breaker; fallback DETERMINÍSTICO (modo degradado sinalizado à UI);
 *  - trilha de auditoria de toda interação (auditoria.interacao_ia).
 */
@Injectable()
export class IaService {
  private readonly log = new Logger(IaService.name);
  private readonly breaker = new CircuitBreaker();

  constructor(private readonly db: DatabaseService, @Inject(PROVEDOR_IA) private readonly provedor: ProvedorIA) {}

  get modelo(): string {
    return this.provedor.nome;
  }

  /**
   * Streaming com fallback. Se o provedor falhar ANTES do primeiro token,
   * troca para o texto determinístico; se falhar no meio, conclui com aviso.
   */
  async *stream(
    pedido: PedidoIA,
    registro: RegistroInteracao,
    abort: AbortSignal,
  ): AsyncGenerator<{ meta?: MetaStream; texto?: string }> {
    const inicio = Date.now();
    let saida = '';
    let degradado = false;
    let motivo: string | undefined;

    const timeout = AbortSignal.timeout(env().AI_TIMEOUT_MS);
    const signal = AbortSignal.any([abort, timeout]);

    if (this.breaker.aberto) {
      degradado = true;
      motivo = 'Serviço de IA instável (circuit breaker aberto). Exibindo texto-modelo determinístico.';
    }

    if (!degradado) {
      try {
        let primeiro = true;
        for await (const pedaco of this.provedor.gerarStream(pedido, signal)) {
          if (primeiro) {
            yield { meta: { modelo: this.provedor.nome, degradado: false } };
            primeiro = false;
          }
          saida += pedaco;
          yield { texto: pedaco };
        }
        this.breaker.sucesso();
      } catch (e) {
        if (abort.aborted) return; // cliente desconectou: nada a fazer
        this.breaker.falha();
        this.log.warn(`Falha na IA (${registro.tipo}): ${(e as Error).message}`);
        if (saida) {
          const aviso = '\n\n[Geração interrompida por falha no serviço de IA. Revise antes de usar.]';
          saida += aviso;
          yield { texto: aviso };
          await this.registrar(registro, saida, true, inicio);
          return;
        }
        degradado = true;
        motivo = 'Falha ou timeout no serviço de IA. Exibindo texto-modelo determinístico.';
      }
    }

    if (degradado) {
      saida = pedido.fallback();
      yield { meta: { modelo: 'fallback-deterministico', degradado: true, motivo } };
      yield { texto: saida };
    }
    await this.registrar(registro, saida, degradado, inicio);
  }

  /** Chamada estruturada (extração) com timeout, retry e backoff. */
  async json<T>(pedido: PedidoJsonIA<T>, registro: RegistroInteracao, tentativas = 3): Promise<{ dados: T; tentativas: number }> {
    if (this.breaker.aberto) throw new Error('Circuit breaker aberto: extração adiada');
    let ultimoErro: unknown;
    for (let i = 1; i <= tentativas; i++) {
      const inicio = Date.now();
      try {
        const dados = await this.provedor.gerarJson(pedido, AbortSignal.timeout(env().AI_TIMEOUT_MS));
        this.breaker.sucesso();
        await this.registrar(registro, JSON.stringify(dados), false, inicio);
        return { dados, tentativas: i };
      } catch (e) {
        ultimoErro = e;
        this.breaker.falha();
        if (i < tentativas) await new Promise((r) => setTimeout(r, 2 ** i * 250));
      }
    }
    throw ultimoErro instanceof Error ? ultimoErro : new Error(String(ultimoErro));
  }

  private async registrar(r: RegistroInteracao, saida: string, degradado: boolean, inicio: number) {
    await this.db
      .query(
        `insert into auditoria.interacao_ia (usuario_id, contrato_id, tipo, modelo, entrada, saida, degradado, latencia_ms)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [r.usuarioId ?? null, r.contratoId ?? null, r.tipo, this.provedor.nome, r.entrada.slice(0, 8000), saida.slice(0, 8000), degradado, Date.now() - inicio],
      )
      .catch((e) => this.log.error(`Falha ao registrar interação IA: ${e.message}`));
  }
}
