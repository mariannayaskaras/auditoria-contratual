import { Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { abrirSse } from '../../shared/sse';
import { validar } from '../../shared/validacao';
import { SISTEMA_ASK, VERSAO_PROMPT_ASK } from '../ai/prompts';
import { IaService } from '../ai/ia.service';
import { Usuario, UsuarioAutenticado } from '../auth/auth.types';
import { ContractsService } from './contracts.service';

const CompetenciaSchema = z.object({ competencia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
const PerguntaSchema = z.object({ pergunta: z.string().trim().min(3).max(500) });
const CodigoSchema = z.string().max(40).regex(/^[\w-]+$/);

@Controller('contracts')
export class ContractsController {
  constructor(private readonly service: ContractsService, private readonly ia: IaService) {}

  @Get()
  listar(@Usuario() u: UsuarioAutenticado) {
    return this.service.listar(u);
  }

  @Get(':id/timeline')
  timeline(@Usuario() u: UsuarioAutenticado, @Param('id') id: string, @Query() q: unknown) {
    const { competencia } = validar(CompetenciaSchema, q);
    return this.service.linhaDoTempo(u, validar(CodigoSchema, id), competencia);
  }

  /** Assistente Q&A em streaming, ancorado no contexto determinístico do contrato. */
  @Post(':id/ask')
  async ask(
    @Usuario() u: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { pergunta } = validar(PerguntaSchema, body);
    const ctx = await this.service.carregarAutorizado(u, validar(CodigoSchema, id)); // 404 fora da regional
    const contexto = await this.service.contextoPergunta(ctx);
    const sse = abrirSse(req, res);
    try {
      for await (const parte of this.ia.stream(
        {
          sistema: SISTEMA_ASK,
          usuario: `<contexto>\n${JSON.stringify({ ...contexto.visao, alertas: contexto.alertas })}\n</contexto>\n<pergunta>${pergunta}</pergunta>`,
          fallback: () => this.service.respostaDeterministica(ctx, contexto, pergunta),
        },
        { usuarioId: u.id, contratoId: ctx.contrato.id, tipo: 'ASK', entrada: `${VERSAO_PROMPT_ASK}: ${pergunta}` },
        sse.signal,
      )) {
        if (parte.meta) sse.enviar('meta', { ...parte.meta, prompt: VERSAO_PROMPT_ASK });
        if (parte.texto) sse.enviar('token', { t: parte.texto });
      }
      sse.enviar('fim', {});
    } catch (err) {
      sse.enviar('erro', { mensagem: (err as Error).message });
    } finally {
      sse.fechar();
    }
  }
}
