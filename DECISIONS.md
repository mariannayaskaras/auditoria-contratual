# DECISIONS — Trilha B (Full Stack Pleno)

## 1. Dados: eventos imutáveis, estado derivado
- **Origem intocada.** O schema `origem` replica as 5 tabelas com as imperfeições originais, e a API só tem `SELECT` nele.
- **Linha do tempo append-only.** O schema `auditoria` grava cada fato jurídico como `evento_contratual` imutável. O estado numa data é uma função pura dos eventos (`resolverEstado`).
- **Tempo de validade.** O encerramento vale a partir da data de corte, e o residual anterior ao corte é aceito. A prorrogação estende o prazo sem mudar o teto.
- **Histórico de prorrogação.** A `dt_prorrogacao_fim` sobrescrita na origem vira um evento novo, porque o valor entra no `fonte_ref`.
- **Ingestão idempotente.** Usa upsert por chave natural; a SAP, que não tem PK, usa o hash da linha. Estornos são normalizados para valor negativo. Alerta que deixa de ocorrer vira `SUPERADA` e nunca é apagado.

## 2. Cálculo 100% determinístico
- **Valores.** Dinheiro em centavos inteiros e percentuais em centésimos, sem ponto flutuante.
- **Preço por competência.** O preço é o vigente na **data de execução**, não na emissão. O `dt_fim` NULL da LPU é resolvido pelo próximo preço do item.
- **Saldo.** Um estorno abate retroativamente o documento original, e o teto considerado é o vigente na data do documento.
- **Memória de cálculo.** Cada exceção grava fórmula, entradas e passos, que o cockpit exibe. A IA nunca produz números. São 40 testes unitários.

## 3. Regras por categoria isoladas do núcleo
- **Regras gerais.** São funções puras: vigência, preço, quantidade, SLA, fatura sem boletim e saldo.
- **Política por categoria.** Uma `PoliticaCategoria` reúne parâmetros e regras extras e é resolvida por categoria exata > família (`MANUT-*`, `LIMP-*`, `TI-*`) > padrão. Exemplos:
  - MANUT usa deflator por faixas.
  - LIMP usa 2% por ponto e tem a regra extra de aprovação tardia.
  - TI não tem deflator.
- **Nova categoria** é só uma nova política: o núcleo não muda.

## 4. IA eficiente, auditável e com humano no loop
- **Extração incremental.** Só reprocessa documentos cujo hash mudou. A saída é validada com zod; se vier inválida, é gravada como `FALHA` sem quebrar a ingestão. Eventos repetidos em fontes diferentes são deduplicados.
- **Validação humana.** Nada da IA entra no cálculo sem aprovação. Aprovar cria o evento e reaudita o contrato sob advisory lock.
- **Resiliência.** Timeout, retry com backoff, circuit breaker e fallback determinístico marcado como `degradado`. Toda chamada fica registrada em `interacao_ia`.
- **Provedor.** O padrão é `mock` (latência de 5,5 s, sem custo nem chave). Gemini ou Vertex são ligados por variável de ambiente. Os prompts são versionados (ver PROMPTS.md).

## 5. Segurança e multi-tenancy
- **Autenticação e papéis.** JWT com papel e regionais, guard global e `PapeisGuard` (ADMIN, AUDITOR, LEITOR).
- **Isolamento por Regional.** Aplicado **na query SQL**. Fora do escopo, a resposta é 404, para não revelar que o recurso existe.
- **Decisão.** Usa lock otimista: duas decisões simultâneas resultam em 200 e 409. Rejeitar exige motivo estruturado, e esses motivos são agregados para calibrar as regras.
- **BFF.** O JWT fica em cookie `httpOnly` e o proxy só aceita rotas de uma whitelist; o token nunca chega ao navegador.
- **Banco e headers.** Role de menor privilégio (trilhas de auditoria só aceitam INSERT), Helmet e CORS restrito.

## 6. Cockpit
- **Timeline.** Destaca a versão vigente na competência do alerta.
- **Workspace lado a lado.** Os números chegam por fetch próprio e aparecem na hora; a minuta chega por SSE e não bloqueia a tela.
- **Rejeição.** Motivos tipados, comentário obrigatório em "Outro" e tratamento de conflito (409).

## 7. Trade-offs e próximos passos
- **Deploy.** Vercel com Supabase serve para demo. Com carga real, a API iria para container (Cloud Run) e a ingestão para filas.
- **Autenticação.** Hoje é JWT próprio com usuários de demo. Em produção seria OIDC corporativo, com as regionais vindas das claims.
- **Pendências.** Paginação por cursor, OpenTelemetry e testes E2E no CI.
