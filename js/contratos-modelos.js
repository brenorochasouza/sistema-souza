'use strict';
/* =========================================================
   Modelos de contrato da Souza Engenharia (texto padrão).
   Vieram dos contratos SE79.IP (inspeção predial), SE249.IF
   (inspeção de fachadas) e SE246.AVCB (projeto de incêndio),
   com a numeração automática e as variáveis no lugar dos dados
   de cada cliente. O texto editado em Contratos > Modelos fica
   no banco e passa na frente deste.

   Marcação (uma linha = um parágrafo):
     # TÍTULO DA SEÇÃO
     Cláusula: texto        -> Cláusula I., II. ... (numera sozinho)
     Parágrafo: texto       -> Parágrafo Primeiro... (ou Parágrafo Único)
     a) / 1) / 1. / I. / -  -> itens de lista
     **negrito**  *itálico*
     {VARIÁVEL}             -> dados do contrato (ver VARIAVEIS)
   ========================================================= */
(function () {
  const VARIAVEIS = [
    ['QUALIFICACAO_CONTRATANTE', 'Qualificação completa do contratante, terminando em "doravante denominado CONTRATANTE"'],
    ['QUALIFICACAO_CONTRATADA', 'Qualificação da Souza Engenharia'],
    ['CONTRATANTE', 'Nome do contratante'],
    ['OBJETO', 'Objeto do contrato (ex.: Laudo Técnico de Inspeção Predial)'],
    ['LOCAL', 'Onde (ex.: no Condomínio Paseo Itaigara)'],
    ['ENTREGAVEL', 'O que é entregue no prazo (ex.: Laudo Técnico de Inspeção Predial)'],
    ['PRAZO', 'Prazo (ex.: 45 dias úteis)'],
    ['VALOR', 'Valor com o extenso: R$ 8.500,00 (oito mil e quinhentos reais)'],
    ['FORMAS_PAGAMENTO', 'Lista do Pix e do boleto (linha sozinha)'],
    ['CRONOGRAMA', 'Tabela das parcelas (linha sozinha)'],
    ['RESPONSAVEIS', 'Responsáveis técnicos (ex.: do Engenheiro Breno Rocha Souza, CREA nº ...)'],
    ['LOCAL_DATA', 'Cidade e data por extenso (ex.: Salvador, 22 de outubro de 2026.)'],
  ];

  /* ---------- partes comuns ---------- */
  const PARTES = `# IDENTIFICAÇÃO DAS PARTES
{QUALIFICACAO_CONTRATANTE}
{QUALIFICACAO_CONTRATADA}
**CONTRATADA** e **CONTRATANTE**, doravante denominados isolada e individualmente como "parte" e conjuntamente como "partes".
As partes acima identificadas têm, entre si, justas e acertadas a celebração do presente Contrato de prestação de serviço para elaboração de **{OBJETO}**.`;

  const OBJETO = `# DO OBJETO DO CONTRATO
Cláusula: O Objeto do presente contrato é a prestação dos serviços de engenharia na elaboração de **{OBJETO} {LOCAL}.**
Os materiais e equipamentos serão fornecidos pela contratada, exceto quando indicado fornecimento somente de mão de obra ou fornecimento por parte da **CONTRATANTE**, em proposta técnico-comercial anexa.
Parágrafo: O objeto inclui o gerenciamento com mão de obra especializada, sempre zelando pela qualidade dos serviços contratados, e pela permanente fiscalização e supervisão de sua execução.
Parágrafo: Ficam expressamente excluídos do objeto deste Contrato os seguintes serviços:
I. Quaisquer serviços e/ou materiais não discriminados em proposta;
II. Utilização de equipamentos ou ensaios avançados;
III. Serviços de auditoria ou perícia.`;

  const EXECUCAO = (horario, extra) => `# DA EXECUÇÃO
Cláusula: A **CONTRATADA** limitar-se-á a executar o que consta na proposta aprovada pelas partes.
Parágrafo: O horário da execução dos serviços será de segunda a sexta-feira, das 08:00h às 17:00h e aos sábados das 08:00h às 12:00h${horario}.
Parágrafo: Para o caso de esclarecimentos onde não seja possível a sua resposta imediata, a **CONTRATADA** terá até 02 (dois) dias úteis para responder, podendo solicitar postergação do prazo por igual período mediante justificativa.
Parágrafo: A **CONTRATANTE** deverá apresentar preposto responsável pela comunicação com a **CONTRATADA**. Em não havendo indicação, fica caracterizado como responsável o representante legal da **CONTRATANTE** na assinatura deste contrato.
Parágrafo: Toda comunicação entre partes deverá ser única e exclusivamente realizada pelos prepostos indicados (administração da contratante e comissão de obras) pelo **CONTRATANTE** e **CONTRATADA**, sendo esta considerada a única comunicação oficial.${extra}
Cláusula: Todos os serviços que não constem em proposta comercial e que sejam solicitados pelo condomínio, mediante administração ou comissão de obras, serão incorporados ao presente contrato por meio de aditivo de valor e prazo, estando condicionada a execução dos serviços à aprovação prévia da **CONTRATANTE** e à assinatura do competente termo de aditivo contratual.`;

  const ART = '\nParágrafo: A **CONTRATADA** irá fornecer Anotação de Responsabilidade Técnica (ART) e comprovante de pagamento da ART, antes do início da prestação do serviço.';

  const PAGAMENTO = ({ multa = true, paralisacao = '' } = {}) => `# DO PAGAMENTO
Cláusula: O **CONTRATANTE** pagará à **CONTRATADA** os valores a serem realizados em uma das seguintes formas:
{FORMAS_PAGAMENTO}
Parágrafo: O valor especificado fica definido e aprovado de {VALOR} a serem debitados conforme cronograma abaixo:
{CRONOGRAMA}
Parágrafo: Todo e qualquer atraso ou outra causa que interromper o andamento do serviço deverão ser apurados pela **CONTRATADA** e pela **CONTRATANTE** e demonstrados à **CONTRATANTE**, devendo a **CONTRATADA** formular e apresentar os respectivos relatórios do período referente à paralisação, demonstrando o andamento dos serviços, mostrando à **CONTRATANTE** os custos decorrentes da paralisação ou atraso caso seja ela que tenha dado causa ao atraso/paralisação.${paralisacao}
Parágrafo: Fica convencionado entre as partes que a **CONTRATANTE** autoriza a **CONTRATADA** levar a PROTESTO por falta de pagamento do título de dívida, nos termos da Lei número 9.492 de 10/09/1997 ou a negativação junto aos órgãos de SERASA E SPC.${multa ? `
Parágrafo: Fica convencionado entre as partes que a parte que descumprir quaisquer das obrigações previstas no presente contrato deverá pagar à parte prejudicada multa de 10%, calculada sobre o valor global do contrato.` : ''}
Parágrafo: Eventual inadimplemento ou atraso no pagamento das parcelas superior a 03 (três) dias úteis após envio da nota fiscal e vencimento, ensejará a incidência de juros de 1% (um por cento) de mora e correção monetária pelo INPC, sobre a parcela inadimplida.
Parágrafo: Os tributos de qualquer natureza que sejam devidos em decorrência direta deste Contrato ou de sua execução, são de exclusiva responsabilidade da **CONTRATADA** assim definido na norma tributária, sem direito a reembolso.`;

  const PRAZO = (quem, extra = '') => `# DO PRAZO
Cláusula: A **CONTRATADA** compromete-se a executar os serviços a partir da assinatura do contrato e com prazo de {PRAZO} para elaboração do **{ENTREGAVEL}**, podendo este ser prorrogado por solicitação ${quem}.${extra}`;

  const OBRIGACOES = ({ encargos = false, extra = '' } = {}) => `# DAS OBRIGAÇÕES E RESPONSABILIDADES
Parágrafo: O diretor da referida **CONTRATADA** responde solidariamente pelas faltas relacionadas à execução do serviço.
Parágrafo: Os serviços realizados estarão sob a responsabilidade {RESPONSAVEIS}.
Cláusula: Fica expressamente acordado que não estabelece por força deste contrato qualquer relação de emprego entre o **CONTRATANTE** e a **CONTRATADA**, os sócios, prepostos e/ou funcionários desta última, sendo única e exclusiva responsabilidade da **CONTRATADA** toda e qualquer reclamação que porventura advir de seus empregados e/ou seus eventuais subcontratados${encargos ? ', assim como será de exclusiva responsabilidade o(s) encargo(s) fiscal(is), previdenciário(s), cível(is), tributário(s) oriundos desse contrato' : ''}.
Cláusula: A **CONTRATADA** deve obedecer às determinações legais ou emanadas das autoridades constituídas, relacionadas à presente prestação de serviços e/ou fornecimento de bens, sendo a única responsável pelas providências necessárias e pelos efeitos decorrentes de sua inobservância.${extra}`;

  const RESCISAO = `# DA RESCISÃO
Cláusula: Serão motivos de rescisão contratual:
1) A solicitação por requerimento das partes, com justificativa formal e por escrito, com antecedência mínima de 30 (trinta) dias da data pretendida para a rescisão;
2) O não pagamento injustificado de quaisquer das parcelas;
3) O não cumprimento de quaisquer das cláusulas e condições estabelecidas no presente instrumento.
Cláusula: Na ocorrência de quaisquer das situações contempladas nas alíneas da Cláusula anterior, considerar-se-á rescindido o presente contrato independente de quaisquer notificações ou interpelação judicial ou extrajudicial.
Parágrafo: Ocorrendo a rescisão contratual pelos motivos contemplados, será efetuada medição dos serviços realizados e levantamento dos materiais adquiridos, e avaliados para pagamento ou devolução à parte prejudicada (**CONTRATANTE** ou **CONTRATADA**).
Parágrafo: A parte que der causa à rescisão contratual do presente instrumento, em razão do descumprimento das obrigações contempladas neste contrato, ficará obrigada ao pagamento da multa contratual correspondente a 10% (dez por cento) do valor total dos serviços à parte prejudicada.
Parágrafo: Na ocorrência de uma das seguintes hipóteses, este contrato poderá ser rescindido de pleno direito, sem incidência de multa:
a) Insolvência, dissolução judicial ou extrajudicial, pedido de recuperação judicial, decretação de falência de qualquer das partes;
b) Força maior, conforme previsto e definido no art. 393, parágrafo único do Código Civil.
Parágrafo: Será operada rescisão por justo motivo, cabendo aplicação de multa, sem prejuízo de indenização por perdas e danos, nos seguintes casos:
a) Transferência parcial ou total do Contrato a terceiros, sem o pleno consentimento da outra parte;
b) Descumprimento das exigências da **CONTRATANTE**, com relação a segurança e normas internas e legais vigentes;
c) Não oferecimento de condições mínimas pela **CONTRATANTE** para execução dos serviços pela **CONTRATADA** e vice-versa.
Parágrafo: Qualquer tolerância das partes quanto ao descumprimento das cláusulas do presente contrato constituirá mera liberalidade, não configurando renúncia ou novação do contrato ou de suas cláusulas que poderão ser exigidos a qualquer tempo.
Cláusula: Eventual declaração judicial de nulidade de qualquer cláusula contida no presente instrumento não prejudicará a eficácia e validade das demais disposições nele contidas, que permanecerão hígidas e produzindo efeitos.
Cláusula: O **CONTRATO** somente poderá ser modificado por acordo entre as Partes, mediante Termo Aditivo de Alteração celebrado por escrito e assinado por ambas as Partes devendo ser anexado a este contrato.
Cláusula: A celebração do presente instrumento não implica em nenhuma espécie de sociedade, associação, solidariedade obrigacional, nem em qualquer responsabilidade direta ou indireta, seja societária, comercial, tributária, trabalhista, previdenciária ou de qualquer outra natureza, nem em alienação ou sucessão, seja entre as partes, seus empregados ou prepostos, seja perante terceiros, estando preservada a autonomia jurídica e funcional de cada uma das partes.
Cláusula: Fica estabelecido que quaisquer alterações no escopo do serviço, para incluir atividades não previstas, por necessidades e comprovações técnicas, é preciso a **CONTRATADA** apresentar um termo técnico justificando a necessidade do serviço para que a Fiscalização **CONTRATANTE** e responsáveis possam aprovar a proposta mediante ao memorial descritivo do serviço a ser executado, além da assinatura do competente aditivo contratual.
Cláusula: As partes elegem o foro da Comarca de Salvador, para dirimir quaisquer dúvidas ou litígios oriundos do presente instrumento, com expressa renúncia a qualquer outro por mais privilegiado que seja.
Por estarem assim justos e contratados, as partes firmam o presente instrumento, em duas vias de igual teor e forma, na presença das testemunhas abaixo assinadas, para que produza os seus jurídicos e legais efeitos.
{LOCAL_DATA}`;

  /* ---------- princípios de cada serviço ---------- */
  const PRINC_IP = `Cláusula: Todo o serviço da Inspeção Predial deverá ser baseado nos princípios apresentados nos itens abaixo:
a) O laudo apresenta todas as condições limitativas impostas pela metodologia empregada, que afetam as análises, opiniões e suas conclusões;
b) Os signatários inspecionaram pessoalmente a propriedade objeto da perícia e o laudo foi elaborado por si e ninguém, a não ser os próprios peritos, prepararam as análises e as respectivas conclusões;
c) O laudo foi elaborado com estrita observância aos postulados constantes do Código de Ética Profissional;
d) Os peritos não têm nenhuma inclinação pessoal em relação à matéria envolvida neste laudo no presente, nem contemplam para o futuro, qualquer interesse nos bens objeto desta perícia;
e) A responsabilidade profissional é limitada ao nível de vistoria especificado e escopo contratual, eximindo-se os profissionais de análises de problemas ocultos ou de projeto, construção, manutenção e outros de responsabilidade de terceiros, bem como pelo eventual desatendimento das recomendações constantes do laudo;
f) A Inspeção não tem como objetivo teste de desempenho de equipamentos e sistemas da edificação, como fundações, estruturas, elevadores, sistemas elétricos, sistemas hidráulicos, sistema de incêndio e outros, e sim a verificação visual de seu estado e verificação da documentação de manutenção apresentada pela **CONTRATANTE**;
g) Caberá à Construtora/Incorporadores, bem como empresas subcontratadas para execução de serviços responderem pela responsabilidade técnica, segurança do trabalho e garantia INTEGRAL, não podendo ser computado à Souza Engenharia qualquer ônus decorrente de eventuais acidentes e reincidências/surgimento de novas anomalias ou em razão de não conformidades técnicas legais eventualmente não apontadas;
h) Não foram consideradas quaisquer revisões dos cálculos e/ou memoriais técnicos de qualquer projeto executivo envolvendo a edificação, tais como: elétrica, hidráulica, arquitetura, estrutura, formas, ferragens, fundações, impermeabilização, alvenaria, combate a incêndio, paisagismo ou telefonia;
i) As anomalias construtivas serão registradas de forma amostral, não representando a totalidade das tipologias apresentadas neste laudo;
j) Cabe ao contratante contratar e designar profissionais com responsabilidade técnica, habilitados e capacitados (pelo CREA ou CAU) para realizar as manutenções sugeridas e inspecionarem futuramente o edifício;
k) Conforme decidido pelo conselho, este Laudo Técnico de Inspeção Predial terá um anexo com o escopo dos serviços a serem executados, bem como o quantitativo dos serviços, com o objetivo de se criar uma equidade no período de licitação.`;

  const ESCOPO_IF = `
Parágrafo: O escopo do serviço será o seguinte:
- Teste percussivo em reboco com martelo de ABS em todas as áreas com pastilha: Avaliação da aderência do reboco em relação à alvenaria, com identificação de falhas e pontos de descolamento. Demarcação das áreas afetadas de forma discreta, tornando imperceptível para quem olha de baixo.
- Laudo Técnico de Inspeção de Fachadas: Elaboração de Laudo com Parecer Técnico acerca da situação atual das fachadas incluindo fotografias comprobatórias, profilaxias e prognóstico.
- Plano executivo da obra de revitalização da fachada: Desenvolvimento do planejamento técnico da obra, com definição de etapas, métodos construtivos, recomendações técnicas e diretrizes de execução.
- Planilha quantitativa dos serviços: Elaboração de planilha contendo os quantitativos estimados de todos os serviços a serem realizados na obra de revitalização da fachada, com base nas inspeções e no projeto executivo.`;

  const PRINC_IF = `Cláusula: Todo o serviço da Inspeção das Fachadas deverá ser baseado nos princípios apresentados nos itens abaixo:
a) Os signatários inspecionaram pessoalmente as fachadas da edificação objeto da inspeção, sendo o presente laudo elaborado exclusivamente pelos profissionais responsáveis, não tendo sido delegadas a terceiros as análises técnicas e conclusões;
b) O laudo foi elaborado com estrita observância aos postulados constantes do Código de Ética Profissional, bem como às boas práticas de engenharia aplicáveis às inspeções de fachadas;
c) Os responsáveis técnicos não possuem qualquer interesse pessoal, direto ou indireto, nos bens objeto desta inspeção, tampouco expectativa de interesse futuro relacionado ao objeto avaliado;
d) A responsabilidade profissional está limitada ao nível de inspeção realizado e ao escopo contratual, compreendendo inspeção visual detalhada das fachadas e ensaio de percussão nos revestimentos, com a finalidade de identificar áreas com som cavo indicativas de possíveis descolamentos entre as camadas do sistema de revestimento (pastilha, argamassa de assentamento, reboco ou interface com a alvenaria). Durante a inspeção também serão registradas manifestações patológicas aparentes, tais como fissuras, trincas, rachaduras estruturais aparentes, desplacamento de pastilhas, falhas em juntas de dilatação e demais anomalias visíveis nos elementos que compõem as fachadas. Não fazem parte do escopo desta inspeção a realização de ensaios destrutivos, remoção de revestimentos, abertura de elementos construtivos, análises laboratoriais ou verificação estrutural aprofundada, salvo quando expressamente contratado;
e) A inspeção tem como objetivo avaliar visualmente o estado de conservação, integridade e desempenho aparente dos elementos que compõem as fachadas, tais como revestimentos, pastilhas, argamassas, juntas, esquadrias, elementos arquitetônicos e demais componentes visíveis;
f) Não serão realizados ensaios destrutivos, testes laboratoriais, desmontagens ou remoções de revestimentos, salvo quando expressamente indicado no escopo contratual;
g) A inspeção limita-se às áreas visíveis e acessíveis das fachadas no momento da vistoria, podendo haver elementos encobertos, ocultos ou inacessíveis que não foram avaliados;
h) Cabe ao contratante providenciar a contratação de profissionais legalmente habilitados e devidamente registrados no CREA ou CAU para a execução de reparos e realização das manutenções recomendadas neste laudo;
i) A responsabilidade pela execução de eventuais serviços de recuperação ou manutenção das fachadas, incluindo aspectos técnicos, operacionais e de segurança do trabalho, caberá exclusivamente às empresas e profissionais contratados para tal finalidade;
j) Conforme deliberação da administração do condomínio, este Laudo Técnico de Inspeção de Fachadas terá anexo técnico com recomendações de serviços e estimativa de quantitativos, com o objetivo de subsidiar processos de contratação ou licitação de obras de recuperação.`;

  const PRINC_AVCB = `Cláusula: Todo o serviço do Projeto de Combate a Incêndio deverá ser baseado nos princípios apresentados nos itens abaixo:
a) Elaboração do projeto de acordo com as normas, responsabilidade da **CONTRATADA**;
b) Protocolar o projeto no corpo de bombeiros, responsabilidade da **CONTRATADA**;
c) Pagamento da taxa de análise de projeto para o corpo de bombeiros, responsabilidade da **CONTRATANTE**;
d) Aprovação do corpo de bombeiros através do ACP (Atestado de Conformidade de Projeto);
e) ART e demais encargos serão de responsabilidade da **CONTRATADA**;
f) O projeto aprovado será enviado por e-mail por arquivo em PDF e DWG;
g) A **CONTRATADA** não tem obrigação por esta proposta estar presente no dia da visita técnica.`;

  const EXTRA_AVCB = `
Cláusula: A **CONTRATADA** também será responsável ainda por:
- Prestar, com a devida dedicação e seriedade e da forma e do modo ajustados, os serviços descritos neste contrato.
- Respeitar as normas, as especificações técnicas e as condições de segurança aplicáveis à espécie de serviços prestados.
- Fornecer as notas fiscais referentes aos pagamentos efetuados pela **CONTRATANTE**.
- Cumprir todas as determinações impostas pelas autoridades públicas competentes, referentes a estes serviços.
- Manter sigilosas, mesmo após findo este contrato, as informações privilegiadas de qualquer natureza que teve acesso em virtude da execução destes serviços.
- Não transferir a outrem, no todo ou em parte, o objeto do contrato, sem prévia e expressa anuência da **CONTRATANTE**.
- Cumprir a Convenção do Condomínio, Regimento Interno, manual de contratação e anticorrupção e demais normas e procedimentos internos da **CONTRATANTE**.
- Não utilizar este contrato como garantia de qualquer operação financeira, a exemplo de empréstimos bancários ou descontos de duplicatas, bem como não negociar títulos decorrentes deste contrato com instituições bancárias ou factoring.`;

  const montar = (...p) => p.filter(Boolean).join('\n').replace(/\n{2,}/g, '\n').trim();

  const RESP_BRENO = { nome: 'Engenheiro Breno Rocha Souza', registro: 'CREA nº 052098151-0' };
  const RESP_MORONI = { nome: 'Engenheiro Moroni de Andrade Machado', registro: 'CREA nº 3000057307-0' };

  const MODELOS = [
    {
      id: 'ip', nome: 'Inspeção predial', sigla: 'IP', tipos: ['inspecao_predial'],
      objeto: 'Laudo Técnico de Inspeção Predial', prazo: '45 dias úteis', resp: [RESP_BRENO],
      texto: montar(PARTES, OBJETO, EXECUCAO(', onde os profissionais realizarão a inspeção da edificação', ART), PRINC_IP,
        PAGAMENTO(), PRAZO('da **CONTRATANTE**'), OBRIGACOES(), RESCISAO),
    },
    {
      id: 'if', nome: 'Inspeção de fachadas', sigla: 'IF', tipos: ['fachada'],
      objeto: 'Laudo Técnico de Inspeção de Fachadas', prazo: '60 dias', resp: [RESP_BRENO],
      texto: montar(PARTES, OBJETO, EXECUCAO('', ESCOPO_IF + ART), PRINC_IF,
        PAGAMENTO(), PRAZO('justificada da **CONTRATADA**'), OBRIGACOES(), RESCISAO),
    },
    {
      id: 'avcb', nome: 'Projeto de incêndio (AVCB)', sigla: 'AVCB', tipos: ['avcb'],
      objeto: 'Projeto de Combate a Incêndio', prazo: '30 dias', resp: [RESP_BRENO, RESP_MORONI],
      texto: montar(PARTES, OBJETO, EXECUCAO(', onde os profissionais realizarão a inspeção da edificação', ''), PRINC_AVCB,
        PAGAMENTO({ multa: false, paralisacao: ' Caso a **CONTRATANTE** não deseje dar prosseguimento com a protocolização no Corpo de Bombeiros, as parcelas deverão ser pagas sem interrupção, e a tramitação da aprovação no Corpo de Bombeiros será realizada sem custo adicional quando a **CONTRATANTE** decidir protocolar.' }),
        PRAZO('da **CONTRATANTE**', '\nParágrafo: Na hipótese de não cumprimento do prazo aqui previsto, por período igual ou superior a 30 (trinta) dias, por culpa exclusiva da **CONTRATADA**, a **CONTRATANTE** fica desde já autorizada a reter o pagamento da última parcela do cronograma de pagamento, até que sejam executados os serviços previstos no objeto do presente instrumento.'),
        OBRIGACOES({ encargos: true, extra: EXTRA_AVCB }), RESCISAO),
    },
    {
      id: 'geral', nome: 'Outro serviço', sigla: '', tipos: [],
      objeto: '', prazo: '30 dias', resp: [RESP_BRENO],
      texto: montar(PARTES, OBJETO, EXECUCAO('', '\nParágrafo: O escopo do serviço é o descrito na proposta técnico-comercial anexa.' + ART),
        PAGAMENTO(), PRAZO('da **CONTRATANTE**'), OBRIGACOES(), RESCISAO),
    },
  ];

  const EMPRESA = {
    nome: 'SOUZA ENGENHARIA', razao: 'BRENO ROCHA SOUZA ENGENHARIA CIVIL', cnpj: '49.885.935/0001-91',
    endereco: 'Avenida Tancredo Neves, 1189, Edf. Guimarães Trade, Sala 1603, Caminho das Árvores, CEP 41.820-020, Salvador/BA',
    pix: '49.885.935/0001-91', banco: 'Inter Empresas', cidade: 'Salvador',
  };

  window.CONTRATOS_MODELOS = { VARIAVEIS, MODELOS, EMPRESA, RESP_BRENO, RESP_MORONI };
})();
