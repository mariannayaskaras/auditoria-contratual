import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

/** Valida a entrada com zod e converte erros em 400 legível. */
export function validar<T extends z.ZodTypeAny>(schema: T, valor: unknown): z.infer<T> {
  const r = schema.safeParse(valor);
  if (!r.success) {
    throw new BadRequestException({
      message: 'Entrada inválida',
      erros: r.error.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })),
    });
  }
  return r.data;
}

export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
