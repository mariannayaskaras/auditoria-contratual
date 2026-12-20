-- =====================================================================
-- 001 — Tabelas de ORIGEM (ERP/SAP, Medição de Campo, GED)
-- Réplica fiel das estruturas corporativas. Somente leitura para a
-- aplicação: a role da API recebe apenas SELECT neste schema.
-- Mantidas propositalmente com as "imperfeições" da origem
-- (datas em texto, aditivos em colunas fixas, sem FKs).
-- =====================================================================
create schema if not exists origem;

create table if not exists origem.tb_contratos_mestre (
  cd_contrato          varchar(30) primary key,
  cd_categoria         varchar(30) not null,
  cd_regional          varchar(30) not null,
  dt_inicio_orig       varchar(10) not null,  -- 'DD/MM/YYYY'
  dt_fim_orig          varchar(10) not null,  -- 'DD/MM/YYYY'
  dt_prorrogacao_fim   varchar(10),           -- sobrescrito a cada prorrogação
  vl_teto_inicial      numeric(15,2) not null,
  vl_aditivo_1         numeric(15,2),
  vl_aditivo_2         numeric(15,2),
  vl_saldo_calculado   numeric(15,2),         -- apenas saldo inicial consolidado
  ds_obs_juridica      text                   -- suspensões / data de corte em texto livre
);

create table if not exists origem.tb_itens_lpu_origem (
  id_seq               bigint primary key,
  cd_contrato          varchar(30) not null,  -- sem FK formal
  cd_item_servico      varchar(30) not null,
  vl_unitario          numeric(15,2) not null,
  dt_inicio_vigencia   date not null,
  dt_fim_vigencia      date,                  -- pode ficar NULL após novo reajuste
  nr_aditivo_origem    int
);

create table if not exists origem.tb_medicoes_campo (
  id_boletim           varchar(30) primary key,
  cd_contrato          varchar(30) not null,
  cd_item_servico      varchar(30) not null,
  dt_execucao_servico  date not null,         -- competência
  dt_aprovacao_campo   date,
  qtd_medida           numeric(15,3) not null,
  pct_sla_atingido     numeric(5,2)           -- bruto, sem deflator (meta padrão 98%)
);

create table if not exists origem.tb_faturas_sap (
  nr_doc_miro          varchar(30) not null,  -- pode repetir (vários lançamentos)
  cd_contrato          varchar(30) not null,
  id_boletim_ref       varchar(30),           -- NULL quando fatura precede o boletim
  tp_movimento         varchar(10) not null check (tp_movimento in ('FATURA','ESTORNO')),
  dt_emissao_nf        date not null,
  qtd_faturada         numeric(15,3) not null,
  vl_unitario_cobrado  numeric(15,2) not null,
  vl_total_movimento   numeric(15,2) not null -- ESTORNO em valor absoluto (positivo)
);

create table if not exists origem.tb_anexos_ged (
  id_anexo             varchar(30) primary key,
  cd_contrato          varchar(30) not null,
  tp_documento         varchar(30) not null,  -- CONTRATO | ADITIVO | TERMO_SUSPENSAO | TERMO_ENCERRAMENTO
  nm_arquivo           varchar(200) not null,
  dt_upload            date not null,
  conteudo_extraido_txt text
);
