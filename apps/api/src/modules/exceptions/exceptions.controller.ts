import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { abrirSse } from '../../shared/sse';
import { validar } from '../../shared/validacao';
import { SISTEMA_MINUTA, VERSAO_PROMPT_MINUTA } from '../ai/prompts';
import { IaService } from '../ai/ia.service';
import { Papeis, Usuario, UsuarioAutenticado } from '../auth/auth.types';
import { DecisaoSchema, ExceptionsService, FiltroSchema, MOTIVOS_REJEICAO } from './exceptions.service';

@Controller('exceptions')
export class ExceptionsController {
  constructor(private readonly service: ExceptionsService, private readonly ia: IaService) {}

  @Get()
  listar(@Usuario() u: UsuarioAutenticado, @Query() query: unknown) {
    return this.service.listar(u, validar(FiltroSchema, query));
  }

  @Get('motivos-rejeicao')
  motivos() {
    return Object.entries(MOTIVOS_REJEICAO).map(([codigo, rotulo]) => ({ codigo, rotulo }));
  }

  @Get('feedback/resumo')
  feedback(@Usuario() u: UsuarioAutenticado) {
    return this.service.resumoFeedback(u);
  }

  @Get(':id')
  detalhe(@Usuario() u: UsuarioAutenticado, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detalhe(u, id);
  }

  /** Fluxo de decisão humana — LEITOR não decide. */
  @Post(':id/decision')
  @HttpCode(200)
  @Papeis('AUDITOR', 'ADMIN')
  decidir(@Usuario() u: UsuarioAutenticado, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.service.decidir(u, id, validar(DecisaoSchema, body));
  }

  /**
   * Minuta de notificação gerada por IA, em streaming (SSE).
   * Os dados financeiros vêm de GET /exceptions/:id — a UI não espera por isto.
   */
  @Get(':id/notification-draft')
  async minuta(
    @Usuario() u: UsuarioAutenticado,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const e = await this.service.detalhe(u, id); // autoriza ANTES de abrir o stream
    const sse = abrirSse(req, res);
    const fatos = {
      contrato: e.cd_contrato,
      titulo: e.titulo,
      competencia: e.competencia,
      documentos: e.nr_doc_miro,
      boletim: e.id_boletim,
      memoria_calculo: e.memoria_calculo,
      clausula: e.clausula,
    };
    try {
      for await (const parte of this.ia.stream(
        {
          sistema: SISTEMA_MINUTA,
          usuario: `<fatos>\n${JSON.stringify(fatos, null, 2)}\n</fatos>\nRedija a minuta de notificação.`,
          fallback: () => this.service.minutaDeterministica(e),
        },
        { usuarioId: u.id, contratoId: e.contrato_id, tipo: 'MINUTA', entrada: `${VERSAO_PROMPT_MINUTA}:${id}` },
        sse.signal,
      )) {
        if (parte.meta) sse.enviar('meta', { ...parte.meta, prompt: VERSAO_PROMPT_MINUTA });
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
