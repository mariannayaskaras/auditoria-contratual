import { createParamDecorator, ExecutionContext, NotFoundException, SetMetadata } from '@nestjs/common';

export type Papel = 'ADMIN' | 'AUDITOR' | 'LEITOR';

export interface UsuarioAutenticado {
  id: string;
  email: string;
  nome: string;
  papel: Papel;
  regionais: string[];
}

export const PUBLICO = 'publico';
export const PAPEIS = 'papeis';

/** Rota sem autenticação (login, health). */
export const Publico = () => SetMetadata(PUBLICO, true);
/** Restringe a rota a papéis específicos (RBAC). */
export const Papeis = (...papeis: Papel[]) => SetMetadata(PAPEIS, papeis);

export const Usuario = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UsuarioAutenticado => ctx.switchToHttp().getRequest().usuario,
);

/**
 * Isolamento entre Regionais. Fora do escopo respondemos 404 (e não 403)
 * para não revelar a existência do recurso a outra regional.
 */
export function garantirRegional(usuario: UsuarioAutenticado, cdRegional: string | null | undefined): void {
  if (!cdRegional || !usuario.regionais.includes(cdRegional)) {
    throw new NotFoundException('Recurso não encontrado');
  }
}
