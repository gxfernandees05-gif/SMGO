import { jsPDF } from 'jspdf';

const VERMELHO: [number, number, number] = [212, 4, 22];
const TEXTO: [number, number, number] = [30, 30, 34];
const CINZA: [number, number, number] = [95, 95, 102];
const CINZA_CLARO: [number, number, number] = [150, 150, 156];
const LINHA: [number, number, number] = [226, 227, 231];
const BOX: [number, number, number] = [247, 248, 250];

type Bloco =
  | { t: 'h1'; x: string }
  | { t: 'h2'; x: string }
  | { t: 'p'; x: string }
  | { t: 'li'; x: string }
  | { t: 'nota'; x: string };

const h1 = (x: string): Bloco => ({ t: 'h1', x });
const h2 = (x: string): Bloco => ({ t: 'h2', x });
const p = (x: string): Bloco => ({ t: 'p', x });
const li = (x: string): Bloco => ({ t: 'li', x });
const nota = (x: string): Bloco => ({ t: 'nota', x });

/** Conteúdo do manual — todas as funções do sistema, por perfil. */
function conteudo(): Bloco[] {
  return [
    h1('1. Introdução'),
    p('O SMGO é o sistema de gestão de formulários institucionais, projetos e obras da Secretaria Municipal de Grandes Obras da Prefeitura de Maricá. Ele centraliza o cadastro dos projetos, o preenchimento periódico de informações pelas secretarias e o acompanhamento consolidado (indicadores, mapa e relatórios) pela administração.'),
    p('Existem dois perfis de acesso:'),
    li('Administrador (SMGO): enxerga e gerencia todo o município — todas as secretarias, projetos, formulários, coletas, usuários e configurações.'),
    li('Usuário (Secretaria): enxerga e preenche apenas o que pertence à sua própria secretaria.'),
    p('O acesso é feito em uma tela de login com e-mail institucional e senha. Todas as ações relevantes ficam registradas em auditoria.'),

    h1('2. Conceitos fundamentais'),
    h2('Projetos e fases'),
    p('Cada projeto passa por três fases principais, nesta ordem: Planejamento → Licitação → Execução. Além disso, um projeto pode receber uma situação de encerramento: Concluído, Paralisado ou Cancelado.'),
    h2('Formulários e versões'),
    p('São três formulários oficiais, um por fase (Formulário 01 — Planejamento, 02 — Licitação, 03 — Execução). Os formulários são versionados: quando um formulário é alterado, uma nova versão é publicada e a anterior é arquivada. Cada envio fica "congelado" na versão em que foi preenchido, preservando o histórico.'),
    h2('Coletas'),
    p('Uma coleta é uma janela de tempo (data de abertura e fechamento) em que um formulário fica liberado para preenchimento. Fora do período da coleta, o formulário correspondente não pode ser preenchido. As coletas são criadas pelo administrador.'),
    h2('Cadastros de apoio'),
    p('Secretarias, Empresas e Bairros são cadastros usados em todo o sistema. Os bairros são os de Maricá; as empresas podem ser cadastradas manualmente ou durante o preenchimento (pelo CNPJ).'),

    h1('3. Acesso do Usuário (Secretaria)'),
    p('Voltado às secretarias que alimentam o sistema. Todo o conteúdo é automaticamente restrito à secretaria do usuário — ele não vê dados de outras secretarias.'),

    h2('3.1. Dashboard'),
    p('Visão consolidada dos projetos da própria secretaria, organizada em categorias: Visão geral, Projetos por fase, Alertas e qualidade, Financeiro e execução, Análises (gráficos) e Distribuição geográfica (mapa).'),
    li('Nos cartões de projeto, clicar no ícone abre a lista dos projetos daquela métrica (ex.: "Projetos atrasados"); se não houver, informa a ausência.'),
    li('Os números refletem apenas a secretaria do usuário.'),

    h2('3.2. Preenchimento'),
    p('Tela principal do trabalho da secretaria. Mostra o que está aberto para preencher, com o prazo de cada item.'),
    li('Cadastrar novo projeto: abre um seletor com as fases disponíveis (Planejamento, Licitação, Execução). O usuário escolhe a fase em que o projeto se encontra — o projeto nasce diretamente nela. Fases sem coleta aberta aparecem desabilitadas.'),
    li('Seus projetos: um cartão por projeto, que abre um seletor com as ações disponíveis: "Atualizar a fase atual" (revisar as informações da fase corrente) e "Avançar para a próxima fase". Cada ação respeita a coleta aberta e mostra o prazo.'),
    li('Ao "Atualizar a fase atual", o formulário já vem preenchido com o último envio daquela fase — basta ajustar o que mudou. Ao "Avançar de fase", as Informações Gerais migram automaticamente.'),
    li('Rascunho: se já houver um preenchimento em andamento, o sistema pergunta se deseja Continuar de onde parou ou Excluir o rascunho e recomeçar.'),
    li('Preenchimento guiado: o formulário é dividido em passos (uma seção por vez), com barra de progresso, validação por etapa e salvamento automático. Ao enviar, é gerado um protocolo.'),
    li('Secretaria travada: o campo de secretaria já vem preenchido com a do próprio usuário e não pode ser alterado.'),
    li('Data de preenchimento: preenchida automaticamente com a data do dia e não editável.'),
    li('Empresa por CNPJ: ao digitar um CNPJ já cadastrado, o nome da empresa é preenchido automaticamente. Se não existir, é possível "Cadastrar esta empresa" ali mesmo (razão social, nome fantasia e CNPJ), unificando por CNPJ.'),
    li('Localização no mapa: ao marcar o ponto no mapa (ou usar a localização atual), o campo de Endereço é preenchido automaticamente com a rua correspondente.'),

    h2('3.3. Minhas submissões'),
    p('Lista os formulários que o usuário enviou, com o protocolo, a situação (rascunho, enviado, aprovado, devolvido) e a data.'),

    h2('3.4. Projetos e obras (somente leitura)'),
    p('A secretaria acompanha, em modo leitura, os projetos vinculados a ela. Ao abrir um projeto:'),
    li('Ficha do empreendimento: dados gerais, secretaria, empresa, bairro, valores e percentuais de execução.'),
    li('Formulário da fase atual: as respostas do último envio, no layout do formulário.'),
    li('Envios: o histórico de todos os envios, com download do PDF de cada um e, quando é uma atualização, o detalhe do que mudou em relação ao envio anterior.'),
    li('Timeline, Arquivos e Histórico do projeto.'),

    h2('3.5. Alterar a situação do projeto'),
    p('Na página de um projeto da sua secretaria, o botão "Alterar situação" abre uma ficha para registrar Concluído, Paralisado ou Cancelado, informando a Data da ação e o Motivo (detalhe). A mudança é registrada na Timeline do projeto.'),

    h2('3.6. Perfil'),
    p('O usuário pode revisar seus dados e sair do sistema pelo menu do canto superior direito.'),

    h1('4. Acesso do Administrador'),
    p('Voltado à equipe da SMGO. Enxerga todo o município e concentra a gestão do sistema.'),

    h2('4.1. Dashboard'),
    p('Visão consolidada de todo o município, com as mesmas categorias do dashboard da secretaria, além dos recortes comparativos entre secretarias (projetos por secretaria e ranking) e a contagem de secretarias e empresas envolvidas.'),

    h2('4.2. Mapa de projetos'),
    p('Mapa com todos os projetos georreferenciados.'),
    li('Filtros por fase (chips), por secretaria e por risco.'),
    li('Alternância entre Mapa (ruas) e Satélite (imagem aérea).'),
    li('Exportar KMZ: baixa os projetos filtrados em formato KMZ, para abrir no Google Earth/QGIS.'),

    h2('4.3. Projetos e obras (gestão)'),
    p('Lista completa dos projetos, com busca, filtros e ordenação. Ao abrir um projeto, além da ficha e das abas de acompanhamento, o admin dispõe de:'),
    li('Formulários: preencher/atualizar/avançar fases do projeto.'),
    li('Alterar situação: Concluir, Paralisar ou Cancelar, com data e motivo.'),
    li('Exportações da listagem em CSV, Excel e PDF.'),

    h2('4.4. Submissões (moderação)'),
    p('Fila de todos os envios. O admin pode visualizar o formulário preenchido antes de decidir, baixar o PDF, e Aprovar ou Devolver (com justificativa) cada submissão.'),

    h2('4.5. Formulários'),
    p('Gestão dos formulários oficiais e suas versões. É possível consultar a estrutura publicada e publicar novas versões (arquivando a anterior). Os envios antigos permanecem válidos na versão em que foram feitos.'),

    h2('4.6. Coletas'),
    p('Criação e controle das janelas de preenchimento por formulário/fase: define a data de abertura e fechamento e ativa/desativa a coleta. Enquanto aberta, as secretarias podem preencher o formulário correspondente.'),

    h2('4.7. Usuários'),
    p('Cadastro dos servidores com acesso: nome, e-mail, papel (Administrador ou Usuário) e secretaria. Permite criar, editar, enviar redefinição de senha, bloquear e excluir usuários. Usuários com envios/arquivos vinculados são protegidos contra exclusão (devem ser bloqueados).'),

    h2('4.8. Secretarias'),
    p('Cadastro das secretarias (sigla e nome). O sistema sempre exibe a secretaria no formato "SIGLA — Nome completo".'),

    h2('4.9. Empresas'),
    p('Cadastro das empresas contratadas (razão social, nome fantasia, CNPJ, e-mail, telefone, endereço). As empresas também podem ser cadastradas durante o preenchimento; a informação é unificada por CNPJ, de modo que uma alteração no cadastro se reflete nos formulários.'),

    h2('4.10. Logs e auditoria'),
    p('Registro imutável (append-only) das ações relevantes do sistema — quem fez o quê e quando. Nem o administrador pode alterá-lo.'),

    h2('4.11. Configurações'),
    p('Parâmetros operacionais do sistema. Nesta área o administrador também encontra:'),
    li('Backup completo (ZIP): baixa um arquivo único com todos os dados (dados.json com todas as tabelas) e os anexos do Storage.'),
    li('Restaurar backup: importa um backup (ZIP ou JSON), fazendo um merge por id — insere o que falta e atualiza o que existe, sem apagar os dados atuais.'),
    li('Manual do sistema: este documento em PDF.'),

    h1('5. Recursos gerais e segurança'),
    h2('Exportações'),
    p('O sistema gera PDF de cada submissão no formato do formulário oficial (com seções numeradas e opções marcadas), além de exportações em CSV e Excel das listagens e KMZ do mapa.'),
    h2('Segurança'),
    li('Controle de acesso por linha (RLS) em todas as tabelas: cada usuário só acessa o que lhe é permitido, garantido no banco de dados.'),
    li('Auditoria e histórico são append-only (não podem ser alterados).'),
    li('Versões publicadas de formulário são imutáveis, preservando a integridade dos envios.'),
    li('Ações sensíveis (excluir, alterar situação, restaurar backup) exigem confirmação.'),

    nota('Este manual descreve as funções do sistema na data de geração. Novas versões podem incluir recursos adicionais.'),
  ];
}

/** Gera o Manual do Sistema em PDF (uso administrativo). */
export function gerarManualPdf(dataGeracao: string): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 50;
  const util = W - 2 * M;

  // ---- Capa ----
  doc.setFillColor(...VERMELHO);
  doc.rect(0, 0, W, H, 'F');
  doc.setTextColor(255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(34);
  doc.text('Manual do Sistema', M, 300);
  doc.setFontSize(20);
  doc.text('SMGO', M, 336);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text('Secretaria Municipal de Grandes Obras', M, 366);
  doc.text('Prefeitura de Maricá', M, 384);
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(`Gerado em ${dataGeracao}`, M, H - 60);

  // ---- Conteúdo ----
  doc.addPage();
  let y = M;

  const garantir = (alt: number) => {
    if (y + alt > H - 50) {
      doc.addPage();
      y = M;
    }
  };

  const escrever = (texto: string, fonte: 'normal' | 'bold' | 'italic', tamanho: number, cor: [number, number, number], recuo = 0, espacoDepois = 4) => {
    doc.setFont('helvetica', fonte);
    doc.setFontSize(tamanho);
    doc.setTextColor(...cor);
    const linhas = doc.splitTextToSize(texto, util - recuo) as string[];
    const alturaLinha = tamanho + 3;
    for (const l of linhas) {
      garantir(alturaLinha);
      doc.text(l, M + recuo, y);
      y += alturaLinha;
    }
    y += espacoDepois;
  };

  for (const b of conteudo()) {
    switch (b.t) {
      case 'h1':
        garantir(38);
        y += 10;
        doc.setDrawColor(...VERMELHO);
        doc.setLineWidth(2);
        doc.line(M, y - 12, M + 26, y - 12);
        doc.setLineWidth(0.2);
        escrever(b.x, 'bold', 15, VERMELHO, 0, 6);
        doc.setDrawColor(...LINHA);
        doc.line(M, y - 2, W - M, y - 2);
        y += 6;
        break;
      case 'h2':
        garantir(24);
        y += 4;
        escrever(b.x, 'bold', 11.5, TEXTO, 0, 3);
        break;
      case 'p':
        escrever(b.x, 'normal', 10, TEXTO, 0, 6);
        break;
      case 'li': {
        garantir(14);
        doc.setFillColor(...VERMELHO);
        doc.circle(M + 3, y - 3, 1.4, 'F');
        escrever(b.x, 'normal', 10, TEXTO, 12, 4);
        break;
      }
      case 'nota': {
        const linhas = doc.splitTextToSize(b.x, util - 16) as string[];
        const altura = linhas.length * 13 + 14;
        garantir(altura + 8);
        y += 6;
        doc.setDrawColor(...LINHA);
        doc.setFillColor(...BOX);
        doc.roundedRect(M, y - 8, util, altura, 4, 4, 'FD');
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.setTextColor(...CINZA);
        let yy = y + 4;
        for (const l of linhas) {
          doc.text(l, M + 8, yy);
          yy += 13;
        }
        y += altura + 4;
        break;
      }
    }
  }

  // ---- Rodapé (a partir da página 2) ----
  const total = doc.getNumberOfPages();
  for (let i = 2; i <= total; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(...CINZA_CLARO);
    doc.text('SMGO — Manual do Sistema', M, H - 28);
    doc.text(`Página ${i - 1} de ${total - 1}`, W - M, H - 28, { align: 'right' });
  }

  return Buffer.from(doc.output('arraybuffer'));
}
