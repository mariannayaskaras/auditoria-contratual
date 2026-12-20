import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { env } from './config/env';
import { DatabaseModule } from './database/database.module';
import { IaModule } from './modules/ai/ia.module';
import { AuditoriaService } from './modules/auditoria/auditoria.service';
import { ContextoRepository } from './modules/auditoria/contexto.repository';
import { AuthController } from './modules/auth/auth.controller';
import { JwtAuthGuard, PapeisGuard } from './modules/auth/auth.guards';
import { ContractsController } from './modules/contracts/contracts.controller';
import { ContractsService } from './modules/contracts/contracts.service';
import { ExceptionsController } from './modules/exceptions/exceptions.controller';
import { ExceptionsService } from './modules/exceptions/exceptions.service';
import { ExtractionController } from './modules/extraction/extraction.controller';
import { ExtractionService } from './modules/extraction/extraction.service';
import { HealthController } from './modules/health/health.controller';
import { AdminController } from './modules/ingestion/admin.controller';
import { IngestionService } from './modules/ingestion/ingestion.service';

@Module({
  imports: [
    DatabaseModule,
    IaModule,
    JwtModule.register({ global: true, secret: env().JWT_SECRET, signOptions: { expiresIn: '8h', issuer: 'auditoria-api' } }),
  ],
  controllers: [HealthController, AuthController, ExceptionsController, ContractsController, ExtractionController, AdminController],
  providers: [
    // Ordem importa: autenticação antes do RBAC.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PapeisGuard },
    ContextoRepository,
    AuditoriaService,
    ExtractionService,
    IngestionService,
    ExceptionsService,
    ContractsService,
  ],
})
export class AppModule {}
