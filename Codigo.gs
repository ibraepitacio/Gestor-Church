// Gestor Church - servidor compartilhado (Google Apps Script + planilha)
// Roda gratuito na conta Google do Reginaldo. O app Android e o sistema web
// chamam ESTE mesmo servidor, entao usam o MESMO banco de dados (a planilha).
//
// Segredos ficam em Propriedades do script (nunca neste codigo):
//   SEGREDO_CARTEIRINHA - texto longo e aleatorio, usado para assinar a
//                         carteirinha. Se nao existir, o servidor gera um
//                         sozinho na primeira emissao e guarda la.
//   PLANILHA_ID         - preenchido sozinho na primeira chamada.
//
// Senhas NUNCA ficam em texto puro: guardamos sal + hash SHA-256.
// Sessao: token aleatorio guardado na planilha, validade de 30 dias.
//
// HONESTO SOBRE WHATSAPP: este servidor nao tem linha propria de WhatsApp,
// entao NAO envia codigo nem aviso por WhatsApp automaticamente. Quando o
// canal e WhatsApp, ele gera o codigo e devolve para a equipe enviar
// manualmente (igual ao sistema web atual). Cadastro novo (v1.6.0) gera
// aviso interno so para administradores (sininho + notificacao no aparelho
// do gestor pelo aplicativo) e link wa.me com mensagem pronta: quem toca
// no link e que envia pelo proprio WhatsApp. E-mail vai de verdade, via
// MailApp. Boas-vindas (v1.6.33): quem acabou de se cadastrar recebe aviso
// pessoal no app/sininho (destino 'usuario:<id>', so ela ve) e e-mail de
// boas-vindas; o WhatsApp continua sendo link pronto para o gestor tocar
// e enviar, nunca envio automatico do servidor. Notificacoes lidas
// (v1.6.34): o membro pode apagar uma ou todas as lidas do sininho dele;
// o aviso compartilhado NAO e apagado da planilha nem some para os
// outros - fica registrado em AvisosOcultos so para aquele usuario.
// Gestor/administrador e auxiliar mantem o sininho como antes.
// Mensagens enviadas (v1.6.38): na tela Avisos e atividades o gestor
// ve os avisos ja postados e pode apagar um deles (apagar_aviso, so
// gestor/auxiliar, so aviso postado da igreja dele): o aviso e
// apagado de verdade e some para todos os membros.
// Cadastro duplicado (v1.6.39): CPF preenchido nao pode repetir na
// mesma igreja (nem no cadastro novo nem completando depois em Meus
// dados), mesmo com outro e-mail. O administrador pode excluir um
// membro/duplicado pela tela Membros (excluir_membro, com confirmacao
// no aplicativo); lancamentos financeiros sao preservados. A lista de
// membros sai em ordem alfabetica e os aplicativos separam por letra.
// Rapidez (v1.6.39): painel_completo tambem pre-carrega os membros
// das celulas que a pessoa gerencia; nos aplicativos, cache fresco
// (30 s) abre sem repetir a chamada e tela sem cache mostra
// "Carregando..." em vez de ficar em branco.

var ABAS = {
  Igrejas: ['id','nome','telefone','email','endereco','cnpj','chave_pix','logo_url',
            'tipo','matriz_id','codigo_matriz','codigo_convite','numero_aviso_pix','criado_em',
            'endereco_rua','endereco_numero','endereco_complemento',
            'endereco_cep','endereco_bairro','endereco_cidade','endereco_estado',
            'rede_facebook','rede_instagram','rede_youtube','rede_tiktok','rede_whatsapp'],
  Usuarios: ['id','igreja_id','nome','telefone','email','nascimento','endereco',
             'funcao','atividade','papel','sal','senha_hash','foto_url','criado_em',
             'cpf','rg','endereco_rua','endereco_numero','endereco_complemento',
             'endereco_cep','endereco_bairro','endereco_cidade','endereco_estado',
             'batizado_na_igreja','data_batismo'],
  Codigos: ['destino','canal','finalidade','codigo','expira_em','usado','criado_em'],
  Sessoes: ['token','usuario_id','expira_em','criado_em'],
  Lancamentos: ['id','igreja_id','tipo','categoria','valor','data','forma',
                'membro_id','membro_nome','justificativa','lancado_por','criado_em'],
  Avisos: ['id','igreja_id','titulo','texto','autor','criado_em','imagem','autor_id',
           'destino','link_whatsapp'],
  AvisosOcultos: ['id','usuario_id','aviso_id','igreja_id','criado_em'],
  Celulas: ['id','igreja_id','nome','lider','hospedeiro','endereco','dia','horario','status','arquivos','criado_em',
            'endereco_rua','endereco_numero','endereco_complemento',
            'vice_lider','lider_id','vice_lider_id',
            'endereco_cep','endereco_bairro','endereco_cidade','endereco_estado'],
  MensagensCelula: ['id','celula_id','igreja_id','texto','autor','autor_id','criado_em',
                    'pdf_nome','pdf_id','pdf_url','pdf_tamanho'],
  MembrosCelula: ['id','celula_id','igreja_id','usuario_id','nome','adicionado_por','criado_em','telefone','visitante'],
  Textos: ['igreja_id','chave','texto','atualizado_em'],
  Carteirinhas: ['id','usuario_id','igreja_id','emitida_em','validade','assinatura','pastor_presidente'],
  Solicitacoes: ['id','igreja_id','usuario_id','texto','status','criado_em']
};

// ---------- planilha ----------
// Rapidez (v1.3.0): a planilha abre uma vez por chamada, os cabecalhos sao
// conferidos uma vez so, cada aba e lida em bloco (getValues) uma vez e
// fica em cache na chamada, e atualizar grava a linha inteira de uma vez.
var SS_CACHE_ = null;
var ABAS_PRONTAS_ = false;
var CACHE_LINHAS_ = {};
// Rapidez (v1.5.0): CacheService guarda a versao dos dados e o painel
// completo pronto por usuario. Toda gravacao sobe a versao, entao leitura
// repetida nao volta a ler a planilha inteira nem fica desatualizada.
function cacheScript_() {
  try { return CacheService.getScriptCache(); } catch (e) { return null; }
}
function versaoDados_() {
  var c = cacheScript_();
  var v = c ? c.get('gc_versao_dados') : null;
  if (!v) {
    v = String(Date.now());
    if (c) c.put('gc_versao_dados', v, 21600);
  }
  return v;
}
function invalidarCache_() {
  var c = cacheScript_();
  if (c) c.put('gc_versao_dados', String(Date.now()) + '_' +
               Math.floor(Math.random() * 1000000), 21600);
}
function planilha_() {
  if (SS_CACHE_) return SS_CACHE_;
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PLANILHA_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('Gestor Church - Banco de dados');
  if (!id) props.setProperty('PLANILHA_ID', ss.getId());
  SS_CACHE_ = ss;
  // Conferir os cabecalhos das abas a cada chamada era um dos gargalos:
  // confere uma vez e lembra por 6 horas no CacheService. A chave muda a
  // cada aba/coluna nova (v1.6.34: aba AvisosOcultos), senao a aba nova nao
  // seria criada enquanto o cache antigo estivesse valendo.
  var cacheCab = cacheScript_();
  if (id && cacheCab && cacheCab.get('gc_cabecalhos_v1634')) ABAS_PRONTAS_ = true;
  if (!ABAS_PRONTAS_) {
    ABAS_PRONTAS_ = true;
    Object.keys(ABAS).forEach(function (nome) {
      var aba = ss.getSheetByName(nome);
      if (!aba) { aba = ss.insertSheet(nome); aba.appendRow(ABAS[nome]); }
      else { // completa cabecalhos novos (colunas ao fim) sem apagar dados
        var cab = aba.getRange(1, 1, 1, ABAS[nome].length).getValues()[0];
        var mudou = false;
        ABAS[nome].forEach(function (c, j) { if (cab[j] !== c) { cab[j] = c; mudou = true; } });
        if (mudou) aba.getRange(1, 1, 1, ABAS[nome].length).setValues([cab]);
      }
    });
    var padrao = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
    if (padrao && ss.getSheets().length > 1) ss.deleteSheet(padrao);
    if (cacheCab) cacheCab.put('gc_cabecalhos_v1634', '1', 21600);
  }
  return ss;
}
function aba_(nome) { return planilha_().getSheetByName(nome); }
function linhas_(nome) {
  if (CACHE_LINHAS_[nome]) return CACHE_LINHAS_[nome];
  var dados = aba_(nome).getDataRange().getValues();
  var cab = ABAS[nome], out = [];
  for (var i = 1; i < dados.length; i++) {
    if (dados[i].join('') === '') continue;
    var o = { _linha: i + 1 };
    cab.forEach(function (c, j) { o[c] = dados[i][j]; });
    out.push(o);
  }
  CACHE_LINHAS_[nome] = out;
  return out;
}
function inserir_(nome, obj) {
  aba_(nome).appendRow(ABAS[nome].map(function (c) { return obj[c] === undefined ? '' : obj[c]; }));
  delete CACHE_LINHAS_[nome];
  invalidarCache_();
  return obj;
}
function atualizar_(nome, linha, obj) {
  var aba = aba_(nome);
  var faixa = aba.getRange(linha, 1, 1, ABAS[nome].length);
  var valores = faixa.getValues()[0];
  ABAS[nome].forEach(function (c, j) {
    if (obj[c] !== undefined) valores[j] = obj[c];
  });
  faixa.setValues([valores]);
  delete CACHE_LINHAS_[nome];
  invalidarCache_();
}
function achar_(nome, campo, valor) {
  var ls = linhas_(nome);
  for (var i = 0; i < ls.length; i++)
    if (String(ls[i][campo]).toLowerCase() === String(valor).toLowerCase()) return ls[i];
  return null;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function erro_(msg) { return { ok: false, erro: msg }; }
// Cadastro repetido nao e beco sem saida: o aplicativo reconhece a marca
// ja_cadastrado e leva a pessoa direto para a tela de login (Entrar), em
// vez de deixar ela tentando cadastrar de novo com o mesmo e-mail.
function erroJaCadastrado_() {
  var msg = 'Cadastro ja feito com este e-mail. Agora e so entrar.';
  return { ok: false, ja_cadastrado: true, erro: msg, mensagem: msg };
}
// Aviso de cadastro novo e acessorio: se ele falhar DEPOIS de o usuario
// ja ter sido gravado, o cadastro NAO pode virar erro na tela - era isso
// que fazia a pessoa tentar de novo e ouvir que o e-mail ja existia.
function cpfDigitos_(valor) {
  return String(valor || '').replace(/[^0-9]/g, '');
}
function usuarioComCpfNaIgreja_(cpf, igrejaId, excetoId) {
  var alvo = cpfDigitos_(cpf);
  if (!alvo) return null;
  var usuarios = linhas_('Usuarios');
  for (var i = 0; i < usuarios.length; i++) {
    var u = usuarios[i];
    if (String(u.igreja_id) !== String(igrejaId)) continue;
    if (excetoId && String(u.id) === String(excetoId)) continue;
    if (cpfDigitos_(u.cpf) === alvo) return u;
  }
  return null;
}
function erroCpfDuplicado_() {
  return erro_('Este CPF ja esta em um cadastro desta igreja. ' +
               'Entre com o e-mail usado antes ou fale com a igreja.');
}
function avisarCadastroNovoSeguro_(igreja, novoUsuario, tipoCadastro) {
  try { return avisarCadastroNovo_(igreja, novoUsuario, tipoCadastro); }
  catch (e) { return null; }
}
function uid_() { return Utilities.getUuid(); }
function agoraISO_() { return new Date().toISOString(); }
function codigoCurto_(prefixo) {
  var letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
  for (var i = 0; i < 6; i++) s += letras.charAt(Math.floor(Math.random() * letras.length));
  return prefixo + '-' + s;
}

// Endereco com rua e numero separados; monta o completo gravado em
// 'endereco'. Quem manda so 'endereco' (app antigo) continua funcionando.
function montarEndereco_(d) {
  var rua = String(d.endereco_rua || '').trim();
  var numero = String(d.endereco_numero || '').trim();
  var comp = String(d.endereco_complemento || '').trim();
  var bairro = String(d.endereco_bairro || '').trim();
  var cidade = String(d.endereco_cidade || '').trim();
  var estado = String(d.endereco_estado || '').trim();
  var cep = String(d.endereco_cep || '').replace(/[^0-9]/g, '');
  if (!rua && !numero && !comp && !bairro && !cidade && !estado && !cep)
    return String(d.endereco || '');
  var end = rua;
  if (numero) end += (end ? ', ' : '') + 'n\u00ba ' + numero;
  if (comp) end += (end ? ' - ' : '') + comp;
  if (bairro) end += (end ? ', ' : '') + bairro;
  if (cidade) end += (end ? ', ' : '') + cidade + (estado ? '/' + estado : '');
  else if (estado) end += (end ? ', ' : '') + estado;
  if (cep) end += (end ? ' - CEP ' : 'CEP ') + cep;
  return end;
}
function partesEndereco_(d) {
  return { endereco: montarEndereco_(d),
    endereco_rua: String(d.endereco_rua || ''), endereco_numero: String(d.endereco_numero || ''),
    endereco_complemento: String(d.endereco_complemento || ''),
    endereco_cep: String(d.endereco_cep || '').replace(/[^0-9]/g, ''),
    endereco_bairro: String(d.endereco_bairro || ''),
    endereco_cidade: String(d.endereco_cidade || ''),
    endereco_estado: String(d.endereco_estado || '') };
}

// ---------- senha e sessao ----------
function hash_(sal, senha) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + '|' + senha, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function novaSessao_(usuarioId) {
  var token = uid_() + uid_();
  inserir_('Sessoes', { token: token, usuario_id: usuarioId,
    expira_em: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(), criado_em: agoraISO_() });
  return token;
}
function usuarioDaSessao_(token) {
  if (!token) return null;
  // Sessao em CacheService (sem sal/hash da senha): evita reler as abas
  // Sessoes e Usuarios inteiras a cada chamada. Qualquer gravacao sobe
  // a versao dos dados e invalida esta copia junto.
  var cache = cacheScript_();
  var chave = 'gc_sessao_' + hash_('', token).slice(0, 24) + '_' + versaoDados_();
  if (cache) {
    var guardado = cache.get(chave);
    if (guardado) {
      try { return JSON.parse(guardado); } catch (e) { /* reler */ }
    }
  }
  var s = achar_('Sessoes', 'token', token);
  if (!s || new Date(s.expira_em).getTime() < Date.now()) return null;
  var u = achar_('Usuarios', 'id', s.usuario_id);
  if (u && cache) {
    var copia = {};
    Object.keys(u).forEach(function (k) {
      if (k !== 'sal' && k !== 'senha_hash') copia[k] = u[k];
    });
    var texto = JSON.stringify(copia);
    if (texto.length < 90000) cache.put(chave, texto, 300);
  }
  return u;
}
function publicoUsuario_(u, comDocumentos, semFoto) {
  if (!u) return null;
  var o = { id: u.id, igreja_id: u.igreja_id, nome: u.nome, telefone: u.telefone, email: u.email,
    nascimento: u.nascimento, endereco: u.endereco, endereco_rua: u.endereco_rua || '',
    endereco_numero: u.endereco_numero || '', endereco_complemento: u.endereco_complemento || '',
    endereco_cep: u.endereco_cep || '', endereco_bairro: u.endereco_bairro || '',
    endereco_cidade: u.endereco_cidade || '', endereco_estado: u.endereco_estado || '',
    funcao: u.funcao, atividade: u.atividade, papel: u.papel,
    batizado_na_igreja: u.batizado_na_igreja === 'sim' ? 'sim' : 'nao',
    data_batismo: dataISO_(u.data_batismo),
    foto_url: semFoto ? '' : u.foto_url };
  // CPF/RG so para o proprio usuario (cadastro/entrar/meu perfil) e para o
  // administrador na tela Membros; nunca para outros membros nem na carteirinha.
  if (comDocumentos) { o.cpf = u.cpf || ''; o.rg = u.rg || ''; }
  return o;
}
function publicoIgreja_(ig, comCodigos) {
  if (!ig) return null;
  var o = { id: ig.id, nome: ig.nome, telefone: ig.telefone, email: ig.email, endereco: montarEndereco_(ig),
    cnpj: ig.cnpj, chave_pix: ig.chave_pix, logo_url: ig.logo_url, tipo: ig.tipo,
    matriz_id: ig.matriz_id, numero_aviso_pix: ig.numero_aviso_pix,
    endereco_rua: ig.endereco_rua || '', endereco_numero: ig.endereco_numero || '',
    endereco_complemento: ig.endereco_complemento || '',
    endereco_cep: ig.endereco_cep || '', endereco_bairro: ig.endereco_bairro || '',
    endereco_cidade: ig.endereco_cidade || '', endereco_estado: ig.endereco_estado || '',
    rede_facebook: ig.rede_facebook || '', rede_instagram: ig.rede_instagram || '',
    rede_youtube: ig.rede_youtube || '', rede_tiktok: ig.rede_tiktok || '',
    rede_whatsapp: ig.rede_whatsapp || '' };
  if (comCodigos) { o.codigo_matriz = ig.codigo_matriz; o.codigo_convite = ig.codigo_convite; }
  return o;
}
function ehGestor_(u) { return u && (u.papel === 'administrador' || u.papel === 'auxiliar'); }
// Funcoes eclesiasticas (inclui Pastora). Quem preenche/altera e so o
// administrador: cadastro de membro entra como 'membro'.
var FUNCOES_ECLESIASTICAS_ = ['pastor','pastora','presbitero','diacono/diaconisa','missionario','membro'];
function ehPastor_(u) { return u && (u.funcao === 'pastor' || u.funcao === 'pastora'); }
function ehFinanceiro_(u) { return ehGestor_(u); } // administrador e auxiliar (tesoureiro/gestor financeiro)
// Pastor sem acesso administrativo (2o pastor, pastor de celula) tem papel
// 'membro' com funcao 'pastor': nao ve financas, como ditado.

// ---------- redes sociais e logo da igreja ----------
// Link de rede: aceita com ou sem https:// e devolve o link completo;
// vazio devolve ''; invalido devolve null (so http/https).
function normalizarLinkRede_(v) {
  var s = String(v || '').trim();
  if (!s) return '';
  if (/\s/.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) {
    if (s.indexOf('://') >= 0 || s.indexOf('.') < 0) return null;
    s = 'https://' + s;
  }
  var resto = s.replace(/^https?:\/\//i, '');
  var dominio = resto.split('/')[0];
  if (dominio.indexOf('.') < 0 || dominio.charAt(0) === '.' ||
      dominio.charAt(dominio.length - 1) === '.') return null;
  return s;
}
// WhatsApp da igreja: numero com DDD ou link wa.me vira so numeros com
// codigo do pais (10/11 numeros ganham 55); vazio ''; invalido null.
function normalizarWhatsAppIgreja_(v) {
  var s = String(v || '').trim();
  if (!s) return '';
  var numeros = s.replace(/[^0-9]/g, '');
  if (numeros.length === 10 || numeros.length === 11) numeros = '55' + numeros;
  if (numeros.length < 12 || numeros.length > 15) return null;
  return numeros;
}
// Logo: JPEG pequeno em base64 (data URI, como a foto) ou link http/https.
function logoValida_(v) {
  var s = String(v || '').trim();
  if (!s) return true;
  if (/^https?:\/\/[^\s]+$/i.test(s)) return s.length <= 500;
  var prefixo = 'data:image/jpeg;base64,';
  if (s.indexOf(prefixo) !== 0) return false;
  var b64 = s.slice(prefixo.length);
  return b64.length <= 45000 && /^[A-Za-z0-9+/=]+$/.test(b64);
}
// Le as redes de um pedido; devolve {campos} ou {erro}.
function redesDoPedido_(d) {
  var campos = {};
  var links = [['rede_facebook', 'Facebook'], ['rede_instagram', 'Instagram'],
               ['rede_youtube', 'YouTube'], ['rede_tiktok', 'TikTok']];
  for (var i = 0; i < links.length; i++) {
    if (d[links[i][0]] === undefined) continue;
    var link = normalizarLinkRede_(d[links[i][0]]);
    if (link === null)
      return { erro: 'Confira o link do ' + links[i][1] +
                     '. Cole o link completo da pagina.' };
    campos[links[i][0]] = link;
  }
  if (d.rede_whatsapp !== undefined) {
    var numero = normalizarWhatsAppIgreja_(d.rede_whatsapp);
    if (numero === null) return { erro: 'Confira o WhatsApp da igreja com DDD.' };
    campos.rede_whatsapp = numero;
  }
  return { campos: campos };
}

// ---------- codigo de autenticacao (6 numeros) ----------

// ---------- batismo (v1.6.0) ----------
// Campo nos dados: batizado na igreja local (sim/nao) + data de batismo.
// Certificado so para quem foi batizado na igreja local e tem data.
function normalizarBatismo_(d, atual) {
  var batizado = d.batizado_na_igreja === undefined
    ? (atual && atual.batizado_na_igreja === 'sim' ? 'sim' : 'nao')
    : (String(d.batizado_na_igreja).toLowerCase() === 'sim' ? 'sim' : 'nao');
  var data = d.data_batismo === undefined
    ? dataISO_(atual && atual.data_batismo)
    : String(d.data_batismo || '').slice(0, 10);
  if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  return { batizado_na_igreja: batizado, data_batismo: data };
}
function pastorPresidente_(igrejaId) {
  var usuarios = linhas_('Usuarios').filter(function (m) {
    return m.igreja_id === igrejaId;
  });
  var pastor = usuarios.filter(function (m) {
    return ehPastor_(m) && m.papel === 'administrador';
  })[0] || usuarios.filter(function (m) { return ehPastor_(m); })[0] ||
    usuarios.filter(function (m) { return m.papel === 'administrador'; })[0];
  return pastor ? pastor.nome : '';
}
function certificadoBatismo_(u) {
  if (u.batizado_na_igreja !== 'sim' || !dataISO_(u.data_batismo))
    return erro_('Certificado e so para quem foi batizado na igreja local, com a data de batismo cadastrada.');
  var ig = achar_('Igrejas', 'id', u.igreja_id);
  return { ok: true, certificado: {
    nome: u.nome, data_batismo: dataISO_(u.data_batismo),
    pastor_presidente: pastorPresidente_(u.igreja_id),
    igreja: ig ? { nome: ig.nome, cnpj: ig.cnpj || '',
                   endereco: ig.endereco || '', logo_url: ig.logo_url || '' }
               : null } };
}

// ---------- aviso de cadastro novo (v1.6.0) ----------
// Cadastro novo notifica o gestor no sininho: aviso interno com destino
// 'administradores' (membro comum nao ve, nem na janela flutuante) e a
// notificacao no aparelho do gestor vem do aplicativo, que le os avisos.
// WhatsApp: o servidor NAO envia sozinho (sem linha propria). Ele monta o
// link wa.me com a mensagem pronta - no aviso do sininho (para o gestor
// falar com quem se cadastrou) e na resposta do cadastro (para quem se
// cadastrou avisar o gestor tocando no link). Quem envia e a pessoa.
function numeroWhatsApp_(telefone) {
  var n = String(telefone || '').replace(/[^0-9]/g, '');
  if (n.length === 10 || n.length === 11) n = '55' + n;
  return n.length >= 12 ? n : '';
}
function linkWhatsApp_(telefone, mensagem) {
  var n = numeroWhatsApp_(telefone);
  return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(mensagem) : '';
}
function gestorDaIgreja_(igrejaId) {
  var admins = linhas_('Usuarios').filter(function (m) {
    return m.igreja_id === igrejaId && m.papel === 'administrador';
  });
  return admins.filter(function (m) { return ehPastor_(m); })[0] ||
         admins[0] || null;
}
function enviarBoasVindasEmail_(igreja, novoUsuario, tipoCadastro) {
  // E-mail vai de verdade via MailApp. Se falhar (cota, endereco invalido),
  // o cadastro e o aviso no app continuam valendo: nada aqui vira erro.
  try {
    var email = String(novoUsuario.email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
    var nomeIgreja = igreja ? igreja.nome : '';
    var assunto = 'Seja bem-vindo(a)' +
      (nomeIgreja ? ' \u00e0 ' + nomeIgreja : ' ao Gestor Church') + '!';
    var corpo = 'Ol\u00e1, ' + novoUsuario.nome + '!\n\n' +
      'Seja bem-vindo(a)' +
      (nomeIgreja ? ' \u00e0 ' + nomeIgreja : '') +
      '! \u00c9 uma alegria ter voc\u00ea com a gente.\n\n' +
      'Seu cadastro no Gestor Church foi feito. Agora \u00e9 s\u00f3 ' +
      'entrar no aplicativo com seu e-mail e sua senha para acompanhar ' +
      'os avisos e as atividades da igreja.\n';
    if (tipoCadastro === 'membro' &&
        (String(novoUsuario.cpf || '').replace(/[^0-9]/g, '').length !== 11 ||
         !String(novoUsuario.rg || '').trim()))
      corpo += '\nQuando puder, complete seu CPF e RG em Meus dados, ' +
        'dentro do aplicativo.\n';
    corpo += '\nDeus aben\u00e7oe voc\u00ea!\n' +
      (nomeIgreja || 'Gestor Church');
    MailApp.sendEmail(email, assunto, corpo);
  } catch (e) { /* boas-vindas por e-mail e acessorio */ }
}
function avisarCadastroNovo_(igreja, novoUsuario, tipoCadastro) {
  // tipoCadastro: 'membro' ou 'igreja' (filial avisa tambem a matriz).
  var nomeIgreja = igreja ? igreja.nome : '';
  var texto = tipoCadastro === 'igreja'
    ? 'Nova igreja cadastrada: ' + nomeIgreja + ' (responsavel: ' +
      novoUsuario.nome + ').'
    : 'Novo cadastro de membro: ' + novoUsuario.nome +
      (nomeIgreja ? ' na ' + nomeIgreja : '') + '.';
  // Link pronto para o GESTOR dar as boas-vindas no WhatsApp de quem se
  // cadastrou. O servidor nao envia WhatsApp sozinho: quem toca e envia.
  var linkNovo = linkWhatsApp_(novoUsuario.telefone,
    'Ol\u00e1, ' + novoUsuario.nome + '! Seja bem-vindo(a)' +
    (nomeIgreja ? ' \u00e0 ' + nomeIgreja : '') +
    '! Vi seu cadastro no Gestor Church e \u00e9 uma alegria ter ' +
    'voc\u00ea com a gente. Deus aben\u00e7oe!');
  var igrejasAvisadas = [igreja.id];
  if (igreja.tipo === 'filial' && igreja.matriz_id)
    igrejasAvisadas.push(igreja.matriz_id);
  igrejasAvisadas.forEach(function (igrejaId) {
    inserir_('Avisos', { id: uid_(), igreja_id: igrejaId,
      titulo: 'Novo cadastro', texto: texto, autor: 'Gestor Church',
      autor_id: '', imagem: '', criado_em: agoraISO_(),
      destino: 'administradores', link_whatsapp: linkNovo });
  });
  // Link para quem se cadastrou avisar o gestor no WhatsApp (mensagem
  // pronta). Igreja matriz nova nao tem gestor acima: sem link.
  var igrejaDoGestor = tipoCadastro === 'igreja'
    ? (igreja.tipo === 'filial' ? achar_('Igrejas', 'id', igreja.matriz_id) : null)
    : igreja;
  var gestor = igrejaDoGestor ? gestorDaIgreja_(igrejaDoGestor.id) : null;
  var linkGestor = '';
  if (gestor && gestor.id !== novoUsuario.id)
    linkGestor = linkWhatsApp_(gestor.telefone,
      'Ol\u00e1! Acabei de me cadastrar no Gestor Church' +
      (nomeIgreja ? ' da ' + nomeIgreja : '') + '. Meu nome \u00e9 ' +
      novoUsuario.nome + '.');
  // Boas-vindas para quem acabou de se cadastrar: aviso pessoal no
  // app/sininho (destino 'usuario:<id>': so a propria pessoa ve, nem
  // outro membro nem o gestor) + e-mail de verdade via MailApp.
  inserir_('Avisos', { id: uid_(), igreja_id: igreja.id,
    titulo: 'Seja bem-vindo(a)!',
    texto: 'Ol\u00e1, ' + novoUsuario.nome + '! Seja bem-vindo(a)' +
      (nomeIgreja ? ' \u00e0 ' + nomeIgreja : '') +
      '! \u00c9 uma alegria ter voc\u00ea com a gente. ' +
      'Deus aben\u00e7oe voc\u00ea!',
    autor: nomeIgreja || 'Gestor Church',
    autor_id: '', imagem: '', criado_em: agoraISO_(),
    destino: 'usuario:' + novoUsuario.id, link_whatsapp: linkGestor });
  enviarBoasVindasEmail_(igreja, novoUsuario, tipoCadastro);
  return linkGestor ? { link: linkGestor, gestor: gestor.nome } : null;
}

function pedirCodigo_(d) {
  var destino = String(d.destino || '').trim();
  var canal = d.canal === 'whatsapp' ? 'whatsapp' : 'email';
  if (!destino) return erro_('Informe o ' + (canal === 'email' ? 'e-mail' : 'WhatsApp') + '.');
  var codigo = String(Math.floor(100000 + Math.random() * 900000));
  inserir_('Codigos', { destino: destino, canal: canal, finalidade: d.finalidade || 'cadastro',
    codigo: codigo, expira_em: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    usado: 'NAO', criado_em: agoraISO_() });
  if (canal === 'email') {
    MailApp.sendEmail(destino, 'Gestor Church - seu codigo de autenticacao',
      'Seu codigo do Gestor Church e: ' + codigo + '\nEle vale por 15 minutos.');
    return { ok: true, canal: canal, mensagem: 'Codigo enviado para o e-mail ' + destino + '.' };
  }
  // Sem linha propria de WhatsApp: NAO finge envio automatico.
  return { ok: true, canal: canal, codigo_para_equipe: codigo,
    mensagem: 'O servidor nao envia WhatsApp sozinho. A equipe envia este codigo ' +
              'para o numero ' + destino + ': ' + codigo };
}
function conferirCodigo_(destino, codigo, finalidade) {
  var ls = linhas_('Codigos');
  for (var i = ls.length - 1; i >= 0; i--) {
    var c = ls[i];
    if (String(c.destino).toLowerCase() === String(destino).toLowerCase() &&
        (c.finalidade || 'cadastro') === (finalidade || 'cadastro')) {
      if (c.usado === 'SIM') return 'Codigo ja usado. Peca um novo.';
      if (new Date(c.expira_em).getTime() < Date.now()) return 'Codigo vencido. Peca um novo.';
      if (String(c.codigo) !== String(codigo).trim()) return 'Codigo nao confere.';
      atualizar_('Codigos', c._linha, { usado: 'SIM' });
      return null; // ok
    }
  }
  return 'Nenhum codigo foi pedido para este destino.';
}

// ---------- cadastros e entrada ----------
function criarUsuario_(igrejaId, d, papel) {
  var sal = uid_();
  var u = { id: uid_(), igreja_id: igrejaId, nome: d.nome || '', telefone: d.telefone || '',
    email: String(d.email || '').trim().toLowerCase(), nascimento: d.nascimento || '',
    endereco: montarEndereco_(d),
    funcao: FUNCOES_ECLESIASTICAS_.indexOf(d.funcao) >= 0 ? d.funcao : 'membro',
    atividade: d.atividade || '',
    papel: papel, sal: sal, senha_hash: hash_(sal, String(d.senha || '')),
    foto_url: '', // foto entra depois, pela acao salvar_foto
    criado_em: agoraISO_(),
    cpf: String(d.cpf || '').replace(/[^0-9]/g, ''), rg: String(d.rg || ''),
    endereco_rua: String(d.endereco_rua || ''), endereco_numero: String(d.endereco_numero || ''),
    endereco_complemento: String(d.endereco_complemento || ''),
    endereco_cep: String(d.endereco_cep || '').replace(/[^0-9]/g, ''),
    endereco_bairro: String(d.endereco_bairro || ''),
    endereco_cidade: String(d.endereco_cidade || ''),
    endereco_estado: String(d.endereco_estado || '') };
  var batismo = normalizarBatismo_(d, null) ||
    { batizado_na_igreja: 'nao', data_batismo: '' };
  u.batizado_na_igreja = batismo.batizado_na_igreja;
  u.data_batismo = batismo.data_batismo;
  inserir_('Usuarios', u);
  return u;
}
function cadastrarIgreja_(d) {
  var ig = d.igreja || {}, pastor = d.pastor || {};
  if (!ig.nome || !pastor.nome || !pastor.email || !pastor.senha)
    return erro_('Preencha nome da igreja, nome, e-mail e senha do pastor.');
  if (String(pastor.cpf || '').replace(/[^0-9]/g, '').length !== 11)
    return erro_('Digite o CPF do pastor/gestor com 11 numeros.');
  if (!String(pastor.rg || '').trim())
    return erro_('Digite o RG do pastor/gestor.');
  if (!normalizarBatismo_(pastor, null))
    return erro_('Confira a data de batismo.');
  if (achar_('Usuarios', 'email', String(pastor.email).trim())) return erroJaCadastrado_();
  var problema = conferirCodigo_(d.destino_autenticacao, d.codigo_autenticacao, 'cadastro');
  if (problema) return erro_(problema);
  var tipo = d.codigo_matriz ? 'filial' : 'matriz';
  var matriz = null;
  if (tipo === 'filial') {
    matriz = achar_('Igrejas', 'codigo_matriz', d.codigo_matriz);
    if (!matriz || matriz.tipo !== 'matriz') return erro_('Codigo da matriz nao confere.');
  }
  var redesCadastro = redesDoPedido_(ig);
  if (redesCadastro.erro) return erro_(redesCadastro.erro);
  if (!logoValida_(ig.logo_url)) return erro_('Logo invalida. Tente outra imagem.');
  var igreja = { id: uid_(), nome: ig.nome, telefone: ig.telefone || '', email: ig.email || '',
    endereco: montarEndereco_(ig), cnpj: ig.cnpj || '', chave_pix: ig.chave_pix || '',
    endereco_rua: String(ig.endereco_rua || ''), endereco_numero: String(ig.endereco_numero || ''),
    endereco_complemento: String(ig.endereco_complemento || ''),
    endereco_cep: String(ig.endereco_cep || '').replace(/[^0-9]/g, ''),
    endereco_bairro: String(ig.endereco_bairro || ''),
    endereco_cidade: String(ig.endereco_cidade || ''),
    endereco_estado: String(ig.endereco_estado || ''),
    logo_url: ig.logo_url || '', tipo: tipo, matriz_id: matriz ? matriz.id : '',
    codigo_matriz: tipo === 'matriz' ? codigoCurto_('MATRIZ') : matriz.codigo_matriz,
    codigo_convite: codigoCurto_('CONVITE'), numero_aviso_pix: ig.numero_aviso_pix || '',
    rede_facebook: redesCadastro.campos.rede_facebook || '',
    rede_instagram: redesCadastro.campos.rede_instagram || '',
    rede_youtube: redesCadastro.campos.rede_youtube || '',
    rede_tiktok: redesCadastro.campos.rede_tiktok || '',
    rede_whatsapp: redesCadastro.campos.rede_whatsapp || '',
    criado_em: agoraISO_() };
  inserir_('Igrejas', igreja);
  if (pastor.funcao !== 'pastor' && pastor.funcao !== 'pastora') pastor.funcao = 'pastor';
  // Responsavel pelo cadastro da igreja sempre administrador/gestor,
  // sem escolha de permissao: papel enviado no pedido e ignorado.
  pastor.papel = 'administrador';
  var u = criarUsuario_(igreja.id, pastor, 'administrador');
  var avisoWhats = avisarCadastroNovoSeguro_(igreja, u, 'igreja');
  return { ok: true, cadastro_feito: true,
           mensagem: 'Seja bem-vindo(a)! Igreja cadastrada. Agora e so entrar.',
           token: novaSessao_(u.id), usuario: publicoUsuario_(u, true),
           igreja: publicoIgreja_(igreja, true), aviso_whatsapp: avisoWhats };
}
function entrar_(d) {
  var u = achar_('Usuarios', 'email', String(d.email || '').trim());
  if (!u || u.senha_hash !== hash_(u.sal, String(d.senha || '')))
    return erro_('E-mail ou senha nao conferem.');
  var ig = achar_('Igrejas', 'id', u.igreja_id);
  return { ok: true, token: novaSessao_(u.id), usuario: publicoUsuario_(u, true),
           igreja: publicoIgreja_(ig, ehGestor_(u)) };
}
function redefinirSenha_(d) {
  var u = achar_('Usuarios', 'email', String(d.email || '').trim());
  if (!u) return erro_('E-mail nao encontrado.');
  var problema = conferirCodigo_(d.destino_autenticacao || d.email, d.codigo_autenticacao, 'senha');
  if (problema) return erro_(problema);
  var sal = uid_();
  atualizar_('Usuarios', u._linha, { sal: sal, senha_hash: hash_(sal, String(d.nova_senha || '')) });
  return { ok: true, mensagem: 'Senha trocada. Agora e so entrar.' };
}
function igrejaPorConvite_(d) {
  var ig = achar_('Igrejas', 'codigo_convite', String(d.codigo_convite || '').trim());
  if (!ig) return erro_('Codigo de convite nao confere.');
  // Cidade e endereco completo montados dos campos cadastrados:
  // o campo pronto 'endereco' pode estar vazio/incompleto em
  // cadastro antigo, e a tela Sou membro mostrava so o nome.
  return { ok: true, igreja: { id: ig.id, nome: ig.nome,
    endereco: montarEndereco_(ig), logo_url: ig.logo_url || '',
    endereco_rua: ig.endereco_rua || '',
    endereco_numero: ig.endereco_numero || '',
    endereco_complemento: ig.endereco_complemento || '',
    endereco_cep: ig.endereco_cep || '',
    endereco_bairro: ig.endereco_bairro || '',
    endereco_cidade: ig.endereco_cidade || '',
    endereco_estado: ig.endereco_estado || '' } };
}
function cadastrarMembro_(d) {
  var ig = achar_('Igrejas', 'codigo_convite', String(d.codigo_convite || '').trim());
  if (!ig) return erro_('Codigo de convite nao confere.');
  if (!d.nome || !d.email || !d.senha) return erro_('Preencha nome, e-mail e senha.');
  // CPF e RG sao opcionais no cadastro do membro: pode cadastrar sem
  // os dois (ou so com um deles) e preencher depois em Meus dados.
  // Se o CPF vier preenchido, tem que vir com 11 numeros.
  var cpfMembro = String(d.cpf || '').replace(/[^0-9]/g, '');
  if (cpfMembro && cpfMembro.length !== 11)
    return erro_('Digite o CPF com 11 numeros ou deixe em branco.');
  d.cpf = cpfMembro;
  d.rg = String(d.rg || '').trim();
  if (!normalizarBatismo_(d, null))
    return erro_('Confira a data de batismo.');
  if (achar_('Usuarios', 'email', String(d.email).trim())) return erroJaCadastrado_();
  // Mesmo CPF com outro e-mail era o cadastro duplicado da foto:
  // com CPF preenchido, nao entra segundo cadastro na mesma igreja.
  if (cpfMembro && usuarioComCpfNaIgreja_(cpfMembro, ig.id, null))
    return erroCpfDuplicado_();
  d.funcao = 'membro'; // funcao eclesiastica so o administrador define depois
  var u = criarUsuario_(ig.id, d, 'membro');
  var avisoWhatsMembro = avisarCadastroNovoSeguro_(ig, u, 'membro');
  return { ok: true, cadastro_feito: true,
           mensagem: 'Seja bem-vindo(a)! Cadastro feito. Agora e so entrar.',
           token: novaSessao_(u.id), usuario: publicoUsuario_(u, true),
           igreja: publicoIgreja_(ig, false), aviso_whatsapp: avisoWhatsMembro };
}

// Igrejas que o usuario alcanca: matriz ve ela + filiais; filial so ela.
function igrejasDoUsuario_(u) {
  var minha = achar_('Igrejas', 'id', u.igreja_id);
  if (!minha) return [];
  if (minha.tipo !== 'matriz') return [minha];
  return linhas_('Igrejas').filter(function (ig) {
    return ig.id === minha.id || ig.matriz_id === minha.id;
  });
}
function idsAlcancaveis_(u) { return igrejasDoUsuario_(u).map(function (ig) { return ig.id; }); }

// ---------- financas ----------
function lancar_(u, d) {
  var tipo = d.tipo; // dizimo | oferta | saida
  if (['dizimo', 'oferta', 'saida'].indexOf(tipo) < 0) return erro_('Tipo de lancamento invalido.');
  var valor = Number(d.valor);
  if (!valor || valor <= 0) return erro_('Informe um valor maior que zero.');
  var hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var data = d.data || hoje;
  if (tipo === 'saida' && !ehFinanceiro_(u)) return erro_('So o gestor/tesoureiro lanca saida.');
  var membroId = d.membro_id || '', membroNome = d.membro_nome || '';
  if (!ehFinanceiro_(u)) { // membro so lanca o proprio dizimo/oferta
    if (tipo === 'saida') return erro_('Sem permissao.');
    membroId = u.id; membroNome = u.nome;
  }
  if (data !== hoje && ehFinanceiro_(u) && !String(d.justificativa || '').trim())
    return erro_('Data diferente de hoje pede justificativa.');
  var l = { id: uid_(), igreja_id: d.igreja_id && idsAlcancaveis_(u).indexOf(d.igreja_id) >= 0 ? d.igreja_id : u.igreja_id,
    tipo: tipo, categoria: d.categoria || '', valor: valor, data: data,
    forma: d.forma || 'pix', membro_id: membroId, membro_nome: membroNome,
    justificativa: d.justificativa || '', lancado_por: u.nome, criado_em: agoraISO_() };
  inserir_('Lancamentos', l);
  var ig = achar_('Igrejas', 'id', l.igreja_id);
  return { ok: true, lancamento: l, numero_aviso_pix: ig ? ig.numero_aviso_pix : '' };
}
function lancamentosDoMes_(u, d) {
  var ids = idsAlcancaveis_(u);
  var agora = new Date();
  var mes = Number(d.mes || (agora.getMonth() + 1)), ano = Number(d.ano || agora.getFullYear());
  return linhas_('Lancamentos').filter(function (l) {
    var p = String(l.data).slice(0, 10).split('-');
    return ids.indexOf(l.igreja_id) >= 0 && Number(p[0]) === ano && Number(p[1]) === mes;
  }).sort(function (a, b) { return String(a.data) < String(b.data) ? -1 : 1; });
}
function fluxoCaixa_(u, d) {
  if (!ehFinanceiro_(u)) return erro_('Financas sao do gestor/tesoureiro.');
  var ls = lancamentosDoMes_(u, d), entradas = 0, saidas = 0;
  ls.forEach(function (l) {
    if (l.tipo === 'saida') saidas += Number(l.valor); else entradas += Number(l.valor);
  });
  return { ok: true, entradas: entradas, saidas: saidas, saldo: entradas - saidas, lancamentos: ls };
}
function relatorioMes_(u, d) {
  if (!ehFinanceiro_(u)) return erro_('Relatorio e do gestor/tesoureiro.');
  var ls = lancamentosDoMes_(u, d), dizimistas = {}, gastos = {}, ofertas = 0;
  ls.forEach(function (l) {
    if (l.tipo === 'dizimo') {
      var nome = l.membro_nome || 'Sem nome';
      dizimistas[nome] = (dizimistas[nome] || 0) + Number(l.valor);
    } else if (l.tipo === 'oferta') ofertas += Number(l.valor);
    else gastos[l.categoria || 'outras'] = (gastos[l.categoria || 'outras'] || 0) + Number(l.valor);
  });
  return { ok: true, dizimistas: dizimistas, ofertas: ofertas, gastos: gastos };
}
function historicoDizimo_(u, d) {
  var alvo = (ehFinanceiro_(u) && d.membro_id) ? d.membro_id : u.id;
  var ls = linhas_('Lancamentos').filter(function (l) {
    return l.tipo === 'dizimo' && l.membro_id === alvo; // oferta NAO entra aqui
  }).sort(function (a, b) { return String(a.data) < String(b.data) ? 1 : -1; });
  return { ok: true, historico: ls.map(function (l) {
    return { data: String(l.data).slice(0, 10), valor: Number(l.valor), forma: l.forma };
  }) };
}


// ---------- foto do membro ----------
// A foto vem pequena do aplicativo (JPEG quadrado, no maximo 384px) em
// base64 e fica guardada na propria planilha, em foto_url como
// "data:image/jpeg;base64,...". Assim aparece em qualquer celular e na
// carteirinha, sem arquivo publico no Drive e sem nova permissao do Google.
// Limite: celula da planilha aceita 50 mil caracteres; exigimos folga.
function salvarFoto_(u, d) {
  var base64 = String(d.foto_base64 || '').replace(/\s/g, '');
  if (!base64) return erro_('Nenhuma foto foi enviada.');
  if (base64.length > 45000)
    return erro_('Foto muito grande. Tente uma foto menor.');
  if (!/^[A-Za-z0-9+\/=]+$/.test(base64))
    return erro_('Foto nao confere. Tente de novo.');
  atualizar_('Usuarios', u._linha,
    { foto_url: 'data:image/jpeg;base64,' + base64 });
  var atualizado = achar_('Usuarios', 'id', u.id);
  return { ok: true, mensagem: 'Foto salva.',
           usuario: publicoUsuario_(atualizado, true) };
}

// ---------- documentos do proprio usuario (CPF e RG) ----------
// Quem se cadastrou antes de o cadastro pedir CPF/RG completa ou corrige
// em Meus dados. Cada um salva so os proprios documentos.
function salvarDocumentos_(u, d) {
  var cpf = String(d.cpf || '').replace(/[^0-9]/g, '');
  var rg = String(d.rg || '').trim();
  if (cpf.length !== 11) return erro_('Digite o CPF com 11 numeros.');
  if (!rg) return erro_('Digite o RG.');
  if (usuarioComCpfNaIgreja_(cpf, u.igreja_id, u.id))
    return erroCpfDuplicado_();
  atualizar_('Usuarios', u._linha, { cpf: cpf, rg: rg });
  var atualizado = achar_('Usuarios', 'id', u.id);
  return { ok: true, mensagem: 'CPF e RG salvos.',
           usuario: publicoUsuario_(atualizado, true) };
}

// ---------- meus dados editaveis ----------
// Cada um edita so os proprios dados (nome, telefone, e-mail, nascimento,
// endereco com CEP, atividade, CPF e RG). Permissao/papel NAO muda aqui:
// continua so do administrador, em definir_papel. Funcao eclesiastica idem:
// so muda se quem salva for o administrador; para os demais e ignorada.
function salvarMeusDados_(u, d) {
  var nome = String(d.nome || '').trim();
  if (!nome) return erro_('Digite o nome.');
  var telefone = String(d.telefone || '').replace(/[^0-9]/g, '');
  if (telefone && telefone.length < 10) return erro_('Digite o telefone com DDD.');
  var email = String(d.email || '').trim().toLowerCase();
  if (email && email.indexOf('@') < 0) return erro_('Confira o e-mail.');
  if (email && email !== String(u.email || '').toLowerCase()) {
    var outro = achar_('Usuarios', 'email', email);
    if (outro && String(outro.id) !== String(u.id))
      return erro_('Ja existe cadastro com este e-mail.');
  }
  var cpf = String(d.cpf || '').replace(/[^0-9]/g, '');
  if (cpf && cpf.length !== 11) return erro_('Digite o CPF com 11 numeros.');
  if (cpf && usuarioComCpfNaIgreja_(cpf, u.igreja_id, u.id))
    return erroCpfDuplicado_();
  var atividades = ['louvor','midia','recepcao','criancas','intercessao',
                    'jovens','limpeza','cozinha','seguranca','secretaria','tesouraria'];
  var campos = { nome: nome, telefone: telefone, email: email || u.email,
    nascimento: String(d.nascimento || ''),
    funcao: (u.papel === 'administrador' &&
             FUNCOES_ECLESIASTICAS_.indexOf(d.funcao) >= 0) ? d.funcao : u.funcao,
    atividade: atividades.indexOf(d.atividade) >= 0 ? d.atividade : (u.atividade || ''),
    cpf: cpf, rg: String(d.rg || '').trim() };
  var batismo = normalizarBatismo_(d, u);
  if (!batismo) return erro_('Confira a data de batismo.');
  campos.batizado_na_igreja = batismo.batizado_na_igreja;
  campos.data_batismo = batismo.data_batismo;
  var partes = partesEndereco_(d);
  Object.keys(partes).forEach(function (c) { campos[c] = partes[c]; });
  atualizar_('Usuarios', u._linha, campos);
  var atualizado = achar_('Usuarios', 'id', u.id);
  return { ok: true, mensagem: 'Dados salvos.',
           usuario: publicoUsuario_(atualizado, true) };
}

// ---------- carteirinha ----------

// Data da planilha -> "yyyy-MM-dd" sempre, mesmo se a celula virou Date.
function dataISO_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]')
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v).slice(0, 10);
}
function segredo_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('SEGREDO_CARTEIRINHA');
  if (!s) { s = uid_() + uid_(); props.setProperty('SEGREDO_CARTEIRINHA', s); }
  return s;
}
function assinar_(id, validade) { return hash_(segredo_(), id + '|' + validade).slice(0, 16); }
function emitirCarteirinha_(u, d) {
  if (u.papel !== 'administrador') return erro_('So o administrador emite/renova carteirinha.');
  var alvo = achar_('Usuarios', 'id', d.membro_id || u.id);
  if (!alvo || idsAlcancaveis_(u).indexOf(alvo.igreja_id) < 0) return erro_('Membro nao encontrado.');
  var validade = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  var existente = achar_('Carteirinhas', 'usuario_id', alvo.id);
  var id = existente ? existente.id : uid_();
  var dados = { id: id, usuario_id: alvo.id, igreja_id: alvo.igreja_id,
    emitida_em: agoraISO_().slice(0, 10), validade: validade,
    assinatura: assinar_(id, validade), pastor_presidente: d.pastor_presidente || u.nome };
  if (existente) atualizar_('Carteirinhas', existente._linha, dados);
  else inserir_('Carteirinhas', dados);
  return { ok: true, carteirinha: montarCarteirinha_(dados) };
}
function montarCarteirinha_(c) {
  var membro = achar_('Usuarios', 'id', c.usuario_id);
  var ig = achar_('Igrejas', 'id', c.igreja_id);
  return { codigo: c.id + '.' + c.assinatura, validade: dataISO_(c.validade),
    emitida_em: dataISO_(c.emitida_em), pastor_presidente: c.pastor_presidente,
    membro: publicoUsuario_(membro),
    igreja: ig ? { nome: ig.nome, cnpj: ig.cnpj, endereco: ig.endereco,
                   logo_url: ig.logo_url || '' } : null,
    frase: 'Valida em todo o territorio brasileiro',
    valida: new Date(c.validade).getTime() >= Date.now() };
}
function minhaCarteirinha_(u) {
  var c = achar_('Carteirinhas', 'usuario_id', u.id);
  if (!c) return erro_('Carteirinha ainda nao emitida. Peca ao administrador.');
  return { ok: true, carteirinha: montarCarteirinha_(c) };
}
function conferirCarteirinha_(d) {
  var partes = String(d.codigo || '').trim().split('.');
  if (partes.length !== 2) return erro_('Codigo da carteirinha nao confere.');
  var c = achar_('Carteirinhas', 'id', partes[0]);
  if (!c || assinar_(c.id, dataISO_(c.validade)) !== partes[1])
    return erro_('Carteirinha nao encontrada ou codigo adulterado.');
  return { ok: true, carteirinha: montarCarteirinha_(c) };
}

// ---------- pagina de convite (link para adicionar membros) ----------
var URL_APK_GESTOR = 'https://github.com/ibraepitacio/Gestor-Church/releases/latest/download/GestorChurch.apk';
function escaparHtml_(t) {
  return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function paginaConvite_(codigo) {
  var ig = achar_('Igrejas', 'codigo_convite', String(codigo || '').trim());
  var estilo = 'font-family:Arial,sans-serif;background:#F4F7FB;color:#1B2A3A;'
    + 'margin:0;padding:24px;text-align:center';
  var cartao = 'background:#fff;border-radius:16px;padding:28px 22px;max-width:480px;'
    + 'margin:24px auto;box-shadow:0 2px 10px rgba(0,0,0,.08)';
  var botao = 'display:block;text-decoration:none;font-size:18px;font-weight:bold;'
    + 'padding:16px;border-radius:12px;margin:14px 0;color:#fff';
  var html;
  if (!ig) {
    html = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<title>Convite - Gestor Church</title></head><body style="' + estilo + '">'
      + '<div style="' + cartao + '"><h1 style="color:#215F9A">Gestor Church</h1>'
      + '<p style="font-size:17px">Este link de convite n\u00e3o confere.</p>'
      + '<p>Pe\u00e7a um novo convite para a sua igreja e tente de novo.</p>'
      + '</div></body></html>';
  } else {
    var linkApp = 'gestorchurch://convite?codigo=' + encodeURIComponent(ig.codigo_convite);
    var linkIphone = 'https://ibraepitacio.github.io/Gestor-Church/?convite='
      + encodeURIComponent(ig.codigo_convite);
    html = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<title>Convite - ' + escaparHtml_(ig.nome) + '</title></head>'
      + '<body style="' + estilo + '"><div style="' + cartao + '">'
      + (ig.logo_url && logoValida_(ig.logo_url)
          ? '<img src="' + escaparHtml_(ig.logo_url) + '" alt="" '
            + 'style="max-width:170px;max-height:170px;object-fit:contain">'
          : '')
      + '<h1 style="color:#215F9A;margin:10px 0 4px;font-size:30px">'
      + escaparHtml_(ig.nome) + '</h1>'
      + '<p style="color:#5B6B7B;margin:0">Aplicativo Gestor Church</p>'
      + '<p style="color:#5B6B7B;margin:0 0 18px">' + escaparHtml_(ig.endereco) + '</p>'
      + '<p style="font-size:16px">Ao se cadastrar pelo aplicativo, voc\u00ea entra '
      + 'automaticamente no rol de membros desta igreja.</p>'
      + '<a href="' + URL_APK_GESTOR + '" style="' + botao + ';background:#1E8E4F">'
      + 'Android: baixar o aplicativo Gestor Church</a>'
      + '<a href="' + linkIphone + '" style="' + botao + ';background:#111111">'
      + 'iPhone: abrir o Gestor Church</a>'
      + '<a href="' + linkApp + '" style="' + botao + ';background:#215F9A">'
      + 'J\u00e1 tenho o aplicativo no Android: fazer meu cadastro</a>'
      + '<p style="color:#5B6B7B;font-size:14px">Depois de instalar, volte neste link '
      + 'e toque no bot\u00e3o azul. N\u00e3o precisa digitar c\u00f3digo nenhum.</p>'
      + '</div></body></html>';
  }
  return HtmlService.createHtmlOutput(html)
    .setTitle('Convite - Gestor Church')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}


// ---------- celulas: lider, vice-lider e mensagem ----------
// A mensagem (estudo) da celula e postada pelo gestor e so pode ser lida
// pelo gestor e pelo lider/vice-lider daquela celula. A conferencia e feita
// aqui no servidor, nao so escondendo o botao no aplicativo.
function normalizarNome_(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}
// Dia canonico com hifen/acento: "quarta feira" -> "Quarta-feira".
function normalizarDiaCelula_(v) {
  var t = normalizarNome_(v).replace(/-/g, ' ');
  var dias = { 'segunda': 'Segunda-feira', 'segunda feira': 'Segunda-feira',
    'terca': 'Terça-feira', 'terca feira': 'Terça-feira',
    'quarta': 'Quarta-feira', 'quarta feira': 'Quarta-feira',
    'quinta': 'Quinta-feira', 'quinta feira': 'Quinta-feira',
    'sexta': 'Sexta-feira', 'sexta feira': 'Sexta-feira',
    'sabado': 'Sábado', 'domingo': 'Domingo' };
  return dias[t] || String(v || '').trim();
}
// Horario canonico "19h30" (com h para a planilha nao converter em data/hora).
// Aceita "19:30", "19h30", "19h", "1930", fracao de dia da planilha e a
// celula que ja virou data/hora (Date ou ISO tipo 1899-12-30T23:06:28.000Z),
// extraindo HH:mm no fuso America/Sao_Paulo. Nunca devolve formato ISO.
function normalizarHorarioCelula_(v) {
  if (v === null || v === undefined || v === '') return '';
  var montar = function (h, m) {
    h = Number(h); m = Number(m);
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return '';
    return h + 'h' + (m < 10 ? '0' : '') + m;
  };
  if (Object.prototype.toString.call(v) === '[object Date]') {
    var hm = Utilities.formatDate(v, 'America/Sao_Paulo', 'HH:mm').split(':');
    return montar(hm[0], hm[1]);
  }
  if (typeof v === 'number') { // fracao de dia da planilha (0,8125 = 19h30)
    if (v < 0 || v >= 1) return '';
    var total = Math.round(v * 24 * 60);
    return montar(Math.floor(total / 60) % 24, total % 60);
  }
  var t = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(t)) {
    var d = new Date(t.replace(' ', 'T'));
    if (!isNaN(d.getTime())) {
      var hm2 = Utilities.formatDate(d, 'America/Sao_Paulo', 'HH:mm').split(':');
      return montar(hm2[0], hm2[1]);
    }
    return '';
  }
  var m1 = t.match(/^(\d{1,2})[:hH](\d{2})?$/);
  if (m1) return montar(m1[1], m1[2] || 0);
  var m2 = t.match(/^(\d{3,4})$/); // 1930, 930
  if (m2) return montar(m2[1].slice(0, -2), m2[1].slice(-2));
  var m3 = t.match(/^(\d{1,2})$/);
  if (m3) return montar(m3[1], 0);
  return '';
}
// Chave de duplicidade: mesma igreja + nome + lider + dia + horario.
function chaveCelula_(c) {
  return [String(c.igreja_id || ''), normalizarNome_(c.nome),
    c.lider_id ? 'id:' + c.lider_id : 'nome:' + normalizarNome_(c.lider),
    normalizarNome_(normalizarDiaCelula_(c.dia)),
    normalizarHorarioCelula_(c.horario)].join('|');
}
// Registros duplicados da mesma celula (cadastro repetido na planilha):
// a lista mostra uma so e a mensagem junta as postadas em qualquer copia.
function idsEquivalentesCelula_(c) {
  var chave = chaveCelula_(c);
  return linhas_('Celulas').filter(function (x) {
    return chaveCelula_(x) === chave;
  }).map(function (x) { return String(x.id); });
}
function deduplicarCelulas_(lista) {
  var porChave = {}, ordem = [];
  lista.forEach(function (c) {
    var chave = chaveCelula_(c);
    var pontos = mensagensDaCelula_(c.id, true).length * 10
      + (c.lider_id ? 2 : 0) + (c.vice_lider_id ? 1 : 0);
    if (!(chave in porChave)) {
      porChave[chave] = { celula: c, pontos: pontos };
      ordem.push(chave);
    } else if (pontos > porChave[chave].pontos) {
      porChave[chave] = { celula: c, pontos: pontos };
    }
  });
  return ordem.map(function (chave) { return porChave[chave].celula; });
}
// Com id guardado vale o id; o nome so e reserva de celula antiga ou de
// lider/vice ainda sem cadastro quando o cadastro foi feito.
function ehLiderPrincipalCelula_(u, c) {
  if (!u || !c) return false;
  return !!(c.lider_id ? String(c.lider_id) === String(u.id)
    : (c.lider && normalizarNome_(c.lider) === normalizarNome_(u.nome)));
}
function ehViceCelula_(u, c) {
  if (!u || !c) return false;
  return !!(c.vice_lider_id ? String(c.vice_lider_id) === String(u.id)
    : (c.vice_lider
       && normalizarNome_(c.vice_lider) === normalizarNome_(u.nome)));
}
function ehLiderCelula_(u, c) {
  return ehLiderPrincipalCelula_(u, c) || ehViceCelula_(u, c);
}
// Regra do Reginaldo: a palavra/mensagem da celula e liberada para todos
// os lideres e vice-lideres de todas as celulas da igreja (nao so da
// celula da pessoa). Membro comum, que nao e lider/vice de nenhuma
// celula, continua sem acesso. Postar continua so do gestor.
function ehLiderAlgumaCelula_(u) {
  if (!u) return false;
  var ids = idsAlcancaveis_(u);
  return linhas_('Celulas').some(function (c) {
    return ids.indexOf(c.igreja_id) >= 0 && ehLiderCelula_(u, c);
  });
}
function podeVerMensagemCelula_(u, c) {
  if (!u || !c || idsAlcancaveis_(u).indexOf(c.igreja_id) < 0) return false;
  // Um botao so, na celula onde a pessoa e lider/vice-lider registrada.
  // Lider de outra celula nao ve nem baixa a mensagem desta.
  return ehGestor_(u) || ehLiderCelula_(u, c);
}
// Link direto de download: o link /view abre o aplicativo do Drive no
// Android e pede "Selecionar uma conta" do Google. O download direto
// (drive.usercontent.google.com) baixa o PDF sem login, desde que o
// arquivo esteja compartilhado como "qualquer pessoa com o link".
function linkPdfDireto_(pdfId, pdfUrl) {
  var id = String(pdfId || '').trim();
  if (!id) {
    var m = String(pdfUrl || '').match(/\/file\/d\/([\w-]+)/) ||
            String(pdfUrl || '').match(/[?&]id=([\w-]+)/);
    if (m) id = m[1];
  }
  if (!id) return String(pdfUrl || '');
  return 'https://drive.usercontent.google.com/download?id=' +
         encodeURIComponent(id) + '&export=download&confirm=t';
}
function garantirPdfAberto_(pdfId) {
  if (!pdfId) return;
  try {
    var arquivo = DriveApp.getFileById(String(pdfId));
    if (arquivo.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK)
      arquivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK,
                         DriveApp.Permission.VIEW);
  } catch (e) { /* PDF fora do Drive: a leitura segue mesmo assim */ }
}
function mensagensDaCelula_(celulaId, soEsta, garantirPdf) {
  var ids = [String(celulaId)];
  if (!soEsta) {
    var c = achar_('Celulas', 'id', celulaId || '');
    if (c) ids = idsEquivalentesCelula_(c);
  }
  var vistas = {};
  return linhas_('MensagensCelula').filter(function (m) {
    if (ids.indexOf(String(m.celula_id)) < 0 || vistas[m.id]) return false;
    vistas[m.id] = true;
    return true;
  }).sort(function (a, b) {
    return String(a.criado_em) < String(b.criado_em) ? 1 : -1;
  }).map(function (m) {
    // Nunca devolver UUID/id como se fosse texto, autor ou nome de PDF
    // (linhas antigas/divergentes ja mostraram o id no Historico).
    var limpo = function (v) {
      var t = String(v || '').trim();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t) ? '' : t;
    };
    var criado = String(m.criado_em || '');
    if (!/^\d{4}-\d{2}-\d{2}/.test(criado)) criado = '';
    // Corrige PDFs ja postados sem compartilhamento aberto (so na
    // leitura da mensagem, para nao pesar a lista de celulas).
    if (garantirPdf) garantirPdfAberto_(m.pdf_id);
    return { id: m.id, celula_id: m.celula_id, texto: limpo(m.texto),
             autor: limpo(m.autor), criado_em: criado,
             pdf_nome: limpo(m.pdf_nome),
             pdf_url: linkPdfDireto_(m.pdf_id, m.pdf_url),
             pdf_tamanho: Number(m.pdf_tamanho) || 0 };
  });
}
function publicoCelula_(u, c) {
  var pode = podeVerMensagemCelula_(u, c);
  var o = { id: c.id, igreja_id: c.igreja_id, nome: c.nome, lider: c.lider,
    vice_lider: c.vice_lider || '', hospedeiro: c.hospedeiro,
    endereco: c.endereco, endereco_rua: c.endereco_rua || '',
    endereco_numero: c.endereco_numero || '',
    endereco_complemento: c.endereco_complemento || '',
    endereco_cep: c.endereco_cep || '', endereco_bairro: c.endereco_bairro || '',
    endereco_cidade: c.endereco_cidade || '', endereco_estado: c.endereco_estado || '',
    dia: normalizarDiaCelula_(c.dia),
    horario: normalizarHorarioCelula_(c.horario),
    status: c.status, criado_em: c.criado_em,
    sou_lider: ehLiderPrincipalCelula_(u, c),
    sou_lider_ou_vice: ehLiderCelula_(u, c),
    // Editar a celula: so o lider daquela celula, onde foi registrado.
    // Vice-lider le a palavra, mas nao edita; lider de outra celula nao.
    pode_editar: ehLiderPrincipalCelula_(u, c),
    // Membros da celula (v1.6.8): gerenciar e so do lider principal
    // daquela celula; o total vai para todos, sem expor quem sao.
    pode_gerenciar_membros: ehLiderPrincipalCelula_(u, c),
    total_membros: totalMembrosCelula_(c),
    pode_ver_mensagem: pode,
    tem_mensagem: pode && mensagensDaCelula_(c.id).length > 0 };
  // Arquivos/mensagens antigas e ids de lideranca so para quem pode ver a
  // mensagem (gestor, lider ou vice-lider); membro comum nao recebe.
  if (pode) {
    o.arquivos = c.arquivos || '';
    o.lider_id = c.lider_id || '';
    o.vice_lider_id = c.vice_lider_id || '';
  }
  return o;
}
function celulaAlcancavel_(u, celulaId) {
  var c = achar_('Celulas', 'id', celulaId || '');
  if (!c || idsAlcancaveis_(u).indexOf(c.igreja_id) < 0) return null;
  return c;
}
// Resolve lider/vice: com id de membro cadastrado, o nome vem do cadastro;
// sem id, guarda o nome digitado (pessoa ainda sem cadastro no aplicativo).
function resolverLideranca_(u, d) {
  var ids = idsAlcancaveis_(u);
  var resolver = function (id, nome, rotulo) {
    id = String(id || '').trim(); nome = String(nome || '').trim();
    if (!id) return { id: '', nome: nome };
    var membro = achar_('Usuarios', 'id', id);
    if (!membro || ids.indexOf(membro.igreja_id) < 0)
      return { erro: rotulo + ' nao encontrado entre os membros da igreja.' };
    return { id: membro.id, nome: membro.nome };
  };
  var lider = resolver(d.lider_id, d.lider, 'Lider');
  if (lider.erro) return lider;
  var vice = resolver(d.vice_lider_id, d.vice_lider, 'Vice-lider');
  if (vice.erro) return vice;
  if (!lider.nome) return { erro: 'Informe o lider da celula.' };
  return { lider: lider.nome, lider_id: lider.id,
           vice_lider: vice.nome, vice_lider_id: vice.id };
}
function dadosCelula_(u, d) {
  var lideranca = resolverLideranca_(u, d);
  if (lideranca.erro) return lideranca;
  return { nome: String(d.nome || '').trim(),
    lider: lideranca.lider, lider_id: lideranca.lider_id,
    vice_lider: lideranca.vice_lider, vice_lider_id: lideranca.vice_lider_id,
    hospedeiro: d.hospedeiro || '', endereco: montarEndereco_(d),
    endereco_rua: String(d.endereco_rua || ''),
    endereco_numero: String(d.endereco_numero || ''),
    endereco_complemento: String(d.endereco_complemento || ''),
    endereco_cep: String(d.endereco_cep || '').replace(/[^0-9]/g, ''),
    endereco_bairro: String(d.endereco_bairro || ''),
    endereco_cidade: String(d.endereco_cidade || ''),
    endereco_estado: String(d.endereco_estado || ''),
    dia: normalizarDiaCelula_(d.dia),
    horario: normalizarHorarioCelula_(d.horario),
    status: d.status || 'ativa', arquivos: d.arquivos || '' };
}
function cadastrarCelula_(u, d) {
  if (!ehGestor_(u) && !ehPastor_(u))
    return erro_('Cadastro de celula e da gestao/pastor.');
  if (!String(d.nome || '').trim()) return erro_('Informe o nome da celula.');
  var dados = dadosCelula_(u, d);
  if (dados.erro) return erro_(dados.erro);
  dados.igreja_id = u.igreja_id;
  var jaExiste = linhas_('Celulas').some(function (c) {
    return String(c.igreja_id) === String(u.igreja_id)
      && normalizarNome_(c.nome) === normalizarNome_(dados.nome)
      && ((dados.lider_id && String(c.lider_id || '') === String(dados.lider_id))
        || normalizarNome_(c.lider) === normalizarNome_(dados.lider));
  });
  if (jaExiste) return erro_('Esta célula já está cadastrada.');
  dados.id = uid_(); dados.criado_em = agoraISO_();
  inserir_('Celulas', dados);
  return { ok: true, celula: publicoCelula_(u, dados) };
}
function atualizarCelula_(u, d) {
  var c = celulaAlcancavel_(u, d.celula_id || d.id);
  if (!c) return erro_('Celula nao encontrada.');
  // Alterar dados da celula: so o lider DAQUELA celula, onde foi
  // registrado. Vice-lider, lider de outra celula e gestor sem ser
  // lider desta celula nao editam.
  if (!ehLiderPrincipalCelula_(u, c))
    return erro_('Só o líder desta célula edita esta célula.');
  if (!String(d.nome || '').trim()) return erro_('Informe o nome da celula.');
  var dados = dadosCelula_(u, d);
  if (dados.erro) return erro_(dados.erro);
  // Copias duplicadas da mesma celula recebem a mesma edicao, para a
  // duplicidade nao voltar a aparecer na lista depois de editar.
  var copias = idsEquivalentesCelula_(c);
  linhas_('Celulas').forEach(function (x) {
    if (copias.indexOf(String(x.id)) >= 0) atualizar_('Celulas', x._linha, dados);
  });
  return { ok: true, celula: publicoCelula_(u, achar_('Celulas', 'id', c.id)) };
}
// PDF da palavra de ministracao: guardado no Drive da conta do dono do
// servidor, na pasta "Gestor Church/Mensagens da celula". O arquivo fica
// aberto para quem tem o link (senao o lider nao abriria sem a conta
// Google do dono), mas o link so sai do servidor em ler_mensagem_celula,
// depois de conferir que quem pede e gestor ou lider/vice da celula.
// Requer o escopo completo auth/drive (appsscript.json) + autorizarDrive()
// executada uma vez no editor; o DriveApp basico nao funciona com drive.file.
var LIMITE_PDF_CELULA_BYTES = 10 * 1024 * 1024; // 10 MB
function pastaDrive_(nome, pai) {
  var achadas = (pai || DriveApp).getFoldersByName(nome);
  return achadas.hasNext() ? achadas.next()
    : (pai ? pai.createFolder(nome) : DriveApp.createFolder(nome));
}
// Executar UMA vez no editor (Executar > autorizarDrive) depois de colar
// o appsscript.json com os oauthScopes: o Google pede o consentimento
// completo, incluindo o escopo drive, e esta funcao cria as pastas de
// verdade. Sem isso, autorizar so DriveApp.getRootFolder concede escopo
// menor (leitura) e postar PDF falha em DriveApp.createFolder.
function autorizarDrive() {
  var pasta = pastaDrive_('Mensagens da celula', pastaDrive_('Gestor Church'));
  Logger.log('Drive autorizado. Pasta pronta: Gestor Church/Mensagens da celula (' + pasta.getId() + ')');
  return pasta.getId();
}
function guardarPdfCelula_(base64, nomeArquivo) {
  var limpo = String(base64 || '').replace(/\s/g, '');
  if (!limpo) return { erro: 'Nenhum PDF recebido.' };
  // Base64 cresce ~4/3: barra antes de decodificar arquivo grande demais.
  if (limpo.length > Math.ceil(LIMITE_PDF_CELULA_BYTES * 4 / 3) + 8)
    return { erro: 'O PDF passa de 10 MB. Envie um PDF menor.' };
  var bytes;
  try { bytes = Utilities.base64Decode(limpo); }
  catch (e) { return { erro: 'Nao consegui ler o PDF enviado.' }; }
  if (bytes.length > LIMITE_PDF_CELULA_BYTES)
    return { erro: 'O PDF passa de 10 MB. Envie um PDF menor.' };
  // Assinatura de PDF: %PDF
  if (bytes.length < 5 || bytes[0] !== 37 || bytes[1] !== 80
      || bytes[2] !== 68 || bytes[3] !== 70)
    return { erro: 'O arquivo enviado nao e um PDF.' };
  var nome = String(nomeArquivo || 'palavra-da-celula.pdf').trim()
    .replace(/[\\/:*?"<>|]/g, '-').slice(0, 120) || 'palavra-da-celula.pdf';
  if (!/\.pdf$/i.test(nome)) nome += '.pdf';
  var pasta = pastaDrive_('Mensagens da celula', pastaDrive_('Gestor Church'));
  var arquivo = pasta.createFile(
    Utilities.newBlob(bytes, 'application/pdf', nome));
  arquivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { id: arquivo.getId(), nome: nome, tamanho: bytes.length,
           url: linkPdfDireto_(arquivo.getId(), '') };
}
function postarMensagemCelula_(u, d) {
  if (!ehGestor_(u))
    return erro_('So o gestor/administrador posta a mensagem da celula.');
  var c = celulaAlcancavel_(u, d.celula_id);
  if (!c) return erro_('Celula nao encontrada.');
  var texto = String(d.texto || '').trim();
  var temPdf = !!String(d.pdf_base64 || '').trim();
  if (!texto && !temPdf)
    return erro_('Escreva a mensagem ou envie o PDF da palavra.');
  if (texto.length > 20000) return erro_('Mensagem muito longa.');
  var pdf = { id: '', nome: '', url: '', tamanho: 0 };
  if (temPdf) {
    pdf = guardarPdfCelula_(d.pdf_base64, d.pdf_nome);
    if (pdf.erro) return erro_(pdf.erro);
  }
  var m = { id: uid_(), celula_id: c.id, igreja_id: c.igreja_id, texto: texto,
            autor: u.nome, autor_id: u.id, criado_em: agoraISO_(),
            pdf_nome: pdf.nome, pdf_id: pdf.id, pdf_url: pdf.url,
            pdf_tamanho: pdf.tamanho };
  inserir_('MensagensCelula', m);
  return { ok: true, mensagem: { id: m.id, celula_id: m.celula_id,
           texto: m.texto, autor: m.autor, criado_em: m.criado_em,
           pdf_nome: m.pdf_nome, pdf_url: m.pdf_url,
           pdf_tamanho: m.pdf_tamanho },
           mensagens: mensagensDaCelula_(c.id) };
}
// Editar/apagar mensagem da celula: so o administrador, na mensagem
// atual e no historico. Apagar tambem manda o PDF para a lixeira do Drive.
function mensagemCelulaDoAdmin_(u, d) {
  if (u.papel !== 'administrador')
    return { erro: 'Só o administrador edita ou apaga a mensagem da célula.' };
  var m = achar_('MensagensCelula', 'id', d.mensagem_id || d.id || '');
  if (!m || idsAlcancaveis_(u).indexOf(m.igreja_id) < 0)
    return { erro: 'Mensagem não encontrada.' };
  return { mensagem: m };
}
function editarMensagemCelula_(u, d) {
  var achada = mensagemCelulaDoAdmin_(u, d);
  if (achada.erro) return erro_(achada.erro);
  var m = achada.mensagem;
  var texto = String(d.texto || '').trim();
  if (texto.length > 20000) return erro_('Mensagem muito longa.');
  // PDF sozinho continua valendo ao editar: texto vazio com PDF salva.
  if (!texto && !m.pdf_url && !m.pdf_id)
    return erro_('Escreva a mensagem ou apague a mensagem.');
  atualizar_('MensagensCelula', m._linha, { texto: texto });
  return { ok: true, mensagens: mensagensDaCelula_(m.celula_id) };
}
function apagarMensagemCelula_(u, d) {
  var achada = mensagemCelulaDoAdmin_(u, d);
  if (achada.erro) return erro_(achada.erro);
  var m = achada.mensagem;
  if (m.pdf_id) {
    try { DriveApp.getFileById(String(m.pdf_id)).setTrashed(true); }
    catch (e) { /* PDF ja fora do Drive: apagar a mensagem mesmo assim */ }
  }
  aba_('MensagensCelula').deleteRow(m._linha);
  delete CACHE_LINHAS_['MensagensCelula'];
  invalidarCache_();
  return { ok: true, apagadas: 1, mensagens: mensagensDaCelula_(m.celula_id) };
}
// Apagar varias mensagens de uma vez (caixas de selecao + "Selecionar
// todas"): so o administrador. Apaga as linhas e manda os PDFs para a
// lixeira do Drive. Id desconhecido ou de outra igreja e ignorado.
function apagarMensagensCelula_(u, d) {
  if (u.papel !== 'administrador')
    return erro_('Só o administrador apaga as mensagens da célula.');
  var ids = d.mensagem_ids || d.ids || [];
  if (!Array.isArray(ids) || !ids.length)
    return erro_('Selecione ao menos uma mensagem.');
  if (ids.length > 500) return erro_('Selecione no máximo 500 mensagens.');
  var alcancaveis = idsAlcancaveis_(u);
  var linhas = [], celulaId = '', vistos = {};
  ids.forEach(function (id) {
    id = String(id || '');
    if (!id || vistos[id]) return;
    vistos[id] = true;
    var m = achar_('MensagensCelula', 'id', id);
    if (!m || alcancaveis.indexOf(m.igreja_id) < 0) return;
    if (!celulaId) celulaId = m.celula_id;
    if (m.pdf_id) {
      try { DriveApp.getFileById(String(m.pdf_id)).setTrashed(true); }
      catch (e) { /* PDF ja fora do Drive: apagar a mensagem mesmo assim */ }
    }
    linhas.push(m._linha);
  });
  if (!linhas.length) return erro_('Mensagem não encontrada.');
  // De baixo para cima, para o numero das linhas nao mudar no caminho.
  linhas.sort(function (a, b) { return b - a; });
  var aba = aba_('MensagensCelula');
  linhas.forEach(function (linha) { aba.deleteRow(linha); });
  delete CACHE_LINHAS_['MensagensCelula'];
  invalidarCache_();
  return { ok: true, apagadas: linhas.length,
           mensagens: celulaId ? mensagensDaCelula_(celulaId) : [] };
}
function lerMensagemCelula_(u, d) {
  var c = celulaAlcancavel_(u, d.celula_id);
  if (!c) return erro_('Celula nao encontrada.');
  if (!podeVerMensagemCelula_(u, c))
    return erro_('A mensagem da celula e so para o lider e o vice-lider.');
  return { ok: true, celula: publicoCelula_(u, c),
           mensagens: mensagensDaCelula_(c.id, false, true) };
}

function baixarPdfCelula_(u, d) {
  var m = achar_('MensagensCelula', 'id', d.mensagem_id || d.id || '');
  if (!m || !m.pdf_id) return erro_('PDF nao encontrado.');
  var c = celulaAlcancavel_(u, m.celula_id);
  if (!c || !podeVerMensagemCelula_(u, c))
    return erro_('A mensagem da celula e so para o lider e o vice-lider.');
  try {
    var arquivo = DriveApp.getFileById(String(m.pdf_id));
    var bytes = arquivo.getBlob().getBytes();
    if (bytes.length > LIMITE_PDF_CELULA_BYTES)
      return erro_('O PDF passa de 10 MB.');
    return { ok: true, pdf_nome: m.pdf_nome || arquivo.getName(),
             pdf_base64: Utilities.base64Encode(bytes) };
  } catch (e) { return erro_('Nao consegui abrir o PDF. Tente de novo.'); }
}

// ---------- membros da celula (v1.6.8) ----------
// Quem gerencia e SOMENTE o lider principal daquela celula, onde foi
// registrado (ehLiderPrincipalCelula_). Vice-lider, lider de outra
// celula, gestor e administrador que nao seja o lider principal desta
// celula sao recusados aqui no servidor, nao so escondendo o botao.
// Disponiveis: membros cadastrados da MESMA igreja da celula ainda nao
// adicionados. Copias duplicadas da mesma celula contam como uma so,
// igual as mensagens (idsEquivalentesCelula_).
function linhasMembrosCelula_(c) {
  var ids = idsEquivalentesCelula_(c);
  var vistos = {};
  return linhas_('MembrosCelula').filter(function (m) {
    if (ids.indexOf(String(m.celula_id)) < 0) return false;
    var chave = String(m.usuario_id || '') || ('visitante:' + String(m.id || ''));
    if (vistos[chave]) return false;
    vistos[chave] = true;
    return true;
  });
}
function totalMembrosCelula_(c) { return linhasMembrosCelula_(c).length; }
// Porta unica das tres rotas: celula alcancavel + lider principal dela.
function celulaDoLiderPrincipal_(u, d) {
  var c = celulaAlcancavel_(u, d.celula_id);
  if (!c) return { erro: 'Celula nao encontrada.' };
  if (!ehLiderPrincipalCelula_(u, c))
    return { erro: 'Só o líder principal desta célula pode gerenciar os membros dela.' };
  return { celula: c };
}
function ordenarPorNome_(lista) {
  return lista.sort(function (a, b) {
    var na = normalizarNome_(a.nome), nb = normalizarNome_(b.nome);
    return na < nb ? -1 : (na > nb ? 1 : 0);
  });
}
// Resposta das tres rotas (adicionar/remover devolvem a lista ja
// atualizada, para o aplicativo nao precisar de outra chamada).
function igrejasDaCelula_(c) {
  // Pessoas da igreja da celula: a propria igreja, a matriz dela e as
  // filiais da mesma matriz (cadastro pode estar na matriz e a celula
  // na filial, ou o contrario - filtro so por igreja_id exato deixava
  // a lista de disponiveis vazia).
  var ids=[String(c.igreja_id||'').trim()];
  var ig=achar_('Igrejas','id',c.igreja_id);
  var matriz=ig ? String(ig.matriz_id||ig.id||'').trim() : '';
  if(matriz && ids.indexOf(matriz)<0) ids.push(matriz);
  linhas_('Igrejas').forEach(function(x){
    if(matriz && String(x.matriz_id||'').trim()===matriz && ids.indexOf(String(x.id).trim())<0)
      ids.push(String(x.id).trim());
  });
  return ids;
}
function payloadMembrosCelula_(c) {
  var linhas = linhasMembrosCelula_(c);
  var jaEstao = {};
  var membros = linhas.map(function (m) {
    if (m.usuario_id) jaEstao[String(m.usuario_id)] = true;
    var usuario = m.usuario_id ? achar_('Usuarios', 'id', m.usuario_id) : null;
    var visitante = !m.usuario_id || m.visitante === true || m.visitante === 'SIM';
    return { id: m.id, usuario_id: m.usuario_id || '',
             nome: (usuario && usuario.nome) || m.nome || '',
             telefone: m.telefone || (usuario && usuario.telefone) || '',
             visitante: visitante,
             funcao: visitante ? 'visitante' : ((usuario && usuario.funcao) || '') };
  });
  var igrejas = igrejasDaCelula_(c);
  var disponiveis = linhas_('Usuarios').filter(function (m) {
    return igrejas.indexOf(String(m.igreja_id||'').trim()) >= 0 &&
           String(m.nome||'').trim() && !jaEstao[String(m.id)];
  }).map(function (m) {
    return { id: m.id, nome: m.nome, funcao: m.funcao || '' };
  });
  return { ok: true, celula: { id: c.id, nome: c.nome },
           membros: ordenarPorNome_(membros),
           disponiveis: ordenarPorNome_(disponiveis) };
}
function listarMembrosCelula_(u, d) {
  var achada = celulaDoLiderPrincipal_(u, d);
  if (achada.erro) return erro_(achada.erro);
  return payloadMembrosCelula_(achada.celula);
}
function adicionarMembroCelula_(u, d) {
  var achada = celulaDoLiderPrincipal_(u, d);
  if (achada.erro) return erro_(achada.erro);
  var c = achada.celula;
  var alvo = achar_('Usuarios', 'id', d.usuario_id || '');
  if (!alvo || igrejasDaCelula_(c).indexOf(String(alvo.igreja_id||'').trim()) < 0)
    return erro_('Membro não encontrado entre os cadastrados desta igreja.');
  var jaEsta = linhasMembrosCelula_(c).some(function (m) {
    return String(m.usuario_id) === String(alvo.id);
  });
  if (jaEsta) return erro_('Este membro já está nesta célula.');
  // inserir_ ja limpa o cache de linhas e invalida o CacheService.
  inserir_('MembrosCelula', { id: uid_(), celula_id: c.id,
    igreja_id: c.igreja_id, usuario_id: alvo.id, nome: alvo.nome,
    adicionado_por: u.id, criado_em: agoraISO_() });
  var resposta = payloadMembrosCelula_(c);
  resposta.mensagem = alvo.nome + ' entrou na célula ' + c.nome + '.';
  return resposta;
}
// Visitante (v1.6.10): pessoa que frequenta a celula mas nao e da
// igreja. Cadastro simples nome/telefone pelo lider principal daquela
// celula; entra na lista de membros marcado visitante, sem virar
// usuario/membro da igreja.
function cadastrarVisitanteCelula_(u, d) {
  var achada = celulaDoLiderPrincipal_(u, d);
  if (achada.erro) return erro_(achada.erro);
  var c = achada.celula;
  var nome = String(d.nome || '').trim();
  var telefone = String(d.telefone || '').trim();
  if (!nome) return erro_('Informe o nome do visitante.');
  if (telefone && telefone.replace(/\D/g, '').length < 8)
    return erro_('Confira o telefone do visitante.');
  var jaEsta = linhasMembrosCelula_(c).some(function (m) {
    return !m.usuario_id &&
      normalizarNome_(m.nome) === normalizarNome_(nome) &&
      String(m.telefone || '').replace(/\D/g, '') ===
        telefone.replace(/\D/g, '');
  });
  if (jaEsta) return erro_('Este visitante já está nesta célula.');
  inserir_('MembrosCelula', { id: uid_(), celula_id: c.id,
    igreja_id: c.igreja_id, usuario_id: '', nome: nome,
    adicionado_por: u.id, criado_em: agoraISO_(),
    telefone: telefone, visitante: 'SIM' });
  var resposta = payloadMembrosCelula_(c);
  resposta.mensagem = nome + ' (visitante) entrou na célula ' + c.nome + '.';
  return resposta;
}
function removerMembroCelula_(u, d) {
  var achada = celulaDoLiderPrincipal_(u, d);
  if (achada.erro) return erro_(achada.erro);
  var c = achada.celula;
  var usuarioId = String(d.usuario_id || '');
  var registroId = String(d.id || d.membro_id || '');
  var ids = idsEquivalentesCelula_(c);
  var linhas = linhas_('MembrosCelula').filter(function (m) {
    return ids.indexOf(String(m.celula_id)) >= 0 &&
           ((usuarioId && String(m.usuario_id) === usuarioId) ||
            (registroId && String(m.id) === registroId) ||
            (usuarioId && String(m.id) === usuarioId));
  });
  if (!linhas.length) return erro_('Este membro não está nesta célula.');
  var nome = linhas[0].nome || '';
  // De baixo para cima, para o numero das linhas nao mudar no caminho;
  // depois limpa o cache de linhas e invalida o CacheService, igual
  // apagarMensagemCelula_.
  linhas.map(function (m) { return m._linha; })
    .sort(function (a, b) { return b - a; })
    .forEach(function (linha) { aba_('MembrosCelula').deleteRow(linha); });
  delete CACHE_LINHAS_['MembrosCelula'];
  invalidarCache_();
  var resposta = payloadMembrosCelula_(c);
  resposta.mensagem = (nome ? nome + ' saiu' : 'Membro removido') +
                      ' da célula ' + c.nome + '.';
  return resposta;
}


// ---------- listas reutilizaveis + painel completo (v1.5.0) ----------
// Uma chamada so traz tudo que o painel e as abas precisam. Antes cada
// aba era uma chamada separada ao Apps Script (partida fria + reler
// Sessoes/Usuarios/Igrejas e a aba inteira, com base64 junto).
function perfil_(u) {
  var ig = achar_('Igrejas', 'id', u.igreja_id);
  return { ok: true, usuario: publicoUsuario_(u, true),
           igreja: publicoIgreja_(ig, ehGestor_(u)) };
}
function igrejas_(u) {
  var lista = igrejasDoUsuario_(u);
  return { ok: true,
    igrejas: lista.map(function (x) { return publicoIgreja_(x, ehGestor_(u)); }),
    tem_filial: lista.length > 1 };
}
function membros_(u, ids) {
  if (!ehGestor_(u) && !ehPastor_(u))
    return erro_('Lista de membros e do administrador.');
  var membros = linhas_('Usuarios').filter(function (m) {
    return ids.indexOf(m.igreja_id) >= 0;
  }).sort(function (a, b) {
    return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
  });
  if (u.papel === 'administrador')
    return { ok: true, membros: membros.map(function (m) {
      return publicoUsuario_(m, true, true);
    }) };
  return { ok: true, membros: membros.map(function (m) {
    return { id: m.id, nome: m.nome, funcao: m.funcao };
  }) };
}
// Apaga as linhas de uma aba onde campo == valor (sem diferenciar
// maiusculas), de baixo para cima para nao deslocar as linhas.
function apagarLinhasOnde_(nome, campo, valor) {
  var alvo = String(valor || '').toLowerCase();
  var linhas = linhas_(nome).filter(function (r) {
    return String(r[campo] || '').toLowerCase() === alvo;
  }).map(function (r) { return r._linha; }).sort(function (a, b) {
    return b - a;
  });
  var aba = aba_(nome);
  linhas.forEach(function (linha) { aba.deleteRow(linha); });
  if (linhas.length) delete CACHE_LINHAS_[nome];
  return linhas.length;
}
// Gestor/administrador exclui um membro (ex.: o cadastro duplicado)
// pela tela Membros, depois da confirmacao no aplicativo. Trava:
// so administrador, so membro de igreja alcancavel, nunca ele mesmo
// nem o ultimo administrador da igreja. Sai o login e os vinculos
// pessoais (sessoes, carteirinha, celulas, avisos pessoais); os
// lancamentos financeiros ficam, com o nome, para o historico da
// igreja nao quebrar.
function excluirMembro_(u, ids, d) {
  if (!u || u.papel !== 'administrador')
    return erro_('So o administrador exclui membro.');
  var alvo = achar_('Usuarios', 'id', String((d && d.membro_id) || ''));
  if (!alvo || ids.indexOf(alvo.igreja_id) < 0)
    return erro_('Membro nao encontrado.');
  if (String(alvo.id) === String(u.id))
    return erro_('Voce nao pode excluir o seu proprio cadastro.');
  if (alvo.papel === 'administrador') {
    var administradores = linhas_('Usuarios').filter(function (m) {
      return m.igreja_id === alvo.igreja_id && m.papel === 'administrador';
    }).length;
    if (administradores <= 1)
      return erro_('Nao e possivel excluir o ultimo administrador da igreja.');
  }
  apagarLinhasOnde_('Sessoes', 'usuario_id', alvo.id);
  apagarLinhasOnde_('Carteirinhas', 'usuario_id', alvo.id);
  apagarLinhasOnde_('MembrosCelula', 'usuario_id', alvo.id);
  apagarLinhasOnde_('AvisosOcultos', 'usuario_id', alvo.id);
  apagarLinhasOnde_('Solicitacoes', 'usuario_id', alvo.id);
  apagarLinhasOnde_('Avisos', 'destino', 'usuario:' + alvo.id);
  if (alvo.email) apagarLinhasOnde_('Codigos', 'destino', alvo.email);
  // Se era lider/vice de alguma celula, a celula fica sem o vinculo
  // em vez de apontar para um cadastro que nao existe mais.
  linhas_('Celulas').forEach(function (c) {
    var campos = {};
    if (String(c.lider_id || '') === String(alvo.id)) {
      campos.lider_id = ''; campos.lider = '';
    }
    if (String(c.vice_lider_id || '') === String(alvo.id)) {
      campos.vice_lider_id = ''; campos.vice_lider = '';
    }
    if (Object.keys(campos).length) atualizar_('Celulas', c._linha, campos);
  });
  aba_('Usuarios').deleteRow(alvo._linha);
  delete CACHE_LINHAS_['Usuarios'];
  invalidarCache_();
  return { ok: true, mensagem: 'Membro excluido.',
           membros: membros_(u, ids).membros };
}
function aniversariantes_(u, ids, d) {
  var mes = Number((d && d.mes) || (new Date().getMonth() + 1));
  var aniv = linhas_('Usuarios').filter(function (m) {
    return ids.indexOf(m.igreja_id) >= 0 && m.nascimento &&
           Number(String(m.nascimento).slice(5, 7)) === mes;
  }).map(function (m) {
    return { nome: m.nome, dia: Number(String(m.nascimento).slice(8, 10)),
             nascimento: String(m.nascimento).slice(0, 10) };
  }).sort(function (a, b) { return a.dia - b.dia; });
  return { ok: true, aniversariantes: aniv };
}
function avisoVisivelPara_(u, ids, a) {
  if (!a || ids.indexOf(a.igreja_id) < 0) return false;
  // Aviso de cadastro novo e so para administradores: membro comum
  // nao ve no sininho nem na janela flutuante.
  if (a.destino === 'administradores' &&
      (!u || u.papel !== 'administrador')) return false;
  // Boas-vindas pessoal: so a pessoa do cadastro ve o aviso dela.
  if (String(a.destino || '').indexOf('usuario:') === 0 &&
      (!u || a.destino !== 'usuario:' + u.id)) return false;
  return true;
}
function avisosOcultosDoUsuario_(u) {
  var ocultos = {};
  if (!u) return ocultos;
  linhas_('AvisosOcultos').forEach(function (o) {
    if (String(o.usuario_id) === String(u.id)) ocultos[String(o.aviso_id)] = true;
  });
  return ocultos;
}
function avisos_(u, ids) {
  var ocultos = avisosOcultosDoUsuario_(u);
  var avisos = linhas_('Avisos').filter(function (a) {
      // Notificacao lida apagada pelo membro (v1.6.34): some so do
      // sininho dele; para os outros o aviso continua igual.
      if (ocultos[String(a.id)]) return false;
      return avisoVisivelPara_(u, ids, a);
    })
    .sort(function (a, b) { return String(a.criado_em) < String(b.criado_em) ? 1 : -1; })
    .slice(0, 50)
    .map(function (a) {
      return { id: a.id, igreja_id: a.igreja_id, titulo: a.titulo || '',
               texto: a.texto || '', imagem: a.imagem || '',
               autor: a.autor, autor_id: a.autor_id || '',
               criado_em: a.criado_em,
               destino: a.destino || '',
               link_whatsapp: a.link_whatsapp || '' };
    });
  return { ok: true, avisos: avisos };
}
// Membro apaga notificacoes ja lidas do proprio sininho (v1.6.34):
// uma ou varias de uma vez. Nao apaga o aviso da aba Avisos nem mexe
// no sininho de ninguem: grava em AvisosOcultos so para este usuario.
// So aceita aviso que este usuario realmente pode ver (igreja dele,
// destino dele); id de aviso de administrador ou de outra pessoa e
// ignorado. Gestor/administrador e auxiliar mantem como antes.
function apagarAvisosLidos_(u, ids, d) {
  if (!u || u.papel !== 'membro')
    return erro_('Apagar notificacoes lidas e do membro, no sininho dele.');
  var pedidos = (d && d.aviso_ids) || [];
  if (!Array.isArray(pedidos)) pedidos = [pedidos];
  var querApagar = {};
  pedidos.slice(0, 50).forEach(function (id) {
    id = String(id || '').trim();
    if (id) querApagar[id] = true;
  });
  var ocultos = avisosOcultosDoUsuario_(u);
  var apagados = 0;
  linhas_('Avisos').forEach(function (a) {
    if (!querApagar[String(a.id)] || ocultos[String(a.id)]) return;
    if (!avisoVisivelPara_(u, ids, a)) return;
    inserir_('AvisosOcultos', { id: uid_(), usuario_id: u.id,
      aviso_id: a.id, igreja_id: a.igreja_id, criado_em: agoraISO_() });
    ocultos[String(a.id)] = true;
    apagados++;
  });
  return { ok: true, apagados: apagados, avisos: avisos_(u, ids).avisos };
}
// Gestor apaga uma mensagem enviada (v1.6.38): so gestor/auxiliar, so
// aviso postado (destino vazio) de igreja alcancavel por ele. Aviso de
// novo cadastro (administradores) e boas-vindas pessoal (usuario:<id>)
// nao sao apagados por aqui. Apaga a linha do aviso e os registros de
// AvisosOcultos dele, e devolve a lista atualizada.
function apagarAviso_(u, ids, d) {
  if (!ehGestor_(u))
    return erro_('So gestores/auxiliares apagam avisos enviados.');
  var avisoId = String((d && d.aviso_id) || '').trim();
  if (!avisoId) return erro_('Aviso nao encontrado.');
  var aviso = achar_('Avisos', 'id', avisoId);
  if (!aviso || ids.indexOf(aviso.igreja_id) < 0)
    return erro_('Aviso nao encontrado.');
  if (String(aviso.destino || '').trim())
    return erro_('So da para apagar aviso postado em Avisos e atividades.');
  aba_('Avisos').deleteRow(aviso._linha);
  delete CACHE_LINHAS_['Avisos'];
  var ocultos = linhas_('AvisosOcultos').filter(function (o) {
    return String(o.aviso_id) === avisoId;
  }).map(function (o) { return o._linha; }).sort(function (a, b) {
    return b - a;
  });
  var abaOcultos = aba_('AvisosOcultos');
  ocultos.forEach(function (linha) { abaOcultos.deleteRow(linha); });
  delete CACHE_LINHAS_['AvisosOcultos'];
  invalidarCache_();
  return { ok: true, apagados: 1, avisos: avisos_(u, ids).avisos };
}
function celulas_(u, ids) {
  return { ok: true, celulas: deduplicarCelulas_(
    linhas_('Celulas').filter(function (c) {
      return ids.indexOf(c.igreja_id) >= 0;
    })).map(function (c) { return publicoCelula_(u, c); }) };
}
function textos_(u, ids) {
  var textos = {};
  linhas_('Textos').forEach(function (t) {
    if (t.chave === 'documentos' && !ehGestor_(u)) return;
    if (ids.indexOf(t.igreja_id) >= 0) textos[t.chave] = t.texto;
  });
  return { ok: true, textos: textos };
}
function painelCompleto_(u, d) {
  var agora = new Date();
  var mes = Number((d && d.mes) || (agora.getMonth() + 1));
  var ano = Number((d && d.ano) || agora.getFullYear());
  var chave = 'gc_painel_' + versaoDados_() + '_' + u.id + '_' + ano + '_' + mes;
  var cache = cacheScript_();
  if (cache) {
    var pronto = cache.get(chave);
    if (pronto) {
      try { return JSON.parse(pronto); } catch (e) { /* monta de novo */ }
    }
  }
  var ids = idsAlcancaveis_(u);
  var celulas = celulas_(u, ids);
  // Mensagens de todas as celulas que a pessoa pode ver, numa leitura so
  // da aba MensagensCelula (sem garantirPdf: isso fica para a leitura
  // direta, para nao chamar o Drive no pre-carregamento).
  var mensagens = {};
  var membrosPorCelula = {};
  celulas.celulas.forEach(function (c) {
    if (ehGestor_(u) || c.pode_ver_mensagem)
      mensagens[c.id] = { ok: true, celula: c,
                          mensagens: mensagensDaCelula_(c.id) };
    // So o lider principal gerencia membros da celula dele: so para
    // ele a lista vai pre-carregada (telefone de visitante incluso).
    if (c.pode_gerenciar_membros) {
      var crua = achar_('Celulas', 'id', c.id);
      if (crua) membrosPorCelula[c.id] = payloadMembrosCelula_(crua);
    }
  });
  var resultado = { ok: true,
    perfil: perfil_(u),
    avisos: avisos_(u, ids),
    celulas: celulas,
    textos: textos_(u, ids),
    aniversariantes: aniversariantes_(u, ids, { mes: mes }),
    historico: historicoDizimo_(u, {}),
    carteirinha: minhaCarteirinha_(u),
    membros: (ehGestor_(u) || ehPastor_(u)) ? membros_(u, ids) : null,
    igrejas: igrejas_(u),
    fluxo: ehFinanceiro_(u) ? fluxoCaixa_(u, { mes: mes, ano: ano }) : null,
    relatorio: ehFinanceiro_(u) ? relatorioMes_(u, { mes: mes, ano: ano }) : null,
    mensagens_por_celula: mensagens,
    membros_por_celula: membrosPorCelula };
  if (cache) {
    var texto = JSON.stringify(resultado);
    // CacheService aceita ate ~100 KB por chave; painel com foto/logo/
    // imagem de aviso em base64 pode passar disso e ai so nao guarda.
    if (texto.length < 90000) cache.put(chave, texto, 300);
  }
  return resultado;
}

// ---------- rotas ----------
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.convite) return paginaConvite_(p.convite);
  if (p.acao === 'ping') return json_({ ok: true, servico: 'Gestor Church', hora: agoraISO_() });
  if (p.acao === 'conferir_carteirinha') return json_(conferirCarteirinha_(p));
  return json_({ ok: true, servico: 'Gestor Church',
    mensagem: 'Servidor no ar. O app conversa com este endereco.' });
}
function doPost(e) {
  try {
    var corpo = JSON.parse(e.postData.contents || '{}');
    var acao = corpo.acao, d = corpo.dados || {};
    // Rotas publicas (sem sessao)
    if (acao === 'ping') return json_({ ok: true, servico: 'Gestor Church' });
    if (acao === 'pedir_codigo') return json_(pedirCodigo_(d));
    if (acao === 'cadastrar_igreja') return json_(cadastrarIgreja_(d));
    if (acao === 'entrar') return json_(entrar_(d));
    if (acao === 'redefinir_senha') return json_(redefinirSenha_(d));
    if (acao === 'igreja_por_convite') return json_(igrejaPorConvite_(d));
    if (acao === 'cadastrar_membro') return json_(cadastrarMembro_(d));
    if (acao === 'conferir_carteirinha') return json_(conferirCarteirinha_(d));

    var u = usuarioDaSessao_(corpo.token);
    if (!u) return json_(erro_('Sessao vencida. Entre de novo.'));
    // Painel completo antes de idsAlcancaveis_: no acerto de cache nao
    // le planilha nenhuma.
    if (acao === 'painel_completo') return json_(painelCompleto_(u, d));
    var ids = idsAlcancaveis_(u);

    if (acao === 'meu_perfil') return json_(perfil_(u));
    if (acao === 'listar_igrejas') return json_(igrejas_(u));
    if (acao === 'listar_membros') return json_(membros_(u, ids));
    if (acao === 'excluir_membro') return json_(excluirMembro_(u, ids, d));
    if (acao === 'atualizar_igreja') {
      if (u.papel !== 'administrador') return json_(erro_('So o administrador altera a igreja.'));
      var minha = achar_('Igrejas', 'id', u.igreja_id);
      var campos = {};
      ['nome','telefone','email','cnpj','chave_pix','numero_aviso_pix']
        .forEach(function (c) { if (d[c] !== undefined) campos[c] = d[c]; });
      if (d.logo_url !== undefined) {
        if (!logoValida_(d.logo_url))
          return json_(erro_('Logo invalida. Tente outra imagem.'));
        campos.logo_url = String(d.logo_url || '').trim();
      }
      var redes = redesDoPedido_(d);
      if (redes.erro) return json_(erro_(redes.erro));
      Object.keys(redes.campos).forEach(function (c) { campos[c] = redes.campos[c]; });
      if (d.endereco !== undefined || d.endereco_rua !== undefined ||
          d.endereco_numero !== undefined || d.endereco_complemento !== undefined ||
          d.endereco_cep !== undefined || d.endereco_bairro !== undefined ||
          d.endereco_cidade !== undefined || d.endereco_estado !== undefined) {
        var partes = partesEndereco_(d);
        Object.keys(partes).forEach(function (c) { campos[c] = partes[c]; });
      }
      atualizar_('Igrejas', minha._linha, campos);
      return json_({ ok: true, igreja: publicoIgreja_(achar_('Igrejas', 'id', u.igreja_id), true) });
    }
    if (acao === 'definir_papel') { // administrador promove auxiliar/pastor sem acesso etc.
      if (u.papel !== 'administrador') return json_(erro_('So o administrador define permissoes.'));
      var alvo = achar_('Usuarios', 'id', d.membro_id);
      if (!alvo || ids.indexOf(alvo.igreja_id) < 0) return json_(erro_('Membro nao encontrado.'));
      if (['administrador','auxiliar','membro'].indexOf(d.papel) < 0) return json_(erro_('Papel invalido.'));
      // Nunca deixar a igreja sem administrador: nao rebaixa o ultimo.
      if (alvo.papel === 'administrador' && d.papel !== 'administrador') {
        var administradores = linhas_('Usuarios').filter(function (m) {
          return m.igreja_id === alvo.igreja_id && m.papel === 'administrador';
        }).length;
        if (administradores <= 1)
          return json_(erro_('Nao e possivel retirar o ultimo administrador da igreja. ' +
                             'Torne outra pessoa administradora antes.'));
      }
      atualizar_('Usuarios', alvo._linha, { papel: d.papel,
        funcao: FUNCOES_ECLESIASTICAS_.indexOf(d.funcao) >= 0 ? d.funcao : alvo.funcao });
      var atualizado = achar_('Usuarios', 'id', alvo.id);
      // Documentos so voltam se o alvo for o proprio administrador logado.
      return json_({ ok: true, usuario: publicoUsuario_(atualizado, alvo.id === u.id) });
    }
    if (acao === 'definir_funcao') { // funcao eclesiastica: so o administrador
      if (u.papel !== 'administrador') return json_(erro_('So o administrador define a funcao eclesiastica.'));
      var alvoFuncao = achar_('Usuarios', 'id', d.membro_id);
      if (!alvoFuncao || ids.indexOf(alvoFuncao.igreja_id) < 0) return json_(erro_('Membro nao encontrado.'));
      if (FUNCOES_ECLESIASTICAS_.indexOf(d.funcao) < 0) return json_(erro_('Funcao invalida.'));
      atualizar_('Usuarios', alvoFuncao._linha, { funcao: d.funcao });
      var atualizadoFuncao = achar_('Usuarios', 'id', alvoFuncao.id);
      return json_({ ok: true, usuario: publicoUsuario_(atualizadoFuncao, alvoFuncao.id === u.id) });
    }
    if (acao === 'lancar') return json_(lancar_(u, d));
    if (acao === 'fluxo_caixa') return json_(fluxoCaixa_(u, d));
    if (acao === 'relatorio_mes') return json_(relatorioMes_(u, d));
    if (acao === 'historico_dizimo') return json_(historicoDizimo_(u, d));
    if (acao === 'aniversariantes') return json_(aniversariantes_(u, ids, d));
    if (acao === 'listar_avisos') return json_(avisos_(u, ids));
    if (acao === 'postar_aviso') {
      // Postagem estilo Facebook: texto, imagem ou os dois, sem titulo.
      if (!ehGestor_(u)) return json_(erro_('So gestores/auxiliares postam avisos.'));
      var textoAviso = String(d.texto || '').trim();
      var imagemAviso = String(d.imagem_base64 || '').replace(/\s/g, '');
      if (!textoAviso && !imagemAviso)
        return json_(erro_('Escreva o aviso ou adicione uma imagem.'));
      if (imagemAviso) {
        if (imagemAviso.length > 45000)
          return json_(erro_('Imagem muito grande. Tente uma imagem menor.'));
        if (!/^[A-Za-z0-9+/=]+$/.test(imagemAviso))
          return json_(erro_('Imagem invalida. Tente outra.'));
        imagemAviso = 'data:image/jpeg;base64,' + imagemAviso;
      }
      var novoAviso = { id: uid_(), igreja_id: u.igreja_id, titulo: d.titulo || '',
        texto: textoAviso, autor: u.nome, autor_id: u.id,
        imagem: imagemAviso, criado_em: agoraISO_(),
        destino: '', link_whatsapp: '' };
      inserir_('Avisos', novoAviso);
      return json_({ ok: true, aviso: novoAviso });
    }
    if (acao === 'apagar_avisos_lidos')
      return json_(apagarAvisosLidos_(u, ids, d));
    if (acao === 'apagar_aviso') return json_(apagarAviso_(u, ids, d));
    if (acao === 'listar_celulas') return json_(celulas_(u, ids));
    if (acao === 'cadastrar_celula') return json_(cadastrarCelula_(u, d));
    if (acao === 'atualizar_celula') return json_(atualizarCelula_(u, d));
    if (acao === 'postar_mensagem_celula') return json_(postarMensagemCelula_(u, d));
    if (acao === 'ler_mensagem_celula') return json_(lerMensagemCelula_(u, d));
    if (acao === 'baixar_pdf_celula') return json_(baixarPdfCelula_(u, d));
    if (acao === 'editar_mensagem_celula') return json_(editarMensagemCelula_(u, d));
    if (acao === 'apagar_mensagem_celula') return json_(apagarMensagemCelula_(u, d));
    if (acao === 'apagar_mensagens_celula') return json_(apagarMensagensCelula_(u, d));
    if (acao === 'listar_membros_celula') return json_(listarMembrosCelula_(u, d));
    if (acao === 'adicionar_membro_celula') return json_(adicionarMembroCelula_(u, d));
    if (acao === 'remover_membro_celula') return json_(removerMembroCelula_(u, d));
    if (acao === 'cadastrar_visitante_celula') return json_(cadastrarVisitanteCelula_(u, d));
    if (acao === 'ler_textos') return json_(textos_(u, ids));
    if (acao === 'salvar_texto') {
      // Nossa Historia: so o administrador posta/edita.
      if (d.chave === 'historia' && u.papel !== 'administrador')
        return json_(erro_('So o administrador edita a historia.'));
      if (!ehGestor_(u)) return json_(erro_('So o gestor edita visao/missao/documentos.'));
      var existente = null;
      linhas_('Textos').forEach(function (t) {
        if (t.igreja_id === u.igreja_id && t.chave === d.chave) existente = t;
      });
      var reg = { igreja_id: u.igreja_id, chave: d.chave, texto: d.texto || '', atualizado_em: agoraISO_() };
      if (existente) atualizar_('Textos', existente._linha, reg); else inserir_('Textos', reg);
      return json_({ ok: true });
    }
    if (acao === 'solicitar_alteracao') { // membro pede, gestao analisa
      inserir_('Solicitacoes', { id: uid_(), igreja_id: u.igreja_id, usuario_id: u.id,
        texto: d.texto || '', status: 'pendente', criado_em: agoraISO_() });
      return json_({ ok: true, mensagem: 'Pedido enviado para analise.' });
    }
    if (acao === 'listar_solicitacoes') {
      if (!ehGestor_(u)) return json_(erro_('Solicitacoes sao da gestao.'));
      return json_({ ok: true, solicitacoes: linhas_('Solicitacoes').filter(function (s) {
        return ids.indexOf(s.igreja_id) >= 0; }) });
    }
    if (acao === 'salvar_foto') return json_(salvarFoto_(u, d));
    if (acao === 'salvar_documentos') return json_(salvarDocumentos_(u, d));
    if (acao === 'salvar_meus_dados') return json_(salvarMeusDados_(u, d));
    if (acao === 'emitir_carteirinha') return json_(emitirCarteirinha_(u, d));
    if (acao === 'minha_carteirinha') return json_(minhaCarteirinha_(u));
    if (acao === 'certificado_batismo') return json_(certificadoBatismo_(u));
    return json_(erro_('Acao desconhecida: ' + acao));
  } catch (err) {
    return json_(erro_('Erro no servidor: ' + err.message));
  }
}
