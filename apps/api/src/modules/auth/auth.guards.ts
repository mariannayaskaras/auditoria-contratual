import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PAPEIS, Papel, PUBLICO, UsuarioAutenticado } from './auth.types';

/** Guard global: exige JWT válido em toda rota não marcada com @Publico(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly jwt: JwtService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const publico = this.reflector.getAllAndOverride<boolean>(PUBLICO, [ctx.getHandler(), ctx.getClass()]);
    if (publico) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Token ausente');
    try {
      const payload = this.jwt.verify(token);
      if (!Array.isArray(payload.regionais)) throw new Error('claims inválidas');
      req.usuario = {
        id: payload.sub,
        email: payload.email,
        nome: payload.nome,
        papel: payload.papel,
        regionais: payload.regionais,
      } satisfies UsuarioAutenticado;
      return true;
    } catch {
      throw new UnauthorizedException('Token inválido ou expirado');
    }
  }
}

/** Guard global de papéis (RBAC). Sem @Papeis(), qualquer autenticado passa. */
@Injectable()
export class PapeisGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const papeis = this.reflector.getAllAndOverride<Papel[]>(PAPEIS, [ctx.getHandler(), ctx.getClass()]);
    if (!papeis?.length) return true;
    const usuario: UsuarioAutenticado | undefined = ctx.switchToHttp().getRequest().usuario;
    if (!usuario || !papeis.includes(usuario.papel)) {
      throw new ForbiddenException(`Ação permitida apenas para: ${papeis.join(', ')}`);
    }
    return true;
  }
}
