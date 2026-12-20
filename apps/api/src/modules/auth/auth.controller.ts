import { Body, Controller, Get, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { z } from 'zod';
import { DatabaseService } from '../../database/database.service';
import { validar } from '../../shared/validacao';
import { Publico, Usuario, UsuarioAutenticado } from './auth.types';

const LoginSchema = z.object({ email: z.string().email(), senha: z.string().min(1) });

@Controller('auth')
export class AuthController {
  constructor(private readonly db: DatabaseService, private readonly jwt: JwtService) {}

  @Publico()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown) {
    const { email, senha } = validar(LoginSchema, body);
    const u = await this.db.one<{ id: string; email: string; nome: string; senha_hash: string; papel: string; regionais: string[] }>(
      'select id, email, nome, senha_hash, papel, regionais from auditoria.usuario where lower(email) = lower($1)',
      [email],
    );
    // Mesmo erro para usuário inexistente e senha errada (não enumera contas).
    if (!u || !(await bcrypt.compare(senha, u.senha_hash))) throw new UnauthorizedException('Credenciais inválidas');
    const usuario = { id: u.id, email: u.email, nome: u.nome, papel: u.papel, regionais: u.regionais };
    const token = this.jwt.sign({ sub: u.id, email: u.email, nome: u.nome, papel: u.papel, regionais: u.regionais });
    return { token, usuario };
  }

  /** Usuários de demonstração (apenas e-mail/papel, sem senha) para a tela de login. */
  @Publico()
  @Get('demo-users')
  async demo() {
    return this.db.query('select email, nome, papel, regionais from auditoria.usuario order by papel, email');
  }

  @Get('me')
  me(@Usuario() usuario: UsuarioAutenticado) {
    return usuario;
  }
}
