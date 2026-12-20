import { Controller, HttpCode, Post } from '@nestjs/common';
import { Papeis } from '../auth/auth.types';
import { IngestionService } from './ingestion.service';

@Controller('admin')
export class AdminController {
  constructor(private readonly ingestion: IngestionService) {}

  /** Reprocessa origem → domínio → extração incremental → auditoria. Idempotente. */
  @Post('ingest')
  @HttpCode(200)
  @Papeis('ADMIN')
  ingest() {
    return this.ingestion.executar();
  }
}
