'use strict';
/* =========================================================
   Propostas de serviço: o documento que vai para o cliente,
   no padrão visual da Souza (capa, apresentação, escopo,
   investimento, pagamento e prazo), para inspeção, laudo,
   projeto, consultoria e fiscalização. Obra usa a planilha.
   A proposta mora dentro do orçamento (campo "proposta") e as
   fotos em registros próprios (tipo "proposta-foto").
   Apresentação, certidões e referências ficam na configuração
   (tipo "config-proposta"), e não no código: têm nomes de clientes.
   ========================================================= */
(function () {
  const { $, $$, esc, brl } = Sis.util;
  const { store } = Sis;
  const T = 'orcamentos', ID_CFG = 'cfg-proposta';
  const rid = () => Math.random().toString(36).slice(2, 10);
  const nn = (v) => (isFinite(Number(v)) ? Number(v) : 0);
  const r2 = (v) => Math.round(v * 100) / 100;
  const copia = (x) => JSON.parse(JSON.stringify(x));

  /* ---------------- tipos de proposta ----------------
     Textos das propostas do Breno, como estão no Canva. Não resumir nem reescrever:
     quem muda o padrão é ele, pela tela ("Manter para os próximos").
     O que era de um cliente só (endereço, área, preço) virou [marcação], que o sistema cobra antes do envio.
     Texto: "- " no começo da linha vira item; "# " vira subtítulo. Terceiro campo do bloco: começa em página nova.
     marco: quando o saldo é pago. refs: grupos de referência que vão primeiro. */
  const TIPOS = {
    ip: {
      nome: 'Inspeção predial', sigla: 'IP', servico: 'Laudo Técnico de Inspeção Predial, conforme NBR 16747', prazo: 'Entrega em 60 dias.', marco: 'na entrega do Laudo', refs: ['pericias'],
      pagamentos: [{ forma: 'parcelado', n: 4 }, { forma: 'entrada', pct: 50 }],
      blocos: [
        ['Sobre o serviço', `Inspeção predial total e emissão de laudo técnico, baseado na NBR 16747/2020 e Lei de inspeção predial 5.907, com mapeamento das manifestações patológicas, utilizando câmera profissional, apresentando relatório fotográfico, diagnóstico, e orientações técnicas acerca dos serviços de manutenção.
Registrar, documentar e avaliar as condições aparentes de conservação das áreas comuns, seus sistemas construtivos e as suas instalações funcionais, permitindo a implantação adequada dos planos de manutenção predial, bem como o fornecimento das orientações técnicas para as anomalias detectadas.
Decreto 13.251/2001, que regulamenta a Lei 5.907/2001: https://leis.org/municipais/ba/salvador/lei/decreto/2001/13251/decreto-n-13251-2001-dispoe-sobre-a-regulamentacao-da-lei-n%C2%BA-5907-de-23-de-janeiro-de-2001-e-da-outras-providencias`],
        ['O que tem em nosso laudo?', `- Descrição da Edificação
- Check List das documentações
- Itemização das Manifestações Patológicas
- Recomendações Técnicas Sugeridas
- Tabela classificada por ordem de prioridade
- Mapeamento da fachada com uso de Drone (BRINDE)`],
        ['Escopo', `# Levantamento documental
- Análise dos projetos disponíveis (arquitetônico, estrutural, hidrossanitário, elétrico, incêndio, entre outros)
- Verificação de manuais, ARTs/RRTs e registros de manutenção
# Inspeção das áreas comuns
- Hall de entrada e áreas de circulação
- Garagens e subsolos
- Áreas técnicas
- Áreas de lazer (playground, quadra, piscina, salões, etc.)
# Inspeção da estrutura
- Pilares, vigas e lajes
- Elementos estruturais aparentes
- Identificação de fissuras, trincas, desplacamentos e corrosão de armaduras
# Inspeção da fachada (apenas fotográfico)
- Revestimentos (cerâmicos, pastilhas, pintura, textura)
- Juntas de dilatação e movimentação
- Esquadrias, peitoris e pingadeiras
- Fixação de equipamentos (ar-condicionado, suportes, dutos)
# Inspeção da cobertura
- Lajes de cobertura
- Sistemas de impermeabilização
- Telhados, rufos e calhas
- Sistemas de drenagem pluvial
# Inspeção de impermeabilização
- Áreas molhadas e molháveis
- Lajes expostas
- Jardineiras
- Subsolos e áreas sujeitas à pressão hidrostática
- Reservatórios inferiores e superiores
- Bombas e casas de máquinas
# Inspeção do sistema elétrico
- Quadros de distribuição
- SPDA (avaliação visual)
- Iluminação e tomadas das áreas comuns
# Inspeção do sistema de prevenção e combate a incêndio
- Extintores
- Hidrantes
- Iluminação e sinalização de emergência
- Rotas de fuga e escadas de emergência
# Inspeção de acessibilidade
- Circulações
- Rampas
- Corrimãos e guarda-corpos
# Identificação das manifestações patológicas
- Registro técnico das anomalias encontradas com fotografias
- Classificação quanto à origem, gravidade e evolução
- Priorização das intervenções necessárias
# Recomendações técnicas
- Diretrizes para correção das não conformidades
- Orientações gerais de manutenção e reparo
# Conclusão técnica
- Síntese do estado geral da edificação
- Considerações técnicas finais`],
      ],
    },
    if: {
      nome: 'Inspeção de fachadas', sigla: 'IF', servico: 'Laudo Técnico de Inspeção de Fachadas', prazo: '30 dias.', marco: 'na entrega do Laudo de Inspeção das Fachadas', refs: ['fachadas', 'pericias'], custos: 'fachada',
      pagamentos: [{ forma: 'livre', texto: 'Entrada de 40% + 30% em 30 dias + 30% na entrega do Laudo de Inspeção das Fachadas.' }],
      blocos: [
        ['Etapa 01 | Verificação dos pontos de ancoragem', `1.1. Inspeção visual dos pontos de ancoragem existentes na cobertura do edifício, verificando estado de conservação, integridade estrutural aparente e conformidade com a NBR 16325.
1.2. Caso o condomínio opte pela Souza Engenharia para a realização de ensaio de arrancamento nos pontos de ancoragem, os testes serão executados mediante valor adicional de [valor] por ponto ensaiado, com emissão de relatório individual de cada ponto testado.
1.3. Caso os pontos de ancoragem não apresentem condições adequadas de segurança ou não possuam laudo de carga atualizado, a equipe técnica não iniciará os trabalhos de descida em corda até a regularização.
1.4. Para instalação de novos pontos de ancoragem, o custo é de [valor] por ponto instalado.`],
        ['Etapa 02 | Inspeção de fachadas', `# 2.1. Equipe técnica mobilizada
2.1.1. Alpinistas industriais certificados em NR-35, responsáveis pela descida em corda e execução da inspeção de proximidade em todas as fachadas.
2.1.2. Assistente de engenharia posicionado no nível do solo, responsável pela coleta, organização e registro sistematizado das informações transmitidas pelos alpinistas durante a inspeção.
2.1.3. Técnico de segurança do trabalho acompanhando o andamento do serviço.
2.1.4. Operador de drone profissional para mapeamento aéreo das fachadas.
# 2.2. Segurança de terceiros
2.2.1. Isolamento e sinalização da área no nível do solo durante toda a operação de descida em corda, garantindo a segurança dos condôminos, funcionários e transeuntes.
2.2.2. Elaboração de comunicado modelo para que o síndico informe os moradores sobre o período e os procedimentos da inspeção antes do início dos trabalhos.
# 2.3. Planejamento
2.3.1. Apresentação de plano de trabalho com cronograma estimado de execução da inspeção, contemplando a sequência de fachadas e a previsão de duração dos serviços.
# 2.4. Referências normativas
2.4.1. A inspeção será conduzida com base nas diretrizes da NBR 16747 (Inspeção Predial), NBR 13755 (Revestimentos Cerâmicos de Fachada) e NBR 16489 (Sistemas de Ancoragem e Trabalho em Altura).
# 2.5. Procedimentos de inspeção
2.5.1. Inspeção visual de proximidade em toda a extensão das fachadas, com identificação e registro das manifestações patológicas existentes.
2.5.2. Teste de percussão no revestimento cerâmico para detecção de peças em processo de desplacamento, som cavo ou perda de aderência ao substrato.
2.5.3. Verificação do estado de conservação das juntas de dilatação da estrutura, avaliando integridade do selante, presença de fissuras e eventuais sinais de movimentação.
2.5.4. Verificação da vedação das esquadrias, avaliando o estado das gaxetas, selantes perimetrais e condições de estanqueidade.
2.5.5. Identificação e classificação de fissuras não estruturais no revestimento e no substrato.
2.5.6. Identificação e classificação de trincas e rachaduras de origem estrutural, com registro de abertura, extensão e localização.
2.5.7. Avaliação do estado de conservação do rejuntamento cerâmico, identificando falhas, deterioração, perda de material ou comprometimento da estanqueidade.
2.5.8. Identificação de falhas de assentamento do revestimento cerâmico, incluindo desníveis, desalinhamentos e irregularidades de execução.
2.5.9. Registro fotográfico de proximidade realizado pelos alpinistas durante a descida, vinculando cada registro à manifestação patológica correspondente e à sua localização em fachada.
2.5.10. Mapeamento aerofotogramétrico das fachadas com uso de drone profissional, com captura de imagens em alta resolução para composição do panorama geral de cada fachada.
2.5.11. Todas as manifestações patológicas serão localizadas e demarcadas em planta e em elevação de fachada, sem demarcação física no revestimento.`, true],
        ['Etapa 03 | Entregáveis', `3.1. Laudo técnico de inspeção de fachadas contendo, para cada manifestação patológica identificada: descrição técnica da anomalia, registro fotográfico correspondente, consequência potencial caso não haja intervenção, classificação do grau de prioridade e recomendação técnica resumida para solução.
3.2. Escopo completo de execução da obra de reabilitação, apresentado ao final do laudo, contendo descritivo detalhado dos serviços necessários e classificação técnica dos materiais a serem utilizados, sem indicação de marcas.
3.3. Planilha de escopo e quantitativo para orçamento, elaborada em formato adequado para envio às empresas participantes do processo de contratação.
3.4. Memorial de cálculo para fundamentação técnica dos quantitativos apresentados na planilha.
3.5. Modelo de edital para processo licitatório, elaborado para envio às empresas que participarão da concorrência para execução da obra.
3.6. Reunião presencial de apresentação do laudo e dos entregáveis ao síndico e ao corpo diretivo do condomínio.`, true],
        ['Etapa 04 | Pós-entrega', `4.1. Suporte técnico para esclarecimento de dúvidas das empresas participantes do processo licitatório durante o período de orçamento.
4.2. Atendimento a consultas do síndico e do corpo diretivo sobre o conteúdo do laudo e dos documentos entregues.`],
      ],
    },
    drone: {
      nome: 'Inspeção de fachadas só com drone', sigla: 'IF', servico: 'Laudo Técnico de Inspeção de Fachadas - Apenas drone', prazo: '20 dias.', marco: 'na entrega do laudo', refs: ['fachadas', 'pericias'],
      blocos: [
        ['Escopo inspeção fachadas', `Varredura de todas as fachadas acessíveis ao voo, com fotos gerais e aproximadas, para verificação de:
- Falhas aparentes nas juntas de movimentação e nos selantes
- Fissuras e trincas visíveis
- Manchas, eflorescências e indícios de infiltração
- Armaduras expostas e desagregação aparente do concreto
- Condição aparente de peitoris, pingadeiras, rufos e platibandas
- Análise das imagens por engenheiro especialista em patologia das construções
- Classificação das anomalias por grau de prioridade
- Indicação das causas prováveis e das recomendações de correção
- Indicação das áreas que exigem investigação complementar com acesso direto`],
        ['Entregáveis', `- Laudo técnico em PDF, com registro fotográfico de cada manifestação patológica
- Localização das anomalias visíveis nas elevações das fachadas
- Planilha com escopo de correção e quantitativo estimado das falhas visíveis
- Pasta digital com todas as fotos em alta resolução`],
        ['Limitações', 'A inspeção com drone é exclusivamente visual e não substitui a inspeção com acesso direto à fachada. Sem o teste de percussão, não é possível identificar som cavo nem atestar a aderência do revestimento, portanto a ausência de anomalias nas imagens não afasta o risco de queda de peças. Não estão inclusos ensaios, remoção de peças soltas ou confirmação da origem de infiltrações, e trechos encobertos ou sem distância segura de voo podem ficar sem registro, o que será informado no laudo. O quantitativo é estimado e poderá aumentar após o teste de percussão, a ser realizado antes ou no início da obra. Havendo indícios de desplacamento, será recomendada inspeção complementar com alpinistas, orçada à parte.'],
      ],
    },
    avcb: {
      nome: 'Projeto de incêndio (AVCB)', sigla: 'AVCB', servico: 'Projeto de Combate a Incêndio', prazo: 'Finalização do projeto em até 30 dias após pagamento do sinal.', marco: 'na entrega do projeto', refs: ['incendio'],
      pagamentos: [{ forma: 'parcelado', n: 4 }],
      blocos: [['Escopo', `- Elaboração de projeto de combate a incêndio com base nas plantas de arquitetura enviadas previamente;
- Protocolação, acompanhamento e aprovação do Projeto de Combate a Incêndio no Corpo de Bombeiros.`]],
    },
    spda: {
      nome: 'Laudo de SPDA', sigla: 'SPDA', servico: 'Laudo Técnico de Inspeção do SPDA, conforme NBR 5419:2026', prazo: '20 dias corridos', marco: 'na entrega da documentação', refs: ['pericias'],
      blocos: [['Escopo inspeção SPDA', `# 1. Sistema de Captação (NBR 5419 §8.3)
Verificação dos terminais de ar (Franklin/Faraday/ESE): estado de conservação, fixação mecânica, continuidade elétrica com os condutores de descida, raio/ângulo de proteção adequado à geometria da edificação e distância de separação segura de partes metálicas não integradas ao SPDA.
# 2. Condutores de Descida (NBR 5419 §8.4)
Verificação da quantidade (mín. 1/20 m de perímetro), distribuição uniforme, material e seção (Cu 50 mm² / Al 70 mm²), fixação na fachada, trajeto reto (raio mín. 20 cm), proteção mecânica nos 2 m inferiores e acessibilidade das caixas de inspeção.
# 3. Sistema de Aterramento (NBR 5419 §8.5)
Verificação dos eletrodos (quantidade, configuração e ausência de corrosão), interligação com o aterramento elétrico da edificação e resistência de aterramento medida e registrada (recomendado ≤ 10 Ω).
# 4. Dispositivos de Proteção contra Surtos (DPS) (NBR 5419-4 / IEC 62305-4)
Verificação da presença de DPS Classe I (QGBT), Classe II (quadros parciais) e Classe III (equipamentos sensíveis), além do estado geral: indicador verde, sem queima e lacre íntegro.
# 5. Equipotencialização (NBR 5419 §8.3 / NBR 5410 §4.3)
Verificação dos barramentos de equipotencialização (BEP), interligação de massas metálicas significativas e proteção por DPS nas linhas entrantes.
# 6. Requisitos NBR 5419:2026 (Itens Atualizados)
Verificação do aterramento e equipotencialização do sistema fotovoltaico (§8.3.6), DPS Classe II em inversores e string boxes, distância de separação recalculada pelo método analítico atualizado, resistência de aterramento conforme análise de risco (NBR 5419-2:2026) e existência de plano de manutenção documentado com histórico mínimo de 5 anos.`]],
    },
    eletrica: {
      nome: 'Laudo elétrico para AVCB', sigla: 'ELE', servico: 'Laudo Instalações Elétricas: Avaliação Técnica das Instalações Elétricas para AVCB', prazo: '20 dias corridos', marco: 'na entrega da documentação', refs: ['pericias'],
      blocos: [['Escopo inspeção elétrica', `# Condutores e Circuitos
Verificação das condições de instalação dos condutores isolados, cabos unipolares e multipolares, incluindo bitola, isolação e método de instalação. Inclui a verificação da existência de dispositivos de proteção contra sobrecorrentes (disjuntores ou fusíveis) em todos os circuitos, com avaliação da capacidade de interrupção e seletividade.
# Aterramento e Proteção contra Choques
Verificação da presença do condutor de proteção (fio-terra) em todos os circuitos e da ligação de todas as massas ao sistema de aterramento. Inclui a verificação de que todas as tomadas fixas são do tipo com polo de aterramento (2P+T ou 3P+T) e da existência de dispositivos diferenciais residuais (DR), observadas as exceções normativas pertinentes.
# Proteção das Partes Vivas e Risco de Incêndio
Verificação do isolamento das partes vivas e da existência de barreiras ou invólucros contra contato acidental. Inclui a verificação de proteções específicas nos pontos em que componentes elétricos possam representar risco de ignição para materiais adjacentes.
# Quadros de Distribuição
Verificação da localização em ponto de fácil acesso, da identificação e sinalização externa legível e permanente, e da identificação individual dos componentes internos com correspondência clara entre cada dispositivo e seu respectivo circuito.
# Sistemas de Segurança contra Incêndio
Verificação de que os quadros, circuitos e linhas dos sistemas de segurança contra incêndio são independentes dos circuitos comuns. Inclui a verificação de que fontes de energia, quadros e circuitos que alimentam equipamentos de combate a incêndio, ventilação, pressurização e controle de fumaça estão protegidos com material resistente ao fogo ou enclausurados em ambientes compatíveis. Abrange também as condições da sala do motogerador e a segregação entre circuitos de corrente alternada e corrente contínua.
# SPDA
Verificação da existência e das condições gerais do sistema de proteção contra descargas atmosféricas, incluindo captores, descidas, eletrodos de aterramento e estado de conservação dos componentes.
# Documentação Técnica
Verificação da existência de ART específica para o sistema elétrico, abrangendo projeto, execução, inspeção e manutenção, conforme aplicável.`]],
    },
    fis: {
      nome: 'Fiscalização de obra', sigla: 'FIS', servico: 'Fiscalização de Obra', prazo: 'Durante todo o período de execução da obra, até a emissão do Termo de Recebimento Definitivo.', marco: 'na entrega do Relatório de Análise de Propostas', refs: ['fiscalizacao', 'fachadas'],
      itens: [['Etapa 01: Consultoria Preliminar', 'unico'], ['Etapas 02 e 03: Fiscalização e Recebimento da Obra', 'mensal']],
      blocos: [
        ['Etapa 01 | Consultoria preliminar', `- Consolidação final do Termo de Referência, contemplando escopo, especificações técnicas de materiais e sistemas, critérios de medição, exigências de segurança do trabalho, documentação de habilitação e condições contratuais mínimas.
- Envio do Termo de Referência a no mínimo 15 (quinze) empresas especializadas, com esclarecimento de dúvidas técnicas dos proponentes e organização das visitas técnicas ao edifício. O número de propostas efetivamente recebidas depende do interesse das empresas convidadas.
- Análise técnica das propostas: aderência ao escopo, metodologia executiva, materiais especificados, prazo, preço, condições de pagamento e garantias oferecidas.
- Análise documental das proponentes: regularidade jurídica e fiscal, registro no CREA, acervo técnico (CAT), atestados de obras similares, documentação de segurança do trabalho (PGR, PCMSO, treinamentos NR-35 e NR-18) e seguros.
- Elaboração de Relatório de Análise de Propostas, com quadro comparativo equalizado e indicação das 03 (três) empresas mais bem classificadas para deliberação em assembleia.
- Participação em 01 (uma) assembleia para apresentação do relatório e esclarecimentos técnicos aos condôminos.
- Análise técnica da minuta de contrato e do cronograma físico-financeiro da empresa escolhida, com recomendações de ajuste nas cláusulas técnicas (escopo, prazos, medições, retenções, garantias, penalidades e responsabilidades).
Entregáveis: Termo de Referência final; Relatório de Análise de Propostas; Parecer Técnico sobre contrato e cronograma.`],
        ['Etapa 02 | Fiscalização da obra', `- Reunião de início de obra com a construtora, síndico e conselho, para alinhamento de cronograma, canteiro, acessos, comunicação e regras de convivência com os moradores.
- Treinamento técnico da equipe da construtora antes do início dos serviços, abordando os procedimentos executivos especificados, os critérios de aceitação e os pontos de controle de cada etapa.
- Elaboração das Fichas de Verificação de Serviços (FVS) para cada etapa executiva (mapeamento e teste de percussão, remoção de revestimento, tratamento do substrato, regularização, assentamento, rejuntamento, juntas de movimentação, selantes, preparo e pintura), com critérios de aceitação. Cada etapa somente poderá ser iniciada após aprovação da anterior na respectiva FVS.
- Visitas técnicas de fiscalização com frequência de [X] visitas semanais, com registro fotográfico e apontamentos.
- Verificação dos materiais entregues em obra quanto à conformidade com o Termo de Referência e a proposta contratada (fabricante, linha, lote, validade, quantidade e condições de armazenamento).
- Orientações técnicas executivas à equipe da construtora e análise de situações não previstas identificadas durante a obra.
- Acompanhamento físico-financeiro, comparando o avanço físico com o cronograma contratado e com os pagamentos realizados, com identificação de desvios e recomendação de medidas corretivas.
- Análise e aprovação das medições, quando o contrato for por medição, mediante conferência in loco dos quantitativos executados e das FVS aprovadas. Nos contratos por etapas, verificação do cumprimento de cada marco antes da liberação do pagamento.
- Notificação formal à construtora sobre não conformidades, com prazo para correção, e verificação das correções executadas.
- Relatório mensal de fiscalização ao síndico e conselho, contendo avanço físico-financeiro, registro fotográfico, não conformidades e pendências.
Entregáveis: FVS; relatórios de visita; relatórios mensais; aprovações de medição.`, true],
        ['Etapa 03 | Recebimento da obra', `- Vistoria final com a construtora, síndico e conselho, com elaboração da lista de pendências.
- Verificação da correção das pendências apontadas.
- Elaboração do Termo de Recebimento Provisório e, após sanadas as pendências, do Termo de Recebimento Definitivo.
- Conferência da documentação de entrega: termo de garantia da construtora, certificados de garantia dos fabricantes, notas fiscais dos materiais e ART de execução.
- Auxílio na elaboração do Manual de Uso, Operação e Manutenção da fachada, conforme ABNT NBR 14037, com recomendações de periodicidade de inspeções, limpeza, revisão de selantes e repintura, integradas ao programa de manutenção previsto na ABNT NBR 5674.
Entregáveis: Lista de pendências; Termos de Recebimento; Manual de Uso, Operação e Manutenção revisado.`, true],
        ['Escopo', `Etapa 01: Consultoria Preliminar - Finalização do Termo de Referência, cotação com no mínimo 15 empresas e análise técnica e documental das propostas. Indicação das 3 melhores para escolha em assembleia e análise do contrato e cronograma da empresa vencedora.
Etapa 02: Fiscalização da Obra - Treinamento da equipe, elaboração das fichas de verificação e aprovação de cada etapa antes do avanço dos serviços. Visitas periódicas com controle de materiais, acompanhamento físico-financeiro, aprovação de medições e relatórios mensais ao condomínio.
Etapa 03: Recebimento da Obra - Vistoria final com lista de pendências e emissão dos Termos de Recebimento Provisório e Definitivo. Conferência das garantias e documentação de entrega e auxílio na elaboração do Manual de Uso, Operação e Manutenção da fachada.`, true],
        ['Condições gerais', `- Etapas 02 e 03: valor mensal devido a partir da data de início da obra até a emissão do Termo de Recebimento Definitivo, com vencimento no dia 10 de cada mês.
- A remuneração mensal permanece devida durante todo o período de execução da obra, inclusive em caso de prorrogação do prazo contratual.
- Frações de mês serão cobradas proporcionalmente aos dias de serviço.
- Os valores incluem os tributos incidentes e ART de fiscalização.`],
      ],
    },
    con: {
      nome: 'Consultoria AVCB', sigla: 'CON', servico: 'Consultoria AVCB', prazo: '30 dias após pagamento do sinal.', marco: 'na entrega do relatório', refs: ['incendio', 'fiscalizacao'],
      itens: [['Consultoria AVCB', 'unico'], ['Refazer o projeto de combate a incêndio', 'opcional']],
      blocos: [['Escopo', `- Avaliação do projeto aprovado no CBM;
- Confronto entre projeto e o que existe atualmente no condomínio;
- Levantamento de todos os serviços que precisam ser executados;
- Elaboração de planilha com escopo dos serviços para obter o AVCB;
- Apresentação de previsão orçamentária para adequação;
- Alteração do Projeto de Combate a Incêndio já aprovado para simplificar a adequação. (opcional, se necessário)`]],
    },
    cest: {
      nome: 'Consultoria estrutural', sigla: 'CON', servico: 'Consultoria de Avaliação Estrutural', prazo: '20 dias após pagamento do sinal.', marco: 'na entrega do relatório', refs: ['pericias', 'projetos'],
      blocos: [['Escopo', `- Visita técnica de avaliação: verificação das unidades que realizaram a ampliação e confronto com as técnicas construtivas, normas regulamentadoras e projetos executivos.
- Parecer técnico: Avaliação e registro fotográfico das áreas indicadas, com apresentação de parecer se está em conformidade ou não. As que não estiverem em conformidade, será apresentada solução técnica com escopo do serviço.`]],
    },
    prj: {
      nome: 'Projeto de engenharia', sigla: 'PRJ', servico: 'Projeto Estrutural de Engenharia', prazo: 'Prazo de entrega em 30 dias', marco: 'na entrega dos projetos', refs: ['projetos'],
      blocos: [['Escopo', '- Projeto Estrutural']],
    },
    ie: {
      nome: 'Laudo de inspeção estrutural', sigla: 'IE', servico: 'Laudo Técnico de Inspeção Estrutural', prazo: '[prazo]', marco: 'na entrega do laudo', refs: ['pericias', 'projetos'],
      pagamentos: [{ forma: 'livre', texto: 'Sem juros: entrada de 40% + 6x' }, { forma: 'parcelado', n: 5 }],
      blocos: [
        ['Escopo do serviço', `Contratação de serviço especializado para elaboração de Laudo Técnico de Engenharia de Estruturas, com foco na identificação e análise de não-conformidades em elementos estruturais de concreto armado e cobertura dos prédios da unidade [nome], localizada na [endereço].
O laudo deverá incluir um diagnóstico patológico estrutural, prognóstico de utilização estrutural e procedimentos recomendados para recuperação das peças não conformes, com especificação de materiais e técnicas adequadas. Apresentar uma planilha estimada de orçamento de custos referente às ações de recuperação necessárias.
- Levantamento e Inspeção Técnica;
- Diagnóstico e Prognóstico Estrutural;
- Recomendações de Recuperação e Manutenção;
- Planilha Estimada de Orçamento de Custos de Obras de Engenharia;
- Elaboração e Entrega do Laudo Técnico;
# Documentos a serem fornecidos pelo cliente
- Cadastro/Planta geral atualizada.
- Relatório fotográfico recente da área.`],
        ['Das obrigações', `A contratada fornecerá:
- Notas fiscais antes de cada pagamento;
- Todos os arquivos de fotos e vídeos em alta definição através de um link no Google Drive.
- Fornecimento de transporte, alimentação e hospedagem (se necessário) para a equipe técnica.
- Disponibilização de todas as ferramentas, equipamentos, máquinas e materiais necessários para a realização do serviço, incluindo EPIs e instrumentos de medição.
- Cumprimento de todas as normas de segurança do trabalho, saúde ocupacional e meio ambiente vigentes.
- Empresa ou profissional registrado no CREA, com experiência comprovada em engenharia estrutural.
- Emissão de ART para a realização do serviço.
- Cumprimento dos prazos estabelecidos para vistoria e entrega do laudo.`],
      ],
    },
    imp: {
      nome: 'Laudo de impermeabilização', sigla: 'LT', servico: 'Laudo de Avaliação da Impermeabilização', prazo: 'Entrega do laudo em até 15 dias após a vistoria.', marco: 'na entrega do laudo', refs: ['pericias'],
      blocos: [
        ['Sobre o serviço', `O Laudo Técnico de Avaliação da Impermeabilização verifica a conformidade do sistema impermeabilizante executado em área de aproximadamente [X] m² do condomínio, onde foi aplicada membrana líquida em substituição à manta asfáltica. A avaliação confronta o que foi executado com o que foi contratado e especificado, tendo como referência as ABNT NBR 9575 (seleção e projeto) e NBR 9574 (execução), além das normas específicas do material aplicado.
O trabalho compreende a análise da documentação da obra (contrato, proposta, especificações, ART, diários de obra e fichas técnicas dos produtos) e a vistoria em campo com registro fotográfico. São verificados o preparo e a regularização do substrato, os caimentos e pontos de empoçamento, o tratamento de ralos, rodapés, juntas e arremates, a continuidade e a aderência da membrana, a presença de estruturante, a proteção mecânica e a compatibilidade do sistema com as solicitações da área. Ao final, é emitido laudo técnico com a descrição de como a obra foi executada, a itemização das não conformidades, suas consequências e as recomendações técnicas para correção, acompanhado da respectiva ART. Com isso, o condomínio passa a ter base técnica para tratar o assunto com a empresa executante.`],
        ['O que tem em nosso laudo?', `- Descrição da Área Avaliada
- Análise da Documentação da Obra
- Itemização das Não Conformidades
- Recomendações Técnicas Sugeridas
- Tabela classificada por ordem de prioridade`],
      ],
    },
    caut: {
      nome: 'Vistoria cautelar de vizinhança', sigla: 'LT', servico: 'Laudo Técnico de Vistoria Cautelar de Vizinhança', prazo: 'Entrega do Laudo em até 15 dias após pagamento do sinal.', marco: 'na entrega do Laudo', refs: ['pericias'],
      blocos: [
        ['Sobre o serviço', 'O Laudo Cautelar de Vizinhança é um procedimento técnico preventivo na construção civil. Realizado por engenheiros, analisa as condições de imóveis vizinhos antes de uma obra, visando garantir a qualidade e segurança do empreendimento, prevenindo danos e estabelecendo um registro prévio. Essa medida protege tanto o construtor quanto os vizinhos, servindo como base objetiva em caso de reclamações ou disputas legais. Em resumo, é uma prática essencial para promover a transparência, segurança e harmonia no ambiente construtivo.'],
        ['Área inspecionada', 'Serão inspecionadas [X] edificações adjacentes ao local da obra.'],
        ['Escopo', 'Serviços técnicos de engenharia para a produção de laudo de vistoria cautelar de vizinhança, para um lote de terreno distinto, que inclui: análise das informações coletadas em documentos, vistoria técnica realizada nos confrontantes do imóvel (lote de terreno a ser edificado), execução de registros técnicos fotográficos, descrições das condições dos imóveis e manifestações patológicas em edificações confrontantes e estruturas periféricas como muros e pequenas construções, elaboração de documentação técnica (laudo de vistoria).'],
      ],
    },
    vt: {
      nome: 'Constatação arquitetônica', sigla: 'VT', servico: 'Vistoria Técnica de Constatação Arquitetônica', prazo: 'Entrega do Laudo em até 07 dias após pagamento do sinal.', marco: 'em 30 dias', refs: ['pericias'],
      blocos: [['Escopo', `- Análise das plantas baixas fornecidas;
- Verificação in loco das plantas;
- Apontamento em caso de diferença entre projeto e real.`]],
    },
    lt: {
      nome: 'Outro laudo ou vistoria', sigla: 'LT', servico: 'Laudo Técnico de Engenharia', prazo: 'Entrega do laudo em até 15 dias após a vistoria.', marco: 'na entrega do laudo', refs: ['pericias'],
      blocos: [
        ['Escopo', '[descrever o serviço]'],
        ['O que tem em nosso laudo?', `- Descrição da Área Avaliada
- Itemização das Não Conformidades
- Recomendações Técnicas Sugeridas
- Tabela classificada por ordem de prioridade`],
      ],
    },
    livre: { nome: 'Outro serviço', sigla: '', servico: '', prazo: '30 dias.', marco: 'na entrega do serviço', refs: [], blocos: [['Escopo', '']] },
  };
  const GRUPOS = [['pericias', 'Inspeções e perícias'], ['fachadas', 'Inspeção de fachadas'], ['incendio', 'Projetos de combate a incêndio'], ['projetos', 'Projetos de engenharia'], ['fiscalizacao', 'Fiscalização e gestão']];

  /* ---------------- configuração ---------------- */
  const CFG = { profissionais: [], certidoes: '', instagram: '', logos: [], fecho: 'O Diretor da Souza Engenharia se coloca a disposição do Condomínio para participar presencialmente da assembleia que se trate do assunto, com o objetivo de esclarecer quaisquer dúvidas acerca do serviço sem custo algum e sem nenhum vínculo ou compromisso em fechar o serviço, desde que avisado com pelo menos 5 dias úteis de antecedência.', referencias: {}, capaFoto: '', tipos: {} };
  function config() {
    const r = store.get(T, ID_CFG);
    return Object.assign(copia(CFG), (r && copia(r.dados)) || {});
  }
  const salvarConfig = (c) => store.salvar(T, ID_CFG, 'config-proposta', c);
  /** O tipo com os textos que o Breno salvou como padrão. */
  function tipo(k) { const t = TIPOS[k] || TIPOS.livre, m = config().tipos[k]; return Object.assign({}, t, m || {}); }

  const ESCOPO = /^escopo/i; // o escopo começa sempre em página nova
  const blocosDe = (t) => t.blocos.map(([titulo, texto, quebra], i) => ({ titulo, texto, quebra: !!(quebra ?? (i > 0 && ESCOPO.test(titulo))) }));
  const pagsDe = (t) => (t.pagamentos || [{ forma: 'entrada', pct: 50 }]).map((g) => Object.assign({ pct: 50, n: 4, desc: null, texto: '' }, g));
  function nova(k) {
    const t = tipo(k), c = config();
    return {
      tipo: TIPOS[k] ? k : 'livre', servico: t.servico, prazo: t.prazo, marco: t.marco,
      blocos: blocosDe(t).map((b) => Object.assign({ id: rid() }, b)),
      itens: (t.itens || [['', 'unico']]).map(([desc, forma]) => ({ id: rid(), desc, forma, valor: null, de: null })),
      pagamentos: pagsDe(t).map((g) => Object.assign({ id: rid(), valor: null }, g)), logos: true,
      refs: t.refs.filter((g) => (c.referencias[g] || '').trim()), profissionais: c.profissionais.slice(0, 1).map((p) => p.id),
      certidoes: !!c.certidoes, capaFoto: '', fotos: [],
    };
  }
  function normalizar(p) {
    if (!p) return null;
    ['blocos', 'itens', 'pagamentos', 'refs', 'profissionais', 'fotos'].forEach((k) => { p[k] = Array.isArray(p[k]) ? p[k] : []; });
    p.blocos.forEach((b, i) => { if (b.quebra === undefined) b.quebra = i > 0 && ESCOPO.test(b.titulo || ''); });
    if (p.logos === undefined) p.logos = true;
    return p;
  }

  /* ---------------- o que mudou em relação ao padrão ---------------- */
  /** Só o que descreve a forma de pagamento: total diferente é desta proposta, não do padrão. */
  const formaPag = (g) => ({ entrada: { forma: 'entrada', pct: nn(g.pct) }, parcelado: { forma: 'parcelado', n: Math.max(1, Math.round(nn(g.n)) || 1) }, avista: { forma: 'avista', desc: nn(g.desc) }, livre: { forma: 'livre', texto: (g.texto || '').trim() } }[g.forma]);
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** Lista do que mudou, para o Breno escolher o que vale para os próximos. onde: em que cartão da tela o aviso aparece. */
  function mudancas(p) {
    const t = tipo(p.tipo), pad = blocosDe(t), l = [], livres = new Set(pad.keys());
    [['servico', 'Nome do serviço', 'dados'], ['prazo', 'Prazo de entrega', 'pag'], ['marco', 'Quando o saldo é pago', 'pag']].forEach(([k, rot, onde]) => { if ((p[k] || '').trim() !== (t[k] || '').trim()) l.push({ k, rot, onde, det: p[k] }); });
    if (!igual(p.pagamentos.map(formaPag), pagsDe(t).map(formaPag))) l.push({ k: 'pags', rot: 'Formas de pagamento', onde: 'pag', det: p.pagamentos.length === 1 ? '1 opção' : `${p.pagamentos.length} opções` });
    const par = new Map(), casa = (f) => p.blocos.forEach((b) => { if (par.has(b.id)) return; const j = [...livres].find((i) => f(pad[i], b)); if (j !== undefined) { par.set(b.id, j); livres.delete(j); } });
    casa((x, b) => x.titulo === b.titulo); casa((x, b) => x.texto === b.texto);
    p.blocos.forEach((b) => {
      const j = par.get(b.id), rot = b.titulo || 'sem título';
      if (j === undefined) { if ((b.titulo + b.texto).trim()) l.push({ k: `+${b.id}`, rot: `Trecho novo: ${rot}`, onde: 'txt' }); }
      else if (pad[j].titulo !== b.titulo || pad[j].texto !== b.texto || pad[j].quebra !== !!b.quebra) l.push({ k: `=${b.id}`, rot: `Texto: ${rot}`, onde: 'txt' });
    });
    livres.forEach((j) => l.push({ k: `-${j}`, rot: `Retirar: ${pad[j].titulo}`, onde: 'txt' }));
    const ordem = p.blocos.map((b) => par.get(b.id)).filter((j) => j !== undefined);
    if (ordem.some((j, i) => i && j < ordem[i - 1])) l.push({ k: 'ordem', rot: 'Ordem dos textos', onde: 'txt' });
    return { l, par, pad, t };
  }
  /** Junta ao padrão do tipo só o que foi escolhido. */
  function manter(p, chaves) {
    const { par, pad, t, l } = mudancas(p), q = new Set(chaves), c = config(), n = { servico: t.servico, prazo: t.prazo, marco: t.marco, pagamentos: pagsDe(t).map(formaPag) };
    ['servico', 'prazo', 'marco'].forEach((k) => { if (q.has(k)) n[k] = p[k]; });
    if (q.has('pags')) n.pagamentos = p.pagamentos.map(formaPag);
    const bl = p.blocos.map((b) => { const j = par.get(b.id); return j === undefined ? (q.has(`+${b.id}`) ? { b } : null) : { j, b: q.has(`=${b.id}`) ? b : pad[j] }; }).filter(Boolean);
    if (l.some((x) => x.k === 'ordem') && !q.has('ordem')) { const js = bl.filter((x) => x.j !== undefined).sort((a, b) => a.j - b.j); bl.forEach((x, i) => { if (x.j !== undefined) bl[i] = js.shift(); }); }
    pad.forEach((b, j) => { if ([...par.values()].includes(j) || q.has(`-${j}`)) return; const i = bl.findIndex((x) => x.j !== undefined && x.j > j); bl.splice(i < 0 ? bl.length : i, 0, { j, b }); });
    n.blocos = bl.map(({ b }) => [b.titulo, b.texto, !!b.quebra]);
    c.tipos[p.tipo] = n; salvarConfig(c);
  }

  /* ---------------- valores ---------------- */
  const soma = (p, forma) => r2(p.itens.filter((i) => i.forma === forma).reduce((s, i) => s + nn(i.valor), 0));
  const total = (p) => soma(p, 'unico');
  const mensal = (p) => soma(p, 'mensal');
  /** Texto de uma forma de pagamento. A conta fecha no centavo: a última parcela leva a diferença. */
  const valorPag = (g, p) => (g.forma === 'avista' ? (nn(g.desc) > 0 ? r2(total(p) * (1 - nn(g.desc) / 100)) : 0) : nn(g.valor));
  function textoPag(g, p) {
    const v = valorPag(g, p) || total(p);
    if (g.forma === 'avista') return `À vista${nn(g.desc) > 0 ? ` com ${String(nn(g.desc)).replace('.', ',')}% de desconto` : ''}${v ? `: ${brl(v)}` : ''}`;
    if (g.forma === 'livre') return (g.texto || '').trim();
    if (g.forma === 'parcelado') {
      const n = Math.max(1, Math.round(nn(g.n)) || 1);
      if (!v) return `${n}x sem juros`;
      const base = Math.floor(Math.round(v * 100) / n) / 100, ult = r2(v - base * (n - 1));
      if (n === 1) return `Pagamento único de ${brl(v)}`;
      return Math.abs(ult - base) < 0.005 ? `${n}x de ${brl(base)} sem juros` : `${n - 1}x de ${brl(base)} e a última de ${brl(ult)}, sem juros`;
    }
    const pct = Math.min(100, Math.max(0, nn(g.pct)));
    const pc = String(pct).replace('.', ','), rs = String(r2(100 - pct)).replace('.', ',');
    const e = r2(v * pct / 100), marco = p.marco || 'na entrega';
    if (pct >= 100) return `Pagamento integral no aceite${v ? `: ${brl(v)}` : ''}`;
    if (!pct) return `Pagamento integral ${marco}${v ? `: ${brl(v)}` : ''}`;
    return v ? `Entrada de ${pc}% (${brl(e)}) e ${rs}% ${marco} (${brl(r2(v - e))})` : `Entrada de ${pc}% e ${rs}% ${marco}`;
  }
  /** Lista que Clientes e Contratos leem como sugestão. */
  const pagamentos = (p) => p.pagamentos.map((g, i) => ({ id: g.id, titulo: p.pagamentos.length > 1 ? `Opção ${String(i + 1).padStart(2, '0')}` : '', texto: textoPag(g, p), valor: valorPag(g, p) || null, forma: g.forma, pct: g.forma === 'entrada' ? nn(g.pct) : null, n: g.forma === 'parcelado' ? Math.max(1, Math.round(nn(g.n)) || 1) : null }));

  /** O que ainda impede a proposta de sair. */
  function faltas(o) {
    const p = o.proposta, f = [];
    if (!o.clienteId) f.push('escolher o cliente');
    if (!(p.servico || '').trim()) f.push('dizer o nome do serviço');
    if (!p.itens.some((i) => i.forma !== 'opcional' && nn(i.valor) > 0)) f.push('informar o valor');
    const marca = [p.servico, p.prazo].concat(p.blocos.map((b) => b.titulo + '\n' + b.texto), p.pagamentos.map((g) => g.texto)).join('\n').match(/\[[^\]\n]{1,40}\]/);
    if (marca) f.push(`completar o trecho ${marca[0]}`);
    return f;
  }

  /* ---------------- documento A4 ---------------- */
  /** Torre vista de baixo, desenhada: é a capa sem foto e o fundo claro das páginas. */
  const torre = (luzes) => {
    const V = [610, -560], E = [452, 1240], FACES = [[[-620, 1560], 9, 0], [[1180, 1420], 7, 1]];
    const pt = (F, u, k) => [0, 1].map((i) => (V[i] + ((1 - u) * E[i] + u * F[i] - V[i]) * k).toFixed(1)).join(' ');
    let s = '';
    FACES.forEach(([F, n, lado]) => {
      let k = 1.12;
      for (let y = 0; y < 34; y++) {
        const k2 = k * 0.955;
        for (let x = 0; x < n; x++) {
          // vidro: reflexo do céu em faixa diagonal, com variação pequena entre os panos
          const m = (x * 31 + y * 17 + x * y * 7 + lado * 5) % 23, d = (x / n) * 9 - y * 0.62 + (lado ? 7 : 3.5), brilho = Math.exp(-d * d / 14);
          const luz = Math.round((lado ? 30 + 34 * brilho : 58 + 92 * brilho) + (m % 7) * (lado ? 1.6 : 2.6)), q = (m * 13 + y * 7) % 5;
          // capa: algumas janelas acesas em tom quente; nas páginas internas fica tudo em cinza
          const c = luzes && (m === 4 || m === 15) && y > 2 ? `rgb(${226 + q * 4},${170 + q * 6},${104 + q * 5})` : `rgb(${luz},${luz + 4},${luz + 10})`;
          s += `<path d="M${pt(F, (x + 0.06) / n, k * 0.996)}L${pt(F, (x + 0.94) / n, k * 0.996)}L${pt(F, (x + 0.94) / n, k2 * 1.012)}L${pt(F, (x + 0.06) / n, k2 * 1.012)}Z" fill="${c}"/>`;
        }
        k = k2;
      }
    });
    return s;
  };
  const TORRE = torre(false), TORRE_ACESA = torre(true);
  const fachada = (cls) => `<svg class="${cls}" viewBox="0 0 794 1123" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="794" height="1123" fill="#15171b"/>${/pp-claro/.test(cls) ? TORRE : TORRE_ACESA}</svg>`;
  const foto = (id) => { const r = id && store.get(T, id); return r && r.tipo === 'proposta-foto' && !r.excluido ? r.dados.img : ''; };
  const logo = () => `<img src="img/logo.png?v=${Sis.VERSAO}" alt="Souza Engenharia">`;

  function capa(o, cli) {
    const p = o.proposta, c = config(), f = foto(p.capaFoto) || foto(c.capaFoto);
    const dado = (k, v) => (v ? `<div><small>${k}</small><span>${esc(v)}</span></div>` : '');
    return `<section class="pp-pag pp-capa">${f ? `<img class="pp-fundo" src="${esc(f)}" alt="">` : fachada('pp-fundo')}<div class="pp-veu"></div>
      <div class="pp-logo">${logo()}</div>
      <div class="pp-base"><div class="pp-tit"><small>Proposta comercial</small><h1>${esc(p.servico || 'Serviço')}</h1><p>${esc(cli || 'Cliente')}</p></div>
      <div class="pp-dados">${dado('Proposta', o.codigo)}${dado('Data', Sis.util.dataBR(o.data))}${dado('Validade', nn(o.validade) ? `${o.validade} dias` : '')}${dado('Responsável', P0(o))}</div></div></section>`;
  }
  /** Primeiro profissional da proposta, para a capa. */
  function P0(o) { const c = config(), x = c.profissionais.find((y) => y.id === o.proposta.profissionais[0]); return x ? x.nome.replace(/^Engenheir[oa]\s+/i, 'Eng. ') : ''; }
  /** Linha que termina com um endereço vira QR code, que também abre com um toque no PDF. */
  const qrLinha = (l) => { const u = l.match(/https:\/\/\S+$/)[0]; return `<div class="pp-qr pp-qrl"><a href="${esc(u)}" data-qr="${esc(u)}"></a><p><b>${esc(l.slice(0, -u.length).trim())}</b>Aponte a câmera ou toque no código.</p></div>`; };
  /** Texto do bloco em pedaços que podem mudar de página. */
  const linhas = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => (/^[^-#].*https:\/\/\S+$/.test(l) ? qrLinha(l) : /^[-•]\s*/.test(l) ? `<div class="pp-li">${esc(l.replace(/^[-•]\s*/, ''))}</div>` : /^#\s*/.test(l) ? `<h4 class="pp-h4">${esc(l.replace(/^#\s*/, ''))}</h4>` : `<p class="pp-p">${esc(l)}</p>`));
  const tit = (t) => `<h2 class="pp-h">${esc(t)}</h2>`;

  function investimento(o) {
    const p = o.proposta, ext = (v) => (v > 0 && Sis.orcamentos.extenso ? ` <i>(${esc(Sis.orcamentos.extenso(v))})</i>` : '');
    const its = p.itens.filter((i) => nn(i.valor) > 0 || (i.desc || '').trim()), out = [];
    const val = (i) => `${nn(i.de) > nn(i.valor) ? `<s>${brl(i.de)}</s> ` : ''}<b>${nn(i.valor) ? brl(i.valor) : 'A definir'}</b>${i.forma === 'mensal' ? ' por mês' : ''}`;
    if (its.length === 1 && !(its[0].desc || '').trim()) out.push(`<p class="pp-valor">${val(its[0])}${ext(nn(its[0].valor))}</p>`);
    else {
      its.forEach((i) => out.push(`<div class="pp-item"><span>${esc(i.desc || p.servico)}${i.forma === 'opcional' ? ' <em>(opcional)</em>' : ''}</span><span>${val(i)}</span></div>`));
      if (its.filter((i) => i.forma === 'unico').length > 1) out.push(`<div class="pp-item pp-tot"><span>Total</span><span><b>${brl(total(p))}</b></span></div>`);
    }
    return out;
  }
  function partes(o) {
    const p = o.proposta, c = config(), out = []; // cada parte começa em página nova; dentro dela, os pedaços correm
    p.profissionais.map((id) => c.profissionais.find((x) => x.id === id)).filter(Boolean).forEach((x) => {
      const f = foto(x.foto), ls = (x.logos || []).map(foto).filter(Boolean);
      out.push({ pagina: `<div class="pp-pro"><h2 class="pp-h"><span>Sobre o</span>Profissional</h2><div class="pp-faixa">${esc(x.nome)}</div>
        <div class="pp-bio ${f ? 'com' : ''}"><div data-ajusta>${linhas(x.texto).join('')}</div>${f ? `<img src="${esc(f)}" alt="">` : ''}</div>
        ${ls.length ? `<div class="pp-ent">${ls.map((l) => `<img src="${esc(l)}" alt="">`).join('')}</div>` : ''}</div>` });
    });
    const lg = p.logos ? c.logos.map((l) => [foto(l.foto), l.nome]).filter((l) => l[0]) : [];
    for (let i = 0; i < lg.length; i += 15) out.push({ pagina: `${tit('Referências')}<div class="pp-logos">${lg.slice(i, i + 15).map(([f, n]) => `<div><img src="${esc(f)}" alt="${esc(n || '')}"></div>`).join('')}</div>` });
    const apres = [];
    const refs = p.refs.filter((g) => (c.referencias[g] || '').trim());
    if (refs.length) apres.push(tit(lg.length ? 'Serviços já executados' : 'Referências'), ...refs.flatMap((g) => [`<h4 class="pp-h4">${esc((GRUPOS.find((x) => x[0] === g) || [])[1] || g)}</h4>`, ...String(c.referencias[g]).split('\n').map((l) => l.trim().replace(/^[-•]\s*/, '')).filter(Boolean).map((l) => (/^#/.test(l) ? `<h5 class="pp-h5">${esc(l.replace(/^#\s*/, ''))}</h5>` : `<div class="pp-li pp-ref">${esc(l)}</div>`))]));
    out.push(apres);
    let bl = [];
    p.blocos.filter((b) => (b.texto || '').trim()).forEach((b) => { if (b.quebra && bl.length) { out.push(bl); bl = []; } bl.push(tit(b.titulo || 'Escopo'), ...linhas(b.texto)); });
    out.push(bl);
    const pg = pagamentos(p).filter((g) => g.texto), fs = p.fotos.map(foto).filter(Boolean);
    out.push([tit('Investimento'), ...investimento(o),
      ...(pg.length ? [tit('Forma de pagamento'), ...pg.map((g) => `<p class="pp-p">${g.titulo ? `<b>${g.titulo}:</b> ` : ''}${esc(g.texto)}${g.valor && g.forma !== 'avista' ? `. <b>Total de ${brl(g.valor)}.</b>` : ''}</p>`)] : []),
      ...((p.prazo || '').trim() ? [tit('Prazo de entrega'), ...linhas(p.prazo)] : []),
      ...(nn(o.validade) ? [tit('Validade da proposta'), `<p class="pp-p">${o.validade} dias a partir de ${esc(Sis.util.dataBR(o.data))}.</p>`] : []),
      ...(fs.length ? [`<div class="pp-fotos n${Math.min(fs.length, 4)}">${fs.slice(0, 4).map((f) => `<img src="${esc(f)}" alt="">`).join('')}</div>`] : [])]);
    return out.filter((x) => x.pagina || x.length);
  }
  function fim(o, e) {
    const c = config(), qr = o.proposta.certidoes && c.certidoes ? `<div class="pp-qr"><div data-qr="${esc(c.certidoes)}"></div><p><b>Certidões da empresa</b>Aponte a câmera para abrir as certidões da Souza Engenharia.</p></div>` : '';
    return `<section class="pp-pag pp-fim">${fachada('pp-fundo pp-claro')}<div class="pp-topo">${logo()}</div>
      <div class="pp-obr">Muito<b>Obrigado</b></div>${c.fecho ? `<p class="pp-p">${esc(c.fecho)}</p>` : ''}
      <div class="pp-cont"><b>Para contato</b>${[['WhatsApp', e.telefone], ['E-mail', e.email], ['Site', e.site], ['Instagram', c.instagram]].filter((x) => x[1]).map(([k, v]) => `<span>${k}: ${esc(v)}</span>`).join('')}</div>${qr}</section>`;
  }
  /** Monta as páginas dentro de `raiz`, que precisa estar visível para medir. */
  function montar(raiz, o, empresa) {
    const cli = Sis.clientes.nome(o.clienteId);
    raiz.innerHTML = capa(o, cli);
    const abrir = () => { raiz.insertAdjacentHTML('beforeend', `<section class="pp-pag">${fachada('pp-fundo pp-claro')}<div class="pp-topo">${logo()}</div><div class="pp-c"></div></section>`); return raiz.lastElementChild.querySelector('.pp-c'); };
    const cheio = (c) => c.scrollHeight > c.clientHeight + 1;
    partes(o).forEach((ps) => {
      let c = abrir();
      if (ps.pagina) { // página de desenho fixo: a letra diminui se o texto for longo
        c.innerHTML = ps.pagina;
        const t = $('[data-ajusta]', c); for (let z = 15; t && z > 10 && (t.scrollHeight > t.parentElement.clientHeight + 1); z -= 0.5) t.style.fontSize = `${z}px`;
        return;
      }
      const correr = (apertado) => {
        const feitas = [c]; if (apertado) c.classList.add('pp-ap');
        ps.forEach((h) => {
          c.insertAdjacentHTML('beforeend', h);
          if (!cheio(c) || c.children.length === 1) return;
          // o pedaço vai para a página seguinte e leva o título que ficaria sozinho no fim desta
          const leva = [c.lastElementChild];
          while (leva[0].previousElementSibling && /^H[2-5]$/.test(leva[0].previousElementSibling.tagName)) leva.unshift(leva[0].previousElementSibling);
          if (leva[0] === c.firstElementChild) return;
          const n = abrir(); if (apertado) n.classList.add('pp-ap');
          leva.forEach((x) => n.appendChild(x)); c = n; feitas.push(n);
        });
        return feitas;
      };
      const f = correr(false);
      if (f.length > 1 && f[f.length - 1].children.length <= 5) { // sobrou pouco para uma página: aperta o espaçamento e tenta de novo
        f.slice(1).forEach((x) => x.closest('.pp-pag').remove());
        c = f[0]; c.innerHTML = ''; correr(true);
      }
    });
    raiz.insertAdjacentHTML('beforeend', fim(o, empresa));
    const pags = $$('.pp-pag', raiz);
    pags.forEach((s, i) => { if (i && i < pags.length - 1) s.insertAdjacentHTML('beforeend', `<span class="pp-pe">${esc(o.codigo || '')}${o.codigo ? ' · ' : ''}${i + 1}/${pags.length}</span>`); });
    $$('[data-qr]', raiz).forEach((d) => { if (!window.qrcode) return; const q = window.qrcode(0, 'M'); q.addData(d.dataset.qr); q.make(); d.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); });
    return pags.length;
  }

  /** Tipo de proposta que combina com o nome do serviço. Vazio: é obra, vai para a planilha. */
  function tipoDe(nome) {
    const t = Sis.util.norm(nome || '');
    if (/fiscaliz/.test(t)) return 'fis';
    if (/\b(obra|reforma|execucao|revitalizacao|recuperacao)\b/.test(t) && !/laudo|inspe|consult|projeto|parecer/.test(t)) return '';
    const regras = [[/drone/, 'drone'], [/cautelar|vizinhanca/, 'caut'], [/constatac/, 'vt'], [/(laudo|inspe|vistoria|pericia).*estrut/, 'ie'], [/(laudo|inspe|vistoria|avaliac|pericia).*impermeab/, 'imp'], [/consult.*(estrut|avaliac)|parecer/, 'cest'], [/consult/, 'con'], [/fachada/, 'if'], [/predial/, 'ip'], [/spda|para-?raio/, 'spda'], [/eletric/, 'eletrica'], [/avcb|incendio/, 'avcb'], [/projeto/, 'prj'], [/laudo|vistoria|pericia|inspe|auditoria/, 'lt']];
    return (regras.find(([r]) => r.test(t)) || [0, ''])[1];
  }

  /* =========================================================
     Tela de preenchimento, com a proposta pronta ao lado
     ========================================================= */
  const { ui, icone } = Sis, A = Sis.acoes;
  let P = null; // ponte com o orçamento aberto: { orc, salvar, topo, empresa, lerNumero, cru, calculado, status }
  let raiz = null, tempo = null, verCel = false;
  const pr = () => P.orc().proposta;
  const opc = (l, v) => l.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const tipos = () => Object.keys(TIPOS).map((k) => [k, TIPOS[k].nome]);
  const card = (t, sub, corpo, dir = '') => `<section class="card"><div class="hd"><div><h3>${t}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${dir}</div><div class="bd">${corpo}</div></section>`;
  const bt = (a, id, ic, rot, extra = '') => `<button type="button" class="btn icon sm" data-a="${a}" data-id="${esc(id)}" ${extra} aria-label="${rot}" title="${rot}">${icone(ic)}</button>`;
  const din = (lista, x, k, ph, rot) => `<input class="inp money n" data-pl="${lista}" data-id="${esc(x.id)}" data-pk="${k}" inputmode="decimal" value="${esc(P.cru(x[k]))}" placeholder="${ph}" aria-label="${rot}">`;

  const htmlBlocos = (p) => p.blocos.map((b, i) => `<div class="pr-bl"><div class="pr-bl-t"><input class="inp" data-pl="blocos" data-id="${esc(b.id)}" data-pk="titulo" value="${esc(b.titulo)}" placeholder="Título" aria-label="Título do trecho">
      <label class="chk pr-q" title="Começa em página nova"><input type="checkbox" data-pq="${esc(b.id)}" ${b.quebra ? 'checked' : ''} ${i ? '' : 'disabled'}> <span>Página nova</span></label>
      ${bt('pr-sobe', b.id, 'cima', 'Subir', i ? '' : 'disabled')}${bt('pr-desce', b.id, 'baixo', 'Descer', i < p.blocos.length - 1 ? '' : 'disabled')}${bt('pr-tira', b.id, 'fechar', 'Tirar o trecho', 'data-l="blocos"')}</div>
      <textarea class="inp" data-pl="blocos" data-id="${esc(b.id)}" data-pk="texto" rows="${Math.min(16, Math.max(4, String(b.texto).split('\n').length + 2))}" aria-label="Texto">${esc(b.texto)}</textarea></div>`).join('')
    + `<div class="actions"><button type="button" class="btn sm" data-a="pr-mais" data-l="blocos">${icone('mais')}Trecho</button></div>`;
  const htmlItens = (p) => p.itens.map((x) => `<div class="pr-it"><input class="inp pr-d" data-pl="itens" data-id="${esc(x.id)}" data-pk="desc" value="${esc(x.desc)}" placeholder="${p.itens.length > 1 ? 'Descrição' : 'Descrição (opcional)'}" aria-label="Descrição">
      ${din('itens', x, 'valor', 'Valor', 'Valor')}${din('itens', x, 'de', 'De (riscado)', 'Preço anterior, riscado')}
      <select class="inp" data-pl="itens" data-id="${esc(x.id)}" data-pk="forma" aria-label="Como cobra">${opc([['unico', 'Valor fechado'], ['mensal', 'Por mês'], ['opcional', 'Opcional']], x.forma)}</select>${bt('pr-tira', x.id, 'fechar', 'Tirar o item', `data-l="itens" ${p.itens.length > 1 ? '' : 'disabled'}`)}</div>`).join('')
    + `<div class="pr-tot" id="pr-tot"></div><div class="actions"><button type="button" class="btn sm" data-a="pr-mais" data-l="itens">${icone('mais')}Item</button><button type="button" class="btn sm ghost" data-a="pr-usar" id="pr-usar" hidden></button></div>`;
  const htmlPags = (p) => p.pagamentos.map((g, i) => `<div class="pr-pg"><div class="pr-pg-l"><select class="inp" data-pl="pagamentos" data-id="${esc(g.id)}" data-pk="forma" aria-label="Forma">${opc([['entrada', 'Entrada e saldo'], ['parcelado', 'Parcelado'], ['avista', 'À vista'], ['livre', 'Texto livre']], g.forma)}</select>
      ${g.forma === 'entrada' ? `<label class="pr-un">${din('pagamentos', g, 'pct', '50', 'Entrada em %')}<span>% de entrada</span></label>` : g.forma === 'parcelado' ? `<label class="pr-un">${din('pagamentos', g, 'n', '4', 'Número de parcelas')}<span>parcelas</span></label>` : g.forma === 'avista' ? `<label class="pr-un">${din('pagamentos', g, 'desc', '0', 'Desconto em %')}<span>% de desconto</span></label>` : ''}
      ${g.forma === 'avista' ? '' : `<label class="pr-un">${din('pagamentos', g, 'valor', 'Mesmo total', 'Total desta opção, se for diferente')}<span>total</span></label>`}${bt('pr-tira', g.id, 'fechar', 'Tirar a opção', `data-l="pagamentos" ${p.pagamentos.length > 1 ? '' : 'disabled'}`)}</div>
      ${g.forma === 'livre' ? `<input class="inp" data-pl="pagamentos" data-id="${esc(g.id)}" data-pk="texto" value="${esc(g.texto)}" placeholder="Ex.: mensalidade com vencimento no dia 10" aria-label="Texto da forma de pagamento">` : `<p class="small muted" data-pgt="${esc(g.id)}"></p>`}</div>`).join('')
    + `<div class="actions"><button type="button" class="btn sm" data-a="pr-mais" data-l="pagamentos">${icone('mais')}Outra opção de pagamento</button></div>`;
  function htmlPaginas(p) {
    const c = config(), chk = (l, id, n, on, dis) => `<label class="chk"><input type="checkbox" data-pc="${l}" value="${esc(id)}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}> <span>${esc(n)}${dis ? ' <small class="muted">(vazio)</small>' : ''}</span></label>`;
    const mini = (id, l) => { const f = foto(id); return f ? `<span class="pr-foto"><img src="${esc(f)}" alt="">${bt('pr-foto-x', id, 'fechar', 'Tirar a foto', `data-l="${l}"`)}</span>` : ''; };
    return `<div class="pr-chks"><div><b>Profissionais</b>${c.profissionais.length ? c.profissionais.map((x) => chk('profissionais', x.id, x.nome, p.profissionais.includes(x.id))).join('') : '<p class="small muted">Nenhum cadastrado ainda.</p>'}</div>
        <div><b>Referências</b>${GRUPOS.map(([k, n]) => chk('refs', k, n, p.refs.includes(k), !(c.referencias[k] || '').trim())).join('')}${chk('logos', '1', 'Página de logos', p.logos, !c.logos.length)}</div>
        <div><b>Certidões</b>${chk('certidoes', '1', 'QR code das certidões', p.certidoes, !c.certidoes)}</div></div>
      <div class="actions"><button type="button" class="btn sm" data-a="pr-config">Editar apresentação e referências</button></div>
      <div class="pr-fotos"><div><b>Foto da capa</b><p class="small muted">Sem foto, a capa usa ${foto(c.capaFoto) ? 'a foto padrão' : 'o desenho de fachada'}.</p>${mini(p.capaFoto, 'capa')}<label class="btn sm">${icone('mais')}Escolher<input type="file" accept="image/*" data-pf="capa" hidden></label></div>
        <div><b>Fotos junto do preço</b><p class="small muted">Até quatro.</p>${p.fotos.map((f) => mini(f, 'fotos')).join('')}${p.fotos.length < 4 ? `<label class="btn sm">${icone('mais')}Adicionar<input type="file" accept="image/*" multiple data-pf="fotos" hidden></label>` : ''}</div></div>`;
  }
  /** Desenha a tela dentro de `el`. */
  function editor(el, ponte) {
    P = ponte; raiz = el;
    const o = P.orc(), p = o.proposta;
    if (!p) {
      el.innerHTML = `<div class="card"><div class="empty"><b>Este orçamento ainda não tem proposta</b>Escolha o tipo e a proposta já vem com os textos padrão.
        <div class="actions pr-criar"><select class="inp" id="pr-tipo0" aria-label="Tipo de serviço">${opc(tipos(), o.servico.modelo === 'fachada' ? 'if' : tipoDe(o.titulo) || 'livre')}</select><button class="btn primary" data-a="pr-criar">Montar proposta</button></div></div></div>`;
      return;
    }
    el.innerHTML = `<div class="seg pr-seg"><button type="button" data-a="pr-ver" data-v="" class="${verCel ? '' : 'on'}">Preencher</button><button type="button" data-a="pr-ver" data-v="1" class="${verCel ? 'on' : ''}">Ver a proposta</button></div>
      <div class="pr-grade ${verCel ? 'ver' : ''}"><div class="pr-form">
        <div class="pr-falta" id="pr-falta" hidden></div>
        ${card('Dados', '', `<div class="grid2">
          <label class="f"><span>Tipo de serviço</span><select class="inp" data-a2="tipo">${opc(tipos(), p.tipo)}</select></label>
          <label class="f req"><span>Número</span><input class="inp" data-sf="codigo" value="${esc(o.codigo || '')}" autocapitalize="characters" spellcheck="false"></label>
          <div class="span2" id="sv-cli"></div>
          <label class="f req span2"><span>Serviço, como sai na capa</span><input class="inp" data-pp="servico" value="${esc(p.servico)}"></label>
          <label class="f req span2"><span>Nome do orçamento (só no sistema)</span><input class="inp" data-sf="titulo" value="${esc(o.titulo || '')}"></label>
          <label class="f"><span>Data</span><input class="inp" type="date" data-sf="data" value="${esc(o.data || '')}"></label>
          <label class="f"><span>Validade (dias)</span><input class="inp n" data-pv inputmode="numeric" value="${esc(o.validade ?? '')}" placeholder="Sem validade"></label></div><div class="pr-mudou" data-mudou="dados" hidden><span></span><button type="button" class="btn sm" data-a="pr-padrao" data-o="dados">Manter para os próximos</button></div>`)}
        ${card('Investimento', 'O valor fechado vai para Clientes. Mensalidade e opcional aparecem à parte.', `<div id="pr-itens">${htmlItens(p)}</div>`)}
        ${card('Pagamento e prazo', 'Coloque quantas opções quiser. As parcelas e o desconto à vista são calculados pelo valor.', `<div id="pr-pags">${htmlPags(p)}</div><div class="grid2 pr-prazo">
          <label class="f"><span>O saldo é pago</span><input class="inp" data-pp="marco" value="${esc(p.marco)}"></label><label class="f"><span>Prazo de entrega</span><input class="inp" data-pp="prazo" value="${esc(p.prazo)}"></label></div><div class="pr-mudou" data-mudou="pag" hidden><span></span><button type="button" class="btn sm" data-a="pr-padrao" data-o="pag">Manter para os próximos</button></div>`)}
        ${card('Textos do serviço', 'Comece a linha com "-" para fazer um item e com "#" para um subtítulo. Linha que termina com um link vira QR code.', `<div id="pr-blocos">${htmlBlocos(p)}</div><div class="pr-mudou" data-mudou="txt" hidden><span></span><button type="button" class="btn sm" data-a="pr-padrao" data-o="txt">Manter para os próximos</button></div>`)}
        ${card('Páginas e fotos', '', `<div id="pr-paginas">${htmlPaginas(p)}</div>`)}
      </div><div class="pr-ver"><div class="pr-folhas" id="pr-folhas"><div class="pp-doc"></div></div></div></div>`;
    ligar(el);
    contas();
    previa();
  }
  /** Textos que dependem dos valores, sem redesenhar os campos. */
  function contas() {
    if (!raiz || !P.orc() || !pr()) return;
    const o = P.orc(), p = pr(), tot = $('#pr-tot', raiz); if (!tot) return;
    const m = mensal(p), op = soma(p, 'opcional');
    tot.innerHTML = `<span>Valor da proposta</span><b class="n">${brl(total(p))}${m ? ` + ${brl(m)} por mês` : ''}</b>${op ? `<small class="muted">${brl(op)} em opcionais, fora do valor</small>` : ''}`;
    p.pagamentos.forEach((g) => { const x = $(`[data-pgt="${g.id}"]`, raiz); if (x) x.textContent = textoPag(g, p); });
    const calc = P.calculado(), us = $('#pr-usar', raiz);
    us.hidden = !(calc > 0) || p.itens.filter((i) => i.forma === 'unico').length !== 1 || Math.abs(total(p) - calc) < 0.005;
    us.textContent = `Usar o preço dos custos (${brl(calc)})`;
    const mud = mudancas(p).l;
    $$('[data-mudou]', raiz).forEach((d) => { const m = mud.filter((x) => x.onde === d.dataset.mudou); d.hidden = !m.length; if (m.length) d.firstElementChild.textContent = `Diferente do seu padrão: ${m.map((x) => x.rot).join('; ')}.`; });
    const f = faltas(o), av = $('#pr-falta', raiz);
    av.hidden = !f.length; av.innerHTML = f.length ? `<b>Antes de enviar, falta:</b> ${esc(f.join('; '))}.` : '';
  }
  const fontes = () => Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 20px Barlow`).catch(() => {})));
  let _qr = null;
  const qrLib = () => (window.qrcode ? Promise.resolve() : _qr || (_qr = new Promise((ok) => { const s = document.createElement('script'); s.src = 'js/lib/qrcode-1.4.4.js'; s.onload = ok; s.onerror = () => { _qr = null; ok(); }; document.head.appendChild(s); })));
  const preparar = (p) => Promise.all([fontes(), (p.certidoes && config().certidoes) || p.blocos.some((b) => /https:\/\//.test(b.texto || '')) ? qrLib() : null]);
  async function previa() {
    clearTimeout(tempo);
    const cx = raiz && $('#pr-folhas', raiz); if (!cx || !cx.clientWidth) return;
    await preparar(pr());
    if (!cx.isConnected || !P.orc() || !pr()) return;
    const doc = cx.firstElementChild, y = cx.scrollTop;
    doc.style.zoom = ''; montar(doc, P.orc(), P.empresa());
    doc.style.zoom = String(Math.min(1, cx.clientWidth / 794)); cx.scrollTop = y;
  }
  const depois = () => { P.salvar(); contas(); clearTimeout(tempo); tempo = setTimeout(previa, 500); };
  window.addEventListener('resize', () => { if (raiz && raiz.isConnected && P && P.orc() && pr()) { clearTimeout(tempo); tempo = setTimeout(previa, 250); } });
  const LISTAS = { blocos: ['#pr-blocos', htmlBlocos], itens: ['#pr-itens', htmlItens], pagamentos: ['#pr-pags', htmlPags] };
  const repintar = (l) => { $(LISTAS[l][0], raiz).innerHTML = LISTAS[l][1](pr()); };
  const paginas = () => { $('#pr-paginas', raiz).innerHTML = htmlPaginas(pr()); };
  const NUM = new Set(['valor', 'de', 'pct', 'n', 'desc']);

  function ligar(el) {
    if (el.dataset.pr) return; el.dataset.pr = '1'; // os ouvintes ficam no elemento, que é refeito a cada abertura
    el.addEventListener('input', (ev) => {
      const t = ev.target, d = t.dataset; if (!P.orc() || !pr() || t.tagName === 'SELECT') return;
      if (d.pp) pr()[d.pp] = t.value;
      else if (d.pl) {
        const x = pr()[d.pl].find((i) => i.id === d.id); if (!x) return;
        if (NUM.has(d.pk)) { const r = P.lerNumero(t.value), ruim = !r || (r.v !== null && (r.v < 0 || (d.pk === 'pct' && r.v > 100) || (d.pk === 'desc' && r.v >= 100) || (d.pk === 'n' && (r.v < 1 || r.v > 60)))); t.classList.toggle('erro', ruim); if (ruim) return; x[d.pk] = r.v; } else x[d.pk] = t.value;
      } else if ('pv' in d) { const v = t.value.trim(), n = v === '' ? null : Number(v), ruim = n !== null && !(Number.isInteger(n) && n >= 0); t.classList.toggle('erro', ruim); if (ruim) return; P.orc().validade = n; } else return;
      depois();
    });
    el.addEventListener('change', async (ev) => {
      const t = ev.target, d = t.dataset; if (!P.orc() || !pr()) return;
      if (d.a2 === 'tipo') return trocarTipo(t);
      if (d.pf) return porFotos(t);
      if (d.pq) { const b = pr().blocos.find((x) => x.id === d.pq); if (b) { b.quebra = t.checked; depois(); } return; }
      if (d.pc) {
        const p = pr();
        if (d.pc === 'certidoes' || d.pc === 'logos') p[d.pc] = t.checked;
        else { const ordem = (d.pc === 'refs' ? GRUPOS.map((g) => g[0]) : config().profissionais.map((x) => x.id)); const s = new Set(p[d.pc]); if (t.checked) s.add(t.value); else s.delete(t.value); p[d.pc] = d.pc === 'refs' ? [...s] : ordem.filter((k) => s.has(k)); }
        depois();
      } else if (d.pl && t.tagName === 'SELECT') { const x = pr()[d.pl].find((i) => i.id === d.id); if (!x) return; x[d.pk] = t.value; if (d.pl === 'pagamentos') repintar('pagamentos'); depois(); }
      else if (d.sf || 'pv' in d) depois();
    });
  }
  async function trocarTipo(sel) {
    const p = pr(), k = sel.value;
    if (!(await ui.confirmar({ titulo: `Trocar para "${TIPOS[k].nome}"?`, msg: 'Os textos, o nome do serviço e o prazo passam a ser os do novo tipo. Os valores e as fotos continuam.', ok: 'Trocar' }))) { sel.value = p.tipo; return; }
    const n = nova(k), temValor = p.itens.some((i) => nn(i.valor)), pagPadrao = !mudancas(p).l.some((x) => x.k === 'pags') && !p.pagamentos.some((g) => nn(g.valor));
    Object.assign(p, { tipo: n.tipo, servico: n.servico, prazo: n.prazo, marco: n.marco, blocos: n.blocos, refs: n.refs }, temValor ? {} : { itens: n.itens }, pagPadrao ? { pagamentos: n.pagamentos } : {});
    P.salvar(); editor(raiz, P); P.cliente();
  }
  /** Reduz a foto antes de guardar: 1200 px bastam para a folha A4. */
  function reduzir(f, max = 1200, transparente = false) {
    return new Promise((ok, erro) => {
      const u = URL.createObjectURL(f), i = new Image();
      i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); const g = c.getContext('2d'); if (!transparente) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(transparente ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.8)); };
      i.onerror = () => { URL.revokeObjectURL(u); erro(new Error('Não consegui abrir esta foto. Use JPG ou PNG.')); };
      i.src = u;
    });
  }
  async function guardarFoto(f, max, transparente) { const img = await reduzir(f, max, transparente), id = Sis.util.uid(); store.salvar(T, id, 'proposta-foto', { img, criadoEm: new Date().toISOString() }); return id; }
  async function porFotos(t) {
    const oid = P.orc().id, fs = [...t.files], capa1 = t.dataset.pf === 'capa'; t.value = '';
    try {
      for (const f of fs.slice(0, capa1 ? 1 : 4 - pr().fotos.length)) {
        const id = await guardarFoto(f);
        if (!P.orc() || P.orc().id !== oid) return;
        if (capa1) pr().capaFoto = id; else pr().fotos.push(id);
      }
    } catch (e) { ui.toast(e.message, 'erro'); }
    if (raiz.isConnected) { paginas(); depois(); }
  }

  /** Proposta criada antes de haver apresentação: marca o que o tipo traz por padrão. */
  function completar(p) { if (p.profissionais.length) return; const n = nova(p.tipo); p.profissionais = n.profissionais; p.certidoes = n.certidoes; if (!p.refs.length) p.refs = n.refs; }
  A['pr-criar'] = () => { P.orc().proposta = nova($('#pr-tipo0', raiz).value); P.salvar(); Sis.desenhar(true); };
  A['pr-ver'] = (b) => { verCel = !!b.dataset.v; $('.pr-grade', raiz).classList.toggle('ver', verCel); $$('.pr-seg button', raiz).forEach((x) => x.classList.toggle('on', x === b)); previa(); };
  A['pr-mais'] = (b) => { const l = b.dataset.l; pr()[l].push(l === 'blocos' ? { id: rid(), titulo: '', texto: '' } : l === 'itens' ? { id: rid(), desc: '', forma: 'unico', valor: null, de: null } : { id: rid(), forma: pr().pagamentos.some((g) => g.forma === 'avista') ? 'parcelado' : 'avista', pct: 50, n: 4, desc: null, valor: null, texto: '' }); repintar(l); depois(); };
  A['pr-tira'] = (b) => {
    const l = b.dataset.l, ls = pr()[l], i = ls.findIndex((x) => x.id === b.dataset.id); if (i < 0) return;
    const [x] = ls.splice(i, 1), oid = P.orc().id; repintar(l); depois();
    if (x.texto || x.desc || x.valor) ui.toast('Tirado da proposta.', '', { rot: 'Desfazer', fn: () => { if (!P.orc() || P.orc().id !== oid) return; pr()[l].splice(i, 0, x); if (raiz.isConnected) repintar(l); depois(); } });
  };
  const mover = (d) => (b) => { const ls = pr().blocos, i = ls.findIndex((x) => x.id === b.dataset.id), j = i + d; if (i < 0 || j < 0 || j >= ls.length) return; [ls[i], ls[j]] = [ls[j], ls[i]]; repintar('blocos'); depois(); };
  A['pr-sobe'] = mover(-1); A['pr-desce'] = mover(1);
  A['pr-usar'] = () => { const x = pr().itens.find((i) => i.forma === 'unico'); if (!x) return; x.valor = r2(P.calculado()); repintar('itens'); depois(); };
  A['pr-foto-x'] = (b) => { const p = pr(); if (b.dataset.l === 'capa') p.capaFoto = ''; else p.fotos = p.fotos.filter((f) => f !== b.dataset.id); paginas(); depois(); };
  /** O Breno escolhe, item por item, o que muda no padrão das próximas propostas. */
  A['pr-padrao'] = (b) => {
    const p = pr(), { l } = mudancas(p); if (!l.length) return;
    const juntos = l.filter((x) => x.onde === b.dataset.o);
    ui.abrirModal({
      titulo: 'Manter para os próximos', sub: `Vale para as novas propostas de "${TIPOS[p.tipo].nome}". As já feitas não mudam.`,
      corpo: `<div class="pr-manter">${l.map((x) => `<label class="chk"><input type="checkbox" value="${esc(x.k)}" ${juntos.includes(x) ? 'checked' : ''}> <span>${esc(x.rot)}${x.det ? `<small class="muted">${esc(x.det)}</small>` : ''}</span></label>`).join('')}</div><p class="small muted">O que ficar desmarcado vale só para esta proposta. Para voltar ao texto original, use "Editar apresentação e referências".</p>`,
      botoes: [{ rot: 'Só nesta' }, { rot: 'Manter', classe: 'primary', acao: (m) => {
        const q = $$('.pr-manter input:checked', m.el).map((x) => x.value); if (!q.length) { ui.toast('Marque o que quer manter.'); return; }
        manter(p, q); m.fechar(); contas(); ui.toast('Mantido para os próximos.');
      } }],
    });
  };
  /** Carrega um arquivo pronto com apresentação, foto, logos e referências. Devolve quantas imagens entraram. */
  async function importar(f) {
    let j = null; try { j = JSON.parse(await f.text()); } catch (e) { /* avisado abaixo */ }
    const l = j && j.arquivo === 'souza-propostas' && Array.isArray(j.registros) ? j.registros : [];
    const cfg = l.find((r) => r.id === ID_CFG && r.tipo === 'config-proposta' && r.dados && Array.isArray(r.dados.profissionais));
    const fs = l.filter((r) => r.tipo === 'proposta-foto' && /^[\w-]{1,60}$/.test(r.id) && r.dados && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(r.dados.img));
    if (!cfg || fs.length + 1 !== l.length) throw new Error('Este arquivo não é o de apresentação das propostas.');
    fs.forEach((r) => store.salvar(T, r.id, 'proposta-foto', { img: r.dados.img, criadoEm: new Date().toISOString() }));
    salvarConfig(Object.assign(copia(CFG), cfg.dados)); return fs.length;
  }
  /** Apresentação, certidões e referências: valem para todas as propostas. */
  A['pr-config'] = () => {
    const c = config(); while (c.profissionais.length < 2) c.profissionais.push({ id: rid(), nome: '', texto: '' });
    let capaFoto = c.capaFoto;
    c.profissionais.forEach((x) => { x.logos = x.logos || []; });
    const sel = (q, rot, multi) => `<label class="btn sm">${icone('mais')}${rot}<input type="file" accept="image/*" ${multi ? 'multiple' : ''} data-up="${q}" hidden></label>`;
    const mini = (id, a, i) => `<span class="pr-foto"><img src="${esc(foto(id))}" alt=""><button type="button" class="btn icon sm" data-tira="${a}" data-i="${i}" aria-label="Tirar">${icone('fechar')}</button></span>`;
    const imgsPro = (i) => { const x = c.profissionais[i]; return `<div class="pr-fotos"><div><b>Foto</b><div>${foto(x.foto) ? mini(x.foto, `foto${i}`, 0) : ''}</div>${sel(`foto${i}`, foto(x.foto) ? 'Trocar foto' : 'Escolher foto')}</div><div><b>Logos das entidades</b><div>${x.logos.map((l, j) => (foto(l) ? mini(l, `ent${i}`, j) : '')).join('')}</div>${sel(`ent${i}`, 'Adicionar', true)}</div></div>`; };
    const htmlLogos = () => `${c.logos.map((l, i) => `<div class="pr-lg"><img src="${esc(foto(l.foto))}" alt=""><input class="inp" data-lg="${i}" value="${esc(l.nome || '')}" placeholder="Nome do cliente" aria-label="Nome do cliente">
        <button type="button" class="btn icon sm" data-mv="-1" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Subir">${icone('cima')}</button><button type="button" class="btn icon sm" data-mv="1" data-i="${i}" ${i < c.logos.length - 1 ? '' : 'disabled'} aria-label="Descer">${icone('baixo')}</button><button type="button" class="btn icon sm" data-tira="logos" data-i="${i}" aria-label="Tirar o logo">${icone('fechar')}</button></div>`).join('') || '<p class="small muted">Nenhum logo ainda.</p>'}${sel('logos', 'Adicionar logos', true)}`;
    const mudados = Object.keys(c.tipos).filter((k) => TIPOS[k]);
    ui.abrirModal({
      titulo: 'Apresentação e referências', sub: 'Valem para todas as propostas, inclusive as já feitas.', largo: true,
      corpo: `${c.profissionais.some((x) => x.nome) ? '' : `<div class="pr-cf"><span class="secao-form">Começar com tudo pronto</span><p class="small muted">Escolha o arquivo de apresentação que você recebeu. Foto, textos, logos e referências entram de uma vez.</p><div class="actions"><label class="btn sm primary">Carregar arquivo<input type="file" accept=".json,application/json" data-q="arq" hidden></label></div></div>`}${c.profissionais.map((x, i) => `<div class="pr-cf"><span class="secao-form">Profissional ${i + 1}</span><label class="f"><span>Nome</span><input class="inp" data-cp="${i}" data-k="nome" value="${esc(x.nome)}"></label><label class="f"><span>Apresentação</span><textarea class="inp" rows="5" data-cp="${i}" data-k="texto">${esc(x.texto)}</textarea></label><div data-ip="${i}">${imgsPro(i)}</div></div>`).join('')}
        <div class="pr-cf"><span class="secao-form">Logos dos principais clientes</span><p class="small muted">Saem numa página própria, 15 por página, nesta ordem.</p><div data-q="logos">${htmlLogos()}</div></div>
        <div class="pr-cf"><span class="secao-form">Serviços já executados, um por linha</span>${GRUPOS.map(([k, n]) => `<label class="f"><span>${n}</span><textarea class="inp" rows="4" data-cr="${k}">${esc(c.referencias[k] || '')}</textarea></label>`).join('')}<p class="small muted">Comece a linha com "#" para separar por bairro.</p></div>
        <div class="pr-cf"><span class="secao-form">Página final e capa</span><div class="grid2"><label class="f"><span>Link das certidões (vira QR code)</span><input class="inp" type="url" data-cc="certidoes" value="${esc(c.certidoes)}" placeholder="https://"></label><label class="f"><span>Instagram</span><input class="inp" data-cc="instagram" value="${esc(c.instagram)}" placeholder="@"></label></div>
        <label class="f"><span>Mensagem final</span><textarea class="inp" rows="3" data-cc="fecho">${esc(c.fecho)}</textarea></label>
        <div class="actions"><label class="btn sm">Foto padrão da capa<input type="file" accept="image/*" data-q="capa" hidden></label><span class="small muted" data-q="capa-st">${foto(capaFoto) ? 'Há uma foto padrão.' : 'Usa o desenho de fachada.'}</span><button type="button" class="btn sm ghost" data-q="capa-x">Usar o desenho</button></div></div>
        ${mudados.length ? `<div class="pr-cf"><span class="secao-form">Textos padrão que você alterou</span>${mudados.map((k) => `<label class="chk"><input type="checkbox" data-ct="${k}" checked> <span>${esc(TIPOS[k].nome)}</span></label>`).join('')}<p class="small muted">Desmarque para voltar ao texto original.</p></div>` : ''}`,
      aoAbrir: (m, jan) => {
        const st = $('[data-q=capa-st]', m), arq = $('[data-q=arq]', m);
        if (arq) arq.addEventListener('change', async () => {
          const f = arq.files[0]; if (!f) return;
          try { const n = await importar(f); jan.fechar(); ui.toast(`Apresentação carregada, com ${n} imagens.`); if (raiz && raiz.isConnected && P && P.orc() && pr()) { completar(pr()); P.salvar(); editor(raiz, P); P.cliente(); } } catch (e) { ui.toast(e.message, 'erro'); }
          arq.value = '';
        });
        const pinta = (a) => { if (a === 'logos') $('[data-q=logos]', m).innerHTML = htmlLogos(); else { const i = +a.slice(-1); $(`[data-ip="${i}"]`, m).innerHTML = imgsPro(i); } };
        m.addEventListener('input', (ev) => { const i = ev.target.dataset.lg; if (i !== undefined) c.logos[+i].nome = ev.target.value; });
        m.addEventListener('change', async (ev) => {
          const a = ev.target.dataset.up; if (!a) return;
          const fs = [...ev.target.files], i = +a.slice(-1);
          try {
            for (const f of fs) {
              const id = await guardarFoto(f, a.startsWith('foto') ? 1000 : 480, !a.startsWith('foto'));
              if (a === 'logos') c.logos.push({ id: rid(), foto: id, nome: f.name.replace(/\.[^.]+$/, '') }); else if (a.startsWith('foto')) c.profissionais[i].foto = id; else c.profissionais[i].logos.push(id);
            }
          } catch (e) { ui.toast(e.message, 'erro'); }
          pinta(a);
        });
        m.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-tira],[data-mv]'); if (!b) return;
          const i = +b.dataset.i;
          if (b.dataset.mv) { const j = i + +b.dataset.mv; [c.logos[i], c.logos[j]] = [c.logos[j], c.logos[i]]; pinta('logos'); return; }
          const a = b.dataset.tira, k = +a.slice(-1);
          if (a === 'logos') c.logos.splice(i, 1); else if (a.startsWith('foto')) c.profissionais[k].foto = ''; else c.profissionais[k].logos.splice(i, 1);
          pinta(a);
        });
        $('[data-q=capa]', m).addEventListener('change', async (ev) => { const f = ev.target.files[0]; if (!f) return; try { capaFoto = await guardarFoto(f); st.textContent = 'Foto nova escolhida.'; } catch (e) { ui.toast(e.message, 'erro'); } });
        $('[data-q=capa-x]', m).addEventListener('click', () => { capaFoto = ''; st.textContent = 'Usa o desenho de fachada.'; });
      },
      botoes: [{ rot: 'Cancelar' }, { rot: 'Salvar', classe: 'primary', acao: (m) => {
        const url = $('[data-cc=certidoes]', m.el);
        if (url.value.trim() && !/^https:\/\/\S+$/.test(url.value.trim())) { url.classList.add('erro'); url.focus(); ui.toast('O link das certidões precisa começar com https://'); return; }
        const n = config();
        $$('[data-cp]', m.el).forEach((x) => { c.profissionais[+x.dataset.cp][x.dataset.k] = x.value.trim(); });
        n.profissionais = c.profissionais.filter((x) => x.nome); n.logos = c.logos;
        $$('[data-cr]', m.el).forEach((x) => { n.referencias[x.dataset.cr] = x.value.trim(); });
        $$('[data-cc]', m.el).forEach((x) => { n[x.dataset.cc] = x.value.trim(); });
        $$('[data-ct]', m.el).forEach((x) => { if (!x.checked) delete n.tipos[x.dataset.ct]; });
        n.capaFoto = capaFoto; salvarConfig(n); m.fechar(); ui.toast('Apresentação e referências salvas.');
        if (raiz && raiz.isConnected && P && P.orc() && pr()) { paginas(); previa(); }
      } }],
    });
  };

  /** PDF pela janela de impressão, como nos outros documentos do sistema. */
  async function imprimir() {
    const o = P && P.orc(); if (!o || !o.proposta) { ui.toast('Monte a proposta antes.'); return; }
    const f = faltas(o);
    if (f.length && !(await ui.confirmar({ titulo: 'A proposta está incompleta', msg: `Falta ${f.join('; ')}.`, ok: 'Gerar mesmo assim' }))) return;
    await preparar(o.proposta);
    const d = document.createElement('div'); d.className = 'pp-doc'; d.style.cssText = 'position:absolute;left:-9999px;top:0;width:794px';
    document.body.appendChild(d); montar(d, o, P.empresa()); d.remove(); d.removeAttribute('style');
    const pr0 = $('#print-root'); pr0.innerHTML = ''; pr0.appendChild(d);
    let st = $('#estilo-pagina'); if (!st) { st = document.createElement('style'); st.id = 'estilo-pagina'; document.head.appendChild(st); }
    st.textContent = '@page{size:A4 portrait;margin:0}';
    const ant = document.title; document.title = P.arquivo();
    document.body.classList.add('imprimindo');
    const fimImp = () => {
      window.removeEventListener('afterprint', fimImp);
      document.body.classList.remove('imprimindo'); document.title = ant; pr0.innerHTML = '';
      if (P.orc() && P.orc().id === o.id && P.orc().status === 'elaboracao') ui.toast('Já enviou a proposta ao cliente?', '', { rot: 'Marcar como enviada', fn: () => { if (P.orc() && P.orc().id === o.id) P.status('enviado'); } });
    };
    window.addEventListener('afterprint', fimImp);
    await Promise.all($$('img', pr0).map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
    setTimeout(() => window.print(), 60);
  }

  Sis.propostas = { TIPOS, GRUPOS, tipo, nova, normalizar, total, mensal, pagamentos, textoPag, faltas, mudancas, manter, montar, config, salvarConfig, foto, rid, tipoDe, editor, imprimir, contas, previa };
})();
