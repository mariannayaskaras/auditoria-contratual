# DECISIONS — Trilha B (Full Stack Pleno)

## 1. Modelo de dados: eventos imutáveis e estado derivado
- **Origem intocada.** O schema `origem` replica as 5 tabelas corporativas com as imperfeições originais: datas em texto, aditivos em colunas fixas, `dt_fim_vigencia` NULL e estorno em valor absoluto. A role da API só tem `SELECT` nesse schema.
- **Linha do tempo append-only.** O domínio (`auditoria`) guarda cada fato jurídico como um `evento_contratual` imutável (sem `UPDATE`/`DELETE` na role). O estado na data X é uma *fold* pura dos eventos (`resolverEstado`).
- **Tempo de validade, não de transação.** Um encerramento assinado em 15/08 com corte em 31/08 só tem efeito após o corte, e o faturamento residual de serviços anteriores ao corte é aceito. A prorrogação estende o prazo sem alterar o teto.
- **Histórico de prorrogação.** `dt_prorrogacao_fim` é sobrescrita na origem. Gravamos o valor dentro do `fonte_ref` (`...:dt_prorrogacao_fim:2026-06-30`), assim uma nova sobrescrita vira um novo evento e o histórico se preserva.
- **Ingestão idempotente.** Usa upsert por chave natural. A SAP não tem PK, então a chave é o hash da linha com um ordinal. Estornos são normalizados para valor negativo, e alertas são deduplicados por `chave_dedup`. Um alerta aberto que deixa de ocorrer vira `SUPERADA`, nunca é apagado.

## 2. Cálculo 100% determinístico
- **Dinheiro e percentuais.** Valores em **centavos inteiros** e percentuais em centésimos. Um bug de ponto flutuante (98 − 97,3) apareceu e foi corrigido com aritmética inteira.
- **Preço por competência.** O preço é resolvido pela **data de execução**, não pela emissão (cenário CT-2025-006). O `dt_fim` NULL da LPU é resolvido para o dia anterior ao próximo preço do mesmo item.
- **Saldo.** Um estorno com o mesmo `nr_doc_miro` é abatido retroativamente no documento original. O teto usado é o vigente na data do documento, e os aditivos inferidos da origem são substituídos pelos validados no GED.
- **Memória de cálculo auditável.** Cada exceção persiste fórmula, entradas, passos e conclusão, e é isso que o cockpit exibe. A IA nunca produz números.
- **Testes.** 40 testes unitários cobrem vigência, LPU, saldo/estorno, políticas e extração de cláusula.

## 3. Regras multi-categoria isoladas do núcleo
- **Regras puras.** O motor executa regras gerais (`Regra` = função pura): R01 vigência, R02 preço, R03 quantidade, R04 SLA, R05 fatura sem boletim e R06 saldo.
- **Políticas por categoria.** Parâmetros e regras extras ficam numa `PoliticaCategoria`, resolvida por `RegistroPoliticas` nesta ordem: categoria exata > prefixo da família (`MANUT-*`, `LIMP-*`, `TI-*`) > padrão. Exemplos: MANUT tem deflator por faixas; LIMP tem 2% por ponto e a regra extra `APROVACAO_TARDIA`; TI não tem deflator.
- **Extensão.** Adicionar uma categoria nova não toca o núcleo. A política é parâmetro, e não `if categoria ==`.

## 4. IA eficiente, auditável e com humano no loop
- **Extração incremental.** Só reprocessa documentos cujo hash mudou (`documento_processado`), inclusive os que não geraram eventos. A saída é validada com **zod** e, se ficar fora do esquema, é gravada como `FALHA`, sem quebrar a ingestão.
- **Deduplicação.** Um fingerprint semântico deduplica eventos vindos de fontes diferentes (GED e observação jurídica), registrados em `fontes_corroborantes`.
- **Validação humana.** Nada da IA afeta cálculo sem aprovação humana. A aprovação usa update condicional (`status = 'PENDENTE'`), cria o evento `EXTRACAO_IA` e reaudita o contrato sob advisory lock.
- **Resiliência.** O `IaService` tem timeout, retry com backoff e circuit breaker. Se tudo falhar, há fallback determinístico com flag `degradado`. Toda chamada é registrada em `interacao_ia` (modelo, latência, entrada e saída).
- **Prompts.** Versionados (`extracao-v1`, `minuta-v1`, `ask-v1`) e gravados em cada saída. Documentos vão delimitados como dados, mitigando prompt injection.
- **Provedor.** O padrão é `mock`, determinístico e com latência configurável de 5,5 s, o que permite demo e CI sem custo nem chave. `gemini` e `vertex` são trocados por variável de ambiente, sem mudar código.

## 5. Segurança e multi-tenancy
- **Autenticação.** JWT com papel e regionais, guard global (`@Publico` é opt-out) e `PapeisGuard` (ADMIN/AUDITOR/LEITOR).
- **Isolamento por Regional.** Aplicado **na query SQL**, não só no front. Fora do escopo a resposta é 404 (não revela existência), validado com usuários de regionais diferentes.
- **Concorrência.** Decisão com **lock otimista** (`versao`): duas decisões simultâneas resultam em 200 + 409. Rejeitar exige motivo estruturado, e `OUTRO` exige comentário. Esse feedback é agregado para calibrar as regras.
- **BFF.** O Next guarda o JWT em cookie `httpOnly; SameSite=Lax` e faz proxy com whitelist de rotas. O token nunca chega ao JS do navegador.
- **Banco e headers.** Menor privilégio no banco (role `auditoria_app`; trilhas de auditoria só aceitam INSERT). Helmet, CORS restrito e headers de segurança no Next.

## 6. Cockpit (Next.js)
- **Timeline.** Destaca a **versão vigente na competência** do alerta, recalculada no servidor (`?competencia=`).
- **Workspace lado a lado.** Memória de cálculo, cláusula literal e minuta. Os dados financeiros chegam por fetch próprio e renderizam na hora; a minuta chega por SSE (`fetch` + `ReadableStream`) e nunca bloqueia os números.
- **Rejeição estruturada.** Motivos tipados, comentário e tratamento de 409 com recarga.

## 7. Trade-offs e próximos passos
- **Deploy na Vercel.** A API usa o suporte nativo a NestJS da Vercel e o banco é o Supabase (pooler em modo transação). Para carga real, a API iria para um container (Cloud Run) com filas para a ingestão.
- **Auth.** Hoje é JWT próprio com usuários de demo. Em produção seria um IdP corporativo (OIDC) com regionais vindas de claims.
- **Extração mock.** É baseada em regex. Com Gemini, usaríamos `responseSchema` e o mesmo validador zod.
- **Pendências.** Paginação por cursor, observabilidade (OpenTelemetry) e testes E2E com Playwright no CI.
