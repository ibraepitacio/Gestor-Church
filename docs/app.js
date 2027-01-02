'use strict';
/* Gestor Church para iPhone (PWA instalável pela tela inicial).
   Mesmo servidor e mesmo banco de dados do aplicativo Android. */
var VERSAO_PROGRAMA = '1.6.39';
var FUNDACAO = 'dez. 2026';
var URL_IPHONE = 'https://ibraepitacio.github.io/Gestor-Church/';
var URL_SERVIDOR = 'https://script.google.com/macros/s/AKfycbzmh74elPycpp75x_QKjls0f22DMYm4CkpWSpWBPdGao9GS5LuMo7Z0MJvYXO6UAvCM/exec';
/* QR Pix do Reginaldo (sem valor fixo), o mesmo do Android. */
var PIX_QR_PADRAO = '00020101021126950014BR.GOV.BCB.PIX2573pix-qr.mercadopago.com/instore/ol/v2/ALJ2uBck6rXbLc9btsn7sz94o6PLXj4UuTyL5204000053039865802BR5925INSTITUTO SOLIDARE INSTIT6009SAO PAULO62080504mpis63043FEC';

var ATIVIDADES = [
  ['louvor', 'Louvor'], ['midia', 'Mídia'], ['recepcao', 'Recepção'],
  ['criancas', 'Crianças'], ['intercessao', 'Intercessão'],
  ['jovens', 'Jovens'], ['limpeza', 'Limpeza'], ['cozinha', 'Cozinha'],
  ['seguranca', 'Segurança'], ['secretaria', 'Secretaria'],
  ['tesouraria', 'Tesouraria']
];
var FUNCOES = [
  ['pastor', 'Pastor'], ['pastora', 'Pastora'],
  ['presbitero', 'Presbítero'], ['diacono/diaconisa', 'Diácono/diaconisa'],
  ['missionario', 'Missionário'], ['membro', 'Membro']
];
var PAPEIS = [
  ['administrador', 'Administrador'], ['auxiliar', 'Auxiliar'],
  ['membro', 'Membro']
];
var FORMAS = [['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['cartao', 'Cartão']];
var BATISMO = [['nao', 'Não'], ['sim', 'Sim']];

var estado = {
  token: localStorage.getItem('gc_token') || '',
  usuario: lerGuardado('gc_usuario'),
  igreja: lerGuardado('gc_igreja')
};
var chamadasRede = 0;

function lerGuardado(chave) {
  try { return JSON.parse(localStorage.getItem(chave) || 'null'); }
  catch (e) { return null; }
}
function guardarSessao() {
  if (estado.token) localStorage.setItem('gc_token', estado.token);
  else localStorage.removeItem('gc_token');
  localStorage.setItem('gc_usuario', JSON.stringify(estado.usuario));
  localStorage.setItem('gc_igreja', JSON.stringify(estado.igreja));
}
function ehAdmin() {
  return estado.usuario && estado.usuario.papel === 'administrador';
}
function ehGestor() {
  return estado.usuario &&
    (estado.usuario.papel === 'administrador' ||
     estado.usuario.papel === 'auxiliar');
}
function rotuloDe(lista, valor) {
  for (var i = 0; i < lista.length; i++)
    if (lista[i][0] === valor) return lista[i][1];
  return valor || '';
}

/* ---------- servidor ---------- */
function api(acao, dados) {
  chamadasRede++;
  document.getElementById('barra-rede').hidden = false;
  var corpo = { acao: acao, dados: dados || {} };
  if (estado.token) corpo.token = estado.token;
  /* text/plain evita a pré-verificação (preflight) que o Apps Script
     não responde; o servidor lê o JSON do corpo do mesmo jeito. */
  return fetch(URL_SERVIDOR, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(corpo)
  }).then(function (resp) { return resp.text(); })
    .then(function (texto) {
      var json;
      try { json = JSON.parse(texto); }
      catch (e) { throw new Error('Resposta inesperada do servidor.'); }
      if (!json.ok) {
        var falha = new Error(json.erro || 'O servidor recusou o pedido.');
        falha.ja_cadastrado = !!json.ja_cadastrado;
        throw falha;
      }
      return json;
    })
    .catch(function (e) {
      if (e instanceof TypeError)
        throw new Error('Sem ligação com o servidor. Confira a internet.');
      throw e;
    })
    .then(function (json) { fimRede(); return json; },
          function (e) { fimRede(); throw e; });
}
function fimRede() {
  chamadasRede = Math.max(0, chamadasRede - 1);
  if (!chamadasRede) document.getElementById('barra-rede').hidden = true;
}

/* Rapidez (v1.5.0): cache persistente no aparelho (localStorage), igual
   ao Android. A aba mostra o guardado na hora e atualiza em segundo
   plano; resposta igual nao redesenha (sem piscar nem ficar em branco). */
function chaveCache(acao, dados) {
  var extra = dados && Object.keys(dados).length
    ? '_' + JSON.stringify(dados) : '';
  return 'gc_cache_' + acao + '_' +
    ((estado.usuario && estado.usuario.id) || '') + extra;
}
function guardarCache(acao, dados, json) {
  if (!json || !json.ok) return;
  try {
    var chave = chaveCache(acao, dados);
    localStorage.setItem(chave, JSON.stringify(json));
    localStorage.setItem(chave + '_quando', String(Date.now()));
  } catch (e) { /* aparelho sem espaco: segue sem cache */ }
}
function invalidarCache(acao) {
  try {
    Object.keys(localStorage).forEach(function (chave) {
      if (chave.indexOf('gc_cache_' + acao + '_') === 0)
        localStorage.removeItem(chave);
    });
  } catch (e) {}
}
function buscarComCache(acao, dados, mostrar, aoErro) {
  var guardado = null;
  try { guardado = localStorage.getItem(chaveCache(acao, dados)); }
  catch (e) {}
  var tinhaCache = false;
  if (guardado) {
    try { mostrar(JSON.parse(guardado)); tinhaCache = true; }
    catch (e) {}
  }
  /* Cache fresco (30 s, ex.: acabou de pre-carregar no painel):
     mostra o guardado e nao repete a chamada ao servidor. */
  var quando = 0;
  try {
    quando = Number(localStorage.getItem(
      chaveCache(acao, dados) + '_quando') || 0);
  } catch (e) {}
  if (tinhaCache && Date.now() - quando < 30000) return;
  api(acao, dados).then(function (j) {
    guardarCache(acao, dados, j);
    if (JSON.stringify(j) !== guardado) mostrar(j);
  }).catch(function (e) {
    if (!tinhaCache) (aoErro || erro)(e);
  });
}

/* ---------- peças de tela ---------- */
var app = document.getElementById('app');
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function tela(html) {
  pararOuvir();
  /* Painel do membro enquadrado em uma unica tela, sem rolar; o do
     gestor/administrador fica como antes, rolando (pedido do
     Reginaldo). As outras telas rolam normalmente. */
  var painel = html.indexOf('painel-unico') !== -1;
  app.classList.toggle('painel-app', painel);
  document.body.classList.toggle('painel-sem-rolagem', painel);
  app.innerHTML = html;
  window.scrollTo(0, 0);
  ligarOlhinhos();
  ligarCeps();
}
function aviso(msg) {
  var el = document.getElementById('aviso');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(aviso._t);
  aviso._t = setTimeout(function () { el.hidden = true; }, 4200);
}
function erro(e) { aviso(e.message || String(e)); }
function ocupado(botao, promessa) {
  if (botao) botao.disabled = true;
  return promessa.then(function (r) {
    if (botao) botao.disabled = false;
    return r;
  }, function (e) {
    if (botao) botao.disabled = false;
    throw e;
  });
}
function campo(id, rotulo, tipo, valor, extra) {
  return '<label for="' + id + '">' + esc(rotulo) + '</label>' +
    '<input id="' + id + '" type="' + (tipo || 'text') + '" value="' +
    esc(valor || '') + '" ' + (extra || '') + '>';
}
function campoSenha(id, rotulo) {
  // Olhinho animado: senha visível, olho aberto; escondida, olho fechado.
  return '<label for="' + id + '">' + esc(rotulo) + '</label>' +
    '<div class="campo-senha"><input id="' + id +
    '" type="password" autocomplete="current-password">' +
    '<button type="button" class="olhinho olho-fechado" data-olho="' + id +
    '" aria-label="Mostrar a senha" aria-pressed="false">' +
    '<svg viewBox="0 0 48 36" aria-hidden="true" focusable="false">' +
    '<g class="olho-abertura">' +
    '<path class="olho-forma" d="M3 18 Q24 -2 45 18 Q24 38 3 18 Z"></path>' +
    '<circle class="olho-iris" cx="24" cy="18" r="7"></circle>' +
    '<circle class="olho-pupila" cx="24" cy="18" r="3"></circle>' +
    '</g>' +
    '<path class="olho-palpebra" d="M5 15 Q24 27 43 15"></path>' +
    '<path class="olho-cilios" d="M13 24 l-2 5 M24 27 l0 5 M35 24 l2 5"></path>' +
    '</svg></button></div>';
}
function ligarOlhinhos() {
  var botoes = app.querySelectorAll('[data-olho]');
  Array.prototype.forEach.call(botoes, function (b) {
    b.addEventListener('click', function (ev) { ev.preventDefault();
      var input = document.getElementById(b.getAttribute('data-olho'));
      var visivel = input.type === 'password';
      input.type = visivel ? 'text' : 'password';
      b.classList.toggle('olho-aberto', visivel);
      b.classList.toggle('olho-fechado', !visivel);
      b.setAttribute('aria-pressed', visivel ? 'true' : 'false');
      b.setAttribute('aria-label',
        visivel ? 'Esconder a senha' : 'Mostrar a senha');
      var pos = input.value.length; input.focus(); try { input.setSelectionRange(pos, pos); } catch (e) {}
    });
  });
}
function escolha(id, rotulo, opcoes, atual) {
  var html = '<label for="' + id + '">' + esc(rotulo) + '</label>' +
    '<select id="' + id + '">';
  opcoes.forEach(function (o) {
    html += '<option value="' + esc(o[0]) + '"' +
      (o[0] === atual ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
  });
  return html + '</select>';
}
function valor(id) {
  var el = document.getElementById(id);
  return el ? el.value.trim() : '';
}
function botaoVoltar(destino) {
  return '<button type="button" class="botao-claro" id="btn-voltar">Voltar</button>';
}
function ligarVoltar(fn) {
  document.getElementById('btn-voltar').addEventListener('click', fn);
}
function moeda(v) {
  return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
}
function dataBR(iso) {
  var p = String(iso || '').slice(0, 10).split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : (iso || '');
}
function hojeISO() {
  var d = new Date();
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

/* Endereço com CEP que busca rua/bairro/cidade/estado (ViaCEP). */
function camposEndereco(prefixo, d) {
  d = d || {};
  return campo(prefixo + '-cep', 'CEP', 'tel', d.endereco_cep,
      'inputmode="numeric" maxlength="9" data-cep="' + prefixo + '"') +
    campo(prefixo + '-rua', 'Rua', 'text', d.endereco_rua) +
    campo(prefixo + '-numero', 'Número', 'text', d.endereco_numero) +
    campo(prefixo + '-complemento', 'Complemento', 'text',
      d.endereco_complemento) +
    campo(prefixo + '-bairro', 'Bairro', 'text', d.endereco_bairro) +
    campo(prefixo + '-cidade', 'Cidade', 'text', d.endereco_cidade) +
    campo(prefixo + '-estado', 'Estado', 'text', d.endereco_estado,
      'maxlength="2"');
}
function lerEndereco(prefixo) {
  return {
    endereco_cep: valor(prefixo + '-cep').replace(/[^0-9]/g, ''),
    endereco_rua: valor(prefixo + '-rua'),
    endereco_numero: valor(prefixo + '-numero'),
    endereco_complemento: valor(prefixo + '-complemento'),
    endereco_bairro: valor(prefixo + '-bairro'),
    endereco_cidade: valor(prefixo + '-cidade'),
    endereco_estado: valor(prefixo + '-estado').toUpperCase()
  };
}
function ligarCeps() {
  var ceps = app.querySelectorAll('[data-cep]');
  Array.prototype.forEach.call(ceps, function (input) {
    input.addEventListener('input', function () {
      var digitos = input.value.replace(/[^0-9]/g, '');
      if (digitos.length !== 8) return;
      var prefixo = input.getAttribute('data-cep');
      fetch('https://viacep.com.br/ws/' + digitos + '/json/')
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j.erro) return;
          var por = function (sufixo, v) {
            var el = document.getElementById(prefixo + sufixo);
            if (el && v) el.value = v;
          };
          por('-rua', j.logradouro);
          por('-bairro', j.bairro);
          por('-cidade', j.localidade);
          por('-estado', j.uf);
        }).catch(function () {});
    });
  });
}

/* Foto/imagem reduzida no aparelho antes de enviar. */
function reduzirImagem(arquivo, maxLado, qualidade) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(arquivo);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var escala = Math.min(1, maxLado / Math.max(img.width, img.height));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * escala));
      canvas.height = Math.max(1, Math.round(img.height * escala));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      var q = qualidade || 0.82;
      var dataUrl = canvas.toDataURL('image/jpeg', q);
      while (dataUrl.length > 44000 && q > 0.35) {
        q -= 0.12;
        dataUrl = canvas.toDataURL('image/jpeg', q);
      }
      resolve(dataUrl);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error('Não consegui ler essa imagem.'));
    };
    img.src = url;
  });
}
function copiar(texto, mensagem) {
  function feito() { aviso(mensagem || 'Copiado.'); }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texto).then(feito, function () {
      copiarReserva(texto); feito();
    });
  } else { copiarReserva(texto); feito(); }
}
function copiarReserva(texto) {
  var ta = document.createElement('textarea');
  ta.value = texto;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
}
function compartilhar(texto) {
  if (navigator.share) {
    navigator.share({ text: texto }).catch(function () {});
  } else copiar(texto);
}

/* ---------- Pix ---------- */
function pixCopiaECola(chave, valorPix, nomeIgreja, descricao) {
  function campoPix(id, v) {
    return id + String(v.length).padStart(2, '0') + v;
  }
  function limpar(s, max) {
    s = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9 ]/g, ' ').trim().toUpperCase();
    return s.slice(0, max).trim();
  }
  var nome = limpar(nomeIgreja, 25) || 'IGREJA';
  var conta = campoPix('00', 'BR.GOV.BCB.PIX') +
    campoPix('01', String(chave).trim()) +
    (descricao ? campoPix('02', limpar(descricao, 40)) : '');
  var payload = campoPix('00', '01') + campoPix('26', conta) +
    campoPix('52', '0000') + campoPix('53', '986') +
    (valorPix > 0 ? campoPix('54', valorPix.toFixed(2)) : '') +
    campoPix('58', 'BR') + campoPix('59', nome) +
    campoPix('60', 'BRASIL') + campoPix('62', campoPix('05', '***')) +
    '6304';
  var crc = 0xFFFF;
  for (var i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (var j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xFFFF;
    }
  }
  return payload + crc.toString(16).toUpperCase().padStart(4, '0');
}
function usarQrPixPadrao() {
  if (!estado.igreja) return true;
  var nome = String(estado.igreja.nome || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (nome.indexOf('batista da redencao') >= 0) return true;
  return !String(estado.igreja.chave_pix || '').trim();
}
function mostrarQr(el, conteudo, alt, reserva) {
  el.innerHTML = '';
  try {
    var qr = qrcode(0, 'M');
    qr.addData(conteudo);
    qr.make();
    /* Desenho vetorial (SVG) grande, com margem branca de 4 modulos:
       a imagem antiga era pequena, com margem de 2 modulos, e o CSS
       espremia para 260px borrando as bordas - a camera nao lia. */
    el.innerHTML = qr.createSvgTag({
      cellSize: 10, margin: 40, scalable: true,
      alt: alt || 'QR Code Pix'
    });
  } catch (e) {
    el.innerHTML = '<p>' + (reserva || 'Use o botão Copiar código Pix.') + '</p>';
  }
}

/* ---------- ouvir texto ---------- */
function ouvir(texto) {
  if (!('speechSynthesis' in window)) {
    aviso('Este aparelho não tem leitura de texto.');
    return;
  }
  pararOuvir();
  var fala = new SpeechSynthesisUtterance(texto);
  fala.lang = 'pt-BR';
  var vozes = speechSynthesis.getVoices();
  for (var i = 0; i < vozes.length; i++) {
    if (/^pt/i.test(vozes[i].lang)) { fala.voice = vozes[i]; break; }
  }
  speechSynthesis.speak(fala);
}
function pararOuvir() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}


/* ---------- batismo e certificado (v1.6.0) ---------- */
function camposBatismo(prefixo, quem) {
  quem = quem || {};
  return escolha(prefixo + '-batizado', 'Batizado na igreja local?',
      BATISMO, quem.batizado_na_igreja === 'sim' ? 'sim' : 'nao') +
    campo(prefixo + '-data-batismo', 'Data de batismo', 'date',
      String(quem.data_batismo || '').slice(0, 10));
}
function lerBatismo(prefixo) {
  return {
    batizado_na_igreja: valor(prefixo + '-batizado'),
    data_batismo: valor(prefixo + '-data-batismo')
  };
}
function podeCertificado() {
  var u = estado.usuario || {};
  return u.batizado_na_igreja === 'sim' &&
    !!String(u.data_batismo || '').trim();
}
/* Certificado imprimível: abre a página do certificado e chama a
   impressão do iPhone (imprimir ou salvar em PDF). */
function imprimirCertificado() {
  var janela = window.open('', '_blank');
  api('certificado_batismo', {}).then(function (j) {
    var c = j.certificado || {};
    var ig = c.igreja || {};
    var html = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">' +
      '<title>Certificado de Batismo</title><style>' +
      '@page{size:A4 landscape;margin:18mm}' +
      'body{font-family:Georgia,serif;color:#1B2A3A;text-align:center;' +
      'border:4px double #215F9A;padding:36px 48px;margin:12px}' +
      'h1{color:#215F9A;font-size:34px;margin:8px 0}' +
      '.nome{font-size:30px;font-weight:bold;margin:18px 0}' +
      'p{font-size:18px;line-height:1.5}' +
      '.assinatura{margin-top:56px;font-size:17px}img{max-height:110px}' +
      '@media print{button{display:none}}</style></head><body>' +
      (ig.logo_url ? '<img src="' + esc(ig.logo_url) + '" alt="">' : '') +
      '<h1>Certificado de Batismo</h1><p>Certificamos que</p>' +
      '<div class="nome">' + esc(c.nome || '') + '</div>' +
      '<p>foi batizado(a) nas águas em <b>' + esc(dataBR(c.data_batismo)) +
      '</b>, na <b>' + esc(ig.nome || '') + '</b>.</p>' +
      (ig.endereco ? '<p>' + esc(ig.endereco) + '</p>' : '') +
      '<div class="assinatura">___________________________<br>' +
      esc(c.pastor_presidente || '') + '<br>Pastor presidente</div>' +
      '<p><button onclick="window.print()">Imprimir certificado</button></p>' +
      '</body></html>';
    if (janela) {
      janela.document.open();
      janela.document.write(html);
      janela.document.close();
      janela.focus();
      setTimeout(function () { try { janela.print(); } catch (e) {} }, 400);
    } else {
      /* Janela bloqueada: mostra o certificado na própria tela. */
      tela(html + botaoVoltar());
      ligarVoltar(telaMeusDados);
    }
  }).catch(function (e) {
    if (janela) janela.close();
    erro(e);
  });
}
/* Cadastro novo: o servidor nao envia WhatsApp sozinho. Ele devolve o
   link wa.me do gestor com a mensagem pronta; quem se cadastrou toca e
   envia pelo proprio WhatsApp. O gestor tambem recebe o aviso no
   sininho. */
function oferecerAvisoWhatsApp(json, depois) {
  var avisoWhats = json && json.aviso_whatsapp;
  if (!avisoWhats || !avisoWhats.link) {
    if (depois) depois();
    return;
  }
  var fundo = document.createElement('div');
  fundo.className = 'flutuante-fundo';
  fundo.innerHTML =
    '<div class="flutuante"><h2>Cadastro feito!</h2>' +
    '<p>Quer avisar o gestor no WhatsApp? A mensagem já vai pronta, ' +
    'é só enviar.</p>' +
    '<a class="botao-link botao-verde" target="_blank" rel="noopener" ' +
    'href="' + esc(avisoWhats.link) + '">Avisar no WhatsApp</a>' +
    '<button type="button" class="botao-claro" id="btn-agora-nao">' +
    'Agora não</button></div>';
  document.body.appendChild(fundo);
  fundo.querySelector('#btn-agora-nao').onclick = function () {
    document.body.removeChild(fundo);
    if (depois) depois();
  };
  fundo.querySelector('a').onclick = function () {
    setTimeout(function () {
      if (fundo.parentNode) document.body.removeChild(fundo);
      if (depois) depois();
    }, 300);
  };
}

/* Identidade da igreja em destaque (v1.6.4): logo grande e nome
   grande, centralizados, para a pessoa saber que o aplicativo e o
   da igreja dela. Igreja ainda sem logo: entra a logo do Gestor
   Church, com o nome da igreja em destaque do mesmo jeito. Antes de
   identificar a igreja, so a logo do Gestor Church. */
/* Cidade e endereco completo da igreja a partir dos campos
   cadastrados (rua/numero/complemento/bairro/cidade/estado/CEP).
   Nao depende so do campo pronto 'endereco', que pode estar vazio
   ou incompleto em cadastro antigo: sem isso, na tela Sou membro
   aparecia so o nome da igreja, sem cidade nem endereco. */
function cidadeIgrejaTexto(ig) {
  ig = ig || {};
  var cidade = String(ig.endereco_cidade || '').trim();
  var uf = String(ig.endereco_estado || '').trim();
  if (!cidade) return uf;
  return cidade + (uf ? '/' + uf : '');
}
function enderecoCompletoIgrejaTexto(ig) {
  ig = ig || {};
  var rua = String(ig.endereco_rua || '').trim();
  var num = String(ig.endereco_numero || '').trim();
  var comp = String(ig.endereco_complemento || '').trim();
  var bairro = String(ig.endereco_bairro || '').trim();
  var cidade = String(ig.endereco_cidade || '').trim();
  var uf = String(ig.endereco_estado || '').trim();
  var cep = String(ig.endereco_cep || '').replace(/[^0-9]/g, '');
  if (!rua && !num && !comp && !bairro && !cidade && !uf && !cep)
    return String(ig.endereco || '').trim();
  var end = rua;
  if (num) end += (end ? ', ' : '') + 'n\u00ba ' + num;
  if (comp) end += (end ? ' - ' : '') + comp;
  if (bairro) end += (end ? ', ' : '') + bairro;
  if (cidade) end += (end ? ', ' : '') + cidade + (uf ? '/' + uf : '');
  else if (uf) end += (end ? ', ' : '') + uf;
  if (cep.length === 8) cep = cep.slice(0, 5) + '-' + cep.slice(5);
  if (cep) end += (end ? ' - CEP ' : 'CEP ') + cep;
  return end;
}
/* Abaixo do nome da igreja: cidade em destaque e endereco completo. */
function cidadeEnderecoIgrejaHtml(ig) {
  var cidade = cidadeIgrejaTexto(ig);
  var endereco = enderecoCompletoIgrejaTexto(ig);
  return (cidade ? '<p class="cidade-igreja">' + esc(cidade) + '</p>' : '') +
    (endereco ? '<p class="cinza centro endereco-igreja">' +
      esc(endereco) + '</p>' : '');
}
/* Tocar no nome da igreja abre a localizacao no mapa (v1.6.34), pelo
   endereco cadastrado dela. Sem endereco cadastrado, o nome fica sem
   link, como antes. No iPhone abre o Mapas da Apple. */
function linkLocalizacaoIgreja(ig) {
  ig = ig || {};
  var endereco = enderecoCompletoIgrejaTexto(ig);
  if (!endereco) return '';
  var nome = String(ig.nome || '').trim();
  var busca = nome ? nome + ', ' + endereco : endereco;
  return 'https://maps.apple.com/?q=' + encodeURIComponent(busca);
}
function nomeIgrejaHtml(ig) {
  ig = ig || {};
  var nome = esc(ig.nome || 'Gestor Church');
  var link = linkLocalizacaoIgreja(ig);
  if (!link) return nome;
  return '<a class="nome-igreja-localizacao" target="_blank" ' +
    'rel="noopener" aria-label="Abrir localização da igreja no mapa" ' +
    'href="' + esc(link) + '">' + nome + '</a>';
}
function identidadeIgrejaHtml(ig) {
  ig = ig || {};
  var logo = ig.logo_url || 'icons/logo-gestor-church.png';
  return '<div class="identidade-igreja">' +
    '<img class="logo-igreja-destaque" src="' + esc(logo) + '" alt="">' +
    (ig.nome ? '<div class="nome-igreja-destaque">' + nomeIgrejaHtml(ig) +
      '</div>' : '') + '</div>';
}

/* ---------- entrada ---------- */
function instaladoNaTelaInicial() {
  return window.navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
}
function telaInicial() {
  var params = new URLSearchParams(location.search);
  var convite = params.get('convite');
  /* QR do convite leva o link curto (?c=XXXXXX, so o fim do codigo)
     para o desenho ficar menos denso e a camera reconhecer. */
  if (!convite && params.get('c')) {
    var curto = params.get('c').trim().toUpperCase();
    convite = /^[A-Z0-9]{6}$/.test(curto) ? 'CONVITE-' + curto : curto;
  }
  /* QR Code do convite abre este mesmo link em qualquer celular:
     Android cai na tela de baixar/abrir o aplicativo, iPhone cai
     direto no cadastro. */
  if (convite && (params.get('android') ||
      /Android/i.test(navigator.userAgent))) {
    telaConviteAndroid(convite); return;
  }
  if (convite) { telaSouMembro(convite); return; }
  tela(
    '<img class="logo-app" src="icons/logo-gestor-church.png" ' +
    'alt="Gestor Church">' +
    '<h1 class="centro">Gestor Church</h1>' +
    '<button type="button" id="btn-igreja">Sou Igreja</button>' +
    '<button type="button" id="btn-membro">Sou membro</button>' +
    '<button type="button" class="botao-claro" id="btn-entrar">Entrar</button>' +
    (instaladoNaTelaInicial() ? '' :
      '<p class="cinza centro">Para instalar no iPhone: toque em ' +
      'Compartilhar e depois em Adicionar à Tela de Início.</p>')
  );
  document.getElementById('btn-igreja').onclick = telaCadastrarIgreja;
  document.getElementById('btn-membro').onclick = function () {
    telaSouMembro('');
  };
  document.getElementById('btn-entrar').onclick = telaEntrar;
}
function telaConviteAndroid(codigo) {
  tela('<div id="igreja-convite">' + identidadeIgrejaHtml(null) + '</div>' +
    '<p class="cinza centro">Baixe o aplicativo Gestor Church para ' +
    'fazer seu cadastro nesta igreja.</p>' +
    '<a class="botao-link botao-verde" href="https://github.com/ibraepitacio/Gestor-Church/releases/latest/download/GestorChurch.apk">Android: baixar o aplicativo</a>' +
    '<a class="botao-link" href="gestorchurch://convite?codigo=' +
    encodeURIComponent(codigo) + '">Já tenho o aplicativo: fazer meu cadastro</a>' +
    '<button type="button" class="botao-claro" id="btn-cadastro-aqui">' +
    'Fazer cadastro aqui mesmo</button>');
  document.getElementById('btn-cadastro-aqui').onclick = function () {
    telaSouMembro(codigo);
  };
  api('igreja_por_convite', { codigo_convite: codigo }).then(function (j) {
    var area = document.getElementById('igreja-convite');
    if (area) area.innerHTML = identidadeIgrejaHtml(j.igreja) +
      cidadeEnderecoIgrejaHtml(j.igreja);
  }).catch(function () {});
}

function entrarComSessao(json) {
  estado.token = json.token;
  estado.usuario = json.usuario;
  estado.igreja = json.igreja;
  guardarSessao();
  telaPainel();
  oferecerAvisoWhatsApp(json);
}
/* Cadastro terminado (ou e-mail que ja tinha cadastro): nao guarda
   sessao nem abre o painel; vai direto para a tela de login com o
   e-mail preenchido. Sem isso, um erro depois de gravar fazia a pessoa
   tentar cadastrar de novo e ouvir que o e-mail ja existia. */
function irParaLoginAposCadastro(emailCadastro, mensagem) {
  estado.token = '';
  estado.usuario = null;
  estado.igreja = null;
  guardarSessao();
  telaEntrar(emailCadastro || '', mensagem || '');
}
function erroCadastroJaFeito(e) {
  if (e && e.ja_cadastrado) return true;
  var t = String((e && e.message) || e || '').toLowerCase();
  return t.indexOf('existe cadastro') >= 0 ||
    t.indexOf('cadastro ja feito') >= 0 ||
    t.indexOf('cadastro já feito') >= 0 ||
    t.indexOf('ja cadastrado') >= 0 || t.indexOf('já cadastrado') >= 0;
}
function telaEntrar(emailPreenchido, mensagem) {
  tela(
    '<h1>Entrar</h1>' +
    (mensagem ? '<p class="cinza">' + esc(mensagem) + '</p>' : '') +
    campo('email', 'E-mail', 'email', emailPreenchido || '',
      'autocomplete="email"') +
    campoSenha('senha', 'Senha') +
    '<button type="button" id="btn-entrar">Entrar</button>' +
    '<button type="button" class="botao-claro" id="btn-esqueci">' +
    'Esqueci minha senha</button>' + botaoVoltar()
  );
  ligarVoltar(telaInicial);
  document.getElementById('btn-esqueci').onclick = telaEsqueciSenha;
  document.getElementById('btn-entrar').onclick = function () {
    var b = this;
    ocupado(b, api('entrar', {
      email: valor('email'), senha: valor('senha')
    })).then(entrarComSessao).catch(erro);
  };
}
function telaEsqueciSenha() {
  tela(
    '<h1>Esqueci minha senha</h1>' +
    campo('email', 'E-mail', 'email', '', 'autocomplete="email"') +
    '<button type="button" id="btn-codigo">Receber código por e-mail</button>' +
    campo('codigo', 'Código de 6 números', 'tel', '',
      'inputmode="numeric" maxlength="6"') +
    campoSenha('nova-senha', 'Nova senha') +
    campoSenha('confirma-senha', 'Confirmar nova senha') +
    '<button type="button" class="botao-verde" id="btn-trocar">' +
    'Trocar senha</button>' + botaoVoltar()
  );
  ligarVoltar(telaEntrar);
  document.getElementById('btn-codigo').onclick = function () {
    ocupado(this, api('pedir_codigo', {
      destino: valor('email'), canal: 'email', finalidade: 'senha'
    })).then(function (j) { aviso(j.mensagem || 'Código enviado.'); })
      .catch(erro);
  };
  document.getElementById('btn-trocar').onclick = function () {
    if (valor('nova-senha') !== valor('confirma-senha')) {
      aviso('As senhas não conferem.');
      return;
    }
    ocupado(this, api('redefinir_senha', {
      email: valor('email'),
      destino_autenticacao: valor('email'),
      codigo_autenticacao: valor('codigo'),
      nova_senha: valor('nova-senha')
    })).then(function () {
      aviso('Senha trocada. Agora é só entrar.');
      telaEntrar();
    }).catch(erro);
  };
}

/* ---------- cadastro de membro (sem função) ---------- */
function telaSouMembro(codigo) {
  // Pelo link, a igreja ja vem puxada automaticamente: sem campo
  // de codigo para digitar.
  tela(
    '<h1>Sou membro</h1>' +
    (codigo ? '<p class="cinza">Convite recebido! Confira a sua ' +
      'igreja abaixo.</p>'
      : campo('codigo-convite', 'Código de convite da igreja', 'text', '')) +
    // Conferencia visual, nao botao forte: a igreja e puxada
    // automaticamente e esta faixa so chama para conferir abaixo.
    '<p class="conferencia-igreja" aria-hidden="true">' +
    'Verifique se é sua igreja 👇</p>' +
    '<div id="igreja-convite">' + identidadeIgrejaHtml(null) +
    '</div>' + botaoVoltar()
  );
  ligarVoltar(telaInicial);
  function conferir() {
    var cod = (codigo || valor('codigo-convite')).trim().toUpperCase();
    if (!cod) { aviso('Digite o código de convite.'); return; }
    api('igreja_por_convite', { codigo_convite: cod })
      .then(function (j) {
        var area = document.getElementById('igreja-convite');
        area.innerHTML =
          identidadeIgrejaHtml(j.igreja) +
          cidadeEnderecoIgrejaHtml(j.igreja) +
          '<button type="button" class="botao-verde" id="btn-minha-igreja">' +
          'Cadastrar esta é minha Igreja</button>';
        document.getElementById('btn-minha-igreja').onclick = function () {
          telaCadastrarMembro(cod, j.igreja);
        };
      }).catch(erro);
  }
  if (codigo) {
    conferir();
  } else {
    // Codigo manual completo (CONVITE-XXXXXX) puxa a igreja sozinho,
    // sem precisar tocar em botao nenhum.
    var campoCodigo = document.getElementById('codigo-convite');
    var ultimoCodigoBuscado = '';
    if (campoCodigo) campoCodigo.addEventListener('input', function () {
      var digitado = campoCodigo.value.trim().toUpperCase();
      if (/^CONVITE-[A-Z0-9]{6}$/.test(digitado) &&
          digitado !== ultimoCodigoBuscado) {
        ultimoCodigoBuscado = digitado;
        conferir();
      }
    });
  }
}
function telaCadastrarMembro(codigoConvite, igrejaConvite) {
  tela(
    '<h1>Meu cadastro</h1>' +
    identidadeIgrejaHtml(igrejaConvite) +
    campo('nome', 'Nome completo') +
    campo('telefone', 'Telefone com DDD', 'tel') +
    campo('email', 'E-mail', 'email', '', 'autocomplete="email"') +
    campo('nascimento', 'Nascimento', 'date') +
    camposEndereco('end', {}) +
    escolha('atividade', 'Atividade', ATIVIDADES, 'louvor') +
    campo('cpf', 'CPF (opcional)', 'tel', '', 'inputmode="numeric"') +
    campo('rg', 'RG (opcional)') +
    '<p>CPF e RG podem ser preenchidos depois em Meus dados.</p>' +
    camposBatismo('mb', {}) +
    campoSenha('senha', 'Senha') +
    campoSenha('confirma-senha', 'Confirmar senha') +
    '<button type="button" class="botao-verde" id="btn-cadastrar">' +
    'Cadastrar</button>' + botaoVoltar()
  );
  ligarVoltar(function () { telaSouMembro(codigoConvite); });
  document.getElementById('btn-cadastrar').onclick = function () {
    var cpfNumeros = valor('cpf').replace(/[^0-9]/g, '');
    if (cpfNumeros && cpfNumeros.length !== 11) {
      aviso('Digite o CPF com 11 números ou deixe em branco.');
      return;
    }
    if (valor('senha') !== valor('confirma-senha')) {
      aviso('As senhas não conferem.');
      return;
    }
    var dados = {
      codigo_convite: codigoConvite,
      nome: valor('nome'), telefone: valor('telefone'),
      email: valor('email'), nascimento: valor('nascimento'),
      atividade: valor('atividade'),
      cpf: cpfNumeros, rg: valor('rg'), senha: valor('senha')
    };
    Object.assign(dados, lerEndereco('end'));
    Object.assign(dados, lerBatismo('mb'));
    var emailCadastro = dados.email;
    ocupado(this, api('cadastrar_membro', dados))
      .then(function (json) {
        // Terminou o cadastro: transfere para a tela de login.
        oferecerAvisoWhatsApp(json, function () {
          irParaLoginAposCadastro(emailCadastro,
            'Seja bem-vindo(a)! Cadastro feito. Agora é só entrar com seu e-mail e senha.');
        });
      }).catch(function (e) {
        if (erroCadastroJaFeito(e))
          irParaLoginAposCadastro(emailCadastro,
            'Seu cadastro já está feito. Agora é só entrar com seu ' +
            'e-mail e senha.');
        else erro(e);
      });
  };
}

/* ---------- cadastro da igreja ---------- */
function telaCadastrarIgreja() {
  tela(
    '<h1>Cadastrar igreja</h1>' +
    '<h2>Igreja</h2>' +
    campo('ig-nome', 'Nome da igreja') +
    campo('ig-telefone', 'Telefone', 'tel') +
    campo('ig-email', 'E-mail', 'email') +
    camposEndereco('ig', {}) +
    campo('ig-cnpj', 'CNPJ') +
    campo('ig-chave-pix', 'Chave Pix') +
    campo('codigo-matriz', 'Código da matriz (só filial)') +
    '<h2>Pastor responsável</h2>' +
    campo('pa-nome', 'Nome completo') +
    campo('pa-telefone', 'Telefone com DDD', 'tel') +
    campo('pa-email', 'E-mail', 'email', '', 'autocomplete="email"') +
    campo('pa-nascimento', 'Nascimento', 'date') +
    camposEndereco('pa', {}) +
    escolha('pa-funcao', 'Função eclesiástica',
      [['pastor', 'Pastor'], ['pastora', 'Pastora']], 'pastor') +
    escolha('pa-atividade', 'Atividade', ATIVIDADES, 'louvor') +
    campo('pa-cpf', 'CPF', 'tel', '', 'inputmode="numeric"') +
    campo('pa-rg', 'RG') +
    camposBatismo('pa', {}) +
    campoSenha('pa-senha', 'Senha') +
    campoSenha('pa-confirma', 'Confirmar senha') +
    '<button type="button" id="btn-codigo">Receber código por e-mail</button>' +
    campo('codigo', 'Código de 6 números', 'tel', '',
      'inputmode="numeric" maxlength="6"') +
    '<button type="button" class="botao-verde" id="btn-cadastrar">' +
    'Cadastrar igreja</button>' + botaoVoltar()
  );
  ligarVoltar(telaInicial);
  document.getElementById('btn-codigo').onclick = function () {
    ocupado(this, api('pedir_codigo', {
      destino: valor('pa-email'), canal: 'email', finalidade: 'cadastro'
    })).then(function (j) { aviso(j.mensagem || 'Código enviado.'); })
      .catch(erro);
  };
  document.getElementById('btn-cadastrar').onclick = function () {
    if (valor('pa-senha') !== valor('pa-confirma')) {
      aviso('As senhas não conferem.');
      return;
    }
    var igreja = {
      nome: valor('ig-nome'), telefone: valor('ig-telefone'),
      email: valor('ig-email'), cnpj: valor('ig-cnpj'),
      chave_pix: valor('ig-chave-pix')
    };
    Object.assign(igreja, lerEndereco('ig'));
    var pastor = {
      nome: valor('pa-nome'), telefone: valor('pa-telefone'),
      email: valor('pa-email'), nascimento: valor('pa-nascimento'),
      funcao: valor('pa-funcao'), atividade: valor('pa-atividade'),
      cpf: valor('pa-cpf'), rg: valor('pa-rg'), senha: valor('pa-senha')
    };
    Object.assign(pastor, lerEndereco('pa'));
    Object.assign(pastor, lerBatismo('pa'));
    var emailPastor = pastor.email;
    ocupado(this, api('cadastrar_igreja', {
      igreja: igreja, pastor: pastor,
      codigo_matriz: valor('codigo-matriz'),
      destino_autenticacao: valor('pa-email'),
      codigo_autenticacao: valor('codigo')
    })).then(function (json) {
      // Mostra os codigos e transfere para a tela de login.
      var nova = json.igreja || {};
      tela(
        '<h1>Igreja cadastrada!</h1>' +
        '<p>Código da matriz: <b>' + esc(nova.codigo_matriz || '') +
        '</b></p>' +
        '<p>Código de convite dos membros: <b>' +
        esc(nova.codigo_convite || '') + '</b></p>' +
        '<p class="cinza">Guarde os dois. Agora é só entrar.</p>' +
        '<button type="button" class="botao-verde" id="btn-ir-entrar">' +
        'Ir para Entrar</button>'
      );
      document.getElementById('btn-ir-entrar').onclick = function () {
        oferecerAvisoWhatsApp(json, function () {
          irParaLoginAposCadastro(emailPastor,
            'Seja bem-vindo(a)! Igreja cadastrada. Agora é só entrar com seu e-mail e senha.');
        });
      };
    }).catch(function (e) {
      if (erroCadastroJaFeito(e))
        irParaLoginAposCadastro(emailPastor,
          'Seu cadastro já está feito. Agora é só entrar com seu ' +
          'e-mail e senha.');
      else erro(e);
    });
  };
}

/* ---------- painel ---------- */
function avisosVistos() {
  try {
    return JSON.parse(localStorage.getItem(
      'gc_avisos_vistos_' + (estado.usuario && estado.usuario.id)) || '[]');
  } catch (e) { return []; }
}
function avisoVisivel(a) {
  if (!a) return false;
  if (a.destino === 'administradores' && !ehAdmin()) return false;
  /* Boas-vindas pessoal (v1.6.33): destino 'usuario:<id>' so aparece
     para a propria pessoa do cadastro. */
  if (String(a.destino || '').indexOf('usuario:') === 0 &&
      (!estado.usuario ||
       a.destino !== 'usuario:' + estado.usuario.id)) return false;
  return !!((a.titulo || '').trim() || (a.texto || '').trim() ||
    (a.imagem || '').trim() || (a.link_whatsapp || '').trim());
}
function avisoBoasVindasPessoal(a) {
  return !!(a && estado.usuario &&
    a.destino === 'usuario:' + estado.usuario.id);
}
function avisoContaNoSininho(a) {
  if (!avisoVisivel(a)) return false;
  return !a.autor_id || !estado.usuario ||
    String(a.autor_id) !== String(estado.usuario.id);
}
function marcarAvisosVistos(ids) {
  var vistos = avisosVistos();
  ids.forEach(function (id) {
    if (vistos.indexOf(id) < 0) vistos.push(id);
  });
  localStorage.setItem(
    'gc_avisos_vistos_' + (estado.usuario && estado.usuario.id),
    JSON.stringify(vistos.slice(-200)));
}
function redesHtml() {
  var ig = estado.igreja || {};
  var redes = [
    ['Facebook', ig.rede_facebook], ['Instagram', ig.rede_instagram],
    ['YouTube', ig.rede_youtube], ['TikTok', ig.rede_tiktok],
    ['WhatsApp', ig.rede_whatsapp ?
      'https://wa.me/' + String(ig.rede_whatsapp).replace(/[^0-9]/g, '') : '']
  ].filter(function (r) { return r[1]; });
  if (!redes.length) return '';
  return '<div class="redes">' + redes.map(function (r) {
    return '<a class="rede-' + r[0].toLowerCase() + '" href="' +
      esc(r[1]) + '" target="_blank" rel="noopener">' +
      esc(r[0]) + '</a>';
  }).join('') + '</div>';
}

/* CPF/RG sao opcionais no cadastro, mas quem ainda nao preencheu fica
   sendo lembrado ate completar: aviso fixo no painel e item permanente
   no sininho (no iPhone nao ha notificacao sozinha da PWA). Some ao
   preencher os dois em Meus dados. */
function faltaCpf() {
  var u = estado.usuario || {};
  return String(u.cpf || '').replace(/[^0-9]/g, '').length !== 11;
}
function faltaRg() {
  var u = estado.usuario || {};
  return !String(u.rg || '').trim();
}
function cadastroIncompleto() { return faltaCpf() || faltaRg(); }
function textoCadastroIncompleto() {
  if (faltaCpf() && faltaRg())
    return 'Complete seu cadastro: faltam seu CPF e seu RG.';
  if (faltaCpf()) return 'Complete seu cadastro: falta seu CPF.';
  return 'Complete seu cadastro: falta seu RG.';
}
function lembreteCadastroHtml() {
  if (!cadastroIncompleto()) return '';
  return '<div class="lembrete-cadastro" role="alert">' +
    '<p><b>🔔 ' + esc(textoCadastroIncompleto()) + '</b></p>' +
    '<button type="button" class="botao-verde" ' +
    'id="btn-completar-cadastro">Completar cadastro</button></div>';
}
function ligarLembreteCadastro() {
  var btn = document.getElementById('btn-completar-cadastro');
  if (btn) btn.onclick = telaMeusDados;
}
/* Sobre o sistema: nome, versao, fundacao e descricao, aberto pelo
   rodape clicavel do painel (pedido do Reginaldo). */
function telaSobreSistema() {
  tela(
    '<h1>Sobre o sistema</h1>' +
    '<div class="sobre-sistema">' +
    '<p class="sobre-nome">Gestor Church</p>' +
    '<p class="cinza">Versão v' + VERSAO_PROGRAMA +
    ' · desde ' + FUNDACAO + '</p>' +
    '<p>Sistema de gestão e cadastro de membros da igreja: ' +
    'igreja e filiais, membros e carteirinha, células, avisos e ' +
    'atividades, dízimo, oferta e fluxo de caixa, no mesmo ' +
    'aplicativo para a gestão e para os membros.</p></div>' +
    botaoVoltar()
  );
  ligarVoltar(telaPainel);
}
function telaPainel() {
  var u = estado.usuario || {};
  var ig = estado.igreja || {};
  tela(
    '<div class="' + (ehGestor() ? 'painel-gestor' : 'painel-unico') + '">' +
    '<div class="topo-painel">' +
    '<img class="logo-igreja-destaque" src="' +
    esc(ig.logo_url || 'icons/logo-gestor-church.png') + '" alt="">' +
    '<h1>' + nomeIgrejaHtml(ig) + '</h1>' +
    '<button type="button" class="sininho" id="btn-sininho" ' +
    'aria-label="Avisos">🔔<span class="contador" id="contador-avisos" ' +
    'hidden></span></button></div>' +
    /* Identidade simetrica: foto no centro, cargo eclesiastico
       centralizado acima do nome (pedido do Reginaldo). */
    '<div class="identidade-usuario">' + (u.foto_url ?
      '<img class="foto-perfil foto-painel" src="' + esc(u.foto_url) +
      '" alt="">' : '') +
    (rotuloDe(FUNCOES, u.funcao) ?
      '<p class="cargo-usuario">' + esc(rotuloDe(FUNCOES, u.funcao)) +
      '</p>' : '') +
    '<p class="nome-usuario"><b>' + esc(u.nome || '') + '</b></p>' +
    /* Atribuicao de atividade embaixo do nome, so para quem tem
       (pedido do Reginaldo). */
    (u.atividade ? '<p class="atividade-usuario">' +
      esc(rotuloDe(ATIVIDADES, u.atividade)) + '</p>' : '') +
    '</div>' +
    lembreteCadastroHtml() +
    redesHtml() +
    '<div class="linha-botoes">' +
    '<button type="button" class="botao-verde" id="btn-dizimo">Dízimo</button>' +
    '<button type="button" id="btn-oferta">Oferta</button></div>' +
    (ehGestor() ?
      '<button type="button" class="botao-claro" id="btn-convidar">' +
      'Convidar membros</button>' : '') +
    '<button type="button" class="botao-claro" id="btn-historico">' +
    'Histórico do dízimo</button>' +
    '<button type="button" class="botao-claro" id="btn-meus-dados">' +
    'Meus dados</button>' +
    '<button type="button" class="botao-claro" id="btn-aniversariantes">' +
    'Aniversariantes do mês</button>' +
    '<button type="button" class="botao-claro" id="btn-celulas">' +
    'Células</button>' +
    (ehGestor() ?
      '<button type="button" class="botao-claro" id="btn-avisos">' +
      'Avisos e atividades</button>' +
      '<button type="button" class="botao-claro" id="btn-financas">' +
      'Fluxo de caixa</button>' : '') +
    (ehAdmin() ?
      '<button type="button" class="botao-claro" id="btn-membros">' +
      'Membros</button>' +
      '<button type="button" class="botao-claro" id="btn-dados-igreja">' +
      'Dados da igreja</button>' : '') +
    '<button type="button" class="botao-claro" id="btn-sair">Sair</button>' +
    '<div class="canto-inferior">' +
    '<button type="button" class="botao-claro" id="btn-historia">' +
    'Nossa História</button>' +
    '<button type="button" class="botao-claro" id="btn-visao">' +
    'Nossa Visão e Missão</button></div></div>' +
    /* Rodape clicavel: "Sobre o sistema" bem clarinho na parte
       inferior, abrindo nome, versao, fundacao e descricao. */
    '<button type="button" class="rodape-marca" id="btn-sobre-sistema">' +
    'Sobre o sistema</button>'
  );
  var ligar = function (id, fn) {
    var el = document.getElementById(id);
    if (el) el.onclick = fn;
  };
  ligar('btn-sininho', telaAvisos);
  ligar('btn-sobre-sistema', telaSobreSistema);
  ligarLembreteCadastro();
  if (cadastroIncompleto()) {
    var contadorInicial = document.getElementById('contador-avisos');
    if (contadorInicial) {
      contadorInicial.textContent = '1';
      contadorInicial.hidden = false;
    }
  }
  ligar('btn-dizimo', function () { telaDizimoOferta('dizimo'); });
  ligar('btn-oferta', function () { telaDizimoOferta('oferta'); });
  ligar('btn-convidar', telaConvidar);
  ligar('btn-historico', telaHistorico);
  ligar('btn-meus-dados', telaMeusDados);
  ligar('btn-aniversariantes', telaAniversariantes);
  ligar('btn-celulas', telaCelulas);
  ligar('btn-avisos', telaPostarAviso);
  ligar('btn-financas', telaFluxoCaixa);
  ligar('btn-membros', telaMembros);
  ligar('btn-dados-igreja', telaDadosIgreja);
  ligar('btn-visao', telaVisaoMissao);
  ligar('btn-historia', telaHistoria);
  ligar('btn-sair', function () {
    estado.token = '';
    estado.usuario = null;
    estado.igreja = null;
    guardarSessao();
    telaInicial();
  });
  atualizarPainel();
}
var ultimoPreCarregamento = 0;
function atualizarPainel() {
  // Uma chamada so pre-carrega todas as abas no cache do aparelho.
  var agora = Date.now();
  if (agora - ultimoPreCarregamento < 60000) return;
  ultimoPreCarregamento = agora;
  api('painel_completo', {}).then(function (j) {
    guardarCache('listar_avisos', {}, j.avisos);
    guardarCache('listar_celulas', {}, j.celulas);
    guardarCache('ler_textos', {}, j.textos);
    guardarCache('aniversariantes',
      { mes: new Date().getMonth() + 1 }, j.aniversariantes);
    guardarCache('historico_dizimo', {}, j.historico);
    guardarCache('minha_carteirinha', {}, j.carteirinha);
    guardarCache('listar_membros', {}, j.membros);
    guardarCache('listar_igrejas', {}, j.igrejas);
    var hoje = new Date();
    guardarCache('fluxo_caixa',
      { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 }, j.fluxo);
    guardarCache('relatorio_mes',
      { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 }, j.relatorio);
    Object.keys(j.mensagens_por_celula || {}).forEach(function (celulaId) {
      guardarCache('ler_mensagem_celula', { celula_id: celulaId },
        j.mensagens_por_celula[celulaId]);
    });
    Object.keys(j.membros_por_celula || {}).forEach(function (celulaId) {
      guardarCache('listar_membros_celula', { celula_id: celulaId },
        j.membros_por_celula[celulaId]);
    });
    var perfil = j.perfil || {};
    var mudou = JSON.stringify(perfil.igreja) !==
        JSON.stringify(estado.igreja) ||
      JSON.stringify(perfil.usuario) !== JSON.stringify(estado.usuario);
    if (perfil.usuario) estado.usuario = perfil.usuario;
    if (perfil.igreja) estado.igreja = perfil.igreja;
    guardarSessao();
    var avisos = (j.avisos && j.avisos.avisos) || [];
    var vistos = avisosVistos();
    var novos = avisos.filter(function (a) {
      return avisoContaNoSininho(a) && vistos.indexOf(a.id) < 0;
    });
    var contador = document.getElementById('contador-avisos');
    if (contador) {
      var totalSininho = novos.length + (cadastroIncompleto() ? 1 : 0);
      contador.textContent = totalSininho;
      contador.hidden = !totalSininho;
    }
    var flutuante = novos.filter(function (a) {
      return !ehGestor() || avisoBoasVindasPessoal(a);
    })[0];
    if (flutuante) mostrarAvisoFlutuante(flutuante);
    if (mudou && document.getElementById('btn-sininho')) telaPainel();
  }).catch(function () {
    // Servidor antigo sem painel_completo: caminho anterior.
    ultimoPreCarregamento = 0;
    api('meu_perfil', {}).then(function (j) {
      estado.usuario = j.usuario;
      estado.igreja = j.igreja;
      guardarSessao();
    }).catch(function () {});
  });
}
function mostrarAvisoFlutuante(avisoNovo) {
  var fundo = document.createElement('div');
  fundo.className = 'flutuante-fundo';
  fundo.innerHTML =
    '<div class="flutuante"><h2>' +
    esc(avisoNovo.titulo || 'Aviso') + '</h2>' +
    (avisoNovo.texto ? '<p>' + esc(avisoNovo.texto) + '</p>' : '') +
    (avisoNovo.link_whatsapp && avisoBoasVindasPessoal(avisoNovo) ?
      '<a class="botao-link botao-verde" target="_blank" rel="noopener" ' +
      'href="' + esc(avisoNovo.link_whatsapp) + '">' +
      'Falar com a igreja no WhatsApp</a>' : '') +
    (avisoNovo.imagem ?
      '<img class="imagem-aviso" src="' + esc(avisoNovo.imagem) + '" alt="">' :
      '') +
    '<button type="button" id="btn-fechar-flutuante">Fechar</button></div>';
  document.body.appendChild(fundo);
  fundo.querySelector('#btn-fechar-flutuante').onclick = function () {
    marcarAvisosVistos([avisoNovo.id]);
    document.body.removeChild(fundo);
    telaPainel();
  };
}

/* ---------- dízimo / oferta ---------- */
function telaDizimoOferta(tipo) {
  var dizimo = tipo === 'dizimo';
  var qrPadrao = usarQrPixPadrao();
  tela(
    '<h1>' + (dizimo ? 'Dízimo' : 'Oferta') + '</h1>' +
    (qrPadrao ?
      '<div id="area-qr-padrao"><p><b>Pague no Pix da igreja:</b></p>' +
      '<div class="qr" id="qr-padrao"></div>' +
      '<p class="cinza">Confira o beneficiário no banco e digite o valor ' +
      'do ' + (dizimo ? 'dízimo' : 'oferta') + ' ao pagar.</p>' +
      '<button type="button" id="btn-copiar-padrao">Copiar código Pix</button>' +
      '</div>' : '') +
    campo('valor', 'Valor (R$)', 'text', '',
      'inputmode="decimal" placeholder="0,00"') +
    escolha('forma', 'Forma', FORMAS, 'pix') +
    '<button type="button" class="' + (dizimo ? 'botao-verde' : '') +
    '" id="btn-lancar">' + (dizimo ? 'Dizimar' : 'Ofertar') + '</button>' +
    '<div id="resultado"></div>' + botaoVoltar()
  );
  ligarVoltar(telaPainel);
  if (qrPadrao) {
    mostrarQr(document.getElementById('qr-padrao'), PIX_QR_PADRAO);
    document.getElementById('btn-copiar-padrao').onclick = function () {
      copiar(PIX_QR_PADRAO, 'Código Pix copiado.');
    };
    document.getElementById('forma').onchange = function () {
      document.getElementById('area-qr-padrao').style.display =
        this.value === 'pix' ? '' : 'none';
    };
  }
  document.getElementById('btn-lancar').onclick = function () {
    var valorPix = parseFloat(valor('valor').replace(/\./g, '')
      .replace(',', '.'));
    if (!valorPix || valorPix <= 0) { aviso('Informe o valor.'); return; }
    var forma = valor('forma');
    ocupado(this, api('lancar', {
      tipo: tipo, valor: valorPix, forma: forma, data: hojeISO()
    })).then(function (j) {
      var area = document.getElementById('resultado');
      var html = '<p><b>' + (dizimo ? 'Dízimo' : 'Oferta') + ' de ' +
        moeda(valorPix) + ' registrado. Deus abençoe!</b></p>';
      if (forma === 'pix' && qrPadrao) {
        html += '<p>Use o QR Code acima ou o botão Copiar código Pix ' +
          'para pagar no banco.</p>';
      } else if (forma === 'pix') {
        var chave = estado.igreja && estado.igreja.chave_pix;
        if (!chave) {
          html += '<p>A igreja ainda não cadastrou a chave Pix.</p>';
        } else {
          html += '<p><b>Pague no Pix da igreja:</b></p>' +
            '<div class="qr" id="qr-gerado"></div>' +
            '<button type="button" id="btn-copiar-gerado">' +
            'Copiar código Pix</button>';
        }
      }
      if (dizimo && j.numero_aviso_pix) {
        html += '<button type="button" class="botao-verde" ' +
          'id="btn-avisar-whats">Avisar pelo WhatsApp</button>';
      }
      area.innerHTML = html;
      if (forma === 'pix' && !qrPadrao &&
          estado.igreja && estado.igreja.chave_pix) {
        var copia = pixCopiaECola(estado.igreja.chave_pix, valorPix,
          estado.igreja.nome, dizimo ? 'Dízimo' : 'Oferta');
        mostrarQr(document.getElementById('qr-gerado'), copia);
        document.getElementById('btn-copiar-gerado').onclick = function () {
          copiar(copia, 'Código Pix copiado.');
        };
      }
      var btnWhats = document.getElementById('btn-avisar-whats');
      if (btnWhats) {
        btnWhats.onclick = function () {
          var msg = 'Olá! Sou ' + estado.usuario.nome +
            ' e acabei de dizimar ' + moeda(valorPix) + ' via Pix.';
          window.open('https://wa.me/' +
            String(j.numero_aviso_pix).replace(/[^0-9]/g, '') +
            '?text=' + encodeURIComponent(msg), '_blank');
        };
      }
    }).catch(erro);
  };
}
function telaHistorico() {
  tela('<h1>Histórico do dízimo</h1><div id="lista">' +
    '<p class="cinza">Carregando...</p></div>' + botaoVoltar());
  ligarVoltar(telaPainel);
  buscarComCache('historico_dizimo', {}, function (j) {
    var lista = document.getElementById('lista');
    if (!lista) return;
    if (!j.historico || !j.historico.length) {
      lista.innerHTML = '<p class="cinza">Nenhum dízimo registrado ainda.</p>';
      return;
    }
    lista.innerHTML = j.historico.map(function (l) {
      return '<div class="item-lista aviso-card">' + dataBR(l.data) + ' — <b>' +
        moeda(l.valor) + '</b> (' + esc(rotuloDe(FORMAS, l.forma)) + ')</div>';
    }).join('');
  });
}

/* ---------- meus dados e carteirinha ---------- */
function telaMeusDados() {
  var u = estado.usuario || {};
  tela(
    '<h1>Meus dados</h1>' +
    (u.foto_url ?
      '<img class="foto-grande" src="' + esc(u.foto_url) + '" alt="">' : '') +
    '<label for="foto">Foto</label>' +
    '<input id="foto" type="file" accept="image/*">' +
    '<button type="button" class="botao-claro" id="btn-carteirinha">' +
    'Minha carteirinha</button>' +
    campo('nome', 'Nome completo', 'text', u.nome) +
    campo('telefone', 'Telefone com DDD', 'tel', u.telefone) +
    campo('email', 'E-mail', 'email', u.email) +
    campo('nascimento', 'Nascimento', 'date',
      String(u.nascimento || '').slice(0, 10)) +
    camposEndereco('end', u) +
    (ehAdmin() ?
      escolha('funcao', 'Função eclesiástica', FUNCOES, u.funcao) : '') +
    escolha('atividade', 'Atividade', ATIVIDADES, u.atividade) +
    campo('cpf', 'CPF (opcional)', 'tel', u.cpf, 'inputmode="numeric"') +
    campo('rg', 'RG (opcional)', 'text', u.rg) +
    camposBatismo('md', u) +
    (podeCertificado() ?
      '<button type="button" class="botao-claro" id="btn-certificado">' +
      'Imprimir certificado</button>' : '') +
    '<button type="button" class="botao-verde" id="btn-salvar">' +
    'Salvar dados</button>' + botaoVoltar()
  );
  ligarVoltar(telaPainel);
  document.getElementById('btn-carteirinha').onclick = telaCarteirinha;
  var btnCertificado = document.getElementById('btn-certificado');
  if (btnCertificado) btnCertificado.onclick = imprimirCertificado;
  document.getElementById('foto').onchange = function () {
    var arquivo = this.files && this.files[0];
    if (!arquivo) return;
    reduzirImagem(arquivo, 384).then(function (dataUrl) {
      return api('salvar_foto', {
        foto_base64: dataUrl.split(',')[1]
      });
    }).then(function (j) {
      estado.usuario = j.usuario;
      guardarSessao();
      aviso('Foto salva.');
      telaMeusDados();
    }).catch(erro);
  };
  document.getElementById('btn-salvar').onclick = function () {
    var cpfNumeros = valor('cpf').replace(/[^0-9]/g, '');
    if (cpfNumeros && cpfNumeros.length !== 11) {
      aviso('Digite o CPF com 11 números ou deixe em branco.');
      return;
    }
    var dados = {
      nome: valor('nome'), telefone: valor('telefone'),
      email: valor('email'), nascimento: valor('nascimento'),
      atividade: valor('atividade'),
      cpf: cpfNumeros, rg: valor('rg')
    };
    if (ehAdmin()) dados.funcao = valor('funcao');
    Object.assign(dados, lerEndereco('end'));
    Object.assign(dados, lerBatismo('md'));
    ocupado(this, api('salvar_meus_dados', dados)).then(function (j) {
      estado.usuario = j.usuario;
      guardarSessao();
      aviso('Dados salvos.');
      telaPainel();
    }).catch(erro);
  };
}
function telaCarteirinha() {
  tela('<h1>Minha carteirinha</h1><div id="area">' +
    '<p class="cinza">Carregando...</p></div>' + botaoVoltar());
  ligarVoltar(telaMeusDados);
  buscarComCache('minha_carteirinha', {}, function (j) {
    var c = j.carteirinha;
    var m = c.membro || {};
    var ig = c.igreja || {};
    document.getElementById('area').innerHTML =
      '<div class="carteirinha">' +
      (ig.logo_url ?
        '<img class="logo-igreja" src="' + esc(ig.logo_url) + '" alt="">' : '') +
      '<h2>' + esc(ig.nome || '') + '</h2>' +
      (ig.cnpj ? '<p>CNPJ ' + esc(ig.cnpj) + '</p>' : '') +
      '<p>' + (m.foto_url ?
        '<img class="foto-perfil" src="' + esc(m.foto_url) + '" alt="">' : '') +
      '<span class="nome-usuario"><b>' + esc(m.nome || '') + '</b>' +
      'Função: ' + esc(rotuloDe(FUNCOES, m.funcao)) + '</span></p>' +
      '<p>Validade: ' + dataBR(c.validade) +
      (c.valida ? ' (válida)' : ' (vencida)') + '</p>' +
      '<p>' + esc(c.frase || '') + '</p>' +
      '<p>Assinatura: ' + esc(c.pastor_presidente || '') + '</p>' +
      '<div class="qr" id="qr-carteirinha"></div>' +
      '<p class="centro">' + esc(c.codigo) + '</p></div>' +
      '<button type="button" id="btn-compartilhar">Compartilhar</button>';
    mostrarQr(document.getElementById('qr-carteirinha'), c.codigo);
    document.getElementById('btn-compartilhar').onclick = function () {
      compartilhar('Carteirinha digital - ' + (ig.nome || '') + '\n' +
        (m.nome || '') + '\nValidade: ' + dataBR(c.validade) +
        '\nCódigo: ' + c.codigo);
    };
  }, function (e) {
    document.getElementById('area').innerHTML =
      '<p>' + esc(e.message) + '</p>' +
      (ehAdmin() ?
        '<button type="button" class="botao-verde" id="btn-emitir">' +
        'Emitir minha carteirinha</button>' : '');
    var btn = document.getElementById('btn-emitir');
    if (btn) {
      btn.onclick = function () {
        ocupado(btn, api('emitir_carteirinha', {})).then(function () {
          aviso('Carteirinha emitida por 12 meses.');
          telaCarteirinha();
        }).catch(erro);
      };
    }
  });
}

/* ---------- aniversariantes ---------- */
function telaAniversariantes() {
  var meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  var opcoes = meses.map(function (m, i) { return [String(i + 1), m]; });
  tela(
    '<h1>Aniversariantes do mês</h1>' +
    escolha('mes', 'Mês', opcoes, String(new Date().getMonth() + 1)) +
    '<div id="lista"><p class="cinza">Carregando...</p></div>' +
    botaoVoltar()
  );
  ligarVoltar(telaPainel);
  function carregar() {
    buscarComCache('aniversariantes', { mes: Number(valor('mes')) },
      function (j) {
        var lista = document.getElementById('lista');
        if (!lista) return;
        if (!j.aniversariantes || !j.aniversariantes.length) {
          lista.innerHTML =
            '<p class="cinza">Nenhum aniversariante neste mês.</p>';
          return;
        }
        lista.innerHTML = j.aniversariantes.map(function (a) {
          return '<div class="item-lista">🎂 ' + dataBR(a.nascimento) +
            ' — <b>' + esc(a.nome) + '</b></div>';
        }).join('');
      });
  }
  document.getElementById('mes').onchange = carregar;
  carregar();
}

/* ---------- avisos (sininho) ---------- */
/* Membro apaga notificacoes ja lidas so do sininho dele (v1.6.34):
   o servidor registra para este usuario e devolve a lista sem elas;
   o aviso continua para os outros e para o gestor, que mantem o
   sininho como antes. */
function apagarAvisosLidos(ids, botao) {
  if (!ids || !ids.length) return;
  ocupado(botao, api('apagar_avisos_lidos', { aviso_ids: ids }))
    .then(function (j) {
      invalidarCache('listar_avisos');
      if (j.avisos) guardarCache('listar_avisos', {},
        { ok: true, avisos: j.avisos });
      aviso(j.apagados === 1 ? 'Notificação apagada.' :
        'Notificações apagadas.');
      telaAvisos();
    }).catch(erro);
}
function telaAvisos() {
  tela('<h1>Avisos</h1><div id="lista">' +
    '<p class="cinza">Carregando...</p></div>' + botaoVoltar());
  ligarVoltar(telaPainel);
  buscarComCache('listar_avisos', {}, function (j) {
    var lista = document.getElementById('lista');
    if (!lista) return;
    var todos = j.avisos || [];
    var avisos = todos.filter(avisoVisivel);
    marcarAvisosVistos(todos.map(function (a) { return a.id; }));
    if (!avisos.length) {
      lista.innerHTML = lembreteCadastroHtml() +
        (cadastroIncompleto() ? '' :
          '<p class="cinza">Nenhum aviso ainda.</p>');
      ligarLembreteCadastro();
      return;
    }
    /* Abrir o sininho mostra e marca como lidas: o membro pode
       apagar uma ou todas as lidas, so do sininho dele. O lembrete
       de cadastro incompleto nao e apagavel. */
    var podeApagar = !ehGestor();
    lista.innerHTML = lembreteCadastroHtml() +
      (podeApagar ?
        '<button type="button" id="btn-apagar-todas-lidas" ' +
        'style="background:#B42318">Apagar todas as lidas</button>' : '') +
      avisos.map(function (a) {
        return '<div class="item-lista aviso-card">' +
          (a.titulo ? '<p><b>' + esc(a.titulo) + '</b></p>' : '') +
          (a.texto ? '<p>' + esc(a.texto) + '</p>' : '') +
          (a.link_whatsapp && (ehAdmin() || avisoBoasVindasPessoal(a)) ?
            '<a class="botao-link botao-verde" target="_blank" ' +
            'rel="noopener" href="' + esc(a.link_whatsapp) + '">' +
            (avisoBoasVindasPessoal(a) ?
              'Falar com a igreja no WhatsApp' : 'Falar no WhatsApp') +
            '</a>' : '') +
          (a.imagem ?
            '<img class="imagem-aviso" src="' + esc(a.imagem) + '" alt="">' :
            '') +
          '<p class="cinza">Por ' + esc(a.autor || '') + ' • ' +
          dataBR(a.criado_em) + '</p>' +
          (podeApagar && a.id ?
            '<button type="button" data-apagar-aviso="' + esc(a.id) +
            '" style="background:#B42318">Apagar notificação</button>' :
            '') +
          '</div>';
      }).join('');
    ligarLembreteCadastro();
    var btnTodas = document.getElementById('btn-apagar-todas-lidas');
    if (btnTodas) btnTodas.onclick = function () {
      if (!window.confirm('Apagar todas as notificações lidas? ' +
          'Elas saem só do seu sininho.')) return;
      apagarAvisosLidos(avisos.map(function (a) { return a.id; })
        .filter(function (id) { return !!id; }), btnTodas);
    };
    lista.querySelectorAll('[data-apagar-aviso]').forEach(function (btn) {
      btn.onclick = function () {
        if (!window.confirm('Apagar esta notificação lida? ' +
            'Ela sai só do seu sininho.')) return;
        apagarAvisosLidos([btn.getAttribute('data-apagar-aviso')], btn);
      };
    });
  });
}
/* Gestor apaga uma mensagem enviada (v1.6.38): some para todos os
   membros (o servidor apaga o aviso de verdade), diferente de apagar
   a notificacao lida, que e so do sininho do membro. */
function apagarAvisoEnviado(id, botao) {
  ocupado(botao, api('apagar_aviso', { aviso_id: id }))
    .then(function (j) {
      invalidarCache('listar_avisos');
      if (j.avisos) guardarCache('listar_avisos', {},
        { ok: true, avisos: j.avisos });
      aviso('Aviso apagado.');
      telaPostarAviso();
    }).catch(erro);
}
function telaPostarAviso() {
  tela(
    '<h1>Avisos e atividades</h1>' +
    '<label for="texto-aviso">Escreva o aviso</label>' +
    '<textarea id="texto-aviso"></textarea>' +
    '<label for="imagem-aviso">Imagem</label>' +
    '<input id="imagem-aviso" type="file" accept="image/*">' +
    '<div id="previa-aviso"></div>' +
    '<button type="button" class="botao-azul" id="btn-postar">Postar</button>' +
    '<h2>Mensagens enviadas</h2>' +
    '<div id="lista-enviadas">' +
    '<p class="cinza">Carregando...</p></div>' +
    botaoVoltar()
  );
  ligarVoltar(telaPainel);
  var imagemBase64 = '';
  document.getElementById('imagem-aviso').onchange = function () {
    var arquivo = this.files && this.files[0];
    if (!arquivo) return;
    reduzirImagem(arquivo, 900).then(function (dataUrl) {
      imagemBase64 = dataUrl.split(',')[1];
      document.getElementById('previa-aviso').innerHTML =
        '<img class="imagem-aviso" src="' + dataUrl + '" alt="">' +
        '<button type="button" class="botao-claro" ' +
        'id="btn-retirar-imagem">Retirar imagem</button>';
      document.getElementById('btn-retirar-imagem').onclick = function () {
        imagemBase64 = '';
        document.getElementById('previa-aviso').innerHTML = '';
        document.getElementById('imagem-aviso').value = '';
      };
    }).catch(erro);
  };
  document.getElementById('btn-postar').onclick = function () {
    var texto = valor('texto-aviso');
    if (!texto && !imagemBase64) {
      aviso('Escreva o aviso ou adicione uma imagem.');
      return;
    }
    ocupado(this, api('postar_aviso', {
      texto: texto, imagem_base64: imagemBase64
    })).then(function () {
      invalidarCache('listar_avisos');
      aviso('Aviso postado.');
      telaPostarAviso();
    }).catch(erro);
  };
  /* Mensagens enviadas: o gestor ve o que ja foi postado e pode
     apagar um aviso (some para todos). So avisos postados (destino
     vazio); aviso de novo cadastro e boas-vindas pessoal nao entram. */
  buscarComCache('listar_avisos', {}, function (j) {
    var lista = document.getElementById('lista-enviadas');
    if (!lista) return;
    var enviadas = (j.avisos || []).filter(function (a) {
      return a && a.id && !String(a.destino || '').trim();
    });
    if (!enviadas.length) {
      lista.innerHTML =
        '<p class="cinza">Nenhuma mensagem enviada ainda.</p>';
      return;
    }
    lista.innerHTML = enviadas.map(function (a) {
      return '<div class="item-lista aviso-card">' +
        (a.titulo ? '<p><b>' + esc(a.titulo) + '</b></p>' : '') +
        (a.texto ? '<p>' + esc(a.texto) + '</p>' : '') +
        (a.imagem ?
          '<img class="imagem-aviso" src="' + esc(a.imagem) + '" alt="">' :
          '') +
        '<p class="cinza">Por ' + esc(a.autor || '') + ' • ' +
        dataBR(a.criado_em) + '</p>' +
        '<button type="button" class="botao-apagar-aviso" ' +
        'data-apagar-enviado="' + esc(a.id) + '">Apagar aviso</button>' +
        '</div>';
    }).join('');
    lista.querySelectorAll('[data-apagar-enviado]').forEach(function (btn) {
      btn.onclick = function () {
        if (!window.confirm('Apagar esta mensagem enviada? ' +
            'Ela sai para todos os membros.')) return;
        apagarAvisoEnviado(btn.getAttribute('data-apagar-enviado'), btn);
      };
    });
  });
}

/* ---------- textos: visão/missão e história ---------- */
function telaTexto(titulo, chaves, podeEditar) {
  tela('<h1>' + esc(titulo) + '</h1><div id="area">' +
    '<p class="cinza">Carregando...</p></div>' + botaoVoltar());
  ligarVoltar(telaPainel);
  buscarComCache('ler_textos', {}, function (j) {
    var area = document.getElementById('area');
    if (!area) return;
    var textos = j.textos || {};
    area.innerHTML = chaves.map(function (c) {
      if (podeEditar) {
        return '<label for="texto-' + c[0] + '">' + esc(c[1]) + '</label>' +
          '<textarea id="texto-' + c[0] + '">' +
          esc(textos[c[0]] || '') + '</textarea>';
      }
      return '<h2>' + esc(c[1]) + '</h2><p>' +
        esc(textos[c[0]] || '') + '</p>';
    }).join('') +
      (podeEditar ?
        '<button type="button" class="botao-verde" id="btn-salvar-texto">' +
        'Salvar</button>' : '') +
      '<div class="linha-botoes">' +
      '<button type="button" id="btn-ouvir">▶ Ouvir</button>' +
      '<button type="button" class="botao-claro" id="btn-parar">' +
      '■ Parar</button></div>';
    document.getElementById('btn-ouvir').onclick = function () {
      var texto = chaves.map(function (c) {
        var el = document.getElementById('texto-' + c[0]);
        return c[1] + '. ' + (el ? el.value : (textos[c[0]] || ''));
      }).join('. ');
      ouvir(texto);
    };
    document.getElementById('btn-parar').onclick = pararOuvir;
    var btnSalvar = document.getElementById('btn-salvar-texto');
    if (btnSalvar) {
      btnSalvar.onclick = function () {
        var envios = chaves.map(function (c) {
          return api('salvar_texto', {
            chave: c[0], texto: valor('texto-' + c[0])
          });
        });
        ocupado(btnSalvar, Promise.all(envios)).then(function () {
          aviso('Salvo.');
          telaPainel();
        }).catch(erro);
      };
    }
  });
}
function telaVisaoMissao() {
  telaTexto('Nossa Visão e Missão',
    [['visao', 'Visão'], ['missao', 'Missão']], ehGestor());
}
function telaHistoria() {
  telaTexto('Nossa História', [['historia', 'Nossa História']], ehAdmin());
}

/* ---------- convidar membros ---------- */
function telaConvidar() {
  if (!estado.igreja || !estado.igreja.codigo_convite || !estado.igreja.nome) {
    tela('<h1>Convidar membros</h1><p class="cinza">' +
      'Buscando o convite da sua igreja...</p>' + botaoVoltar());
    ligarVoltar(telaPainel);
    api('meu_perfil', {}).then(function (j) {
      if (j.igreja) { estado.igreja = j.igreja; guardarSessao(); }
      telaConvidar();
    }).catch(erro);
    return;
  }
  var codigo = estado.igreja.codigo_convite;
  // Os dois links ja levam o codigo da igreja: ninguem digita codigo.
  var linkAndroid = URL_IPHONE + '?convite=' + encodeURIComponent(codigo) + '&android=1';
  var linkIphone = URL_IPHONE + '?convite=' + encodeURIComponent(codigo);
  var mensagem = 'Olá! Você foi convidado para o aplicativo Gestor Church da ' +
    ((estado.igreja && estado.igreja.nome) || 'nossa igreja') + '.' +
    '\nAndroid: ' + linkAndroid +
    '\niPhone: ' + linkIphone +
    '\nAo se cadastrar, você entra automaticamente no rol de membros da ' +
    ((estado.igreja && estado.igreja.nome) || 'igreja') + '.' +
    '\nSe precisar, o código de convite é: ' + codigo;
  tela(
    '<h1>Convidar membros</h1>' +
    '<p class="centro"><b>QR Code do convite</b></p>' +
    '<div class="qr" id="qr-convite"></div>' +
    '<p class="cinza centro">Aponte a câmera do outro celular ' +
    'para escanear e fazer o cadastro nesta igreja. ' +
    'Toque no QR para ampliar.</p>' +
    '<div class="cartao"><p class="centro"><b>' + esc(codigo) +
    '</b></p></div>' +
    '<p><b>Link para Android:</b><br><span class="cinza">' +
    esc(linkAndroid) + '</span></p>' +
    '<button type="button" id="btn-copiar-android">Copiar link Android</button>' +
    '<p><b>Link para iPhone:</b><br><span class="cinza">' +
    esc(linkIphone) + '</span></p>' +
    '<button type="button" id="btn-copiar-iphone">Copiar link iPhone</button>' +
    '<button type="button" class="botao-verde" id="btn-compartilhar">' +
    'Enviar convite (WhatsApp/compartilhar)</button>' +
    '<button type="button" class="botao-claro" id="btn-copiar-codigo">' +
    'Copiar código</button>' + botaoVoltar()
  );
  ligarVoltar(telaPainel);
  /* Conteudo curto no QR (so o fim do codigo): menos modulos,
     desenho menos denso e a camera reconhece de primeira. */
  var fimCodigo = codigo.indexOf('CONVITE-') === 0
    ? codigo.slice('CONVITE-'.length) : codigo;
  var linkQr = URL_IPHONE + '?c=' + encodeURIComponent(fimCodigo);
  var areaQr = document.getElementById('qr-convite');
  mostrarQr(areaQr, linkQr,
    'QR Code do convite', 'Use o link de convite abaixo.');
  /* Tocar no QR abre em tela cheia branca, o maior possivel. */
  areaQr.onclick = function () {
    var fundo = document.createElement('div');
    fundo.className = 'qr-ampliado';
    fundo.innerHTML = areaQr.innerHTML +
      '<p>Aponte a câmera do outro celular para este QR Code. ' +
      'Toque para fechar.</p>';
    fundo.onclick = function () { fundo.remove(); };
    document.body.appendChild(fundo);
  };
  document.getElementById('btn-compartilhar').onclick = function () {
    compartilhar(mensagem);
  };
  document.getElementById('btn-copiar-android').onclick = function () {
    copiar(linkAndroid, 'Link Android copiado.');
  };
  document.getElementById('btn-copiar-iphone').onclick = function () {
    copiar(linkIphone, 'Link iPhone copiado.');
  };
  document.getElementById('btn-copiar-codigo').onclick = function () {
    copiar(codigo, 'Código copiado.');
  };
}

/* ---------- células ---------- */
function telaCelulas() {
  if (ehGestor()) {
    tela(
      '<h1>Células</h1>' +
      '<button type="button" id="btn-cadastrar">Cadastrar</button>' +
      '<button type="button" class="botao-claro" id="btn-cadastradas">' +
      'Células cadastradas</button>' +
      '<button type="button" class="botao-claro" id="btn-mensagem">' +
      'Mensagem</button>' + botaoVoltar()
    );
    ligarVoltar(telaPainel);
    document.getElementById('btn-cadastrar').onclick = function () {
      telaFormularioCelula(null);
    };
    document.getElementById('btn-cadastradas').onclick = telaListaCelulas;
    document.getElementById('btn-mensagem').onclick = telaEscolherCelulaMensagem;
  } else {
    telaListaCelulas();
  }
}
function buscarCelulas(mostrar) {
  buscarComCache('listar_celulas', {}, function (j) {
    mostrar(j.celulas || []);
  });
}
function telaListaCelulas() {
  tela('<h1>Células</h1><div id="lista">' +
    '<p class="cinza">Carregando...</p></div>' + botaoVoltar());
  ligarVoltar(ehGestor() ? telaCelulas : telaPainel);
  buscarCelulas(function (celulas) {
    var lista = document.getElementById('lista');
    if (!lista) return;
    if (!celulas.length) {
      lista.innerHTML = '<p class="cinza">Nenhuma célula cadastrada.</p>';
      return;
    }
    lista.innerHTML = '';
    var botaoMensagemMostrado = false;
    celulas.forEach(function (c) {
      var div = document.createElement('div');
      div.className = 'item-lista';
      div.innerHTML =
        '<b>' + esc(c.nome) + '</b><br>' +
        'Líder: ' + esc(c.lider || '') +
        (c.vice_lider ? '<br>Vice-líder: ' + esc(c.vice_lider) : '') +
        (c.hospedeiro ? '<br>Hospedeiro: ' + esc(c.hospedeiro) : '') +
        (c.endereco ? '<br>' + esc(c.endereco) : '') +
        '<br>' + esc(c.dia || '') +
        (c.horario ? ' às ' + esc(c.horario) : '');
      if (c.pode_ver_mensagem && !ehGestor() && !botaoMensagemMostrado) {
        botaoMensagemMostrado = true;
        var btnPalavra = document.createElement('button');
        btnPalavra.type = 'button';
        btnPalavra.className = 'botao-pequeno';
        btnPalavra.textContent = 'Mensagem da célula';
        btnPalavra.onclick = function () { telaPalavraCelula(c); };
        div.appendChild(document.createElement('br'));
        div.appendChild(btnPalavra);
      }
      if (c.pode_editar) {
        var btnEditar = document.createElement('button');
        btnEditar.type = 'button';
        btnEditar.className = 'botao-claro botao-pequeno';
        btnEditar.textContent = 'Editar célula';
        btnEditar.onclick = function () { telaFormularioCelula(c); };
        div.appendChild(document.createElement('br'));
        div.appendChild(btnEditar);
      }
      if (podeGerenciarMembrosCelula(c)) {
        var btnMembros = document.createElement('button');
        btnMembros.type = 'button';
        btnMembros.className = 'botao-claro botao-pequeno';
        btnMembros.textContent = 'Membros da célula';
        btnMembros.onclick = function () { telaMembrosCelula(c); };
        div.appendChild(document.createElement('br'));
        div.appendChild(btnMembros);
      }
      lista.appendChild(div);
    });
  });
}
/* ---------- membros da célula (v1.6.8, igual ao Android) ---------- */
/* O servidor manda pode_gerenciar_membros; servidor antigo, sem esse
   campo, cai para pode_editar (quem edita a célula gerencia os membros). */
function podeGerenciarMembrosCelula(c) {
  if (c.pode_gerenciar_membros !== undefined &&
      c.pode_gerenciar_membros !== null)
    return !!c.pode_gerenciar_membros;
  return !!c.pode_editar;
}
function idMembroCelula(m) {
  return m.id || m.membro_id || m.usuario_id || '';
}
function telaMembrosCelula(c) {
  tela('<h1>Membros da célula</h1>' +
    (c.nome ? '<p class="cinza">' + esc(c.nome) + '</p>' : '') +
    '<div id="area-membros-celula">' +
    '<p class="cinza">Carregando...</p></div>' + botaoVoltar());
  ligarVoltar(telaListaCelulas);
  var jaMostrou = false;
  function ordenar(lista) {
    return (lista || []).slice().sort(function (a, b) {
      return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
    });
  }
  function mostrar(j) {
    var area = document.getElementById('area-membros-celula');
    if (!area) return;
    var atuais = j.atuais || j.membros_atuais || j.membros_da_celula || null;
    var disponiveis = j.disponiveis || j.membros_disponiveis ||
      j.disponiveis_para_adicionar || null;
    if (!atuais && !disponiveis && j.membros) {
      var naCelula = function (m) {
        return !!(m.na_celula || m.atual || m.membro_celula);
      };
      atuais = j.membros.filter(naCelula);
      disponiveis = j.membros.filter(function (m) { return !naCelula(m); });
    }
    atuais = ordenar(atuais);
    var idsAtuais = atuais.map(function (m) {
      return String(idMembroCelula(m));
    });
    disponiveis = ordenar(disponiveis).filter(function (m) {
      return idsAtuais.indexOf(String(idMembroCelula(m))) < 0;
    });
    area.innerHTML = '';
    jaMostrou = true;
    function secao(titulo, membros, vazio, rotuloBotao, classeBotao,
        estiloBotao, adicionar) {
      var h2 = document.createElement('h2');
      h2.textContent = titulo;
      area.appendChild(h2);
      if (!membros.length) {
        var p = document.createElement('p');
        p.className = 'cinza';
        p.textContent = vazio;
        area.appendChild(p);
        return;
      }
      membros.forEach(function (m) {
        var div = document.createElement('div');
        div.className = 'item-lista';
        var visitante = !!(m.visitante || m.funcao === 'visitante');
        div.innerHTML = '<b>' + esc(m.nome || '') + '</b>' +
          (visitante ? '<br>Visitante'
            : (m.funcao ? '<br>' + esc(rotuloDe(FUNCOES, m.funcao)) : '')) +
          (visitante && m.telefone ? '<br>' + esc(m.telefone) : '');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = classeBotao;
        if (estiloBotao) btn.style.cssText = estiloBotao;
        btn.textContent = rotuloBotao;
        btn.onclick = function () { alterar(m, adicionar, btn); };
        div.appendChild(document.createElement('br'));
        div.appendChild(btn);
        area.appendChild(div);
      });
    }
    secao('Membros atuais', atuais,
      'Nenhum membro nesta célula ainda.',
      'Remover', 'botao-pequeno', 'background:#B42318', false);
    secao('Disponíveis para adicionar', disponiveis,
      'Nenhum membro disponível para adicionar.',
      'Adicionar', 'botao-verde botao-pequeno', '', true);
    /* Visitante (v1.6.10): frequenta a célula, mas não é da igreja. */
    var h2v = document.createElement('h2');
    h2v.textContent = 'Cadastrar visitante';
    area.appendChild(h2v);
    var pv = document.createElement('p');
    pv.className = 'cinza';
    pv.textContent = 'Pessoa que frequenta a célula, mas não é da igreja.';
    area.appendChild(pv);
    var formV = document.createElement('div');
    formV.innerHTML = campo('visitante-nome', 'Nome do visitante', 'text') +
      campo('visitante-telefone', 'Telefone do visitante', 'tel');
    area.appendChild(formV);
    var btnV = document.createElement('button');
    btnV.type = 'button';
    btnV.className = 'botao-verde';
    btnV.textContent = 'Cadastrar visitante';
    btnV.onclick = function () {
      var nomeV = document.getElementById('visitante-nome').value.trim();
      var telV = document.getElementById('visitante-telefone').value.trim();
      if (!nomeV) { erro(new Error('Informe o nome do visitante.')); return; }
      ocupado(btnV, api('cadastrar_visitante_celula',
        { celula_id: c.id, nome: nomeV, telefone: telV }))
        .then(function () {
          invalidarCache('listar_membros_celula');
          invalidarCache('listar_celulas');
          aviso(nomeV + ' (visitante) entrou na célula.');
          return carregar();
        }).catch(erro);
    };
    area.appendChild(btnV);
  }
  function carregar() {
    /* Abre com o cache pre-carregado no painel e atualiza em segundo
       plano; depois de adicionar/remover o cache e invalidado antes,
       entao a lista recarrega do servidor. */
    return new Promise(function (resolve) {
      buscarComCache('listar_membros_celula', { celula_id: c.id },
        function (j) { mostrar(j); resolve(); },
        function (e) {
          var area = document.getElementById('area-membros-celula');
          if (area && !jaMostrou)
            area.innerHTML = '<p class="cinza">Não consegui carregar ' +
              'os membros da célula.</p>';
          erro(e);
          resolve();
        });
    });
  }
  function alterar(m, adicionar, botao) {
    if (!adicionar && !confirm('Remover ' + (m.nome || 'este membro') +
        ' da célula' + (c.nome ? ' ' + c.nome : '') + '?')) return;
    ocupado(botao, api(adicionar ? 'adicionar_membro_celula'
      : 'remover_membro_celula',
      { celula_id: c.id, usuario_id: idMembroCelula(m) }))
      .then(function () {
        invalidarCache('listar_membros_celula');
        invalidarCache('listar_celulas');
        invalidarCache('listar_membros');
        aviso(adicionar ? 'Membro adicionado à célula.'
          : 'Membro removido da célula.');
        return carregar();
      }).catch(erro);
  }
  carregar();
}
function telaFormularioCelula(c) {
  var editando = !!c;
  c = c || {};
  tela(
    '<h1>' + (editando ? 'Editar célula' : 'Cadastrar célula') + '</h1>' +
    campo('nome', 'Nome da célula', 'text', c.nome) +
    ((!editando || c.pode_editar) ?
      campo('lider', 'Líder', 'text', c.lider) +
      campo('vice-lider', 'Vice-líder', 'text', c.vice_lider)
      : '<p>Líder: ' + esc(c.lider || '') +
        (c.vice_lider ? '<br>Vice-líder: ' + esc(c.vice_lider) : '') +
        '<br>Só o líder desta célula altera estes dados.</p>') +
    campo('hospedeiro', 'Hospedeiro', 'text', c.hospedeiro) +
    camposEndereco('end', c) +
    escolha('dia', 'Dia', [
      ['Segunda-feira', 'Segunda-feira'], ['Terça-feira', 'Terça-feira'],
      ['Quarta-feira', 'Quarta-feira'], ['Quinta-feira', 'Quinta-feira'],
      ['Sexta-feira', 'Sexta-feira'], ['Sábado', 'Sábado'],
      ['Domingo', 'Domingo']
    ], c.dia || 'Quarta-feira') +
    campo('horario', 'Horário', 'time',
      String(c.horario || '').replace('h', ':').slice(0, 5)) +
    escolha('status', 'Status', [
      ['ativa', 'Ativa'], ['pausada', 'Pausada'], ['encerrada', 'Encerrada']
    ], c.status || 'ativa') +
    '<button type="button" class="botao-verde" id="btn-salvar">Salvar</button>' +
    botaoVoltar()
  );
  ligarVoltar(telaListaCelulas);
  document.getElementById('btn-salvar').onclick = function () {
    var dados = {
      nome: valor('nome'),
      lider: (!editando || ehGestor()) ? valor('lider') : (c.lider || ''),
      vice_lider: (!editando || ehGestor()) ? valor('vice-lider')
        : (c.vice_lider || ''),
      hospedeiro: valor('hospedeiro'),
      dia: valor('dia'),
      horario: valor('horario').replace(':', 'h'),
      status: valor('status')
    };
    Object.assign(dados, lerEndereco('end'));
    if (editando) dados.celula_id = c.id;
    ocupado(this, api(editando ? 'atualizar_celula' : 'cadastrar_celula',
      dados)).then(function () {
      aviso('Célula salva.');
      telaListaCelulas();
    }).catch(erro);
  };
}
function telaEscolherCelulaMensagem() {
  // Igual ao Android: uma tela so, com seletor da celula, campo da
  // mensagem, Postar mensagem, Enviar PDF, atual e historico.
  tela('<h1>Mensagem</h1><div id="area"></div>' + botaoVoltar());
  ligarVoltar(telaCelulas);
  buscarCelulas(function (celulas) {
    var area = document.getElementById('area');
    if (!area) return;
    if (!celulas.length) {
      area.innerHTML = '<p class="cinza">Nenhuma célula cadastrada ainda. ' +
        'Cadastre uma célula primeiro.</p>';
      return;
    }
    area.innerHTML =
      escolha('celula-mensagem', 'Célula',
        celulas.map(function (c) { return [c.id, c.nome]; }),
        celulas[0].id) +
      '<label for="texto-palavra">Mensagem da célula</label>' +
      '<textarea id="texto-palavra"></textarea>' +
      '<button type="button" class="botao-verde" id="btn-postar">' +
      'Postar mensagem</button>' +
      '<button type="button" id="btn-pdf">Enviar PDF</button>' +
      '<input id="pdf-palavra" type="file" accept="application/pdf" hidden>' +
      '<div id="postadas"></div>';
    function celulaAtual() {
      var id = valor('celula-mensagem');
      return celulas.filter(function (c) {
        return String(c.id) === String(id);
      })[0] || celulas[0];
    }
    function carregar() {
      var c = celulaAtual();
      buscarComCache('ler_mensagem_celula', { celula_id: c.id },
        function (j) {
          var postadas = document.getElementById('postadas');
          if (!postadas) return;
          postadas.innerHTML = mensagensHtml(j.mensagens);
          ligarBotoesMensagem(postadas, j.mensagens, carregar);
          var campoTexto = document.getElementById('texto-palavra');
          if (campoTexto)
            campoTexto.value = (j.mensagens && j.mensagens[0] &&
              j.mensagens[0].texto) || '';
        }, function () {});
    }
    document.getElementById('celula-mensagem').onchange = carregar;
    function enviar(botao, pdfBase64, pdfNome) {
      var c = celulaAtual();
      ocupado(botao, api('postar_mensagem_celula', {
        celula_id: c.id, texto: valor('texto-palavra'),
        pdf_base64: pdfBase64 || '', pdf_nome: pdfNome || ''
      })).then(function () {
        invalidarCache('ler_mensagem_celula');
        aviso('Mensagem postada.');
        carregar();
      }).catch(erro);
    }
    document.getElementById('btn-postar').onclick = function () {
      if (!valor('texto-palavra')) {
        aviso('Escreva a mensagem ou envie o PDF.');
        return;
      }
      enviar(this, '', '');
    };
    var entradaPdf = document.getElementById('pdf-palavra');
    document.getElementById('btn-pdf').onclick = function () {
      entradaPdf.click();
    };
    entradaPdf.onchange = function () {
      var arquivo = entradaPdf.files[0];
      if (!arquivo) return;
      if (arquivo.size > 10 * 1024 * 1024) {
        aviso('O PDF passa de 10 MB. Envie um PDF menor.');
        return;
      }
      var botao = document.getElementById('btn-pdf');
      var leitor = new FileReader();
      leitor.onload = function () {
        enviar(botao, String(leitor.result).split(',')[1], arquivo.name);
      };
      leitor.onerror = function () { aviso('Não consegui ler o PDF.'); };
      leitor.readAsDataURL(arquivo);
    };
    carregar();
  });
}
function caixaMensagemHtml(m) {
  if (!ehAdmin()) return '';
  return '<label class="selecionar-mensagem">' +
    '<input type="checkbox" data-selecionar-mensagem="' + esc(m.id) +
    '"> Selecionar</label>';
}
function botoesMensagemHtml(m, comExcluir) {
  // Editar e, na mensagem atual, o botão vermelho Excluir logo abaixo
  // (no lugar do antigo Apagar mensagem): só o administrador.
  // O Excluir apaga as selecionadas (atual + histórico).
  if (!ehAdmin()) return '';
  return '<button type="button" class="botao-claro" ' +
    'data-editar-mensagem="' + esc(m.id) + '">Editar mensagem</button>' +
    (comExcluir
      ? '<button type="button" data-excluir-selecionadas ' +
        'style="background:#B42318">Excluir</button>'
      : '');
}

function pareceUuid(v) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '').trim());
}
function textoMensagem(m, campo) {
  var v = String((m && m[campo]) || '').trim();
  return pareceUuid(v) ? '' : v;
}
function rotuloHistoricoMensagem(m) {
  var data = dataBR(m.criado_em);
  if (pareceUuid(data) || !/^\d{2}\/\d{2}\/\d{4}$/.test(data)) data = '';
  var autor = textoMensagem(m, 'autor');
  var previa = textoMensagem(m, 'texto').replace(/\s+/g, ' ');
  if (previa.length > 80) previa = previa.slice(0, 80) + '...';
  if (!previa && m.pdf_url) {
    var nomePdf = textoMensagem(m, 'pdf_nome');
    previa = 'PDF' + (nomePdf ? ' \u2022 ' + nomePdf : '');
  }
  var cabeca = [data, autor].filter(Boolean).join(' \u2022 ') || 'Mensagem';
  return { cabeca: cabeca, previa: previa };
}

function linkPdfDireto(url) {
  var u = String(url || '');
  var m = u.match(/\/file\/d\/([\w-]+)/) || u.match(/[?&]id=([\w-]+)/);
  if (!m) return u;
  return 'https://drive.usercontent.google.com/download?id=' + m[1] +
    '&export=download&confirm=t';
}
function mensagensHtml(mensagens) {
  if (!mensagens || !mensagens.length)
    return '<p class="cinza">Nenhuma palavra postada ainda.</p>';
  var atual = mensagens[0];
  var rotAtual = rotuloHistoricoMensagem(atual);
  var html = '';
  if (ehAdmin()) {
    html += '<label class="selecionar-mensagem">' +
      '<input type="checkbox" data-selecionar-todas> Selecionar todas</label>';
  }
  html += '<h2>Mensagem atual</h2><div class="cartao">' + caixaMensagemHtml(atual) +
    (textoMensagem(atual, 'texto') ? '<p>' + esc(textoMensagem(atual, 'texto')) + '</p>' : '') +
    (atual.pdf_url ? '<button type="button" class="botao-claro" data-abrir-pdf="' + esc(atual.id) + '">Abrir PDF' + (textoMensagem(atual, 'pdf_nome') ? ': ' + esc(textoMensagem(atual, 'pdf_nome')) : '') + '</button>' : '') +
    '<p class="cinza">' + esc(rotAtual.cabeca) + '</p>' +
    botoesMensagemHtml(atual, true) + '</div>';
  if (mensagens.length > 1) {
    html += '<h2>Histórico</h2>' + mensagens.slice(1).map(function (m) {
      var rot = rotuloHistoricoMensagem(m);
      return '<div class="item-lista aviso-card">' + caixaMensagemHtml(m) +
        '<p><strong>' + esc(rot.cabeca) + '</strong></p>' +
        (rot.previa && !m.pdf_url ? '<p>' + esc(rot.previa) + '</p>' : '') +
        (m.pdf_url ? '<button type="button" class="botao-claro" data-abrir-pdf="' + esc(m.id) + '">' + esc(rot.previa || 'Abrir PDF') + '</button>' : '') +
        botoesMensagemHtml(m) + '</div>';
    }).join('');
  }
  return html;
}
function abrirPdfMensagem(btn) {
  var id = btn.getAttribute('data-abrir-pdf');
  ocupado(btn, api('baixar_pdf_celula', { mensagem_id: id }))
    .then(function (j) {
      var bin = atob(j.pdf_base64 || '');
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([bytes],
        { type: 'application/pdf' }));
      var a = document.createElement('a');
      a.href = url; a.download = j.pdf_nome || 'mensagem-da-celula.pdf';
      a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    }).catch(erro);
}

function ligarBotoesMensagem(area, mensagens, recarregar) {
  if (!area) return;
  area.querySelectorAll('[data-abrir-pdf]').forEach(function (btn) {
    btn.onclick = function () { abrirPdfMensagem(btn); };
  });
  if (!ehAdmin()) return;
  function achar(id) {
    return (mensagens || []).filter(function (m) {
      return String(m.id) === String(id);
    })[0];
  }
  area.querySelectorAll('[data-editar-mensagem]').forEach(function (btn) {
    btn.onclick = function () {
      var m = achar(btn.getAttribute('data-editar-mensagem'));
      if (m) telaEditarMensagem(m, recarregar);
    };
  });
  var caixas = Array.prototype.slice.call(
    area.querySelectorAll('[data-selecionar-mensagem]'));
  var caixaTodas = area.querySelector('[data-selecionar-todas]');
  if (caixaTodas) {
    caixaTodas.onchange = function () {
      caixas.forEach(function (caixa) { caixa.checked = caixaTodas.checked; });
    };
    caixas.forEach(function (caixa) {
      caixa.onchange = function () {
        caixaTodas.checked = caixas.every(function (c) { return c.checked; });
      };
    });
  }
  var btnSelecionadas = area.querySelector('[data-excluir-selecionadas]');
  if (btnSelecionadas) {
    btnSelecionadas.onclick = function () {
      var ids = caixas.filter(function (c) { return c.checked; })
        .map(function (c) { return c.getAttribute('data-selecionar-mensagem'); });
      if (!ids.length) {
        aviso('Selecione ao menos uma mensagem.');
        return;
      }
      if (!confirm(ids.length === 1
          ? 'Excluir a mensagem selecionada?'
          : 'Excluir as ' + ids.length + ' mensagens selecionadas?')) return;
      ocupado(btnSelecionadas, api('apagar_mensagens_celula', {
        mensagem_ids: ids
      })).then(function () {
        invalidarCache('ler_mensagem_celula');
        aviso(ids.length === 1 ? 'Mensagem excluída.' : 'Mensagens excluídas.');
        if (recarregar) recarregar();
      }).catch(erro);
    };
  }
}
function telaEditarMensagem(m, recarregar) {
  tela(
    '<h1>Editar mensagem</h1>' +
    '<label for="texto-editar">Mensagem da célula</label>' +
    '<textarea id="texto-editar">' + esc(m.texto || '') + '</textarea>' +
    '<button type="button" class="botao-verde" id="btn-salvar">Salvar</button>' +
    botaoVoltar()
  );
  ligarVoltar(recarregar);
  document.getElementById('btn-salvar').onclick = function () {
    var texto = valor('texto-editar');
    if (!texto && !m.pdf_url && !m.pdf_id && !m.pdf_nome) {
      aviso('Escreva a mensagem ou exclua a mensagem.');
      return;
    }
    ocupado(this, api('editar_mensagem_celula', {
      mensagem_id: m.id, texto: texto
    })).then(function () {
      invalidarCache('ler_mensagem_celula');
      aviso('Mensagem atualizada.');
      if (recarregar) recarregar();
    }).catch(erro);
  };
}
function telaPalavraCelula(c) {
  tela('<h1>Mensagem da célula</h1><div id="area"></div>' +
    botaoVoltar());
  ligarVoltar(telaListaCelulas);
  buscarComCache('ler_mensagem_celula', { celula_id: c.id }, function (j) {
    var area = document.getElementById('area');
    if (area) {
      area.innerHTML = mensagensHtml(j.mensagens);
      ligarBotoesMensagem(area, j.mensagens, function () {
        telaPalavraCelula(c);
      });
    }
  });
}
/* ---------- dados da igreja (só administrador) ---------- */
function telaDadosIgreja() {
  var ig = estado.igreja || {};
  tela(
    '<h1>Dados da igreja</h1>' +
    (ig.logo_url ?
      '<img class="logo-igreja" src="' + esc(ig.logo_url) + '" alt="">' : '') +
    '<label for="logo">Logo</label>' +
    '<input id="logo" type="file" accept="image/*">' +
    (ig.logo_url ?
      '<button type="button" class="botao-claro" ' +
      'id="btn-retirar-logo">Retirar logo</button>' : '') +
    campo('nome', 'Nome da igreja', 'text', ig.nome) +
    campo('telefone', 'Telefone', 'tel', ig.telefone) +
    campo('email', 'E-mail', 'email', ig.email) +
    camposEndereco('end', ig) +
    campo('cnpj', 'CNPJ', 'text', ig.cnpj) +
    campo('chave-pix', 'Chave Pix', 'text', ig.chave_pix) +
    campo('numero-aviso', 'WhatsApp para aviso do dízimo', 'tel',
      ig.numero_aviso_pix) +
    '<h2>Redes sociais</h2>' +
    campo('rede-facebook', 'Facebook', 'url', ig.rede_facebook) +
    campo('rede-instagram', 'Instagram', 'url', ig.rede_instagram) +
    campo('rede-youtube', 'YouTube', 'url', ig.rede_youtube) +
    campo('rede-tiktok', 'TikTok', 'url', ig.rede_tiktok) +
    campo('rede-whatsapp', 'WhatsApp', 'tel', ig.rede_whatsapp) +
    '<button type="button" class="botao-verde" id="btn-salvar">Salvar</button>' +
    botaoVoltar()
  );
  ligarVoltar(telaPainel);
  var novaLogo = null;
  document.getElementById('logo').onchange = function () {
    var arquivo = this.files && this.files[0];
    if (!arquivo) return;
    reduzirImagem(arquivo, 600).then(function (dataUrl) {
      novaLogo = dataUrl;
      aviso('Logo pronta. Toque em Salvar.');
    }).catch(erro);
  };
  var btnRetirar = document.getElementById('btn-retirar-logo');
  if (btnRetirar) {
    btnRetirar.onclick = function () {
      novaLogo = '';
      aviso('Logo retirada ao salvar.');
    };
  }
  document.getElementById('btn-salvar').onclick = function () {
    var dados = {
      nome: valor('nome'), telefone: valor('telefone'),
      email: valor('email'), cnpj: valor('cnpj'),
      chave_pix: valor('chave-pix'),
      numero_aviso_pix: valor('numero-aviso'),
      rede_facebook: valor('rede-facebook'),
      rede_instagram: valor('rede-instagram'),
      rede_youtube: valor('rede-youtube'),
      rede_tiktok: valor('rede-tiktok'),
      rede_whatsapp: valor('rede-whatsapp')
    };
    if (novaLogo !== null) dados.logo_url = novaLogo;
    Object.assign(dados, lerEndereco('end'));
    ocupado(this, api('atualizar_igreja', dados)).then(function (j) {
      estado.igreja = j.igreja;
      guardarSessao();
      aviso('Dados da igreja salvos.');
      telaPainel();
    }).catch(erro);
  };
}

/* ---------- membros (só administrador) ---------- */
/* Letra da pasta (A-Z) do nome, sem acento: "Álvaro" cai no A. */
function letraDoNome(nome) {
  var limpo = String(nome || '').trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  var c = limpo.charAt(0);
  return (c >= 'A' && c <= 'Z') ? c : '#';
}
function telaMembros() {
  tela('<h1>Membros</h1>' +
    '<p class="cinza">Em ordem alfabética, separados por letra. ' +
    'Toque num membro para ver os dados ou excluir um cadastro ' +
    'duplicado.</p><div id="lista">' +
    '<p class="cinza">Carregando...</p></div>' + botaoVoltar());
  ligarVoltar(telaPainel);
  buscarComCache('listar_membros', {}, function (j) {
    var lista = document.getElementById('lista');
    if (!lista) return;
    var membros = (j.membros || []).slice().sort(function (a, b) {
      return String(a.nome).localeCompare(String(b.nome), 'pt-BR');
    });
    if (!membros.length) {
      lista.innerHTML = '<p class="cinza">Nenhum membro cadastrado.</p>';
      return;
    }
    lista.innerHTML = '';
    var letraAtual = '';
    membros.forEach(function (m) {
      var letra = letraDoNome(m.nome);
      if (letra !== letraAtual) {
        letraAtual = letra;
        var cabecalho = document.createElement('h2');
        cabecalho.textContent = letra;
        lista.appendChild(cabecalho);
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item-lista';
      /* E-mail visível só nesta tela do administrador: é ele que
         diferencia o cadastro duplicado do que fica. */
      btn.innerHTML = '<b>' + esc(m.nome) + '</b><br>' +
        esc(rotuloDe(FUNCOES, m.funcao)) + ' • ' +
        esc(rotuloDe(PAPEIS, m.papel)) +
        (m.telefone ? '<br>' + esc(m.telefone) : '') +
        (m.email ? '<br>' + esc(m.email) : '') +
        (m.cpf ? '<br>CPF: ' + esc(m.cpf) : '') +
        (m.rg ? '<br>RG: ' + esc(m.rg) : '');
      btn.onclick = function () { telaMembro(m); };
      lista.appendChild(btn);
    });
  });
}
function telaMembro(m) {
  var euMesmo = estado.usuario &&
    String(estado.usuario.id) === String(m.id);
  tela(
    '<h1>' + esc(m.nome) + '</h1>' +
    (m.telefone ? '<p>Telefone: ' + esc(m.telefone) + '</p>' : '') +
    (m.email ? '<p>E-mail: ' + esc(m.email) + '</p>' : '') +
    (m.cpf ? '<p>CPF: ' + esc(m.cpf) + '</p>' : '') +
    (m.rg ? '<p>RG: ' + esc(m.rg) + '</p>' : '') +
    escolha('funcao', 'Função eclesiástica', FUNCOES, m.funcao) +
    '<button type="button" id="btn-salvar-funcao">Salvar função</button>' +
    escolha('papel', 'Permissão', PAPEIS, m.papel) +
    '<button type="button" id="btn-salvar-papel">Salvar permissão</button>' +
    '<button type="button" class="botao-claro" id="btn-carteirinha">' +
    'Emitir/renovar carteirinha</button>' +
    (euMesmo ? '' :
      '<button type="button" id="btn-excluir-membro" ' +
      'style="background:#B42318">Excluir membro</button>') +
    botaoVoltar()
  );
  ligarVoltar(telaMembros);
  document.getElementById('btn-salvar-funcao').onclick = function () {
    ocupado(this, api('definir_funcao', {
      membro_id: m.id, funcao: valor('funcao')
    })).then(function () {
      invalidarCache('listar_membros');
      aviso('Função salva.');
      telaMembros();
    }).catch(erro);
  };
  document.getElementById('btn-salvar-papel').onclick = function () {
    ocupado(this, api('definir_papel', {
      membro_id: m.id, papel: valor('papel')
    })).then(function () {
      invalidarCache('listar_membros');
      aviso('Permissão salva.');
      telaMembros();
    }).catch(erro);
  };
  document.getElementById('btn-carteirinha').onclick = function () {
    ocupado(this, api('emitir_carteirinha', { membro_id: m.id }))
      .then(function () { aviso('Carteirinha emitida por 12 meses.'); })
      .catch(erro);
  };
  var btnExcluir = document.getElementById('btn-excluir-membro');
  if (btnExcluir) btnExcluir.onclick = function () {
    /* Confirmação com nome e e-mail, para não apagar o cadastro
       errado dos dois iguais (duplicado). */
    if (!window.confirm('Excluir este cadastro?\n\n' + m.nome +
        (m.email ? '\n' + m.email : '') +
        '\n\nEle sai da lista e não consegue mais entrar. ' +
        'Os lançamentos financeiros dele ficam guardados.')) return;
    ocupado(this, api('excluir_membro', { membro_id: m.id }))
      .then(function (j) {
        invalidarCache('listar_membros');
        invalidarCache('listar_celulas');
        aviso(j.mensagem || 'Membro excluído.');
        telaMembros();
      }).catch(erro);
  };
}

/* ---------- fluxo de caixa (gestão) ---------- */
function telaFluxoCaixa() {
  var agora = new Date();
  tela(
    '<h1>Fluxo de caixa</h1>' +
    campo('mes', 'Mês', 'month',
      agora.getFullYear() + '-' +
      String(agora.getMonth() + 1).padStart(2, '0')) +
    '<div id="area"><p class="cinza">Carregando...</p></div>' +
    botaoVoltar()
  );
  ligarVoltar(telaPainel);
  function carregar() {
    var partes = valor('mes').split('-');
    buscarComCache('fluxo_caixa', {
      ano: Number(partes[0]), mes: Number(partes[1])
    }, function (j) {
      var area = document.getElementById('area');
      if (!area) return;
      var html =
        '<div class="cartao"><p>Entradas: <b>' + moeda(j.entradas) +
        '</b><br>Saídas: <b>' + moeda(j.saidas) + '</b></p>' +
        '<p>Saldo<br><span class="saldo' +
        (j.saldo < 0 ? ' negativo' : '') + '">' + moeda(j.saldo) +
        '</span></p></div>';
      html += (j.lancamentos || []).map(function (l) {
        var rotulos = {
          dizimo: 'Dízimo', oferta: 'Oferta', saida: 'Saída'
        };
        return '<div class="item-lista aviso-card">' + dataBR(l.data) + ' — ' +
          esc(rotulos[l.tipo] || l.tipo) +
          (l.membro_nome ? ' • ' + esc(l.membro_nome) : '') +
          (l.categoria ? ' • ' + esc(l.categoria) : '') +
          '<br><b>' + (l.tipo === 'saida' ? '- ' : '+ ') +
          moeda(l.valor) + '</b> (' +
          esc(rotuloDe(FORMAS, l.forma)) + ')</div>';
      }).join('');
      area.innerHTML = html;
    });
  }
  document.getElementById('mes').onchange = carregar;
  carregar();
}

/* ---------- abertura ---------- */
/* Atualizacao sozinha no iPhone: confere ao abrir, ao voltar para o
   aplicativo e de tempos em tempos com ele aberto; versao nova assume
   (skipWaiting/clients.claim no sw.js) e a pagina recarrega uma vez, sem
   perder a sessao (localStorage) e sem cair no meio de uma digitacao:
   se a pessoa ja esta usando, recarrega so na proxima volta ao app. */
if ('serviceWorker' in navigator) {
  var tinhaControlador = !!navigator.serviceWorker.controller;
  var recarregando = false;
  var atualizacaoPendente = false;
  var digitando = false;
  var abriuEm = Date.now();
  document.addEventListener('input', function () { digitando = true; }, true);
  document.addEventListener('click', function (e) {
    // Tocou num botao (salvar, entrar...): a digitacao ja foi usada.
    if (e.target && e.target.closest && e.target.closest('button'))
      setTimeout(function () { digitando = false; }, 1000);
  }, true);
  function recarregarParaAtualizar() {
    if (recarregando) return;
    recarregando = true;
    location.reload();
  }
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!tinhaControlador || recarregando) return;
    // Acabou de abrir e ainda nao digitou nada: atualiza na hora.
    // Ja esta usando: nao interrompe; recarrega ao voltar ao app.
    if (!digitando && Date.now() - abriuEm < 20000)
      recarregarParaAtualizar();
    else atualizacaoPendente = true;
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && atualizacaoPendente && !digitando)
      recarregarParaAtualizar();
  });
  /* updateViaCache 'none': o sw.js nunca vem do cache HTTP, senao o
     Safari podia segurar a versao velha por horas mesmo conferindo. */
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(function (registro) {
      var ultimaConferencia = 0;
      function conferir() {
        var agora = Date.now();
        if (agora - ultimaConferencia < 60000) return;
        ultimaConferencia = agora;
        registro.update().catch(function () { /* sem rede: tenta ao voltar */ });
      }
      conferir();
      if (registro.waiting && navigator.serviceWorker.controller)
        registro.waiting.postMessage({ tipo: 'pular-espera' });
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) conferir();
      });
      window.addEventListener('focus', conferir);
      window.addEventListener('pageshow', conferir);
      setInterval(conferir, 30 * 60 * 1000);
      registro.addEventListener('updatefound', function () {
        var novo = registro.installing;
        if (!novo) return;
        novo.addEventListener('statechange', function () {
          if (novo.state === 'installed' && navigator.serviceWorker.controller)
            novo.postMessage({ tipo: 'pular-espera' });
        });
      });
    }).catch(function () {});
}
if (estado.token && estado.usuario) telaPainel();
else telaInicial();
