import { Controller, Get } from '@nestjs/common';
import { env } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import { Publico } from '../auth/auth.types';

@Controller()
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Publico()
  @Get()
  raiz() {
    return { servico: 'auditoria-contratual-api', docs: 'Veja README.md', health: '/health' };
  }

  @Publico()
  @Get('health')
  async health() {
    const inicio = Date.now();
    await this.db.query('select 1');
    return { status: 'ok', banco_ms: Date.now() - inicio, ia: env().AI_PROVIDER };
  }
}
