import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { validar } from '../../shared/validacao';
import { Papeis, Usuario, UsuarioAutenticado } from '../auth/auth.types';
import { ExtractionService } from './extraction.service';

const DecisaoSchema = z.object({
  aprovar: z.boolean(),
  evento: z
    .object({
      dt_efeito: z.string().optional(),
      dt_fim: z.string().nullable().optional(),
      vl_delta: z.number().nullable().optional(),
      nr_aditivo: z.number().int().nullable().optional(),
    })
    .optional(),
});

@Controller('extractions')
export class ExtractionController {
  constructor(private readonly service: ExtractionService) {}

  @Get()
  listar(@Usuario() u: UsuarioAutenticado, @Query('status') status?: string) {
    return this.service.listar(u, status && /^[A-Z]+$/.test(status) ? status : undefined);
  }

  /** Validação humana da proposta extraída pela IA (aprovar, corrigir ou rejeitar). */
  @Post(':id/review')
  @HttpCode(200)
  @Papeis('AUDITOR', 'ADMIN')
  revisar(@Usuario() u: UsuarioAutenticado, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { aprovar, evento } = validar(DecisaoSchema, body);
    return this.service.decidir(id, u, aprovar, evento);
  }
}
