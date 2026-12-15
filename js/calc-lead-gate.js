/**
 * Calculator lead gate (Medigap, Enrollment, Advantage-vs-Supplement — EN + ES).
 *
 * Lead-first pattern from the life calculator redesign: the calculator result
 * stays free; a short gate (first name + phone + the site's existing TCPA
 * consent, email optional, ZIP where quotes depend on it) unlocks the
 * personalized next step and a callback.
 *
 * Exactly ONE GHL send per browser session, and only after the gate passes.
 * The send goes to the existing, already-allowlisted primary lead webhook
 * (dc6c8b35…, the same one the ES Medicare pages already use with
 * language "es"). js/form-spam-guard.js intercepts it and routes it through
 * /.netlify/functions/submit-lead — nothing here talks to GHL directly.
 *
 * Funnel / drop-off events go to GA4 (gtag) only, never to GHL.
 *
 * Markup: <section class="clg" id="calcLeadGate" data-calc="medigap|enrollment|avs" data-lang="en|es"></section>
 * Calculators announce results with:
 *   document.dispatchEvent(new CustomEvent('thei:calc-result', { detail: {...} }))
 */
(function () {
  'use strict';
  var ROOT = document.getElementById('calcLeadGate');
  if (!ROOT) return;
  var CALC = ROOT.getAttribute('data-calc') || 'calc';
  var LANG = ROOT.getAttribute('data-lang') === 'es' ? 'es' : 'en';
  var ES = LANG === 'es';

  /* Existing allowlisted webhook — unchanged ID (primary EN lead form, also used by ES Medicare pages). */
  var WEBHOOK = 'https://services.leadconnectorhq.com/hooks/RINM4TCnM4hN06UA1aK0/webhook-trigger/dc6c8b35-9480-412e-b56d-4a4c8c7bd438';
  var SENT_KEY = 'thei_calc_gate_sent'; // shared by the three calculators: one contact per session

  var detail = {};
  var viewed = false, started = false, sending = false, sentNow = false;

  /* ---------- copy ---------- */
  var COMMON = {
    en: {
      fname: 'First name', lname: 'Last name', phone: 'Mobile phone', email: 'Email (optional)', zip: 'ZIP code',
      consentShort: 'I agree to be contacted by a licensed agent at The Health Experts Insurance.',
      consentFullTitle: 'TCPA Notice & Consent', consentView: 'View full consent', consentHide: 'Hide full consent',
      consentFull: "By providing your phone number and checking this box, you authorize The Health Experts Insurance, its agents, and representatives to contact you via phone, text, email, or other electronic means at the number you provided, even if that number is on the National Do Not Call Registry. Standard message and data rates apply. You understand you're not required to agree to this to purchase services, and you can revoke this consent at any time.",
      privacy: 'We never sell or share your personal information.', privacyLink: 'Privacy Policy', privacyHref: '/privacy',
      errName: 'Please enter your first name.', errLast: 'Please enter your last name.', errPhone: 'Please enter a valid 10-digit US phone number.',
      errZip: 'Please enter your 5-digit ZIP code.', errEmail: 'That email doesn’t look right (or leave it blank).',
      errConsent: 'Please check the box so an agent can contact you.',
      sendErr: 'Something went wrong saving your request. Please try again or call 1-800-380-6821.',
      sending: 'Sending…', talk: 'Prefer to talk? Call', or: 'or', wa: 'WhatsApp us',
      waText: 'Hi, I just used your Medicare calculator and have a question.',
      free: 'Free, no obligation. Licensed agents, English & Spanish.',
      already: 'We already have your request from this visit — no need to send it again.',
      doneTitle: function (n) { return 'You’re all set' + (n ? ', ' + n : '') + '.'; },
      doneCall: 'A licensed agent from The Health Experts Insurance will contact you at the number you gave us.'
    },
    es: {
      fname: 'Nombre', lname: 'Su apellido', phone: 'Teléfono celular', email: 'Correo electrónico (opcional)', zip: 'Código postal',
      consentShort: 'Acepto ser contactado/a por un agente licenciado de The Health Experts Insurance.',
      consentFullTitle: 'TCPA Notice & Consent', consentView: 'Ver consentimiento completo', consentHide: 'Ocultar consentimiento completo',
      consentFull: 'Al proporcionar su número de teléfono y marcar esta casilla, autoriza a The Health Experts Insurance, sus agentes y representantes a contactarle por teléfono, mensaje de texto, correo electrónico u otros medios electrónicos al número proporcionado, incluso si ese número está en el Registro Nacional de No Llamar. Se aplican tarifas estándar de mensajes y datos. Entiende que no está obligado/a a aceptar esto para adquirir servicios, y puede revocar este consentimiento en cualquier momento.',
      privacy: 'Nunca vendemos ni compartimos su información personal.', privacyLink: 'Política de Privacidad', privacyHref: '/es/privacidad',
      errName: 'Por favor escriba su nombre.', errLast: 'Por favor escriba su apellido.', errPhone: 'Escriba un número de teléfono de EE. UU. válido de 10 dígitos.',
      errZip: 'Escriba su código postal de 5 dígitos.', errEmail: 'Ese correo no parece correcto (o déjelo en blanco).',
      errConsent: 'Marque la casilla para que un agente pueda contactarle.',
      sendErr: 'Algo salió mal al guardar su solicitud. Intente de nuevo o llame al 1-800-380-6821.',
      sending: 'Enviando…', talk: '¿Prefiere hablar? Llame al', or: 'o', wa: 'escríbanos por WhatsApp',
      waText: 'Hola, acabo de usar su calculadora de Medicare y tengo una pregunta.',
      free: 'Gratis y sin compromiso. Agentes licenciados, en español e inglés.',
      already: 'Ya recibimos su solicitud en esta visita — no hace falta enviarla otra vez.',
      doneTitle: function (n) { return '¡Listo' + (n ? ', ' + n : '') + '!'; },
      doneCall: 'Un agente licenciado de The Health Experts Insurance le contactará al número que nos dio.'
    }
  };

  var CALCS = {
    medigap: {
      zip: true,
      source: { en: 'Medigap Plan Calculator', es: 'Calculadora Medigap (ES)' },
      coverage: { en: 'Medicare Supplement', es: 'Medicare Supplement' },
      tag: 'medigap-calc',
      en: {
        kicker: 'Next step', title: 'Get real Plan G, N and High-Deductible G prices for your ZIP',
        sub: 'The comparison above is free. Tell us where to send actual quotes from the carriers we represent.',
        leanQ: 'Leaning toward? (optional)', lean: [['G', 'Plan G'], ['N', 'Plan N'], ['HD', 'High-Deductible G'], ['unsure', 'Not sure']],
        btn: 'Get my real quotes'
      },
      es: {
        kicker: 'Siguiente paso', title: 'Reciba precios reales del Plan G, N y G de deducible alto para su código postal',
        sub: 'La comparación de arriba es gratis. Díganos a dónde enviarle cotizaciones reales de las compañías que representamos.',
        leanQ: '¿Cuál le interesa más? (opcional)', lean: [['G', 'Plan G'], ['N', 'Plan N'], ['HD', 'G de deducible alto'], ['unsure', 'No estoy seguro/a']],
        btn: 'Quiero mis cotizaciones'
      }
    },
    enrollment: {
      zip: false,
      source: { en: 'Medicare Enrollment Calculator', es: 'Calculadora de Inscripción (ES)' },
      coverage: { en: 'Medicare', es: 'Medicare' },
      tag: 'enrollment-calc',
      en: {
        kicker: 'Next step', title: 'Get your personal enrollment checklist',
        sub: 'Your window above is free. Unlock the step-by-step checklist for your dates, and a licensed agent will help you compare plans at no cost.',
        btn: 'Show my checklist'
      },
      es: {
        kicker: 'Siguiente paso', title: 'Reciba su lista personal de inscripción',
        sub: 'Su período de arriba es gratis. Vea la lista paso a paso para sus fechas, y un agente licenciado le ayudará a comparar planes sin costo.',
        btn: 'Ver mi lista'
      }
    },
    avs: {
      zip: true,
      source: { en: 'Advantage vs Supplement Calculator', es: 'Calculadora Advantage vs Suplemento (ES)' },
      coverage: { en: 'Medicare Advantage vs Supplement', es: 'Medicare Advantage vs Supplement' },
      tag: 'adv-vs-supp-calc',
      en: {
        kicker: 'Next step', title: 'Check your doctors and get real plan prices',
        sub: 'Your estimate above is free. A licensed agent can check which plans in your ZIP include your doctors and pull real Supplement quotes.',
        btn: 'Check my options'
      },
      es: {
        kicker: 'Siguiente paso', title: 'Verifique sus médicos y reciba precios reales',
        sub: 'Su estimado de arriba es gratis. Un agente licenciado puede revisar qué planes en su código postal incluyen a sus médicos y buscar cotizaciones reales de Suplementario.',
        btn: 'Revisar mis opciones'
      }
    }
  };
  var CFG = CALCS[CALC] || CALCS.medigap;
  var C = COMMON[LANG];
  var P = CFG[LANG];

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function digits(v) { var d = String(v || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d; }
  function validPhone(v) { var d = digits(v); return d.length === 10 && d[0] >= '2' && d[3] >= '2'; }
  function alreadySent() { try { return !!sessionStorage.getItem(SENT_KEY); } catch (e) { return false; } }
  function markSent() { try { sessionStorage.setItem(SENT_KEY, JSON.stringify({ at: Date.now(), calc: CALC })); } catch (e) {} }
  function track(name, params) {
    if (typeof window.gtag !== 'function') return;
    var p = { page: location.pathname, language: LANG, calc: CALC };
    for (var k in (params || {})) p[k] = params[k];
    try { window.gtag('event', name, p); } catch (e) {}
  }
  function $(id) { return document.getElementById(id); }

  /* ---------- render gate ---------- */
  function render() {
    var lean = P.lean ? '<div class="clg-q"><div class="clg-qlbl">' + esc(P.leanQ) + '</div><div class="clg-chips" role="group">' +
      P.lean.map(function (o) { return '<button type="button" class="clg-chip" data-lean="' + o[0] + '" aria-pressed="false">' + esc(o[1]) + '</button>'; }).join('') + '</div></div>' : '';
    var zip = CFG.zip ? '<label class="clg-lbl">' + esc(C.zip) + '<input id="clgZip" name="postal_code" type="text" inputmode="numeric" autocomplete="postal-code" maxlength="5" required></label>' : '';
    var waHref = 'https://wa.me/13054646888?text=' + encodeURIComponent(C.waText);
    ROOT.innerHTML =
      '<div class="clg-card" id="clgCard">' +
        '<div class="clg-kicker">' + esc(P.kicker) + '</div>' +
        '<h2 class="clg-title">' + esc(P.title) + '</h2>' +
        '<p class="clg-sub">' + esc(P.sub) + '</p>' +
        '<form id="clgForm" class="clg-form" novalidate>' +
          '<input type="text" name="_hp_name" tabindex="-1" autocomplete="off" aria-hidden="true" class="clg-hp" value="">' +
          lean +
          '<div class="clg-grid">' +
            '<label class="clg-lbl">' + esc(C.fname) + '<input id="clgFirst" name="first_name" type="text" autocomplete="given-name" maxlength="40" required></label>' +
            '<label class="clg-lbl">' + esc(C.lname) + '<input id="clgLast" name="last_name" type="text" autocomplete="family-name" maxlength="40" required></label>' +
          '</div>' +
          '<div class="clg-grid clg-contact">' +
            '<label class="clg-lbl">' + esc(C.phone) + '<input id="clgPhone" name="phone" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="16" required></label>' +
            zip +
          '</div>' +
          '<label class="clg-lbl clg-email">' + esc(C.email) + '<input id="clgEmail" name="email" type="email" autocomplete="email" maxlength="80"></label>' +
          '<div class="clg-consent"><label><input id="clgConsent" type="checkbox" value="yes"> <span>' + esc(C.consentShort) + '</span></label>' +
            '<button type="button" class="clg-link" id="clgConsentToggle" aria-expanded="false">' + esc(C.consentView) + '</button>' +
            '<div class="clg-consent-full" id="clgConsentFull" hidden><strong>' + esc(C.consentFullTitle) + '</strong><p>' + esc(C.consentFull) + '</p></div>' +
          '</div>' +
          '<p class="clg-err" id="clgError" role="alert" hidden></p>' +
          '<button type="submit" class="clg-btn" id="clgSubmit">' + esc(P.btn) + '</button>' +
          '<p class="clg-fine">' + esc(C.free) + ' ' + esc(C.privacy) + ' <a href="' + C.privacyHref + '">' + esc(C.privacyLink) + '</a></p>' +
        '</form>' +
        '<p class="clg-talk">' + esc(C.talk) + ' <a href="tel:+18003806821" data-clg-call>1-800-380-6821</a> ' + esc(C.or) + ' <a href="' + waHref + '" target="_blank" rel="noopener" data-clg-wa>' + esc(C.wa) + '</a>.</p>' +
      '</div>';
    bind();
  }

  var lean = '';
  function bind() {
    var form = $('clgForm');
    form.addEventListener('submit', submit);
    form.addEventListener('focusin', function () {
      if (!started) { started = true; track('calc_gate_start'); }
    });
    $('clgConsentToggle').addEventListener('click', function () {
      var full = $('clgConsentFull');
      full.hidden = !full.hidden;
      this.setAttribute('aria-expanded', String(!full.hidden));
      this.textContent = full.hidden ? C.consentView : C.consentHide;
    });
    Array.prototype.forEach.call(ROOT.querySelectorAll('.clg-chip'), function (b) {
      b.addEventListener('click', function () {
        lean = b.getAttribute('data-lean');
        Array.prototype.forEach.call(ROOT.querySelectorAll('.clg-chip'), function (x) {
          var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on));
        });
        if (!started) { started = true; track('calc_gate_start'); }
      });
    });
    var z = $('clgZip');
    if (z) z.addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 5); });
    ROOT.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a');
      if (!a) return;
      if (a.hasAttribute('data-clg-call')) track('click_to_call', { source: 'calc-gate' });
      if (a.hasAttribute('data-clg-wa')) track('whatsapp_click', { source: 'calc-gate' });
    });
  }

  /* ---------- result summary (agent-readable; plain words only) ---------- */
  function money(n) { n = Number(n); return isFinite(n) ? '$' + Math.round(n).toLocaleString('en-US') : ''; }
  function summary() {
    var d = detail || {};
    if (CALC === 'medigap') {
      return 'Medigap calculator. Monthly premiums used: Plan G ' + money(d.premium_g) + ', Plan N ' + money(d.premium_n) +
        ', High-Deductible G ' + money(d.premium_hd) + (d.edited ? ' (visitor entered their own numbers)' : ' (sample estimates)') +
        '. Leaning: ' + (lean || 'not given') + '.';
    }
    if (CALC === 'enrollment') {
      return 'Enrollment calculator. Situation: ' + (d.window_label || d.window_type || 'unknown') +
        (d.window_start ? '. Window: ' + d.window_start + ' to ' + d.window_end : '') +
        (d.days_left != null ? '. Days left: ' + d.days_left : '') + '.';
    }
    return 'Advantage vs Supplement calculator. Age ' + (d.age || '?') + ', ' + (d.usage || '?') + ' usage, keep doctors: ' +
      (d.keep_doctors ? 'yes' : 'no') + ', travels: ' + (d.travel ? 'yes' : 'no') + '. 20 year estimate: Advantage ' +
      money(d.ma_20yr) + ', Supplement ' + money(d.mg_20yr) + '.';
  }

  function buildPayload(f) {
    var tags = ['calc_lead', CFG.tag];
    if (ES) tags.push('spanish-lead');
    var cf = { calc_name: CALC, calc_language: LANG, calc_completion: 'gate', calc_timestamp: new Date().toISOString(), calc_summary: summary() };
    var d = detail || {};
    Object.keys(d).forEach(function (k) { if (d[k] !== undefined && d[k] !== null && typeof d[k] !== 'object') cf['calc_' + k] = d[k]; });
    if (lean) cf.calc_medigap_leaning = lean;
    var p = {
      first_name: f.first, firstName: f.first,
      last_name: f.last, lastName: f.last,
      phone: f.phone,
      email: f.email || '',
      consent: 'yes',
      coverage_type: CFG.coverage[LANG],
      language: LANG, lang: LANG,
      source: CFG.source[LANG],
      page_label: CFG.source[LANG],
      additional_notes: summary(),
      tags: tags,
      customFields: cf
    };
    if (f.zip) p.postal_code = f.zip;
    return p;
  }

  /* ---------- the one GHL send ---------- */
  function fail(msg, reason) {
    var err = $('clgError'); err.textContent = msg; err.hidden = false;
    track('calc_gate_error', { reason: reason });
  }
  function submit(ev) {
    if (ev) ev.preventDefault();
    if (sending) return;
    var f = {
      first: $('clgFirst').value.trim(),
      last: $('clgLast').value.trim(),
      phone: $('clgPhone').value.trim(),
      email: $('clgEmail').value.trim(),
      zip: CFG.zip ? $('clgZip').value.replace(/\D/g, '').slice(0, 5) : ''
    };
    var consent = $('clgConsent').checked;
    if (!f.first) return fail(C.errName, 'name');
    if (!f.last) return fail(C.errLast, 'last_name');
    if (!validPhone(f.phone)) return fail(C.errPhone, 'phone');
    if (CFG.zip && !/^\d{5}$/.test(f.zip)) return fail(C.errZip, 'zip');
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return fail(C.errEmail, 'email');
    if (!consent) return fail(C.errConsent, 'consent');
    $('clgError').hidden = true;
    if (alreadySent()) { track('calc_gate_repeat'); reveal(f, true); return; } // one send per session
    sending = true;
    var btn = $('clgSubmit'); btn.disabled = true; btn.textContent = C.sending;
    fetch(WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buildPayload(f)) })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('lead not accepted (' + (res && res.status) + ')');
        return res.json().catch(function () { return {}; });
      })
      .then(function (body) {
        if (body && body.ok === false) throw new Error('lead not accepted');
        markSent(); sentNow = true;
        track('calc_lead_sent');
        reveal(f, false);
      })
      .catch(function (x) {
        sending = false; btn.disabled = false; btn.textContent = P.btn;
        fail(C.sendErr, 'send');
        if (window.console) console.warn('calc lead not saved', x && x.message);
      });
  }

  /* ---------- unlocked next step ---------- */
  var NEXT = {
    medigap: function (f) {
      return ES ? [
        'Le enviaremos precios reales' + (f.zip ? ' para ' + esc(f.zip) : '') + ' de las compañías que representamos' + (lean && lean !== 'unsure' ? ', empezando por el ' + esc(labelFor(lean)) : '') + '.',
        'Los planes Medigap están estandarizados: el Plan G de cualquier compañía cubre lo mismo. Lo que cambia es el precio y cómo sube con los años.',
        'Si está dentro de los 6 meses desde que empezó su Parte B (su período de inscripción abierta de Medigap), las compañías no pueden negarle ni cobrarle más por su salud.',
        'Tenga a mano su tarjeta de Medicare (fecha de inicio de la Parte B).'
      ] : [
        'We’ll send real prices' + (f.zip ? ' for ' + esc(f.zip) : '') + ' from the carriers we represent' + (lean && lean !== 'unsure' ? ', starting with ' + esc(labelFor(lean)) : '') + '.',
        'Medigap plans are standardized: Plan G from any company covers the same things. What differs is the price and how it rises over time.',
        'If you’re within 6 months of your Part B start date (your Medigap Open Enrollment Period), companies can’t turn you down or charge more because of your health.',
        'Have your Medicare card handy (it shows your Part B start date).'
      ];
    },
    enrollment: function () {
      var d = detail || {};
      var w = d.window_start ? (d.window_start + ' – ' + d.window_end) : '';
      if (d.window_type === 'gep') return ES ? [
        'Inscríbase en la Parte B durante el Período de Inscripción General: 1 de enero – 31 de marzo. La cobertura empieza el mes siguiente a su inscripción.',
        'Pregunte si le aplica una multa por inscripción tardía de la Parte B y de la Parte D.',
        'Un agente le ayudará a elegir cobertura de medicamentos y un plan para su código postal.'
      ] : [
        'Sign up for Part B during the General Enrollment Period: January 1 – March 31. Coverage starts the month after you sign up.',
        'Ask whether a Part B or Part D late-enrollment penalty applies to you.',
        'An agent will help you pick drug coverage and a plan for your ZIP.'
      ];
      if (d.window_type === 'sep' && d.sep_trigger === 'move') return ES ? [
        'Su ventana' + (w ? ' (' + esc(w) + ')' : '') + ': no la deje pasar.',
        'Mudarse fuera del área de servicio de su plan abre un Período de Inscripción Especial para cambiar de plan Medicare Advantage o de Parte D.',
        'Un agente revisará los planes disponibles en su nueva dirección.'
      ] : [
        'Your window' + (w ? ' (' + esc(w) + ')' : '') + ': don’t let it pass.',
        'Moving out of your plan’s service area opens a Special Enrollment Period to switch Medicare Advantage or Part D plans.',
        'An agent will check the plans available at your new address.'
      ];
      if (d.window_type === 'sep') return ES ? [
        'Su ventana' + (w ? ' (' + esc(w) + ')' : '') + ': no la deje pasar.',
        'Pida a su empleador o a Recursos Humanos el formulario CMS-L564 completado (prueba de cobertura de grupo) para inscribirse en la Parte B.',
        'Inscríbase en la Parte B con el Seguro Social (ssa.gov o 1-800-772-1213).',
        'Elija cobertura de medicamentos a tiempo para evitar la multa de la Parte D. Un agente le ayudará a comparar planes.'
      ] : [
        'Your window' + (w ? ' (' + esc(w) + ')' : '') + ': don’t let it pass.',
        'Ask your employer or HR to complete form CMS-L564 (proof of group coverage) for your Part B sign-up.',
        'Enroll in Part B through Social Security (ssa.gov or 1-800-772-1213).',
        'Pick drug coverage on time to avoid the Part D penalty. An agent will help you compare plans.'
      ];
      return ES ? [
        'Su período inicial' + (w ? ' (' + esc(w) + ')' : '') + ': si se inscribe en los 3 meses antes de su mes de cumpleaños, la cobertura empieza el 1.º de ese mes.',
        'Si ya recibe beneficios del Seguro Social, normalmente le inscriben en las Partes A y B automáticamente. Si no, inscríbase en ssa.gov o al 1-800-772-1213.',
        'Decida entre Medicare Original + Suplementario + Parte D, o un plan Medicare Advantage.',
        'Un agente le ayudará a comparar los planes de su código postal sin costo.'
      ] : [
        'Your initial window' + (w ? ' (' + esc(w) + ')' : '') + ': if you sign up in the 3 months before your birthday month, coverage starts the 1st of that month.',
        'If you already get Social Security benefits, you’re usually enrolled in Parts A and B automatically. If not, sign up at ssa.gov or 1-800-772-1213.',
        'Decide between Original Medicare + a Supplement + Part D, or a Medicare Advantage plan.',
        'An agent will help you compare plans in your ZIP at no cost.'
      ];
    },
    avs: function (f) {
      return ES ? [
        'Un agente revisará qué planes Advantage' + (f.zip ? ' en ' + esc(f.zip) : '') + ' incluyen a sus médicos y buscará cotizaciones reales de Suplementario.',
        'Tenga lista una lista de sus médicos y medicamentos.',
        'Recuerde: si prueba Advantage primero, cambiarse a un Suplementario después puede requerir evaluación médica.'
      ] : [
        'An agent will check which Advantage plans' + (f.zip ? ' in ' + esc(f.zip) : '') + ' include your doctors and pull real Supplement quotes.',
        'Have a list of your doctors and medications ready.',
        'Remember: if you try Advantage first, switching to a Supplement later can require medical underwriting.'
      ];
    }
  };
  function labelFor(k) { var o = (P.lean || []).filter(function (x) { return x[0] === k; })[0]; return o ? o[1] : k; }

  function reveal(f, repeat) {
    var items = (NEXT[CALC] || NEXT.medigap)(f);
    var card = $('clgCard');
    card.classList.add('clg-done');
    card.innerHTML =
      '<div class="clg-kicker">' + esc(P.kicker) + '</div>' +
      '<h2 class="clg-title">' + esc(C.doneTitle(f.first)) + '</h2>' +
      '<p class="clg-sub">' + esc(repeat ? C.already : C.doneCall) + '</p>' +
      '<ol class="clg-steps">' + items.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>' +
      '<p class="clg-talk">' + esc(C.talk) + ' <a href="tel:+18003806821" data-clg-call>1-800-380-6821</a>.</p>';
    try { card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
  }

  /* ---------- visibility + GA4 drop-off ---------- */
  function markViewed() {
    if (viewed) return;
    viewed = true;
    track('calc_gate_view');
  }
  function show() {
    ROOT.hidden = false;
    if (viewed) return;
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); markViewed(); }
      }, { threshold: 0.25 });
      io.observe(ROOT);
    } else {
      markViewed();
    }
  }
  document.addEventListener('thei:calc-result', function (e) {
    detail = (e && e.detail) || {};
    show();
  });
  window.addEventListener('pagehide', function () {
    if (viewed && !sentNow && !alreadySent()) track('calc_gate_dropoff', { gate_started: started ? 'yes' : 'no', transport_type: 'beacon' });
  });

  render();
  if (!ROOT.hidden) show();
})();
