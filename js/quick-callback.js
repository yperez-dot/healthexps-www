/**
 * Quick-callback form (first name + phone + TCPA consent, email optional).
 *
 * Usage: <div class="qc" id="quick-callback"
 *          data-lang="en|es" data-source="<GHL source label>"
 *          data-looking-for="<what they need>" data-title="..." data-sub="..."></div>
 *
 * Posts to the primary website lead webhook (already allowlisted in
 * netlify/functions/submit-lead.js). js/form-spam-guard.js (loaded in <head>)
 * intercepts the fetch and routes it through /.netlify/functions/submit-lead,
 * and adds page / page_path / form_page / _form_loaded_at / _hp_name.
 * This file never talks to GoHighLevel or submit-lead directly.
 */
(function () {
  'use strict';

  var WEBHOOK =
    'https://services.leadconnectorhq.com/hooks/RINM4TCnM4hN06UA1aK0/webhook-trigger/dc6c8b35-9480-412e-b56d-4a4c8c7bd438';

  var T = {
    en: {
      first: 'First name',
      last: 'Last name',
      phone: 'Phone',
      email: 'Email (optional)',
      button: 'Request a callback',
      sending: 'Sending…',
      consentShort: 'I agree to be contacted by a licensed agent at The Health Experts Insurance.',
      consentTitle: 'TCPA Notice & Consent',
      consentView: 'View full consent',
      consentHide: 'Hide full consent',
      consentFull:
        "By providing your phone number and checking this box, you authorize The Health Experts Insurance, its agents, and representatives to contact you via phone, text, email, or other electronic means at the number you provided, even if that number is on the National Do Not Call Registry. Standard message and data rates apply. You understand you're not required to agree to this to purchase services, and you can revoke this consent at any time.",
      errFirst: 'Please enter your first name.',
      errLast: 'Please enter your last name.',
      errPhone: 'Please enter a valid 10-digit US phone number.',
      errEmail: 'Please enter a valid email, or leave it blank.',
      errConsent: 'Please check the consent box so we can call you.',
      thanks: 'Thanks, {name}! A licensed agent will call you shortly.',
      orCall: 'Need us sooner?',
      call: 'Call 1-800-380-6821',
      wa: 'WhatsApp us',
      failed: "We couldn't send your request. Please call us at 1-800-380-6821 or message us on WhatsApp.",
      filtered: "We couldn't submit your request online. Please call us at 1-800-380-6821 or message us on WhatsApp.",
    },
    es: {
      first: 'Nombre',
      last: 'Su apellido',
      phone: 'Teléfono',
      email: 'Correo electrónico (opcional)',
      button: 'Solicitar una llamada',
      sending: 'Enviando…',
      consentShort: 'Acepto ser contactado/a por un agente licenciado de The Health Experts Insurance.',
      consentTitle: 'TCPA Notice & Consent',
      consentView: 'Ver consentimiento completo',
      consentHide: 'Ocultar consentimiento completo',
      consentFull:
        'Al proporcionar su número de teléfono y marcar esta casilla, autoriza a The Health Experts Insurance, sus agentes y representantes a contactarle por teléfono, mensaje de texto, correo electrónico u otros medios electrónicos al número proporcionado, incluso si ese número está en el Registro Nacional de No Llamar. Se aplican tarifas estándar de mensajes y datos. Entiende que no está obligado/a a aceptar esto para adquirir servicios, y puede revocar este consentimiento en cualquier momento.',
      errFirst: 'Por favor escriba su nombre.',
      errLast: 'Por favor escriba su apellido.',
      errPhone: 'Por favor escriba un número de teléfono de EE. UU. válido de 10 dígitos.',
      errEmail: 'Por favor escriba un correo válido, o déjelo en blanco.',
      errConsent: 'Por favor marque la casilla de consentimiento para que podamos llamarle.',
      thanks: '¡Gracias, {name}! Un agente con licencia le llamará pronto.',
      orCall: '¿Necesita ayuda antes?',
      call: 'Llame al 1-800-380-6821',
      wa: 'WhatsApp',
      failed: 'No pudimos enviar su solicitud. Por favor llámenos al 1-800-380-6821 o escríbanos por WhatsApp.',
      filtered:
        'No pudimos enviar su solicitud en línea. Por favor llámenos al 1-800-380-6821 o escríbanos por WhatsApp.',
    },
  };

  var CSS =
    '.qc{max-width:460px;margin:16px auto 0;background:#fff;border:1px solid #e8e0f4;border-radius:12px;padding:18px 18px 16px;text-align:left;color:#3a2f47;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;box-sizing:border-box;box-shadow:0 1px 8px rgba(69,32,104,.08)}' +
    '.qc *{box-sizing:border-box}' +
    '.qc p{opacity:1;max-width:none;line-height:1.5;margin-left:0;margin-right:0}' +
    '.qc .qc-title{font-size:18px;font-weight:700;color:#452068;margin:0 0 4px;line-height:1.3}' +
    '.qc .qc-sub{font-size:15px;margin:0 0 12px;color:#3a2f47}' +
    '.qc-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-bottom:10px}' +
    '.qc-field{display:flex;flex-direction:column;gap:3px;margin-bottom:10px;min-width:0}' +
    '.qc-row .qc-field{margin-bottom:0}' +
    '.qc label.qc-lab{font-size:14px;font-weight:700;color:#452068}' +
    '.qc input[type=text],.qc input[type=tel],.qc input[type=email]{width:100%;height:44px;padding:0 12px;border:2px solid #e0d6ee;border-radius:10px;font-size:16px;font-family:inherit;color:#1a1a1a;background:#fff}' +
    '.qc input:focus{outline:none;border-color:#452068}' +
    '.qc-consent{display:flex;align-items:flex-start;gap:8px;font-size:14px;line-height:1.45;margin:2px 0 4px}' +
    '.qc-consent input{margin-top:2px;width:18px;height:18px;flex-shrink:0;accent-color:#452068}' +
    '.qc-link{background:none;border:0;padding:0;margin:0 0 8px 26px;color:#452068;font-size:14px;text-decoration:underline;cursor:pointer;font-family:inherit}' +
    '.qc-full{margin:0 0 10px 26px;font-size:13px;line-height:1.5;color:#3a2f47;background:#f7f2fb;border-radius:8px;padding:10px 12px}' +
    '.qc-full[hidden]{display:none}' +
    '.qc .qc-err{display:none;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;border-radius:8px;padding:8px 10px;font-size:14px;margin:0 0 10px}' +
    '.qc .qc-err.show{display:block}' +
    '.qc-btn{display:block;width:100%;min-height:46px;padding:10px 18px;border:0;border-radius:999px;background:#452068;color:#fff;font-size:16px;font-weight:700;font-family:inherit;cursor:pointer}' +
    '.qc-btn:hover{background:#311549}.qc-btn[disabled]{opacity:.65;cursor:default}' +
    '.qc-ok{text-align:center;padding:6px 0}' +
    '.qc .qc-ok p{margin:0 0 10px;font-size:16px;font-weight:700;color:#452068}' +
    '.qc .qc-ok p.qc-alt{font-size:14px;font-weight:400;color:#3a2f47;margin:0}' +
    '.qc-ok a{color:#452068;font-weight:700;text-decoration:underline}' +
    '.qc-hp{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;opacity:0!important;pointer-events:none!important}' +
    '@media(max-width:480px){.qc{padding:16px 14px 14px;margin-left:0;margin-right:0}}';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function validPhone(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
    return d.length === 10 && d.charAt(0) >= '2' && d.charAt(3) >= '2';
  }

  function addStyles() {
    if (document.getElementById('qc-styles')) return;
    var s = document.createElement('style');
    s.id = 'qc-styles';
    s.appendChild(document.createTextNode(CSS));
    document.head.appendChild(s);
  }

  function mount(root, n) {
    if (root.getAttribute('data-qc-ready')) return;
    root.setAttribute('data-qc-ready', '1');
    var lang = root.getAttribute('data-lang') === 'es' ? 'es' : 'en';
    var t = T[lang];
    var id = 'qc' + n;
    var source = root.getAttribute('data-source') || '';
    var lookingFor = root.getAttribute('data-looking-for') || '';
    var title = root.getAttribute('data-title') || '';
    var sub = root.getAttribute('data-sub') || '';

    root.innerHTML =
      '<form class="qc-form" novalidate>' +
      (title ? '<h3 class="qc-title">' + esc(title) + '</h3>' : '') +
      (sub ? '<p class="qc-sub">' + esc(sub) + '</p>' : '') +
      '<input type="text" name="_hp_name" class="qc-hp" tabindex="-1" autocomplete="off" aria-hidden="true" value="">' +
      '<div class="qc-row">' +
      '<div class="qc-field"><label class="qc-lab" for="' + id + '-first">' + esc(t.first) + '</label>' +
      '<input type="text" id="' + id + '-first" name="first_name" autocomplete="given-name"></div>' +
      '<div class="qc-field"><label class="qc-lab" for="' + id + '-last">' + esc(t.last) + '</label>' +
      '<input type="text" id="' + id + '-last" name="last_name" autocomplete="family-name"></div>' +
      '</div>' +
      '<div class="qc-field"><label class="qc-lab" for="' + id + '-phone">' + esc(t.phone) + '</label>' +
      '<input type="tel" id="' + id + '-phone" name="phone" autocomplete="tel" inputmode="tel" placeholder="(305) 000-0000"></div>' +
      '<div class="qc-field"><label class="qc-lab" for="' + id + '-email">' + esc(t.email) + '</label>' +
      '<input type="email" id="' + id + '-email" name="email" autocomplete="email"></div>' +
      '<label class="qc-consent"><input type="checkbox" id="' + id + '-consent"> <span>' + esc(t.consentShort) + '</span></label>' +
      '<button type="button" class="qc-link" aria-expanded="false" aria-controls="' + id + '-full">' + esc(t.consentView) + '</button>' +
      '<div class="qc-full" id="' + id + '-full" hidden><strong>' + esc(t.consentTitle) + '</strong><br>' + esc(t.consentFull) + '</div>' +
      '<p class="qc-err" id="' + id + '-err" role="alert"></p>' +
      '<button type="submit" class="qc-btn" id="' + id + '-submit">' + esc(t.button) + '</button>' +
      '</form>' +
      '<div class="qc-ok" id="' + id + '-ok" hidden></div>';

    var form = root.querySelector('form');
    var first = root.querySelector('#' + id + '-first');
    var last = root.querySelector('#' + id + '-last');
    var phone = root.querySelector('#' + id + '-phone');
    var email = root.querySelector('#' + id + '-email');
    var consent = root.querySelector('#' + id + '-consent');
    var err = root.querySelector('#' + id + '-err');
    var btn = root.querySelector('#' + id + '-submit');
    var ok = root.querySelector('#' + id + '-ok');
    var toggle = root.querySelector('.qc-link');
    var full = root.querySelector('.qc-full');
    var sending = false;

    toggle.addEventListener('click', function () {
      var open = full.hasAttribute('hidden');
      if (open) full.removeAttribute('hidden');
      else full.setAttribute('hidden', '');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.textContent = open ? t.consentHide : t.consentView;
    });

    function showErr(msg) {
      err.textContent = msg;
      err.className = 'qc-err show';
    }
    function clearErr() {
      err.textContent = '';
      err.className = 'qc-err';
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      clearErr();
      var name = first.value.trim();
      var lname = last.value.trim();
      var ph = phone.value.trim();
      var em = email.value.trim();
      if (!name) return showErr(t.errFirst), first.focus();
      if (!lname) return showErr(t.errLast), last.focus();
      if (!validPhone(ph)) return showErr(t.errPhone), phone.focus();
      if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return showErr(t.errEmail), email.focus();
      if (!consent.checked) return showErr(t.errConsent), consent.focus();

      sending = true;
      btn.disabled = true;
      btn.textContent = t.sending;

      var tags = ['quick-callback'];
      if (lang === 'es') tags.push('spanish-lead');
      var payload = {
        first_name: name,
        last_name: lname,
        lastName: lname,
        phone: ph,
        email: em,
        looking_for: lookingFor,
        source: source,
        consent: 'yes',
        language: lang,
        tags: tags.join(','),
        page: window.location.href,
        submitted_at: new Date().toISOString(),
      };

      function fail(msg) {
        sending = false;
        btn.disabled = false;
        btn.textContent = t.button;
        showErr(msg);
      }

      var done = false;
      fetch(WEBHOOK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then(function (res) {
          return res
            .json()
            .catch(function () {
              return {};
            })
            .then(function (body) {
              if (!res.ok || (body && body.ok === false)) return fail(t.failed);
              // Spam-filtered submissions come back 200 + filtered:true — never show a thank-you for those.
              if (body && body.filtered) return fail(t.filtered);
              done = true;
              form.style.display = 'none';
              ok.innerHTML =
                '<p>' + esc(t.thanks.replace('{name}', name)) + '</p>' +
                '<p class="qc-alt">' + esc(t.orCall) + ' <a href="tel:18003806821">' + esc(t.call) + '</a> · ' +
                '<a href="https://wa.me/13054646888" target="_blank" rel="noopener">' + esc(t.wa) + '</a></p>';
              ok.removeAttribute('hidden');
              try {
                if (typeof gtag === 'function')
                  gtag('event', 'quick_callback_submit', { page: window.location.pathname, form: source });
              } catch (x) {}
            });
        })
        .catch(function () {
          if (!done) fail(t.failed);
        });
    });
  }

  function init() {
    var roots = document.querySelectorAll('.qc[data-source]');
    if (!roots.length) return;
    addStyles();
    for (var i = 0; i < roots.length; i++) mount(roots[i], i + 1);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
