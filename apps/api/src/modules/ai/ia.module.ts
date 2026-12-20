import { Global, Module } from '@nestjs/common';
import { IaService, PROVEDOR_IA } from './ia.service';
import { criarProvedor } from './provedores';

@Global()
@Module({
  providers: [{ provide: PROVEDOR_IA, useFactory: criarProvedor }, IaService],
  exports: [IaService],
})
export class IaModule {}
