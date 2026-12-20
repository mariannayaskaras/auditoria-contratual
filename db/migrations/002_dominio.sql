-- =====================================================================
-- 002 — Camada de DOMÍNIO (schema auditoria)
-- Modelo histórico e auditável, derivado das tabelas de origem.
-- Princípios:
--  * eventos contratuais append-only (o estado é sempre DERIVADO deles);
--  * valores monetários em numeric(15,2) no banco e centavos inteiros no código;
--  * toda linha guarda a referência à origem (rastreabilidade);
--  * ingestão idempotente (chaves naturais únicas + upsert).
-- =====================================================================
create schema if not exists auditoria;
create extension if not exists pgcrypto;

create table if not exists auditoria.regional (
  cd_regional  varchar(30) primary key,
  nome         varchar(100) not null
);

create table if not exists auditoria.usuario (
  id          uuid primary key default gen_random_uuid(),
  email       varchar(120) not null unique,
  nome        varchar(120) not null,
  senha_hash  varchar(100) not null,
  papel       varchar(20)  not null check (papel in ('ADMIN','AUDITOR','LEITOR')),
  regionais   varchar(30)[] not null default '{}'
);

create table if not exists auditoria.contrato (
  id               uuid primary key default gen_random_uuid(),
  cd_contrato      varchar(30) not null unique,
  cd_categoria     varchar(30) not null,
  cd_regional      varchar(30) not null references auditoria.regional(cd_regional),
  dt_inicio        date not null,
  dt_fim_original  date not null,
  vl_teto_inicial  numeric(15,2) not null,
  hash_origem      varchar(64) not null,   -- detecta mudança na linha do mestre
  ingerido_em      timestamptz not null default now()
);
create index if not exists ix_contrato_regional on auditoria.contrato(cd_regional);

-- Linha do tempo jurídica: cada alteração vira um evento imutável.
create table if not exists auditoria.evento_contratual (
  id               uuid primary key default gen_random_uuid(),
  contrato_id      uuid not null references auditoria.contrato(id),
  tipo             varchar(30) not null check (tipo in
                     ('ORIGINAL','ADITIVO_VALOR','REAJUSTE_LPU','PRORROGACAO','SUSPENSAO','ENCERRAMENTO')),
  dt_efeito        date not null,
  dt_fim           date,               -- fim da suspensão
  vl_delta         numeric(15,2) not null default 0,
  nova_dt_fim      date,               -- prorrogação
  nr_aditivo       int,
  descricao        text not null,
  data_inferida    boolean not null default false, -- true quando a origem não traz a data
  fonte_tipo       varchar(30) not null check (fonte_tipo in ('ORIGEM_MESTRE','ORIGEM_LPU','EXTRACAO_IA')),
  fonte_ref        varchar(100) not null,           -- coluna/linha/anexo de origem
  clausula_literal text,
  criado_em        timestamptz not null default now(),
  unique (contrato_id, tipo, fonte_ref)
);
create index if not exists ix_evento_contrato on auditoria.evento_contratual(contrato_id, dt_efeito);

-- Histórico de preços com vigência RESOLVIDA (fecha os NULLs da origem).
create table if not exists auditoria.preco_lpu (
  id_seq_origem             bigint primary key,
  contrato_id               uuid not null references auditoria.contrato(id),
  cd_item_servico           varchar(30) not null,
  vl_unitario               numeric(15,2) not null,
  dt_inicio_vigencia        date not null,
  dt_fim_vigencia_origem    date,
  dt_fim_vigencia_resolvida date,      -- NULL = vigente em aberto
  nr_aditivo                int
);
create index if not exists ix_lpu_item on auditoria.preco_lpu(contrato_id, cd_item_servico, dt_inicio_vigencia);

create table if not exists auditoria.medicao (
  id_boletim       varchar(30) primary key,
  contrato_id      uuid not null references auditoria.contrato(id),
  cd_item_servico  varchar(30) not null,
  dt_execucao      date not null,
  dt_aprovacao     date,
  qtd_medida       numeric(15,3) not null,
  pct_sla          numeric(5,2)
);

-- Lançamentos com SINAL normalizado (estorno negativo).
create table if not exists auditoria.lancamento_financeiro (
  id               uuid primary key default gen_random_uuid(),
  chave_origem     varchar(64) not null unique, -- hash da linha (origem não tem PK)
  nr_doc_miro      varchar(30) not null,
  contrato_id      uuid not null references auditoria.contrato(id),
  id_boletim_ref   varchar(30),
  tp_movimento     varchar(10) not null,
  dt_emissao       date not null,
  qtd              numeric(15,3) not null,       -- negativa no estorno
  vl_unitario      numeric(15,2) not null,
  vl_total         numeric(15,2) not null        -- negativo no estorno
);
create index if not exists ix_lanc_contrato on auditoria.lancamento_financeiro(contrato_id, dt_emissao);

-- Pipeline de IA: proposta estruturada aguardando validação humana.
create table if not exists auditoria.extracao_ia (
  id             uuid primary key default gen_random_uuid(),
  contrato_id    uuid not null references auditoria.contrato(id),
  fonte_ref      varchar(100) not null,     -- id_anexo ou OBS:<cd_contrato>
  hash_conteudo  varchar(64) not null,      -- extração incremental: só reprocessa se mudar
  status         varchar(20) not null check (status in ('PENDENTE','APROVADA','REJEITADA','FALHA')),
  modelo         varchar(60) not null,
  prompt_versao  varchar(20) not null,
  payload        jsonb,
  trecho_fonte   text,
  erro           text,
  tentativas     int not null default 1,
  revisado_por   uuid references auditoria.usuario(id),
  revisado_em    timestamptz,
  criado_em      timestamptz not null default now(),
  unique (fonte_ref, hash_conteudo)
);

-- Controle de extração incremental: documento+hash já enviado à IA com sucesso.
create table if not exists auditoria.documento_processado (
  fonte_ref      varchar(100) not null,
  hash_conteudo  varchar(64)  not null,
  eventos        int not null,
  modelo         varchar(60) not null,
  processado_em  timestamptz not null default now(),
  primary key (fonte_ref, hash_conteudo)
);

create table if not exists auditoria.excecao (
  id               uuid primary key default gen_random_uuid(),
  chave_dedup      varchar(200) not null unique,  -- reprocessar não duplica alertas
  contrato_id      uuid not null references auditoria.contrato(id),
  cd_regional      varchar(30) not null,          -- desnormalizado p/ isolamento por regional
  tipo             varchar(40) not null,
  severidade       varchar(10) not null check (severidade in ('ALTA','MEDIA','BAIXA')),
  regra_codigo     varchar(40) not null,
  politica         varchar(30) not null,          -- política de categoria aplicada
  id_boletim       varchar(30),
  nr_doc_miro      varchar(30),
  competencia      date,
  vl_esperado      numeric(15,2),
  vl_cobrado       numeric(15,2),
  vl_impacto       numeric(15,2) not null default 0,
  titulo           text not null,
  memoria_calculo  jsonb not null,
  evento_id        uuid references auditoria.evento_contratual(id),
  clausula         jsonb,                          -- trecho literal localizado deterministicamente
  -- SUPERADA: alerta aberto que deixou de ocorrer após reprocessamento (ex.: estorno posterior)
  status           varchar(20) not null default 'ABERTA' check (status in ('ABERTA','CONFIRMADA','REJEITADA','SUPERADA')),
  versao           int not null default 1,         -- lock otimista
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);
create index if not exists ix_excecao_regional_status on auditoria.excecao(cd_regional, status);

create table if not exists auditoria.decisao (
  id            uuid primary key default gen_random_uuid(),
  excecao_id    uuid not null references auditoria.excecao(id),
  usuario_id    uuid not null references auditoria.usuario(id),
  decisao       varchar(20) not null check (decisao in ('CONFIRMAR','REJEITAR')),
  motivo_codigo varchar(40),
  comentario    text,
  criado_em     timestamptz not null default now()
);

-- Trilha de auditoria de toda chamada de IA (custo, latência, fallback).
create table if not exists auditoria.interacao_ia (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid references auditoria.usuario(id),
  contrato_id   uuid references auditoria.contrato(id),
  tipo          varchar(30) not null,   -- ASK | MINUTA | EXTRACAO
  modelo        varchar(60) not null,
  entrada       text,
  saida         text,
  degradado     boolean not null default false,
  latencia_ms   int,
  criado_em     timestamptz not null default now()
);
