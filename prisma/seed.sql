START TRANSACTION;

INSERT INTO empresas (nome, cnpj, telefone, ativa)
VALUES ('Barbearia Navalha Centro', '12345678000195', '(11) 3333-1010', true)
ON DUPLICATE KEY UPDATE nome = VALUES(nome), telefone = VALUES(telefone), ativa = true;

INSERT INTO empresas (nome, cnpj, telefone, ativa)
VALUES ('Barbearia Navalha Norte', '12345678000276', '(11) 3333-2020', true)
ON DUPLICATE KEY UPDATE nome = VALUES(nome), telefone = VALUES(telefone), ativa = true;

SET @centro = (SELECT id FROM empresas WHERE cnpj = '12345678000195' LIMIT 1);
SET @norte = (SELECT id FROM empresas WHERE cnpj = '12345678000276' LIMIT 1);

INSERT INTO clientes (nome, telefone, empresaId)
SELECT 'Rafael Souza', '11987654321', @centro
WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE empresaId = @centro AND telefone = '11987654321');
INSERT INTO clientes (nome, telefone, empresaId)
SELECT 'Marina Costa', '11976543210', @centro
WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE empresaId = @centro AND telefone = '11976543210');
INSERT INTO clientes (nome, telefone, empresaId)
SELECT 'Lucas Almeida', '11965432109', @norte
WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE empresaId = @norte AND telefone = '11965432109');

INSERT INTO profissionais (nome, ativo, empresaId)
SELECT 'André Lima', true, @centro
WHERE NOT EXISTS (SELECT 1 FROM profissionais WHERE empresaId = @centro AND nome = 'André Lima');
INSERT INTO profissionais (nome, ativo, empresaId)
SELECT 'Caio Mendes', true, @centro
WHERE NOT EXISTS (SELECT 1 FROM profissionais WHERE empresaId = @centro AND nome = 'Caio Mendes');
INSERT INTO profissionais (nome, ativo, empresaId)
SELECT 'Bruno Rocha', true, @norte
WHERE NOT EXISTS (SELECT 1 FROM profissionais WHERE empresaId = @norte AND nome = 'Bruno Rocha');

INSERT INTO servicos (nome, preco, duracaoMin, empresaId)
SELECT 'Corte clássico', 45.00, 30, @centro
WHERE NOT EXISTS (SELECT 1 FROM servicos WHERE empresaId = @centro AND nome = 'Corte clássico');
INSERT INTO servicos (nome, preco, duracaoMin, empresaId)
SELECT 'Barba', 35.00, 30, @centro
WHERE NOT EXISTS (SELECT 1 FROM servicos WHERE empresaId = @centro AND nome = 'Barba');
INSERT INTO servicos (nome, preco, duracaoMin, empresaId)
SELECT 'Corte e barba', 70.00, 60, @norte
WHERE NOT EXISTS (SELECT 1 FROM servicos WHERE empresaId = @norte AND nome = 'Corte e barba');

SET @clienteCentro = (SELECT id FROM clientes WHERE empresaId = @centro AND telefone = '11987654321' LIMIT 1);
SET @clienteNorte = (SELECT id FROM clientes WHERE empresaId = @norte AND telefone = '11965432109' LIMIT 1);
SET @profCentro = (SELECT id FROM profissionais WHERE empresaId = @centro AND nome = 'André Lima' LIMIT 1);
SET @profNorte = (SELECT id FROM profissionais WHERE empresaId = @norte AND nome = 'Bruno Rocha' LIMIT 1);
SET @corte = (SELECT id FROM servicos WHERE empresaId = @centro AND nome = 'Corte clássico' LIMIT 1);
SET @corteBarba = (SELECT id FROM servicos WHERE empresaId = @norte AND nome = 'Corte e barba' LIMIT 1);
SET @amanha10 = TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '10:00:00');
SET @amanha11 = TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '11:00:00');

INSERT INTO agendamentos (inicio, fim, status, empresaId, clienteId, profissionalId)
SELECT @amanha10, DATE_ADD(@amanha10, INTERVAL 30 MINUTE), 'AGENDADO', @centro, @clienteCentro, @profCentro
WHERE NOT EXISTS (SELECT 1 FROM agendamentos WHERE empresaId = @centro AND inicio = @amanha10 AND profissionalId = @profCentro);
INSERT INTO agendamentos (inicio, fim, status, empresaId, clienteId, profissionalId)
SELECT @amanha11, DATE_ADD(@amanha11, INTERVAL 60 MINUTE), 'AGENDADO', @norte, @clienteNorte, @profNorte
WHERE NOT EXISTS (SELECT 1 FROM agendamentos WHERE empresaId = @norte AND inicio = @amanha11 AND profissionalId = @profNorte);

SET @agCentro = (SELECT id FROM agendamentos WHERE empresaId = @centro AND inicio = @amanha10 AND profissionalId = @profCentro LIMIT 1);
SET @agNorte = (SELECT id FROM agendamentos WHERE empresaId = @norte AND inicio = @amanha11 AND profissionalId = @profNorte LIMIT 1);

INSERT INTO agendamento_servicos (precoCobrado, servicoId, agendamentoId)
SELECT 45.00, @corte, @agCentro
WHERE NOT EXISTS (SELECT 1 FROM agendamento_servicos WHERE servicoId = @corte AND agendamentoId = @agCentro);
INSERT INTO agendamento_servicos (precoCobrado, servicoId, agendamentoId)
SELECT 70.00, @corteBarba, @agNorte
WHERE NOT EXISTS (SELECT 1 FROM agendamento_servicos WHERE servicoId = @corteBarba AND agendamentoId = @agNorte);

COMMIT;
