-- =====================================================================
-- Dados de exemplo das tabelas de ORIGEM.
-- Cada contrato exercita um cenário de borda do desafio:
--  CT-2025-001 (MANUT/SUL)     reajuste de LPU c/ dt_fim NULL, prorrogação sem verba, SLA abaixo da meta
--  CT-2025-002 (LIMP/SUL)      suspensão temporária, aprovação tardia, SLA (política LIMP)
--  CT-2024-003 (TI/SUDESTE)    encerramento antecipado com faturamento residual
--  CT-2025-004 (MANUT/SUDESTE) saldo, estorno retroativo, fatura sem boletim
--  CT-2023-005 (LIMP/NORDESTE) execução fora da vigência
--  CT-2025-006 (TI/SUL)        competência x emissão no reajuste; aditivo pendente de validação
-- =====================================================================
truncate origem.tb_contratos_mestre, origem.tb_itens_lpu_origem, origem.tb_medicoes_campo,
         origem.tb_faturas_sap, origem.tb_anexos_ged;

insert into origem.tb_contratos_mestre values
('CT-2025-001','MANUT-PREDIAL','SUL','01/01/2025','31/12/2025','30/06/2026',1200000.00,150000.00,null,1200000.00,
 'Aditivo nº 1 com reajuste de LPU e acréscimo de valor. Prazo prorrogado até 30/06/2026 sem acréscimo de valor.'),
('CT-2025-002','LIMP-HOSPITALAR','SUL','01/02/2025','31/01/2026',null,480000.00,null,null,480000.00,
 'Contrato suspenso no período de 01/04/2025 a 30/04/2025 por interdição do prédio (Termo de Suspensão nº 1).'),
('CT-2024-003','TI-SUSTENTACAO','SUDESTE','01/09/2024','31/08/2026',null,900000.00,null,null,900000.00,
 'Termo de Encerramento Antecipado assinado em 15/08/2025, com data de corte em 31/08/2025. Serviços executados até a data de corte podem ser faturados posteriormente.'),
('CT-2025-004','MANUT-PREDIAL','SUDESTE','01/01/2025','31/12/2025',null,50000.00,null,null,50000.00,null),
('CT-2023-005','LIMP-PREDIAL','NORDESTE','01/01/2023','31/12/2024',null,300000.00,null,null,300000.00,null),
('CT-2025-006','TI-SUSTENTACAO','SUL','01/03/2025','28/02/2027',null,600000.00,100000.00,null,600000.00,null);

insert into origem.tb_itens_lpu_origem values
(1,'CT-2025-001','MANUT-01',150.00,'2025-01-01',null,null),
(2,'CT-2025-001','MANUT-01',165.00,'2025-07-01',null,1),      -- reajuste; registro anterior ficou com dt_fim NULL
(3,'CT-2025-002','LIMP-M2',12.50,'2025-02-01',null,null),
(4,'CT-2024-003','TI-HORA',220.00,'2024-09-01',null,null),
(5,'CT-2025-004','MANUT-02',100.00,'2025-01-01',null,null),
(6,'CT-2023-005','LIMP-M2',10.00,'2023-01-01','2024-12-31',null),
(7,'CT-2025-006','TI-HORA',200.00,'2025-03-01',null,null),
(8,'CT-2025-006','TI-HORA',210.00,'2025-11-01',null,1);

insert into origem.tb_medicoes_campo values
('B-1001','CT-2025-001','MANUT-01','2025-05-10','2025-05-20',100,99.00),
('B-1002','CT-2025-001','MANUT-01','2025-08-15','2025-08-25',80,96.00),
('B-1003','CT-2025-001','MANUT-01','2026-03-10','2026-03-15',50,99.50),
('B-2001','CT-2025-002','LIMP-M2','2025-03-15','2025-03-20',2000,97.00),
('B-2002','CT-2025-002','LIMP-M2','2025-04-15','2025-04-20',1500,99.00),
('B-2003','CT-2025-002','LIMP-M2','2025-06-10','2025-07-30',1800,93.00),
('B-3001','CT-2024-003','TI-HORA','2025-08-20','2025-09-02',120,99.00),
('B-3002','CT-2024-003','TI-HORA','2025-09-05','2025-09-10',40,99.00),
('B-4001','CT-2025-004','MANUT-02','2025-02-10','2025-02-15',200,99.00),
('B-4002','CT-2025-004','MANUT-02','2025-03-10','2025-03-15',200,99.00),
('B-4003','CT-2025-004','MANUT-02','2025-04-10','2025-04-15',100,99.00),
('B-4004','CT-2025-004','MANUT-02','2025-06-10','2025-06-12',50,99.00),
('B-5001','CT-2023-005','LIMP-M2','2025-01-20','2025-01-25',1000,98.00),
('B-6001','CT-2025-006','TI-HORA','2025-10-15','2025-10-20',100,99.00),
('B-6002','CT-2025-006','TI-HORA','2025-11-20','2025-11-25',80,99.00),
('B-6003','CT-2025-006','TI-HORA','2025-10-28','2025-11-05',60,99.00);

insert into origem.tb_faturas_sap values
('MIRO-5001','CT-2025-001','B-1001','FATURA','2025-06-05',100,165.00,16500.00),
('MIRO-5002','CT-2025-001','B-1002','FATURA','2025-09-05',80,165.00,13200.00),
('MIRO-5003','CT-2025-001','B-1003','FATURA','2026-03-25',50,165.00,8250.00),
('MIRO-6001','CT-2025-002','B-2001','FATURA','2025-03-30',2000,12.50,25000.00),
('MIRO-6002','CT-2025-002','B-2002','FATURA','2025-04-30',1500,12.50,18750.00),
('MIRO-6003','CT-2025-002','B-2003','FATURA','2025-08-05',1800,12.50,22500.00),
('MIRO-7001','CT-2024-003','B-3001','FATURA','2025-09-15',120,220.00,26400.00),
('MIRO-7002','CT-2024-003','B-3002','FATURA','2025-09-20',40,220.00,8800.00),
('MIRO-8001','CT-2025-004','B-4001','FATURA','2025-02-20',200,100.00,20000.00),
('MIRO-8002','CT-2025-004','B-4002','FATURA','2025-03-20',200,100.00,20000.00),
('MIRO-8003','CT-2025-004','B-4003','FATURA','2025-04-20',120,100.00,12000.00),
('MIRO-8003','CT-2025-004','B-4003','ESTORNO','2025-05-05',20,100.00,2000.00),  -- estorno retroativo (valor absoluto)
('MIRO-8004','CT-2025-004',null,'FATURA','2025-06-15',50,100.00,5000.00),       -- fatura antes do boletim
('MIRO-9001','CT-2023-005','B-5001','FATURA','2025-02-05',1000,10.00,10000.00),
('MIRO-9101','CT-2025-006','B-6001','FATURA','2025-10-25',100,200.00,20000.00),
('MIRO-9102','CT-2025-006','B-6002','FATURA','2025-11-30',80,210.00,16800.00),
('MIRO-9103','CT-2025-006','B-6003','FATURA','2025-11-10',60,210.00,12600.00);

insert into origem.tb_anexos_ged values
('GED-100','CT-2025-001','CONTRATO','contrato_ct-2025-001.pdf','2025-01-02',
'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE MANUTENÇÃO PREDIAL Nº CT-2025-001

CLÁUSULA TERCEIRA – DA VIGÊNCIA: O presente contrato vigorará de 01/01/2025 a 31/12/2025, podendo ser prorrogado mediante termo aditivo.

CLÁUSULA QUINTA – DO VALOR: O valor global estimado é de R$ 1.200.000,00, constituindo teto para o faturamento.

CLÁUSULA SEXTA – DOS PREÇOS: Os serviços serão remunerados conforme a Lista de Preços Unitários (LPU), item MANUT-01 a R$ 150,00 por ordem de serviço, aplicando-se o preço vigente na data de execução do serviço.

CLÁUSULA DÉCIMA – DOS NÍVEIS DE SERVIÇO: A meta de SLA é de 98%. Abaixo da meta aplica-se deflator sobre o valor medido: de 95% a 97,99%, 5%; de 90% a 94,99%, 10%; abaixo de 90%, 20%.'),
('GED-101','CT-2025-001','ADITIVO','aditivo_01_ct-2025-001.pdf','2025-06-25',
'PRIMEIRO TERMO ADITIVO AO CONTRATO Nº CT-2025-001, assinado em 20/06/2025.

CLÁUSULA PRIMEIRA – DO ACRÉSCIMO: Fica acrescido ao valor global o montante de R$ 150.000,00.

CLÁUSULA SEGUNDA – DO REAJUSTE: O preço unitário do item MANUT-01 passa a ser de R$ 165,00 a partir de 01/07/2025, sem efeito retroativo.'),
('GED-102','CT-2025-001','TERMO_PRORROGACAO','prorrogacao_01_ct-2025-001.pdf','2025-12-10',
'TERMO DE PRORROGAÇÃO Nº 1 AO CONTRATO Nº CT-2025-001.

CLÁUSULA PRIMEIRA – DA PRORROGAÇÃO: Fica prorrogado o prazo de vigência até 30/06/2026, sem acréscimo ao valor global do contrato.'),
('GED-200','CT-2025-002','CONTRATO','contrato_ct-2025-002.pdf','2025-02-01',
'CONTRATO DE LIMPEZA HOSPITALAR Nº CT-2025-002

CLÁUSULA TERCEIRA – DA VIGÊNCIA: O contrato vigorará de 01/02/2025 a 31/01/2026.

CLÁUSULA SÉTIMA – DA MEDIÇÃO: Os boletins de medição deverão ser aprovados pelo fiscal em até 30 dias da execução do serviço.

CLÁUSULA OITAVA – DOS NÍVEIS DE SERVIÇO: A meta de SLA é de 95%. Para cada ponto percentual abaixo da meta aplica-se deflator de 2% sobre o valor medido, limitado a 20%.'),
('GED-201','CT-2025-002','TERMO_SUSPENSAO','termo_suspensao_01_ct-2025-002.pdf','2025-04-01',
'TERMO DE SUSPENSÃO Nº 1 AO CONTRATO Nº CT-2025-002.

CLÁUSULA PRIMEIRA – DA SUSPENSÃO: Fica suspensa a execução dos serviços no período de 01/04/2025 a 30/04/2025, em razão da interdição do prédio pela vigilância sanitária. Nenhum serviço executado no período será remunerado.'),
('GED-300','CT-2024-003','CONTRATO','contrato_ct-2024-003.pdf','2024-09-01',
'CONTRATO DE SUSTENTAÇÃO DE TI Nº CT-2024-003

CLÁUSULA TERCEIRA – DA VIGÊNCIA: O contrato vigorará de 01/09/2024 a 31/08/2026.

CLÁUSULA SEXTA – DOS PREÇOS: Hora técnica (item TI-HORA) a R$ 220,00.'),
('GED-301','CT-2024-003','TERMO_ENCERRAMENTO','termo_encerramento_ct-2024-003.pdf','2025-08-16',
'TERMO DE ENCERRAMENTO ANTECIPADO DO CONTRATO Nº CT-2024-003, assinado em 15/08/2025.

CLÁUSULA PRIMEIRA – DO ENCERRAMENTO: As partes acordam o encerramento antecipado do contrato com data de corte em 31/08/2025.

CLÁUSULA SEGUNDA – DO FATURAMENTO RESIDUAL: Os serviços efetivamente executados até a data de corte poderão ser faturados após o encerramento. Serviços executados após a data de corte não serão remunerados.'),
('GED-400','CT-2025-004','CONTRATO','contrato_ct-2025-004.pdf','2025-01-02',
'CONTRATO DE MANUTENÇÃO PREDIAL Nº CT-2025-004

CLÁUSULA QUINTA – DO VALOR: O valor global é de R$ 50.000,00, vedado o faturamento acima deste teto sem termo aditivo.

CLÁUSULA NONA – DO FATURAMENTO: Toda nota fiscal deverá referenciar o boletim de medição aprovado correspondente.'),
('GED-500','CT-2023-005','CONTRATO','contrato_ct-2023-005.pdf','2023-01-02',
'CONTRATO DE LIMPEZA PREDIAL Nº CT-2023-005

CLÁUSULA TERCEIRA – DA VIGÊNCIA: O contrato vigorará de 01/01/2023 a 31/12/2024, improrrogável.'),
('GED-600','CT-2025-006','CONTRATO','contrato_ct-2025-006.pdf','2025-03-01',
'CONTRATO DE SUSTENTAÇÃO DE TI Nº CT-2025-006

CLÁUSULA SEXTA – DOS PREÇOS: Hora técnica (item TI-HORA) a R$ 200,00, aplicando-se o preço vigente na data de execução do serviço.'),
('GED-601','CT-2025-006','ADITIVO','aditivo_01_ct-2025-006.pdf','2025-10-20',
'PRIMEIRO TERMO ADITIVO AO CONTRATO Nº CT-2025-006, assinado em 15/10/2025.

CLÁUSULA PRIMEIRA – DO ACRÉSCIMO: Fica acrescido ao valor global o montante de R$ 100.000,00.

CLÁUSULA SEGUNDA – DO REAJUSTE: A hora técnica (item TI-HORA) passa a R$ 210,00 para serviços executados a partir de 01/11/2025.');
