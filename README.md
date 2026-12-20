# Auditoria Contratual — Trilha B (Full Stack Pleno)

Cockpit de auditoria que cruza **medições de campo** e **faturas SAP** com contratos que mudam no tempo:
aditivos de LPU, prorrogações, suspensões, encerramento antecipado e estornos retroativos.

- **apps/api**: BFF em NestJS 11. Expõe exceções, linha do tempo, decisões, o assistente `/contracts/:id/ask` e RBAC com isolamento por Regional.
- **apps/web**: Cockpit em Next.js 16 (App Router). Tem timeline com a versão vigente na competência, workspace lado a lado e minuta da IA em streaming.
- **db/**: migrations SQL com as 5 tabelas de origem (somente leitura), o schema de domínio `auditoria` e as permissões de menor privilégio, mais o seed com 6 contratos cobrindo todos os cenários.
**Demo:** https://auditoria-contratual.vercel.app · **API:** https://auditoria-contratual-api.vercel.app (Vercel, região gru1; banco no Supabase sa-east-1)

- Decisões de arquitetura estão em [DECISIONS.md](DECISIONS.md) e os prompts em [PROMPTS.md](PROMPTS.md).

## Arquitetura

```
Navegador ──► Next.js (apps/web)
               ├─ /api/session    → login; JWT guardado em cookie httpOnly
               └─ /api/bff/[...]  → proxy (whitelist + streaming SSE) ──► NestJS (apps/api) ──► Postgres
                                                                              │
                                                                              └─► IA (mock | Gemini | Vertex)
```

O navegador nunca recebe o token nem chama a API diretamente.

## Rodando localmente

Pré-requisitos: Node 20+ e PostgreSQL 15+.

1. Crie o banco:

```bash
createdb auditoria
```

2. Configure as variáveis de ambiente:

```bash
cp apps/api/.env.example apps/api/.env && cp apps/web/.env.example apps/web/.env.local
```

3. Instale as dependências:

```bash
(cd apps/api && npm ci) && (cd apps/web && npm ci)
```

4. Aplique as migrations e o seed, rode a ingestão e aprove as extrações de exemplo:

```bash
./db/reset-local.sh
```

5. Suba a API (porta 3001):

```bash
cd apps/api && npm run build && npm start
```

6. Suba o web (porta 3000):

```bash
cd apps/web && npm run build && npm start
```

Testes do motor determinístico (40 casos):

```bash
cd apps/api && npm test
```

## Usuários de demonstração (senha `demo123`)

> Credenciais **de demonstração**, expostas de propósito para facilitar a avaliação: os usuários e os dados do seed são fictícios. Os segredos reais (senha do banco, `JWT_SECRET`) ficam só em variáveis de ambiente e nunca são versionados. Em produção, o login seria corporativo (OIDC) e esta tela de seleção não existiria.

| E-mail | Papel | Regionais |
|---|---|---|
| admin@demo.com | ADMIN | SUL, SUDESTE, NORDESTE |
| ana.sul@demo.com | AUDITOR | SUL |
| bruno.sudeste@demo.com | AUDITOR | SUDESTE |
| carla.leitora@demo.com | LEITOR (sem decisão) | SUL |

## API (todas exigem `Authorization: Bearer`, exceto login/health)

| Método | Rota | Descrição |
|---|---|---|
| POST | /auth/login | Emite o JWT |
| GET | /exceptions | Lista de exceções com filtros `status`, `tipo`, `severidade` e `contrato` |
| GET | /exceptions/:id | Detalhe: memória de cálculo, cláusula literal e evento de origem |
| POST | /exceptions/:id/decision | `CONFIRMAR` ou `REJEITAR` (motivo estruturado). Usa lock otimista e devolve 409 em conflito. Só AUDITOR/ADMIN |
| GET | /exceptions/:id/notification-draft | Minuta da IA via SSE |
| GET | /exceptions/feedback/resumo | Agregado dos motivos de rejeição (feedback para as regras) |
| GET | /contracts | Contratos visíveis ao usuário |
| GET | /contracts/:id/timeline?competencia= | Linha do tempo jurídica e versão vigente na data |
| POST | /contracts/:id/ask | Assistente Q&A via SSE, ancorado no contexto determinístico |
| GET / POST | /extractions, /extractions/:id/review | Fila de validação humana das extrações da IA |
| POST | /admin/ingest | Reprocessa a ingestão de forma idempotente (ADMIN) |

Recurso fora da Regional do usuário devolve **404**, não 403, para não revelar que o recurso existe.

## Cenários do seed e alertas esperados (total R$ 51.210,00)

| Contrato | Cenário | Alerta |
|---|---|---|
| CT-2025-001 | Reajuste LPU em 01/07; NF de maio cobrada a R$ 165 | PRECO_DIVERGENTE R$ 1.500 |
| CT-2025-001 | SLA 96% (faixa 5%) | GLOSA_SLA R$ 660 |
| CT-2025-002 | Serviço executado durante a suspensão | SUSPENSAO R$ 18.750 |
| CT-2025-002 | SLA 93% (meta 95%, 2% por ponto) | GLOSA_SLA R$ 900 |
| CT-2025-002 | Aprovação 50 dias após a execução | APROVACAO_TARDIA (regra só de LIMPEZA) |
| CT-2024-003 | Execução após a data de corte; residual antes do corte é aceito | POS_ENCERRAMENTO R$ 8.800 |
| CT-2025-004 | Teto de R$ 50 mil com estorno retroativo | SALDO R$ 5.000 |
| CT-2025-004 | Fatura sem boletim | FATURA_SEM_BOLETIM R$ 5.000 |
| CT-2023-005 | Execução após o fim da vigência | FORA_VIGENCIA R$ 10.000 |
| CT-2025-006 | Preço da emissão usado em vez do preço da competência | PRECO_DIVERGENTE R$ 600 |

## Variáveis de ambiente

**API:**

- `DATABASE_URL`, `DATABASE_SSL`, `JWT_SECRET`, `CORS_ORIGINS`
- `AI_PROVIDER` (`mock` | `gemini` | `vertex`), `GEMINI_API_KEY`, `GEMINI_MODEL`
- `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`
- `AI_MOCK_LATENCY_MS`, `AI_TIMEOUT_MS`

**Web:** `API_URL`

Segredos nunca são versionados. O usuário de banco da API (`auditoria_api`) é criado fora do repositório como membro de `auditoria_app`; veja `db/migrations/003_permissoes.sql`.
