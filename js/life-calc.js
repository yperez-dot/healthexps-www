
/* ===== THEI life insurance calculator v3 (shared EN + ES) =====
 * One engine for /life-insurance-calculator/ and /es/calculadora-seguro-de-vida/.
 * Formulas (LIFE_RATES, computeCoverage, getRateClass, calcRate, computeScore)
 * and buildEmailHtml are copied VERBATIM from the v2 pages; only the flow,
 * layout and lead sending changed.
 *
 * Lead sending: exactly ONE post per browser session, only after first name +
 * valid phone + TCPA consent. It goes to the page's existing GHL webhook URL,
 * which /js/form-spam-guard.js reroutes through /.netlify/functions/submit-lead
 * (spam checks, contact find-or-update by phone/email, one alert).
 * Funnel / drop-off stages go to GA4 only (gtag), never to GHL.
 */
(function () {
'use strict';
var ROOT = document.getElementById('lc');
if (!ROOT) return;
var LANG = ROOT.getAttribute('data-lang') === 'es' ? 'es' : 'en';

/* Existing webhook URLs — unchanged from v2 (EN 961af3bd…, ES 28058d00…). */
var WEBHOOK = {
  en: 'https://services.leadconnectorhq.com/hooks/RINM4TCnM4hN06UA1aK0/webhook-trigger/961af3bd-5a04-415f-9c59-6ada70219a4f',
  es: 'https://services.leadconnectorhq.com/hooks/RINM4TCnM4hN06UA1aK0/webhook-trigger/28058d00-7965-45e2-ae3c-e37459f9464b'
};
var WA_NUMBER = '13054646888'; // site-wide WhatsApp link (top bar / footer)
var PHONE_TEL = '18003806821';
var PHONE_TXT = '1-800-380-6821';
var STORE_KEY = 'life_calc_v3';
var SENT_KEY = 'life_calc_v3_sent';

/* --- VERBATIM from v2 --- */
window.LIFE_RATES = {
  "term20": {
    "F": {
      "18-24": {"preferred_plus": 0.0853, "preferred": 0.0940, "standard": 0.1044, "graded": 0.1288},
      "25-29": {"preferred_plus": 0.4349, "preferred": 0.4887, "standard": 0.6744, "graded": 0.9441},
      "30-34": {"preferred_plus": 0.4409, "preferred": 0.5275, "standard": 0.7279, "graded": 1.0190},
      "35-39": {"preferred_plus": 0.4926, "preferred": 0.6207, "standard": 0.8566, "graded": 1.1992},
      "40-44": {"preferred_plus": 0.6436, "preferred": 0.8320, "standard": 1.1482, "graded": 1.6075},
      "45-49": {"preferred_plus": 0.9507, "preferred": 1.1685, "standard": 1.6125, "graded": 2.2575},
      "50-54": {"preferred_plus": 1.3934, "preferred": 1.7272, "standard": 2.3835, "graded": 3.3368},
      "55-59": {"preferred_plus": 2.1502, "preferred": 2.7073, "standard": 3.7361, "graded": 5.2306},
      "60-64": {"preferred_plus": 4.0091, "preferred": 5.3638, "standard": 7.4020, "graded": 10.3628}
    },
    "M": {
      "18-24": {"preferred_plus": 0.0974, "preferred": 0.1044, "standard": 0.1157, "graded": 0.1436},
      "25-29": {"preferred_plus": 0.5218, "preferred": 0.6185, "standard": 0.8535, "graded": 1.1949},
      "30-34": {"preferred_plus": 0.5151, "preferred": 0.6476, "standard": 0.8937, "graded": 1.2511},
      "35-39": {"preferred_plus": 0.5549, "preferred": 0.7211, "standard": 0.9951, "graded": 1.3932},
      "40-44": {"preferred_plus": 0.7517, "preferred": 0.9899, "standard": 1.3661, "graded": 1.9126},
      "45-49": {"preferred_plus": 1.1863, "preferred": 1.4665, "standard": 2.0238, "graded": 2.8333},
      "50-54": {"preferred_plus": 1.7809, "preferred": 2.2056, "standard": 3.0437, "graded": 4.2612},
      "55-59": {"preferred_plus": 2.9224, "preferred": 3.5111, "standard": 4.8453, "graded": 6.7835},
      "60-64": {"preferred_plus": 5.7127, "preferred": 6.9255, "standard": 9.5572, "graded": 13.3801}
    }
  },
  "tobacco_multiplier": 2.6
};


var S = {
  income: 0, income_custom: false, zip: '', dependents: [], protecting: '', child_count: 0,
  youngest_child_age: 0, has_children: false, mortgage_balance: 0, other_debt: 0,
  debt_custom: false, debt_set: false, existing_coverage: 0, existing_unknown: false,
  existing_choice: null, liquid_savings: 0,
  recommended: 0, gross_need: 0, net_need: 0, years_to_replace: 0, income_replacement: 0,
  debt_payoff: 0, offsets: 0,
  age_range: '', dob: '', dob_m: '', dob_d: '', dob_y: '', age: 0, sex: '', tobacco: null,
  tobacco_type: 'none', conditions: [], rate_class: '', product_fit: '', quoted_low: 0,
  quoted_high: 0, score: 0,
  fname: '', lname: '', email: '', phone: '', consent: false,
  language: LANG, completion: '', timestamp: '', from: '',
  screen: 'age', history: [], started: false
};

/* --- VERBATIM from v2: formulas + results email template --- */
function computeCoverage() {
  let years = 0;
  if (S.has_children) {
    years = Math.max(5, Math.min(18, 21 - S.youngest_child_age));
  } else if (S.dependents.includes('spouse')) {
    years = 10;
  } else if (S.dependents.includes('parents') || S.dependents.includes('business')) {
    years = 5;
  } else {
    years = 0;
  }

  const PV_FACTOR = 0.85;
  const income_replacement = S.income * years * PV_FACTOR;

  // Education fund removed from formula (Q3 still drives YEARS_TO_REPLACE for income replacement)
  const debt_payoff = S.mortgage_balance + S.other_debt;
  const final_expenses = 15000;
  const gross_need = income_replacement + debt_payoff + final_expenses;
  const offsets = S.existing_coverage + (S.liquid_savings * 0.5);
  const net_need = gross_need - offsets;

  S.years_to_replace = years;
  S.income_replacement = income_replacement;
  S.debt_payoff = debt_payoff;
  S.offsets = offsets;
  S.gross_need = gross_need;

  if (net_need <= 0 || S.dependents.includes('none') || S.dependents.length === 0) {
    S.recommended = 0;
    S.product_fit = 'final_expense';
    return;
  }

  // Round UP to nearest $50K (ceiling). 20x income cap is an underwriting note for agents, not applied here.
  let recommended = Math.ceil(net_need / 50000) * 50000;
  if (net_need > 0 && net_need < 50000) recommended = 50000;

  S.net_need = net_need;
  S.recommended = recommended;
  S.product_fit = 'term_20';
}

function getRateClass() {
  const c = S.conditions;
  let cls = 'preferred_plus';
  
  if (c.includes('cardiac') || c.includes('cancer') || c.includes('respiratory') || c.includes('organ')) {
    cls = 'graded';
  } else if (c.includes('diabetes')) {
    cls = 'standard';
  } else if (c.includes('controlled_bp')) {
    cls = 'preferred';
  }
  
  if (S.tobacco) {
    const steps = ['preferred_plus', 'preferred', 'standard', 'graded'];
    const idx = steps.indexOf(cls);
    cls = steps[Math.min(idx + 1, steps.length - 1)];
  }
  
  if (S.age >= 70 && (cls === 'standard' || cls === 'graded')) {
    cls = 'graded';
  }
  
  S.rate_class = cls;
}

function calcRate() {
  const cls = S.rate_class;
  
  if (cls === 'graded' || S.age >= 65) {
    S.product_fit = 'final_expense';
    S.quoted_low = 0;
    S.quoted_high = 0;
    return;
  }
  
  S.product_fit = 'term_20';
  
  // Get age band
  let band = null;
  if (S.age >= 18 && S.age < 25) band = '18-24';
  else if (S.age >= 25 && S.age < 30) band = '25-29';
  else if (S.age >= 30 && S.age < 35) band = '30-34';
  else if (S.age >= 35 && S.age < 40) band = '35-39';
  else if (S.age >= 40 && S.age < 45) band = '40-44';
  else if (S.age >= 45 && S.age < 50) band = '45-49';
  else if (S.age >= 50 && S.age < 55) band = '50-54';
  else if (S.age >= 55 && S.age < 60) band = '55-59';
  else if (S.age >= 60 && S.age < 65) band = '60-64';
  
  if (!band) {
    S.product_fit = 'final_expense';
    return;
  }
  
  const sex = S.sex || 'M';
  const ratePerThousand = window.LIFE_RATES.term20[sex][band][cls];
  const coverage = S.recommended;
  const monthlyBase = (coverage / 1000) * ratePerThousand / 12;
  const monthlyWithTobacco = S.tobacco
    ? monthlyBase * window.LIFE_RATES.tobacco_multiplier
    : monthlyBase;
  
  S.quoted_low = Math.round(monthlyWithTobacco * 0.85);
  S.quoted_high = Math.round(monthlyWithTobacco * 1.20);
}

function computeScore() {
  let score = 0;
  if (S.recommended >= 1000000) score += 30;
  else if (S.recommended >= 500000) score += 22;
  else if (S.recommended >= 250000) score += 14;
  else score += 6;
  
  if (S.has_children) {
    if (S.youngest_child_age < 10) score += 20;
    else if (S.youngest_child_age < 18) score += 12;
  }
  
  if (S.existing_coverage === 0) score += 20;
  else if (S.existing_coverage < S.income) score += 10;
  
  const classScore = { preferred_plus: 15, preferred: 12, standard: 8, graded: 4 };
  score += classScore[S.rate_class] || 0;
  
  if (S.income >= 125000) score += 15;
  else if (S.income >= 75000) score += 10;
  else if (S.income >= 40000) score += 5;
  
  return score;
}

function buildEmailHtml() {
  var lang = S.language || 'en';
  var es = lang === 'es';
  var cov   = S.recommended ? Math.round(S.recommended).toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}) : '$0';
  var inc   = S.income_replacement ? Math.round(S.income_replacement).toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}) : '$0';
  var debt  = S.debt_payoff ? Math.round(S.debt_payoff).toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}) : '$0';
  var off   = S.offsets ? '−' + Math.round(S.offsets).toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}) : '$0';
  var name  = S.fname || (es ? 'Hola' : 'there');
  var url   = es ? 'https://healthexps.com/es/calculadora-seguro-de-vida/' : 'https://healthexps.com/life-insurance-calculator/';
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f4f0fa;font-family:Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:12px;overflow:hidden;">
  <tr><td style="background:#452068;padding:28px 24px;text-align:center;">
    <img src="https://healthexps.com/images/logo.webp" alt="The Health Experts Insurance" style="height:44px;margin-bottom:14px;display:block;margin:0 auto 14px;">
    <div style="font-size:14px;font-weight:700;color:rgba(255,255,255,0.7);letter-spacing:.1em;text-transform:uppercase;margin-bottom:8px;">${es?'TU ESTIMADO DE COBERTURA':'YOUR COVERAGE ESTIMATE'}</div>
    <div style="font-size:38px;font-weight:700;color:#fff;line-height:1;">${cov}</div>
    <div style="font-size:14.5px;color:rgba(255,255,255,0.75);margin-top:6px;">${es?'en cobertura de seguro de vida recomendada':'in recommended life insurance coverage'}</div>
  </td></tr>
  <tr><td style="padding:24px;">
    <p style="font-size:16px;color:#241a30;margin:0 0 14px;">${es?'Hola':'Hi'} ${name},</p>
    <p style="font-size:16px;color:#3a2f47;line-height:1.6;margin:0 0 20px;">${es?'Aquí está el estimado de cobertura de tu sesión con la Calculadora de Seguro de Vida. Así es como llegamos a este número:':'Here\'s the coverage estimate from your Life Insurance Calculator session. Here\'s how we got there:'}</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;margin-bottom:20px;border-collapse:collapse;">
      <tr><td colspan="2" style="padding:9px 12px;background:#f4f0fa;color:#452068;font-weight:700;font-size:14px;letter-spacing:.06em;text-transform:uppercase;">${es?'CÓMO LO CALCULAMOS':'HOW WE CALCULATED IT'}</td></tr>
      <tr><td style="padding:9px 12px;border-bottom:1px solid #f0e8fa;color:#3a2f47;">${es?'Reemplazo de ingresos':'Income replacement'}</td><td style="padding:9px 12px;border-bottom:1px solid #f0e8fa;font-weight:600;text-align:right;">${inc}</td></tr>
      <tr><td style="padding:9px 12px;border-bottom:1px solid #f0e8fa;color:#3a2f47;">${es?'Hipoteca y deudas':'Mortgage &amp; debts'}</td><td style="padding:9px 12px;border-bottom:1px solid #f0e8fa;font-weight:600;text-align:right;">${debt}</td></tr>
      <tr><td style="padding:9px 12px;border-bottom:1px solid #f0e8fa;color:#3a2f47;">${es?'Gastos finales':'Final expenses'}</td><td style="padding:9px 12px;border-bottom:1px solid #f0e8fa;font-weight:600;text-align:right;">$15,000</td></tr>
      <tr><td style="padding:9px 12px;border-bottom:1px solid #f0e8fa;color:#3a2f47;">${es?'Menos: cobertura y ahorros existentes':'Less: existing coverage &amp; savings'}</td><td style="padding:9px 12px;border-bottom:1px solid #f0e8fa;font-weight:600;text-align:right;">${off}</td></tr>
      <tr><td style="padding:9px 12px;background:#f4f0fa;font-weight:700;color:#452068;">${es?'Tu necesidad de cobertura':'Your coverage need'}</td><td style="padding:9px 12px;background:#f4f0fa;font-weight:700;color:#452068;text-align:right;">${cov}</td></tr>
    </table>
    <div style="text-align:center;margin-bottom:20px;">
      <a href="${url}" style="display:inline-block;background:#452068;color:#fff;font-weight:700;font-size:16px;padding:14px 28px;border-radius:50px;text-decoration:none;">${es?'Ver Cuánto Cuesta →':'See What This Costs Me →'}</a>
    </div>
    <p style="font-size:14.5px;color:#5a5068;text-align:center;line-height:1.6;margin-bottom:0;">
      ${es?'Un agente bilingüe licenciado puede confirmar tu tarifa exacta con 14+ aseguradoras — gratis, sin compromiso.':'A licensed bilingual agent can confirm your exact rate with 14+ carriers — free, no obligation.'}<br>
      <strong style="color:#452068;">1-800-380-6821</strong> &nbsp;|&nbsp;
      <a href="https://wa.me/13054646888" style="color:#25D366;font-weight:700;">WhatsApp</a>
    </p>
  </td></tr>
  <tr><td style="background:#f9f6fd;padding:14px 24px;border-top:1px solid #ece5f0;">
    <p style="font-size:14.5px;color:#5a5068;line-height:1.5;margin:0;">${es?'Necesidad de cobertura estimada solo para fines ilustrativos. Las cotizaciones reales varían según asegurador, historial de salud y monto de cobertura.':'Estimated coverage need for illustrative purposes only. Actual quotes vary by carrier, health history, and coverage amount.'} The Health Experts Insurance &middot; Doral, FL &middot; 1-800-380-6821</p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}

/* --- end verbatim --- */

/* ---------- strings ---------- */
var T = {
en: {
  step: 'Step', of: 'of', back: 'Back', next: 'Next', seeResult: 'See my coverage',
  ageQ: 'How old are you?', ageWhy: 'Age is the biggest factor in what coverage costs.',
  ageOpts: [['u40','Under 40'],['40-54','40–54'],['55-64','55–64'],['65-74','65–74'],['75+','75+']],
  whoQ: 'Who are you protecting?', whoWhy: 'This sets how many years of income your coverage should replace.',
  whoOpts: [['spouse_kids','Spouse & kids','👨‍👩‍👧'],['kids','My kids','🧒'],['spouse','Spouse or partner','💑'],['parents','My parents','👵'],['business','Business partner','💼'],['none','Just final expenses','🕊️']],
  zipQ: 'What’s your ZIP code?', zipWhy: 'Carriers and prices vary by area. We serve all of Florida.', zipPh: 'e.g. 33126', zipErr: 'Enter a 5-digit ZIP code.',
  childQ: 'How old is your youngest child?', childWhy: 'Younger kids need your income for more years.',
  childOpts: [[3,'Under 5'],[8,'5–10'],[14,'11–16'],[19,'17–21']],
  incomeQ: 'What’s your yearly income before taxes?', incomeWhy: 'An estimate is fine — this is the income your family would need to replace.',
  incomeOpts: [[30000,'Under $40,000'],[57500,'$40,000 – $75,000'],[100000,'$75,000 – $125,000'],[162500,'$125,000 – $200,000'],[250000,'$200,000+']],
  exact: 'Enter my exact number', exactPh: 'Yearly income, e.g. 85000', debtPh: 'Total debt, e.g. 240000',
  debtQ: 'How much debt would you leave behind?', debtWhy: 'Mortgage, car loans, credit cards and student loans combined.',
  debtOpts: [[0,'None'],[25000,'Under $50K'],[125000,'$50K – $200K'],[350000,'$200K – $500K'],[600000,'Over $500K']],
  covQ: 'How much life insurance do you already have?', covWhy: 'Including coverage through work. We subtract it so you don’t buy more than you need.',
  covOpts: [[0,'None'],[-1,'About 1× my salary'],[-2,'About 2× my salary'],[250000,'$250K or more'],['unknown','Not sure']],
  resultKicker: 'Your free coverage estimate', resultLbl: 'in coverage — 20-year term',
  approvable: 'Likely approvable at your income', approvableNote: 'This is what the math says you’d ideally have. At your income, carriers typically approve up to about {amt}. Your agent will help you find the right amount you can actually qualify for.',
  howTitle: 'How we got that number',
  rowIncome: 'Replace your income for {n} years', rowDebt: 'Pay off mortgage and debts', rowFinal: 'Final expenses',
  rowSub: 'Subtotal', rowCov: 'Less: coverage you already have', rowCalc: 'Calculated need',
  rowNeed: 'Your coverage need', estCost: 'Estimated cost: from about {low}–{high}/mo', estNote: 'Rough estimate for {ages}, non-tobacco, standard to excellent health. Your exact rate is one step away.', rowNeedNote: 'rounded up to the nearest $50,000',
  seeRate: 'Get my exact rate →', waCta: 'WhatsApp us', change: 'Change my answers',
  resultDisc: 'Estimated coverage need for illustrative purposes only. Actual quotes vary by carrier, health history, and coverage amount.',
  fexTitle: 'Final expense coverage may fit you best', fexMsg: 'Based on what you shared, you may not need a large term policy. A final expense policy can cover funeral and end-of-life costs — usually $5,000 to $50,000, with fixed premiums.',
  fexCta: 'See my options →',
  preQ: 'Now let’s price it', preSub: 'A few quick questions about your age and health. No medical exam, no obligation.',
  preCta: 'Continue →',
  dobQ: 'What’s your date of birth?', dobWhy: 'Life insurance is priced by exact age, so we need your birthday for the rate.',
  month: 'Month', day: 'Day', year: 'Year', select: 'Select',
  months: ['January','February','March','April','May','June','July','August','September','October','November','December'],
  sexQ: 'Sex as listed on your insurance application', sexWhy: 'Carriers use this to set rates.', sexOpts: [['F','Female'],['M','Male']],
  tobQ: 'Any tobacco or nicotine in the last 12 months?', tobWhy: 'Cigarettes, cigars, vaping, chew, patches or gum.',
  tobOpts: [['none','No'],['cigarettes','Yes — cigarettes'],['cigars','Yes — cigars or pipe'],['vape','Yes — vape / e-cigarette'],['chewing','Yes — chewing tobacco']],
  healthQ: 'In the last 5 years, have you been treated for any of these?', healthWhy: 'Check all that apply. Being honest gets you an accurate number.',
  healthOpts: [['cardiac','Heart condition or stroke'],['cancer','Cancer'],['diabetes','Diabetes'],['respiratory','COPD or serious lung condition'],['organ','Kidney or liver disease'],['controlled_bp','High blood pressure (controlled)'],['none','None of these']],
  gateQ: 'Get your exact rate', gateSub: 'Where should we send it? A licensed bilingual agent will confirm your exact rate with 14+ carriers. No obligation.',
  fname: 'First name', phone: 'Mobile phone', phonePh: '(305) 000-0000', email: 'Email (optional) — for a copy of your estimate', emailPh: 'you@email.com',
  privacy: '🔒 We never sell or share your personal information.', privacyLink: 'Privacy Policy', privacyHref: '/privacy',
  consentShort: 'I agree to be contacted by a licensed agent at The Health Experts Insurance.',
  consentFullTitle: 'TCPA Notice & Consent', consentView: 'View full consent', consentHide: 'Hide full consent',
  consentFull: 'By providing your phone number and checking this box, you authorize The Health Experts Insurance, its agents, and representatives to contact you via phone, text, email, or other electronic means at the number you provided, even if that number is on the National Do Not Call Registry. Standard message and data rates apply. You understand you\'re not required to agree to this to purchase services, and you can revoke this consent at any time.',
  gateBtn: 'Get my exact rate →', sending: 'One moment…',
  errName: 'Please enter your first name.', errPhone: 'Please enter a valid 10-digit US phone number.', errConsent: 'Please check the box so an agent can contact you.', errEmail: 'That email doesn’t look right (or leave it blank).',
  sendErr: 'Something went wrong saving your info. Please try again or call ' + PHONE_TXT + '.',
  rateKicker: 'Your estimated monthly rate', rateTerm: '20-year term', perMo: '/ month', rateFor: 'for {amt} in 20-year term coverage',
  rateAge: 'Rates are based on your age today.',
  rateNext: 'Thanks, {name}! A licensed agent will call you shortly to confirm your exact rate with 14+ carriers.',
  rateFexTitle: 'Final expense coverage', rateFexAmt: 'Coverage from $5,000 to $50,000', rateFexSub: 'Your agent will price it with you — fixed premiums that never go up.',
  callNow: 'Call ' + PHONE_TXT,
  rateDisc: 'Estimated monthly premiums for illustrative purposes only. Actual rates vary by carrier, health history, and coverage amount. No rate is guaranteed until a policy is issued.',
  waResult: 'Hi THEI! I used your life insurance calculator. My estimated coverage need is {amt}. Can you help me with a quote?',
  waRate: 'Hi THEI! I used your life insurance calculator. I\'m {age}, looking for 20-year term — {amt} in coverage. My estimate was {low}–{high}/mo. Can you help me lock in my exact rate?',
  waFex: 'Hi THEI! I used your life insurance calculator. I\'m interested in final expense coverage. Can you help me?',
  waGeneral: 'Hi, I\'m interested in life insurance and would like a quick quote.'
},
es: {
  step: 'Paso', of: 'de', back: 'Atrás', next: 'Siguiente', seeResult: 'Ver mi cobertura',
  ageQ: '¿Cuántos años tiene?', ageWhy: 'La edad es lo que más influye en el costo de la cobertura.',
  ageOpts: [['u40','Menos de 40'],['40-54','40–54'],['55-64','55–64'],['65-74','65–74'],['75+','75+']],
  whoQ: '¿A quién quiere proteger?', whoWhy: 'Esto define cuántos años de ingreso debe reemplazar su cobertura.',
  whoOpts: [['spouse_kids','Pareja e hijos','👨‍👩‍👧'],['kids','Mis hijos','🧒'],['spouse','Mi pareja','💑'],['parents','Mis padres','👵'],['business','Socio de negocio','💼'],['none','Solo gastos finales','🕊️']],
  zipQ: '¿Cuál es su código postal?', zipWhy: 'Las aseguradoras y los precios varían según la zona. Atendemos todo Florida.', zipPh: 'ej. 33126', zipErr: 'Escriba un código postal de 5 dígitos.',
  childQ: '¿Qué edad tiene su hijo/a menor?', childWhy: 'Los hijos más pequeños necesitan su ingreso por más años.',
  childOpts: [[3,'Menos de 5'],[8,'5–10'],[14,'11–16'],[19,'17–21']],
  incomeQ: '¿Cuál es su ingreso anual antes de impuestos?', incomeWhy: 'Un estimado está bien: es el ingreso que su familia necesitaría reemplazar.',
  incomeOpts: [[30000,'Menos de $40,000'],[57500,'$40,000 – $75,000'],[100000,'$75,000 – $125,000'],[162500,'$125,000 – $200,000'],[250000,'$200,000+']],
  exact: 'Escribir mi número exacto', exactPh: 'Ingreso anual, ej. 85000', debtPh: 'Deuda total, ej. 240000',
  debtQ: '¿Cuánta deuda dejaría?', debtWhy: 'Hipoteca, préstamos de auto, tarjetas de crédito y préstamos estudiantiles en total.',
  debtOpts: [[0,'Ninguna'],[25000,'Menos de $50K'],[125000,'$50K – $200K'],[350000,'$200K – $500K'],[600000,'Más de $500K']],
  covQ: '¿Cuánto seguro de vida tiene ya?', covWhy: 'Incluya la cobertura del trabajo. La restamos para que no compre más de lo que necesita.',
  covOpts: [[0,'Ninguno'],[-1,'Aprox. 1× mi salario'],[-2,'Aprox. 2× mi salario'],[250000,'$250K o más'],['unknown','No estoy seguro/a']],
  resultKicker: 'Su estimado de cobertura gratis', resultLbl: 'en cobertura — término de 20 años',
  approvable: 'Probablemente aprobable con su ingreso', approvableNote: 'Esto es lo que, según los números, idealmente debería tener. Con su ingreso, las aseguradoras normalmente aprueban hasta unos {amt}. Su agente le ayudará a encontrar la cantidad para la que realmente califica.',
  howTitle: 'Cómo llegamos a ese número',
  rowIncome: 'Reemplazar su ingreso por {n} años', rowDebt: 'Pagar hipoteca y deudas', rowFinal: 'Gastos finales',
  rowSub: 'Subtotal', rowCov: 'Menos: cobertura que ya tiene', rowCalc: 'Necesidad calculada',
  rowNeed: 'Su necesidad de cobertura', estCost: 'Costo estimado: desde aprox. {low}–{high}/mes', estNote: 'Estimado aproximado para {ages}, sin tabaco, salud de estándar a excelente. Su tarifa exacta está a un paso.', rowNeedNote: 'redondeada hacia arriba a los $50,000 más cercanos',
  seeRate: 'Ver mi tarifa exacta →', waCta: 'Escríbanos por WhatsApp', change: 'Cambiar mis respuestas',
  resultDisc: 'Necesidad de cobertura estimada solo para fines ilustrativos. Las cotizaciones reales varían según asegurador, historial de salud y monto de cobertura.',
  fexTitle: 'Un seguro de gastos finales podría ser lo mejor para usted', fexMsg: 'Según lo que nos contó, quizás no necesite una póliza de término grande. Un seguro de gastos finales cubre el funeral y otros gastos al final de la vida — normalmente de $5,000 a $50,000, con primas fijas.',
  fexCta: 'Ver mis opciones →',
  preQ: 'Ahora calculemos el precio', preSub: 'Unas preguntas rápidas sobre su edad y su salud. Sin examen médico, sin compromiso.',
  preCta: 'Continuar →',
  dobQ: '¿Cuál es su fecha de nacimiento?', dobWhy: 'El seguro de vida se cotiza por edad exacta, así que necesitamos su cumpleaños para la tarifa.',
  month: 'Mes', day: 'Día', year: 'Año', select: 'Elegir',
  months: ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'],
  sexQ: 'Sexo según su solicitud de seguro', sexWhy: 'Las aseguradoras lo usan para fijar tarifas.', sexOpts: [['F','Femenino'],['M','Masculino']],
  tobQ: '¿Ha usado tabaco o nicotina en los últimos 12 meses?', tobWhy: 'Cigarrillos, puros, vapeo, tabaco de mascar, parches o chicles.',
  tobOpts: [['none','No'],['cigarettes','Sí — cigarrillos'],['cigars','Sí — puros o pipa'],['vape','Sí — vapeo / cigarrillo electrónico'],['chewing','Sí — tabaco de mascar']],
  healthQ: 'En los últimos 5 años, ¿ha recibido tratamiento por alguna de estas condiciones?', healthWhy: 'Marque todas las que apliquen. Ser honesto le da un número preciso.',
  healthOpts: [['cardiac','Condición del corazón o derrame'],['cancer','Cáncer'],['diabetes','Diabetes'],['respiratory','EPOC o condición pulmonar grave'],['organ','Enfermedad del riñón o del hígado'],['controlled_bp','Presión alta (controlada)'],['none','Ninguna de estas']],
  gateQ: 'Obtenga su tarifa exacta', gateSub: '¿A dónde se la enviamos? Un agente licenciado bilingüe confirmará su tarifa exacta con más de 14 aseguradoras. Sin compromiso.',
  fname: 'Nombre', phone: 'Teléfono celular', phonePh: '(305) 000-0000', email: 'Correo electrónico (opcional) — para una copia de su estimado', emailPh: 'usted@correo.com',
  privacy: '🔒 Nunca vendemos ni compartimos su información personal.', privacyLink: 'Política de Privacidad', privacyHref: '/es/privacidad',
  consentShort: 'Acepto ser contactado/a por un agente licenciado de The Health Experts Insurance.',
  consentFullTitle: 'TCPA Notice & Consent', consentView: 'Ver consentimiento completo', consentHide: 'Ocultar consentimiento completo',
  consentFull: 'Al proporcionar su número de teléfono y marcar esta casilla, autoriza a The Health Experts Insurance, sus agentes y representantes a contactarle por teléfono, mensaje de texto, correo electrónico u otros medios electrónicos al número proporcionado, incluso si ese número está en el Registro Nacional de No Llamar. Se aplican tarifas estándar de mensajes y datos. Entiende que no está obligado/a a aceptar esto para adquirir servicios, y puede revocar este consentimiento en cualquier momento.',
  gateBtn: 'Ver mi tarifa exacta →', sending: 'Un momento…',
  errName: 'Por favor escriba su nombre.', errPhone: 'Escriba un número de teléfono de EE. UU. válido de 10 dígitos.', errConsent: 'Marque la casilla para que un agente pueda contactarle.', errEmail: 'Ese correo no parece correcto (o déjelo en blanco).',
  sendErr: 'Algo salió mal al guardar sus datos. Por favor intente de nuevo o llame al ' + PHONE_TXT + '.',
  rateKicker: 'Su tarifa mensual estimada', rateTerm: 'término de 20 años', perMo: '/ mes', rateFor: 'por {amt} en cobertura de término de 20 años',
  rateAge: 'Las tarifas se basan en su edad de hoy.',
  rateNext: '¡Gracias, {name}! Un agente licenciado le llamará en breve para confirmar su tarifa exacta con más de 14 aseguradoras.',
  rateFexTitle: 'Seguro de gastos finales', rateFexAmt: 'Cobertura de $5,000 a $50,000', rateFexSub: 'Su agente le dará el precio — primas fijas que nunca suben.',
  callNow: 'Llame al ' + PHONE_TXT,
  rateDisc: 'Primas mensuales estimadas solo para fines ilustrativos. Las tarifas reales varían según asegurador, historial de salud y monto de cobertura. Ninguna tarifa está garantizada hasta que se emita una póliza.',
  waResult: '¡Hola THEI! Usé su calculadora de seguro de vida. Mi necesidad de cobertura estimada es {amt}. ¿Me pueden ayudar con una cotización?',
  waRate: '¡Hola THEI! Usé su calculadora de seguro de vida. Tengo {age} años y busco un término de 20 años — {amt} en cobertura. Mi estimado fue {low}–{high}/mes. ¿Me ayudan a asegurar mi tarifa exacta?',
  waFex: '¡Hola THEI! Usé su calculadora de seguro de vida. Me interesa un seguro de gastos finales. ¿Me pueden ayudar?',
  waGeneral: 'Hola, me interesa un seguro de vida y quisiera una cotización rápida.'
}
};
function t(k) { var v = T[LANG][k]; return v === undefined ? T.en[k] : v; }
function tf(k, vars) { return String(t(k)).replace(/\{(\w+)\}/g, function (_, n) { return vars[n] == null ? '' : vars[n]; }); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

/* One money format everywhere (headline, table, rate, WhatsApp, GHL _fmt fields). */
function money(n) { return '$' + Math.round(Number(n) || 0).toLocaleString('en-US'); }
var fmt = money;

/* ---------- state persistence ---------- */
function save() { try { sessionStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) {} }
function load() {
  try { var raw = sessionStorage.getItem(STORE_KEY); if (raw) { var d = JSON.parse(raw); if (d && d.language === LANG) Object.assign(S, d); } } catch (e) {}
  if (!Array.isArray(S.dependents)) S.dependents = [];
  if (!Array.isArray(S.conditions)) S.conditions = [];
  if (!Array.isArray(S.history)) S.history = [];
}
function alreadySent() { try { return !!sessionStorage.getItem(SENT_KEY); } catch (e) { return false; } }
function markSent() { try { sessionStorage.setItem(SENT_KEY, String(Date.now())); } catch (e) {} }

/* ---------- GA4 (client-side funnel; never GHL) ---------- */
function track(name, params) {
  if (typeof window.gtag !== 'function') return;
  var p = Object.assign({ page: location.pathname, language: LANG, calc_version: 'v3' }, params || {});
  try { window.gtag('event', name, p); } catch (e) {}
}

/* ---------- flow ---------- */
var AGE_RANGES = { 'u40': [18, 39], '40-54': [40, 54], '55-64': [55, 64], '65-74': [65, 74], '75+': [75, 80] };
function needsDob() { return S.age_range === 'u40' || S.age_range === '40-54' || S.age_range === '55-64' || !S.age_range; }
function path() {
  var p = ['age', 'who', 'zip'];
  if (S.has_children) p.push('child');
  p.push('income', 'debt', 'cov', 'result', 'pre');
  if (needsDob()) p.push('dob');
  p.push('sex', 'tob', 'health', 'gate', 'rate');
  return p;
}
var SINGLE_AUTO = { age: 1, who: 1, child: 1, sex: 1, tob: 1 };

function applyWho(v) {
  var map = { spouse_kids: ['spouse', 'children'], kids: ['children'], spouse: ['spouse'], parents: ['parents'], business: ['business'], none: ['none'] };
  S.protecting = v;
  S.dependents = (map[v] || []).slice();
  S.has_children = S.dependents.indexOf('children') >= 0;
  if (!S.has_children) { S.child_count = 0; S.youngest_child_age = 0; }
}
function answered(id) {
  switch (id) {
    case 'age': return !!S.age_range;
    case 'who': return !!S.protecting;
    case 'zip': return /^\d{5}$/.test(S.zip);
    case 'child': return S.youngest_child_age > 0;
    case 'income': return S.income > 0;
    case 'debt': return !!S.debt_set;
    case 'cov': return S.existing_choice !== null && S.existing_choice !== undefined;
    case 'dob': return !!S.dob && S.age >= 18;
    case 'sex': return !!S.sex;
    case 'tob': return S.tobacco !== null && S.tobacco !== undefined;
    case 'health': return S.conditions.length > 0;
    default: return true;
  }
}
function go(id, opts) {
  opts = opts || {};
  if (!opts.back && S.screen && S.screen !== id) S.history.push(S.screen);
  S.screen = id;
  if (id === 'result') { computeCoverage(); if (!S.needViewed) { S.needViewed = true; track('calc_need_viewed', { coverage_estimate: S.recommended || 0, product_fit: S.product_fit || '' }); } }
  if (id === 'gate') track('calc_rate_gate_viewed', {});
  track('calc_step', { step: id });
  render();
  save();
  if (!opts.noScroll) {
    var top = ROOT.getBoundingClientRect().top + window.pageYOffset - 12;
    if (window.pageYOffset > top) window.scrollTo(0, Math.max(0, top));
  }
}
function next() {
  var p = path(); var i = p.indexOf(S.screen);
  if (!answered(S.screen)) { var c = ROOT.querySelector('.lc-err'); if (c) c.hidden = false; return; }
  if (!S.started) { S.started = true; track('calc_start', {}); }
  if (S.screen === 'cov') { computeCoverage(); }
  if (i >= 0 && i < p.length - 1) go(p[i + 1]);
}
function back() {
  if (S.screen === 'rate') return; // rate is final
  var prev = S.history.pop();
  if (!prev) return;
  go(prev, { back: true });
}

/* ---------- free rough price range (display only; existing LIFE_RATES + calcRate's 0.85/1.20 spread) ---------- */
var RANGE_BANDS = { 'u40': ['18-24','25-29','30-34','35-39'], '40-54': ['40-44','45-49','50-54'], '55-64': ['55-59','60-64'] };
function freeRange() {
  var bands = RANGE_BANDS[S.age_range];
  if (!bands || !S.recommended) return null;
  var lo = Infinity, hi = 0;
  ['F','M'].forEach(function (sx) { bands.forEach(function (b) {
    var row = window.LIFE_RATES.term20[sx][b];
    ['preferred_plus','preferred','standard'].forEach(function (cls) {
      var monthly = (S.recommended / 1000) * row[cls] / 12; // same math as calcRate(), non-tobacco
      lo = Math.min(lo, monthly * 0.85); hi = Math.max(hi, monthly * 1.20);
    });
  }); });
  var r = AGE_RANGES[S.age_range];
  return { low: Math.max(5, Math.floor(lo / 5) * 5), high: Math.ceil(hi / 5) * 5, ages: (LANG === 'es' ? 'edades ' : 'ages ') + r[0] + '–' + r[1] };
}

/* ---------- rendering ---------- */
function progressHtml() {
  var p = path(); var i = p.indexOf(S.screen); var n = p.length;
  var pct = Math.max(4, Math.round(((i + 1) / n) * 100));
  return '<div class="lc-progress" role="progressbar" aria-valuemin="1" aria-valuemax="' + n + '" aria-valuenow="' + (i + 1) + '">' +
    '<div class="lc-progress-top"><span>' + t('step') + ' ' + (i + 1) + ' ' + t('of') + ' ' + n + '</span><span>' + pct + '%</span></div>' +
    '<div class="lc-progress-track"><div class="lc-progress-fill" style="width:' + pct + '%"></div></div></div>';
}
function navHtml(opts) {
  opts = opts || {};
  var canBack = S.history.length > 0;
  var ok = answered(S.screen);
  return '<div class="lc-nav">' +
    '<button type="button" class="lc-btn lc-btn-ghost" data-act="back"' + (canBack ? '' : ' disabled') + '>← ' + t('back') + '</button>' +
    (opts.noNext ? '' : '<button type="button" class="lc-btn lc-btn-primary" data-act="next"' + (ok ? '' : ' aria-disabled="true"') + '>' + esc(opts.nextLabel || t('next')) + ' →</button>') +
    '</div>';
}
function qHead(qk, whyk) { return '<h2 class="lc-q" tabindex="-1">' + esc(t(qk)) + '</h2><p class="lc-why">' + esc(t(whyk)) + '</p>'; }
function optList(name, opts, isSel, cls) {
  return '<div class="lc-opts ' + (cls || '') + '" role="group">' + opts.map(function (o) {
    var sel = isSel(o[0]);
    return '<button type="button" class="lc-opt' + (sel ? ' is-sel' : '') + '" aria-pressed="' + sel + '" data-q="' + name + '" data-v="' + esc(o[0]) + '">' +
      (o[2] ? '<span class="lc-ico" aria-hidden="true">' + o[2] + '</span>' : '') + '<span class="lc-opt-l">' + esc(o[1]) + '</span><span class="lc-check" aria-hidden="true">✓</span></button>';
  }).join('') + '</div>';
}
function waHref(msgKey, vars) { return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(tf(msgKey, vars || {})); }

function screenHtml(id) {
  switch (id) {
    case 'age': return qHead('ageQ', 'ageWhy') + optList('age', t('ageOpts'), function (v) { return S.age_range === v; }, 'lc-opts-5') + navHtml();
    case 'who': return qHead('whoQ', 'whoWhy') + optList('who', t('whoOpts'), function (v) { return S.protecting === v; }, 'lc-opts-tiles') + navHtml();
    case 'zip': return qHead('zipQ', 'zipWhy') + '<div class="lc-field lc-field-zip"><input id="lc-zip" type="text" inputmode="numeric" autocomplete="postal-code" maxlength="5" pattern="[0-9]{5}" placeholder="' + esc(t('zipPh')) + '" value="' + esc(S.zip) + '" aria-label="ZIP"></div><p class="lc-err" hidden>' + esc(t('zipErr')) + '</p>' + navHtml();
    case 'child': return qHead('childQ', 'childWhy') + optList('child', t('childOpts'), function (v) { return S.youngest_child_age === Number(v); }, 'lc-opts-2col') + navHtml();
    case 'income': return qHead('incomeQ', 'incomeWhy') + optList('income', t('incomeOpts'), function (v) { return !S.income_custom && S.income === Number(v); }) +
      customHtml('income', S.income_custom, S.income_custom ? S.income : '', t('exactPh')) + navHtml();
    case 'debt': return qHead('debtQ', 'debtWhy') + optList('debt', t('debtOpts'), function (v) { return S.debt_set && !S.debt_custom && S.mortgage_balance === Number(v); }) +
      customHtml('debt', S.debt_custom, S.debt_custom ? S.mortgage_balance : '', t('debtPh')) + navHtml();
    case 'cov': return qHead('covQ', 'covWhy') + optList('cov', t('covOpts'), function (v) { return String(S.existing_choice) === String(v); }) + navHtml({ nextLabel: t('seeResult') });
    case 'result': return resultHtml();
    case 'pre': return '<div class="lc-pre"><div class="lc-pre-ico" aria-hidden="true">🩺</div><h2 class="lc-q" tabindex="-1">' + esc(t('preQ')) + '</h2><p class="lc-why">' + esc(t('preSub')) + '</p></div>' + navHtml({ nextLabel: t('preCta').replace(' →', '') });
    case 'dob': return dobHtml();
    case 'sex': return qHead('sexQ', 'sexWhy') + optList('sex', t('sexOpts'), function (v) { return S.sex === v; }, 'lc-opts-2col') + navHtml();
    case 'tob': return qHead('tobQ', 'tobWhy') + optList('tob', t('tobOpts'), function (v) { return S.tobacco !== null && S.tobacco_type === v; }) + navHtml();
    case 'health': return qHead('healthQ', 'healthWhy') + optList('health', t('healthOpts'), function (v) { return S.conditions.indexOf(v) >= 0; }) + navHtml();
    case 'gate': return gateHtml();
    case 'rate': return rateHtml();
  }
  return '';
}
function customHtml(name, open, val, ph) {
  return '<button type="button" class="lc-link" data-act="custom-' + name + '">' + esc(t('exact')) + '</button>' +
    '<div class="lc-field"' + (open ? '' : ' hidden') + '><span class="lc-prefix">$</span><input id="lc-custom-' + name + '" type="text" inputmode="numeric" placeholder="' + esc(ph) + '" value="' + esc(val ? val : '') + '"></div>';
}
function resultHtml() {
  if (S.product_fit === 'final_expense' || !S.recommended) {
    return '<div class="lc-result lc-result-fex"><p class="lc-kicker">' + esc(t('resultKicker')) + '</p><h2 class="lc-q" tabindex="-1">' + esc(t('fexTitle')) + '</h2><p class="lc-why">' + esc(t('fexMsg')) + '</p></div>' +
      '<div class="lc-actions"><button type="button" class="lc-btn lc-btn-primary lc-btn-wide" data-act="next">' + esc(t('fexCta')) + '</button>' +
      '<a class="lc-btn lc-btn-wa lc-btn-wide" href="' + waHref('waFex') + '" target="_blank" rel="noopener" data-wa="result-fex">' + waIcon() + esc(t('waCta')) + '</a></div>' +
      '<p class="lc-restart"><button type="button" class="lc-link" data-act="restart">' + esc(t('change')) + '</button></p>' + navHtml({ noNext: true });
  }
  var CARRIER_INCOME_MULTIPLE = 20; // same underwriting signal as v2 (display only)
  var approx = S.income * CARRIER_INCOME_MULTIPLE;
  var showApprox = S.income > 0 && S.recommended > approx;
  var rows = [
    [tf('rowIncome', { n: S.years_to_replace }), money(S.income_replacement)],
    [t('rowDebt'), money(S.debt_payoff)],
    [t('rowFinal'), money(15000)],
    [t('rowSub'), money(S.gross_need), 'sub'],
    [t('rowCov'), S.existing_coverage > 0 ? '−' + money(S.existing_coverage) : '$0']
  ];
  if (S.liquid_savings > 0) rows.push([LANG === 'es' ? 'Menos: la mitad de sus ahorros' : 'Less: half of your savings', '−' + money(S.liquid_savings * 0.5)]);
  rows.push([t('rowCalc'), money(S.net_need)]);
  var h = '<div class="lc-result"><p class="lc-kicker">' + esc(t('resultKicker')) + '</p>' +
    '<div class="lc-figures' + (showApprox ? ' has-approx' : '') + '">' +
      '<div class="lc-fig"><div class="lc-big" id="lc-headline">' + money(S.recommended) + '</div><div class="lc-big-lbl">' + esc(t('resultLbl')) + '</div></div>' +
      (showApprox ? '<div class="lc-fig lc-fig-approx"><div class="lc-mid">≈ ' + money(approx) + '</div><div class="lc-big-lbl">' + esc(t('approvable')) + '</div></div>' : '') +
    '</div>' +
    (function () { var fr = freeRange(); return fr ? '<div class="lc-est"><p class="lc-est-line" id="lc-est">' + esc(tf('estCost', { low: '$' + fr.low, high: '$' + fr.high })) + '</p><p class="lc-est-note">' + esc(tf('estNote', { ages: fr.ages })) + '</p></div>' : ''; })() +
    (showApprox ? '<p class="lc-approx-note">' + esc(tf('approvableNote', { amt: money(approx) })) + '</p>' : '') +
    '<div class="lc-actions"><button type="button" class="lc-btn lc-btn-primary lc-btn-wide" data-act="next">' + esc(t('seeRate')) + '</button>' +
    '<a class="lc-btn lc-btn-wa lc-btn-wide" href="' + waHref('waResult', { amt: money(S.recommended) }) + '" target="_blank" rel="noopener" data-wa="result">' + waIcon() + esc(t('waCta')) + '</a></div>' +
    '<h3 class="lc-h3">' + esc(t('howTitle')) + '</h3><table class="lc-table"><tbody>' +
    rows.map(function (r) { return '<tr' + (r[2] ? ' class="is-sub"' : '') + '><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') +
    '<tr class="is-total"><td>' + esc(t('rowNeed')) + '<small>' + esc(t('rowNeedNote')) + '</small></td><td id="lc-table-need">' + money(S.recommended) + '</td></tr>' +
    '</tbody></table>' +
    '<p class="lc-restart"><button type="button" class="lc-link" data-act="restart">' + esc(t('change')) + '</button></p>' +
    '<p class="lc-disc">' + esc(t('resultDisc')) + '</p></div>';
  return h + navHtml({ noNext: true });
}
function dobRange() {
  var now = new Date().getFullYear();
  var r = AGE_RANGES[S.age_range] || [18, 80];
  return { from: now - r[1] - 1, to: now - r[0] };
}
function dobHtml() {
  var r = dobRange(); var years = []; for (var y = r.to; y >= r.from; y--) years.push(y);
  var sel = function (id, label, opts, cur) {
    return '<label class="lc-sel"><span>' + esc(label) + '</span><select id="' + id + '"><option value="">' + esc(t('select')) + '</option>' +
      opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(cur) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  };
  var days = []; for (var d = 1; d <= 31; d++) days.push([d, d]);
  return qHead('dobQ', 'dobWhy') + '<div class="lc-dob">' +
    sel('lc-dob-m', t('month'), t('months').map(function (m, i) { return [i + 1, m]; }), S.dob_m) +
    sel('lc-dob-d', t('day'), days, S.dob_d) +
    sel('lc-dob-y', t('year'), years.map(function (y) { return [y, y]; }), S.dob_y) + '</div>' + navHtml();
}
function gateHtml() {
  return '<div class="lc-gate"><div class="lc-gate-ico" aria-hidden="true">✅</div>' + '<h2 class="lc-q" tabindex="-1">' + esc(t('gateQ')) + '</h2><p class="lc-why">' + esc(t('gateSub')) + '</p>' +
    '<form id="lc-gate-form" novalidate>' +
    '<div class="lc-row2"><label class="lc-lbl">' + esc(t('fname')) + '<input id="lc-fname" name="first_name" type="text" autocomplete="given-name" value="' + esc(S.fname) + '" required></label>' +
    '<label class="lc-lbl">' + esc(t('phone')) + '<input id="lc-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="' + esc(t('phonePh')) + '" value="' + esc(S.phone) + '" required></label></div>' +
    '<label class="lc-lbl">' + esc(t('email')) + '<input id="lc-email" name="email" type="email" autocomplete="email" placeholder="' + esc(t('emailPh')) + '" value="' + esc(S.email) + '"></label>' +
    '<p class="lc-privacy">' + esc(t('privacy')) + ' <a href="' + t('privacyHref') + '">' + esc(t('privacyLink')) + '</a></p>' +
    '<div class="lc-consent"><label><input id="lc-consent" type="checkbox"' + (S.consent ? ' checked' : '') + '> <span>' + esc(t('consentShort')) + '</span></label>' +
    '<button type="button" class="lc-link lc-consent-toggle" data-act="consent">' + esc(t('consentView')) + '</button>' +
    '<div class="lc-consent-full" hidden><strong>' + esc(t('consentFullTitle')) + '</strong><p>' + esc(t('consentFull')) + '</p></div></div>' +
    '<p class="lc-err" id="lc-gate-err" role="alert" hidden></p>' +
    '<div class="lc-nav"><button type="button" class="lc-btn lc-btn-ghost" data-act="back">← ' + esc(t('back')) + '</button>' +
    '<button type="submit" class="lc-btn lc-btn-primary" id="lc-gate-btn">' + esc(t('gateBtn')) + '</button></div>' +
    '</form></div>';
}
function rateHtml() {
  var callBtns = '<div class="lc-actions"><a class="lc-btn lc-btn-primary lc-btn-wide" href="tel:' + PHONE_TEL + '" data-call="rate">' + esc(t('callNow')) + '</a>';
  if (S.product_fit === 'final_expense') {
    return '<div class="lc-result"><p class="lc-kicker">' + esc(t('rateKicker')) + '</p><div class="lc-big lc-big-sm">' + esc(t('rateFexTitle')) + '</div><div class="lc-big-lbl">' + esc(t('rateFexAmt')) + '</div>' +
      '<p class="lc-why">' + esc(t('rateFexSub')) + '</p><p class="lc-next">' + esc(tf('rateNext', { name: S.fname })) + '</p>' +
      callBtns + '<a class="lc-btn lc-btn-wa lc-btn-wide" href="' + waHref('waFex') + '" target="_blank" rel="noopener" data-wa="rate-fex">' + waIcon() + esc(t('waCta')) + '</a></div>' +
      '<p class="lc-disc">' + esc(t('rateDisc')) + '</p></div>';
  }
  var low = '$' + S.quoted_low, high = '$' + S.quoted_high;
  return '<div class="lc-result"><p class="lc-kicker">' + esc(t('rateKicker')) + ' — ' + esc(t('rateTerm')) + '</p>' +
    '<div class="lc-big" id="lc-rate">' + low + ' – ' + high + ' <span class="lc-permo">' + esc(t('perMo')) + '</span></div>' +
    '<p class="lc-rate-age">' + esc(t('rateAge')) + '</p>' +
    '<div class="lc-big-lbl">' + esc(tf('rateFor', { amt: money(S.recommended) })) + '</div>' +
    '<p class="lc-next">' + esc(tf('rateNext', { name: S.fname })) + '</p>' +
    callBtns + '<a class="lc-btn lc-btn-wa lc-btn-wide" href="' + waHref('waRate', { age: S.age, amt: money(S.recommended), low: low, high: high }) + '" target="_blank" rel="noopener" data-wa="rate">' + waIcon() + esc(t('waCta')) + '</a></div>' +
    '<p class="lc-disc">' + esc(t('rateDisc')) + '</p></div>';
}
function waIcon() { return '<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="M12.04 2C6.5 2 2 6.48 2 12c0 1.77.46 3.45 1.28 4.9L2 22l5.25-1.38A9.96 9.96 0 0 0 12.04 22C17.56 22 22 17.52 22 12S17.56 2 12.04 2zm5.8 14.13c-.24.68-1.43 1.32-1.97 1.37-.5.05-.98.24-3.3-.69-2.8-1.1-4.56-3.96-4.7-4.15-.14-.18-1.12-1.49-1.12-2.84 0-1.35.71-2.02.96-2.29.25-.27.55-.34.73-.34l.53.01c.17 0 .4-.06.62.48.24.56.8 1.93.87 2.07.07.14.12.3.02.48-.09.18-.14.3-.27.45-.14.16-.29.36-.41.48-.14.13-.28.28-.12.55.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.12.59-.07.16-.18.68-.79.86-1.07.18-.27.36-.23.61-.14.25.09 1.59.75 1.86.89.27.14.45.2.52.32.07.11.07.66-.17 1.34z"/></svg>'; }

function render() {
  var card = document.getElementById('lc-card');
  var id = S.screen || 'age';
  ROOT.classList.toggle('is-started', id !== 'age' || S.history.length > 0);
  ROOT.setAttribute('data-screen', id);
  card.innerHTML = (id === 'rate' ? '' : progressHtml()) + '<div class="lc-screen" data-id="' + id + '">' + screenHtml(id) + '</div>';
  if (id === 'gate') setTimeout(function () { var f = document.getElementById('lc-fname'); if (f && !f.value && window.innerWidth > 760) f.focus(); }, 30);
  else { var q = card.querySelector('.lc-q'); if (q && S.history.length) q.focus({ preventScroll: true }); }
}

/* ---------- answers ---------- */
function choose(q, v) {
  switch (q) {
    case 'age': S.age_range = v; if (S.dob && !needsDob()) { S.dob = ''; S.dob_m = S.dob_d = S.dob_y = ''; } if (!needsDob()) S.age = AGE_RANGES[v][0]; else if (!S.dob) S.age = 0; break;
    case 'who': applyWho(v); break;
    case 'child': S.youngest_child_age = Number(v); S.child_count = S.child_count || 1; break;
    case 'income': S.income = Number(v); S.income_custom = false; break;
    case 'debt': S.mortgage_balance = Number(v); S.other_debt = 0; S.debt_custom = false; S.debt_set = true; break;
    case 'cov':
      S.existing_choice = v;
      if (v === 'unknown') { S.existing_coverage = 0; S.existing_unknown = true; }
      else if (v === '-1') { S.existing_coverage = S.income; S.existing_unknown = false; }
      else if (v === '-2') { S.existing_coverage = S.income * 2; S.existing_unknown = false; }
      else { S.existing_coverage = Number(v); S.existing_unknown = false; }
      break;
    case 'sex': S.sex = v; break;
    case 'tob': S.tobacco = v !== 'none'; S.tobacco_type = v; break;
    case 'health':
      if (v === 'none') S.conditions = S.conditions.indexOf('none') >= 0 ? [] : ['none'];
      else {
        S.conditions = S.conditions.filter(function (c) { return c !== 'none'; });
        var i = S.conditions.indexOf(v); if (i >= 0) S.conditions.splice(i, 1); else S.conditions.push(v);
      }
      break;
  }
  if (!S.started) { S.started = true; track('calc_start', {}); }
  save();
  var single = SINGLE_AUTO[q] || q === 'income' || q === 'debt' || q === 'cov';
  if (single) {
    render();
    setTimeout(function () { if (S.screen === q || (q === 'cov' && S.screen === 'cov')) next(); }, 260);
  } else render();
}
function readDob() {
  var m = document.getElementById('lc-dob-m').value, d = document.getElementById('lc-dob-d').value, y = document.getElementById('lc-dob-y').value;
  S.dob_m = m; S.dob_d = d; S.dob_y = y;
  if (!m || !d || !y) { S.dob = ''; S.age = 0; save(); return; }
  var dob = new Date(+y, +m - 1, +d), now = new Date();
  var age = now.getFullYear() - dob.getFullYear();
  var md = now.getMonth() - dob.getMonth();
  if (md < 0 || (md === 0 && now.getDate() < dob.getDate())) age--;
  S.dob = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  S.age = age;
  // The exact birthday wins over the tapped range (keeps the range consistent for the agent)
  for (var k in AGE_RANGES) { if (age >= AGE_RANGES[k][0] && (age <= AGE_RANGES[k][1] || k === '75+')) { S.age_range = k; break; } }
  save();
}
function syncNextState() {
  var b = ROOT.querySelector('[data-act="next"]');
  if (b && S.screen !== 'result') { if (answered(S.screen)) b.removeAttribute('aria-disabled'); else b.setAttribute('aria-disabled', 'true'); }
}

/* ---------- the one GHL send ---------- */
function digits(v) { var d = String(v || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d; }
function validPhone(v) { var d = digits(v); return d.length === 10 && d[0] >= '2' && d[3] >= '2'; }
function buildTags() {
  var tags = ['life-insurance', 'calc_lead'];
  var score = computeScore();
  tags.push(score >= 70 ? 'hot-lead' : score >= 45 ? 'warm-lead' : 'nurture-lead');
  if (S.product_fit === 'final_expense') tags.push('final-expense-fit');
  if (LANG === 'es') tags.push('spanish-lead');
  return tags;
}
function buildPayload() {
  S.completion = 'rate_gate';
  S.timestamp = new Date().toISOString();
  S.score = computeScore();
  return {
    first_name: S.fname, firstName: S.fname,
    phone: S.phone,
    email: S.email || '',
    postal_code: S.zip,
    date_of_birth: S.dob,
    age_range: S.age_range,
    protecting: S.protecting,
    coverage_type: 'Life Insurance',
    consent: 'yes',
    language: LANG,
    source: LANG === 'es' ? 'Calculadora de Seguro de Vida (ES)' : 'Life Insurance Calculator',
    tags: buildTags(),
    customFields: {
      lifeincome: S.income,
      life__dependents: S.dependents.join(','),
      lifesex: S.sex === 'F' ? 'female' : 'male',
      lifetobacco: S.tobacco,
      life_tobacco_type: S.tobacco_type || 'none',
      lifeconditions: S.conditions.join(',') || 'none',
      coverage_estimate: S.recommended,
      quoted_low_mo: S.quoted_low,
      quoted_high_mo: S.quoted_high,
      product_fit: S.product_fit,
      rate_class: S.rate_class,
      lead_score: S.score,
      life_calc_zip: S.zip,
      life_calc_income: S.income,
      life_calc_dependents: S.dependents.join(','),
      life_calc_youngest_age: S.youngest_child_age,
      life_calc_debt_total: S.mortgage_balance,
      life_calc_existing_coverage: S.existing_coverage,
      life_calc_existing_unknown: S.existing_unknown,
      life_calc_recommended: S.recommended,
      life_calc_gross_need: S.gross_need,
      life_calc_dob: S.dob,
      life_calc_age: S.age,
      life_calc_age_range: S.age_range,
      life_calc_sex: S.sex === 'F' ? 'female' : 'male',
      life_calc_tobacco: S.tobacco,
      life_calc_conditions: S.conditions.join(',') || 'none',
      life_calc_rate_class: S.rate_class,
      life_calc_quoted_low: S.quoted_low,
      life_calc_quoted_high: S.quoted_high,
      life_calc_product_fit: S.product_fit,
      life_calc_score: S.score,
      life_calc_language: LANG,
      life_calc_completion: S.completion,
      life_calc_timestamp: S.timestamp,
      life_calc_income_replacement: money(S.income_replacement),
      life_calc_debt_payoff: money(S.debt_payoff),
      life_calc_offsets: money(S.offsets),
      life_calc_coverage_display: money(S.recommended),
      life_calc_income_fmt: money(S.income),
      life_calc_recommended_fmt: money(S.recommended),
      life_calc_income_replacement_fmt: money(S.income_replacement),
      life_calc_debt_payoff_fmt: money(S.debt_payoff),
      life_calc_net_need_fmt: money(S.net_need),
      life_calc_gross_need_fmt: money(S.gross_need),
      emailHtml: buildEmailHtml()
    }
  };
}
var sending = false;
function submitGate(ev) {
  if (ev) ev.preventDefault();
  if (sending) return;
  var err = document.getElementById('lc-gate-err');
  var f = document.getElementById('lc-fname').value.trim();
  var p = document.getElementById('lc-phone').value.trim();
  var e = document.getElementById('lc-email').value.trim();
  var c = document.getElementById('lc-consent').checked;
  S.fname = f; S.phone = p; S.email = e; S.consent = c; save();
  var msg = !f ? t('errName') : !validPhone(p) ? t('errPhone') : (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) ? t('errEmail') : !c ? t('errConsent') : '';
  if (msg) { err.textContent = msg; err.hidden = false; return; }
  err.hidden = true;
  getRateClass(); calcRate();
  // computeCoverage() already routed $0-need visitors to final expense; keep that (display only)
  if (!S.recommended) { S.product_fit = 'final_expense'; S.quoted_low = 0; S.quoted_high = 0; }
  if (alreadySent()) { reveal(); return; } // one send per session — never a second contact/alert
  sending = true;
  var btn = document.getElementById('lc-gate-btn'); btn.disabled = true; btn.textContent = t('sending');
  fetch(WEBHOOK[LANG], { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buildPayload()) })
    .then(function (res) {
      if (!res || !res.ok) throw new Error('lead not accepted (' + (res && res.status) + ')');
      return res.json().catch(function () { return {}; });
    })
    .then(function () { markSent(); track('calc_lead_sent', { lead_score: S.score, coverage_estimate: S.recommended || 0, product_fit: S.product_fit || '' }); reveal(); })
    .catch(function (x) {
      sending = false; btn.disabled = false; btn.textContent = t('gateBtn');
      err.textContent = t('sendErr'); err.hidden = false;
      if (window.console) console.warn('life calc lead not saved', x && x.message);
    });
}
function reveal() {
  sending = false;
  track('calc_rate_viewed', { lead_score: computeScore(), coverage_estimate: S.recommended || 0, product_fit: S.product_fit || '', quoted_low: S.quoted_low, quoted_high: S.quoted_high });
  go('rate');
}

function restart() {
  var keepLang = LANG;
  ['income','zip','protecting','child_count','youngest_child_age','mortgage_balance','other_debt','existing_coverage','liquid_savings','recommended','gross_need','net_need','years_to_replace','income_replacement','debt_payoff','offsets','age_range','dob','dob_m','dob_d','dob_y','age','sex','rate_class','product_fit','quoted_low','quoted_high','score'].forEach(function (k) { S[k] = typeof S[k] === 'number' ? 0 : ''; });
  S.dependents = []; S.conditions = []; S.has_children = false; S.income_custom = false; S.debt_custom = false; S.debt_set = false;
  S.existing_choice = null; S.existing_unknown = false; S.tobacco = null; S.tobacco_type = 'none'; S.history = []; S.language = keepLang; S.needViewed = false;
  S.screen = 'age'; render(); save();
}

/* ---------- events ---------- */
ROOT.addEventListener('click', function (e) {
  var opt = e.target.closest('.lc-opt');
  if (opt && ROOT.contains(opt)) { choose(opt.getAttribute('data-q'), opt.getAttribute('data-v')); return; }
  var a = e.target.closest('[data-act]');
  if (a && ROOT.contains(a)) {
    var act = a.getAttribute('data-act');
    if (act === 'next') { e.preventDefault(); next(); }
    else if (act === 'back') { e.preventDefault(); back(); }
    else if (act === 'restart') restart();
    else if (act === 'consent') { var full = ROOT.querySelector('.lc-consent-full'); full.hidden = !full.hidden; a.textContent = full.hidden ? t('consentView') : t('consentHide'); }
    else if (act === 'custom-income' || act === 'custom-debt') {
      var field = a.nextElementSibling; field.hidden = false; var inp = field.querySelector('input'); inp.focus();
      ROOT.querySelectorAll('.lc-opt').forEach(function (o) { o.classList.remove('is-sel'); o.setAttribute('aria-pressed', 'false'); });
      if (act === 'custom-income') { S.income_custom = true; S.income = 0; } else { S.debt_custom = true; S.debt_set = false; }
      syncNextState();
    }
    return;
  }
  var wa = e.target.closest('[data-wa]');
  if (wa) track('whatsapp_click', { source: 'life-calc-' + wa.getAttribute('data-wa') });
  var call = e.target.closest('[data-call]');
  if (call) track('click_to_call', { source: 'life-calc-' + call.getAttribute('data-call') });
});
ROOT.addEventListener('input', function (e) {
  var id = e.target.id;
  if (id === 'lc-zip') { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 5); S.zip = e.target.value; var er = ROOT.querySelector('.lc-err'); if (er && answered('zip')) er.hidden = true; }
  else if (id === 'lc-custom-income') { var v = parseInt(e.target.value.replace(/\D/g, ''), 10) || 0; S.income = Math.max(0, v); S.income_custom = true; }
  else if (id === 'lc-custom-debt') { var dv = parseInt(e.target.value.replace(/\D/g, ''), 10); S.mortgage_balance = Math.max(0, dv || 0); S.other_debt = 0; S.debt_custom = true; S.debt_set = !isNaN(dv); }
  else return;
  save(); syncNextState();
});
ROOT.addEventListener('change', function (e) { if (/^lc-dob-/.test(e.target.id)) { readDob(); syncNextState(); } });
ROOT.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.target.id === 'lc-zip' || /^lc-custom-/.test(e.target.id))) { e.preventDefault(); next(); } });
ROOT.addEventListener('submit', function (e) { if (e.target.id === 'lc-gate-form') submitGate(e); });
window.addEventListener('pagehide', function () {
  if (S.started && !alreadySent()) track('calc_dropoff', { last_step: S.screen, transport_type: 'beacon' });
});

/* ---------- init ---------- */
load();
var fromParam = new URLSearchParams(location.search).get('from') || '';
if (fromParam) S.from = fromParam;

/* ?from= personalized headlines (kept from v2; links on /life-insurance-miami/ use them) */
var FROM_H = {
  en: { 'family': 'How much life insurance do you need?', 'self-employed': 'Since you’re building your own safety net, let’s find the right amount.', 'turning65': 'Since you’re reviewing coverage around Medicare age, let’s see what makes sense now.', 'legacy': 'Since you’re thinking about a legacy, let’s find the right amount to leave behind.', 'business': 'Since you’re protecting a business, let’s start with your numbers.' },
  es: { 'family': '¿Cuánto seguro de vida necesita?', 'self-employed': 'Como está construyendo su propia red de seguridad, encontremos la cantidad correcta.', 'turning65': 'Como está revisando su cobertura cerca de la edad de Medicare, veamos qué tiene sentido ahora.', 'legacy': 'Como está pensando en dejar un legado, encontremos la cantidad correcta.', 'business': 'Como está protegiendo un negocio, comencemos con sus números.' }
};
(function () {
  var key = S.from === 'turning' ? 'turning65' : S.from;
  var hl = key && FROM_H[LANG][key];
  var h1 = document.getElementById('lc-h1');
  if (hl && h1) h1.textContent = hl;
  if (key === 'business') { var lead = document.getElementById('lc-lead'); if (lead) lead.textContent += LANG === 'es' ? ' Nota: si es para cobertura de persona clave o acuerdo de compra-venta, menciónelo a su agente.' : ' Note: if this is for key-person or buy-sell coverage, mention that to your agent — it may involve different amounts.'; }
})();
if (S.screen === 'rate' && !alreadySent()) S.screen = 'gate';
if (S.screen === 'result' || S.screen === 'rate') computeCoverage();
render();
window.LifeCalc = { state: S, path: path, money: money, computeCoverage: computeCoverage };
})();
