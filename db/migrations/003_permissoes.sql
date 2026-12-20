-- =====================================================================
-- 003 — Least privilege para a aplicação.
-- A API conecta com um usuário membro de "auditoria_app":
--   * origem: SOMENTE SELECT (governança: fonte primária imutável);
--   * auditoria: DML, sem DDL, sem TRUNCATE;
--   * trilhas de auditoria (decisao, interacao_ia): apenas INSERT/SELECT (append-only).
-- O usuário de login é criado fora do repositório (a senha nunca é versionada):
--   create role auditoria_api login password '***' in role auditoria_app;
-- =====================================================================
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'auditoria_app') then
    create role auditoria_app nologin;
  end if;
end $$;

grant usage on schema origem, auditoria to auditoria_app;

revoke all on all tables in schema origem from auditoria_app;
grant select on all tables in schema origem to auditoria_app;

grant select, insert, update, delete on all tables in schema auditoria to auditoria_app;
revoke update, delete on auditoria.decisao, auditoria.interacao_ia from auditoria_app;
revoke delete on auditoria.evento_contratual from auditoria_app;
revoke update on auditoria.evento_contratual from auditoria_app;
