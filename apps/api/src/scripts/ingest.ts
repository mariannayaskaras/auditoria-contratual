/**
 * Uso local: aplica seed de usuários de demonstração e roda a ingestão completa.
 *   npm run ingest            -> ingestão + extração + auditoria
 *   npm run ingest -- --aprovar-seed -> também aprova as extrações dos cenários de demo
 */
import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../app.module';
import { DatabaseService } from '../database/database.service';
import { ExtractionService } from '../modules/extraction/extraction.service';
import { IngestionService } from '../modules/ingestion/ingestion.service';

const USUARIOS = [
  { email: 'admin@demo.com', nome: 'Diretoria de Auditoria', papel: 'ADMIN', regionais: ['SUL', 'SUDESTE', 'NORDESTE'] },
  { email: 'ana.sul@demo.com', nome: 'Ana (Auditora Sul)', papel: 'AUDITOR', regionais: ['SUL'] },
  { email: 'bruno.sudeste@demo.com', nome: 'Bruno (Auditor Sudeste)', papel: 'AUDITOR', regionais: ['SUDESTE'] },
  { email: 'carla.leitora@demo.com', nome: 'Carla (Leitora Sul)', papel: 'LEITOR', regionais: ['SUL'] },
];

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  const db = app.get(DatabaseService);
  // A senha dos usuários de demo vem do ambiente e nunca é versionada.
  const senhaDemo = process.env.DEMO_PASSWORD;
  if (!senhaDemo || senhaDemo.length < 8) throw new Error('Defina DEMO_PASSWORD (mínimo 8 caracteres) no .env antes da ingestão.');
  const hash = await bcrypt.hash(senhaDemo, 10);
  for (const u of USUARIOS) {
    await db.query(
      `insert into auditoria.usuario (email, nome, senha_hash, papel, regionais) values ($1,$2,$3,$4,$5)
       on conflict (email) do update set nome = excluded.nome, papel = excluded.papel, regionais = excluded.regionais, senha_hash = excluded.senha_hash`,
      [u.email, u.nome, hash, u.papel, u.regionais],
    );
  }
  const rel = await app.get(IngestionService).executar();
  console.log(JSON.stringify(rel, null, 2));

  if (process.argv.includes('--aprovar-seed')) {
    // Cenários de demo: aditivo do CT-2025-001, suspensão do CT-2025-002, encerramento do CT-2024-003.
    // O aditivo do CT-2025-006 fica PENDENTE para demonstrar o fluxo de validação humana.
    const admin = await db.one<{ id: string; nome: string; email: string; regionais: string[] }>(
      `select id, nome, email, regionais from auditoria.usuario where email = 'admin@demo.com'`,
    );
    const pendentes = await db.query<{ id: string; cd_contrato: string }>(
      `select e.id, c.cd_contrato from auditoria.extracao_ia e join auditoria.contrato c on c.id = e.contrato_id
        where e.status = 'PENDENTE' and c.cd_contrato in ('CT-2025-001','CT-2025-002','CT-2024-003')`,
    );
    for (const p of pendentes) {
      const r = await app.get(ExtractionService).decidir(p.id, { ...admin!, papel: 'ADMIN' }, true);
      console.log(`Extração aprovada (seed) ${p.cd_contrato}:`, JSON.stringify(r.auditoria));
    }
  }
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
