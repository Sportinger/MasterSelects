import { LegalContactMethods, LegalPostalAddress } from './LegalContactDetails';

// =====================================================
// PORTUGUÊS
// =====================================================

export function ImprintPT() {
  return (
    <div className="legal-text">
      <h3>Informações conforme § 5 TMG (Lei alemã de telemídia)</h3>
      <p><LegalPostalAddress /></p>
      <h3>Contato</h3>
      <p><LegalContactMethods emailLabel="Email" phoneLabel="Telefone" /></p>
      <h3>Direitos autorais</h3>
      <p>
        O editor MasterSelects é licenciado sob GNU AGPL-3.0-only. Copyright © 2026 Jan Roman Kuskowski.
        Componentes de terceiros permanecem sujeitos às respectivas licenças.
      </p>
    </div>
  );
}

export function PrivacyPT() {
  return (
    <div className="legal-text">
      <h3>1. Privacidade em resumo</h3>
      <p>
        <strong>MasterSelects é principalmente um aplicativo local.</strong> Todos os arquivos são processados
        exclusivamente no seu dispositivo. Seus arquivos de mídia nunca saem do seu computador.
      </p>
      <h3>2. Controlador de dados</h3>
      <p><LegalPostalAddress /><br /><LegalContactMethods emailLabel="Email" phoneLabel="Telefone" /></p>
      <h3>3. Hospedagem</h3>
      <p>Hospedado pela <strong>Cloudflare, Inc.</strong> (EUA), certificada pelo EU-US Data Privacy Framework.</p>
      <p>
        Al&eacute;m disso, processamos temporariamente eventos de visita no servidor para monitoramento t&eacute;cnico
        da opera&ccedil;&atilde;o e para notifica&ccedil;&otilde;es internas em tempo real quando uma p&aacute;gina deste
        site &eacute; aberta. Esses eventos podem incluir o caminho solicitado, o hor&aacute;rio, o pa&iacute;s derivado dos dados
        geogr&aacute;ficos da Cloudflare, categorias gerais de navegador, sistema operacional e dispositivo, o dom&iacute;nio
        do referer e um identificador pseudonimizado do visitante que muda diariamente e &eacute; gerado por HMAC a partir
        do endere&ccedil;o IP e de uma chave secreta. N&atilde;o armazenamos cidade, user agent completo, URL completa do referer
        nem IP em texto puro; o identificador n&atilde;o permite vincular visitas entre dias. Os eventos s&atilde;o exclu&iacute;dos
        automaticamente ap&oacute;s 180 dias.
        Base legal: art. 6(1)(f) do RGPD (interesse leg&iacute;timo na opera&ccedil;&atilde;o segura, detec&ccedil;&atilde;o
        de abuso e conhecimento da atividade atual do site).
      </p>
      <h3>4. Pagamentos</h3>
      <p>Processados pelo <strong>Stripe, Inc.</strong> (certificado EU-US DPF). Não armazenamos dados de cartão.</p>
      <p>
        <strong>Logs de IA hospedada:</strong> quando voce usa o chat de IA hospedado ou a geracao de midia
        hospedada, mensagens/prompts, payloads de requisicao, respostas, chamadas de ferramentas, resultados de
        moderacao, contagens de tokens, custo em creditos, duracao, status, estado de erro e um hash de IP pseudonimo
        podem ser armazenados no nosso banco D1 para historico da conta, cobranca/debug, prevencao de abuso e suporte.
      </p>
      <h3>5. Seus direitos (RGPD)</h3>
      <ul>
        <li>Acesso (Art. 15), Retificação (Art. 16), Eliminação (Art. 17)</li>
        <li>Limitação (Art. 18), Portabilidade (Art. 20), Oposição (Art. 21)</li>
      </ul>
      <p>Contato: <strong>admin@masterselects.com</strong></p>
      <h3>6. Cookies</h3>
      <p>
        Apenas cookies tecnicamente necessários. Nenhum cookie de rastreamento ou marketing. O monitoramento de
        visitas descrito acima não armazena informações no seu dispositivo para essa finalidade.
      </p>
      <p>
        <strong>Análise de produto:</strong> processamos uma lista fixa de eventos gerais (abertura, tutorial,
        importação, categorias de edição, reprodução, pagamento, exportação e colaboração: compartilhar, entrar e uso do chat como contagem). Eventos de usuários conectados podem
        ser associados ao identificador interno da conta; eventos anônimos usam apenas um identificador temporário de
        sessão na memória. Não coletamos nomes de arquivos, conteúdo do projeto ou mídia, prompts, texto de
        chat/transcrição, erros brutos, cookies analíticos ou um identificador persistente do dispositivo. Os eventos
        são excluídos após 180 dias. Você pode se opor em Configurações &gt; Geral &gt; Privacidade; Do Not Track e Global
        Privacy Control são respeitados.
      </p>
      <p className="legal-meta">Última atualização: 16 de agosto de 2026</p>
    </div>
  );
}

export function ContactPT() {
  return (
    <div className="legal-text">
      <h3>Contato</h3>
      <div className="legal-contact-card">
        <div className="legal-contact-row">
          <span className="legal-contact-label">Email</span>
          <a href="mailto:admin@masterselects.com">admin@masterselects.com</a>
        </div>
      </div>
    </div>
  );
}
