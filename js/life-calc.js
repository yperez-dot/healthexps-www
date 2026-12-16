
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
var STORE_KEY = 'life_calc_v4';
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
  screen: 'intro', history: [], started: false
};

/* --- VERBATIM from v2: formulas + results email template --- */
function computeCoverage() {
  // Multi-select "who": income-replacement years = the MAX implied by the selections
  // (kids: 21 - youngest child age, clamped 5-18; spouse: 10), PLUS parent support
  // (3 years of income) and/or a business-partner / key-person amount (3 years of income).
  // With a single selection this reproduces the previous v2 result exactly
  // (parents-only or business-only = 2 base + 3 = 5 years).
  let years = 0;
  let base = 0;
  if (S.has_children) {
    base = Math.max(5, Math.min(18, 21 - S.youngest_child_age));
  } else if (S.dependents.includes('spouse')) {
    base = 10;
  } else if (S.dependents.includes('parents') || S.dependents.includes('business')) {
    base = 2;
  }
  years = base + (base > 0 && S.dependents.includes('parents') ? 3 : 0) + (base > 0 && S.dependents.includes('business') ? 3 : 0);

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
  dobErrEmpty: 'Please enter your month, day and year of birth.', dobErrDate: 'Please enter a real date of birth.', dobErrAge: 'This calculator is for ages 18 to 85. Please check your date of birth.',
  ageOpts: [['u40','Under 40'],['40-54','40–54'],['55-64','55–64'],['65-74','65–74'],['75+','75+']],
  whoQ: 'Who depends on you?', whoWhy: 'Select all that apply.',
  whoOpts: [['spouse_kids','Spouse & kids','family'],['kids','My kids','child'],['spouse','Spouse or partner','couple'],['parents','My parents','parents'],['business','Business partner','briefcase'],['none','Just final expenses','leaf']],
  whoMulti: 'Select all that apply.', tapToType: 'Tap the amount to type it', sliderLbl: 'Amount', brkTxt: 'Almost there!', brkSub: 'Just a couple of quick questions about your health.', thinkTxt: 'Crunching your numbers…', thinkSub: 'Putting together your personalized estimate.', midQ: 'Great start!', midSub: 'Just a few more questions to see your estimate.', midSteps: ['Your needs', 'Your estimate', 'Your exact rate from a licensed agent'], helpTitle: 'What this coverage can help with', helpLiving: 'Everyday living costs', helpHome: 'Your mortgage or home', helpKids: "Kids\' education", helpFinal: 'Final expenses', noneZero: 'None / $0', moneyErr: 'Please enter a dollar amount, or choose None / $0.', moneyMax: 'Please enter an amount under $50,000,000.',
  zipQ: 'What’s your ZIP code?', zipWhy: 'Carriers and prices vary by area. We serve all of Florida.', zipPh: 'e.g. 33126', zipErr: 'Enter a 5-digit ZIP code.',
  childQ: 'How old is your youngest child?', childWhy: 'Younger kids need your income for more years.',
  childOpts: [[3,'Under 5'],[8,'5–10'],[14,'11–16'],[19,'17–21']],
  incomeQ: 'About how much do you earn a year?', incomeWhy: 'An estimate is fine.',
  incomeOpts: [[30000,'Under $40,000'],[57500,'$40,000 – $75,000'],[100000,'$75,000 – $125,000'],[162500,'$125,000 – $200,000'],[250000,'$200,000+']],
  exact: 'Enter my exact number', exactPh: 'Yearly income, e.g. 85000', debtPh: 'Total debt, e.g. 240000',
  debtQ: 'Do you have a mortgage or other loans?', debtWhy: 'An estimate is fine. This helps us size your coverage.',
  debtOpts: [[0,'None'],[25000,'Under $50K'],[125000,'$50K – $200K'],[350000,'$200K – $500K'],[600000,'Over $500K']],
  covQ: 'Do you already have life insurance?', covWhy: 'Include any coverage through work.',
  covOpts: [[0,'None'],[-1,'About 1× my salary'],[-2,'About 2× my salary'],[250000,'$250K or more'],['unknown','Not sure']],
  resultKicker: 'Your personalized coverage estimate', resultLbl: 'in coverage — 20-year term', resultHi: 'coverage · 20-year term',
  approvable: 'Likely approvable at your income', approvableNote: 'This is what the math says you’d ideally have. At your income, carriers typically approve up to about {amt}. Your agent will help you find the right amount you can actually qualify for.',
  howTitle: 'How we got that number',
  rowIncome: 'Replace your income for {n} years', rowDebt: 'Pay off mortgage and debts', rowFinal: 'Final expenses',
  rowSub: 'Subtotal', rowCov: 'Less: coverage you already have', rowCalc: 'Calculated need',
  rowNeed: 'Your coverage need', estCost: 'Estimated cost: from about {low}–{high}/mo', estNote: 'Based on your answers ({ages}, {tob}, {health}). Your exact rate is one step away.', tobNo: 'non-tobacco', tobYes: 'tobacco or nicotine', hExc: 'excellent health', hGood: 'good health', hStd: 'standard health', sexLbl: 'Gender', errSex: 'Please choose female or male.', tobWhy: 'Cigarettes, cigars, vaping, chew, patches or gum.', rowNeedNote: 'rounded up to the nearest $50,000',
  seeRate: 'Get my exact rate →', waCta: 'WhatsApp us', change: 'Change my answers', howToggle: 'See how we got this number',
  resultDisc: 'Estimated coverage need for illustrative purposes only. Actual quotes vary by carrier, health history, and coverage amount.',
  fexTitle: 'Final expense coverage may fit you best', fexMsg: 'Based on what you shared, you may not need a large term policy. A final expense policy can cover funeral and end-of-life costs. Guaranteed-issue final expense asks no health questions, with lower coverage amounts, often up to about $20,000 to $25,000, and usually a graded benefit in the first two years. Simplified-issue final expense asks health questions, and coverage commonly ranges from $5,000 to $50,000.',
  fexCta: 'See my options →',
  preQ: 'Now let’s price it', preSub: 'A few quick questions about your age and health. No medical exam, no obligation.',
  preCta: 'Continue →',
  introEye: 'Life insurance calculator', introH: 'Let’s find the right coverage for you', introSub: 'Answer a few quick questions and see your personalized coverage estimate. It takes about 2 minutes.', introRows: [['check', 'Free, no obligation'], ['lock', 'No personal info needed to see your number'], ['chat', 'Real help from a licensed bilingual agent']], introBtn: 'Get started', introTalk: 'Prefer to talk? Call',
  dobQ: 'What’s your date of birth?', dobWhy: 'This helps us estimate your rate.',
  month: 'Month', day: 'Day', year: 'Year', select: 'Select',
  months: ['January','February','March','April','May','June','July','August','September','October','November','December'],
  stQ: 'Two quick questions to price it', stWhy: 'A few quick questions about your age and health. No medical exam, no obligation.', estReady: 'Free estimate ready', zipLbl: 'ZIP code', errZip: 'Please enter your 5-digit ZIP code.',
  sexQ: 'Sex as listed on your insurance application', sexOpts: [['F','Female'],['M','Male']],
  tobQ: 'Have you used tobacco or nicotine in the past year?', tobWhy: 'This helps us find the right rate for you.',
  tobOpts: [['none','No'],['yes','Yes']],
  healthQ: 'In the last 5 years, have you been treated for any of these?', healthWhy: 'Pick the closest one. It just helps us estimate your rate.',
  healthOpts: [['cardiac','Heart condition or stroke'],['cancer','Cancer'],['diabetes','Diabetes'],['respiratory','COPD or serious lung condition'],['organ','Kidney or liver disease'],['controlled_bp','High blood pressure (controlled)'],['none','None of these']],
  gateQ: 'Get your exact rate', gateSub: 'Where should we send it? A licensed bilingual agent will confirm your exact rate. No obligation.',
  fname: 'First name', lname: 'Last name', phone: 'Mobile phone', phonePh: '(305) 000-0000', email: 'Email (optional) — for a copy of your estimate', emailPh: 'you@email.com',
  privacy: 'We never sell or share your personal information.', privacyLink: 'Privacy Policy', privacyHref: '/privacy',
  consentShort: 'I agree to be contacted by a licensed agent at The Health Experts Insurance.',
  consentFullTitle: 'TCPA Notice & Consent', consentView: 'View full consent', consentHide: 'Hide full consent',
  consentFull: 'By providing your phone number and checking this box, you authorize The Health Experts Insurance, its agents, and representatives to contact you via phone, text, email, or other electronic means at the number you provided, even if that number is on the National Do Not Call Registry. Standard message and data rates apply. You understand you\'re not required to agree to this to purchase services, and you can revoke this consent at any time.',
  gateBtn: 'Get my exact rate →', sending: 'One moment…',
  errName: 'Please enter your first name.', errLast: 'Please enter your last name.', errPhone: 'Please enter a valid 10-digit US phone number.', errConsent: 'Please check the box so an agent can contact you.', errEmail: 'That email doesn’t look right (or leave it blank).',
  sendErr: 'Something went wrong saving your info. Please try again or call ' + PHONE_TXT + '.',
  rateKicker: 'Your estimated monthly rate', rateTerm: '20-year term', perMo: '/ month', rateFor: 'for {amt} in 20-year term coverage',
  rateAge: 'Rates are based on your age today.',
  rateNext: 'Thanks, {name}! Here is what happens next:', rateSteps: ['A licensed agent calls you to confirm your exact rate with multiple carriers', 'We compare your options side by side', 'Free, with no obligation'], rateHi: '{amt} coverage · {term}',
  rateFexTitle: 'Final expense coverage', rateFexAmt: 'Simplified issue: commonly $5,000 to $50,000', rateFexSub: 'Your agent will go over your options and pricing with you.',
  callNow: 'Call ' + PHONE_TXT,
  rateDisc: 'Estimated monthly premiums for illustrative purposes only. Actual rates vary by carrier, health history, and coverage amount. No rate is guaranteed until a policy is issued.',
  waResult: 'Hi THEI! I used your life insurance calculator. My estimated coverage need is {amt}. Can you help me with a quote?',
  waRate: 'Hi THEI! I used your life insurance calculator. I am {age}. I\'m looking for 20-year term — {amt} in coverage. My estimate was {low}–{high}/mo. Can you help me lock in my exact rate?',
  waFex: 'Hi THEI! I used your life insurance calculator. I\'m interested in final expense coverage. Can you help me?',
  waGeneral: 'Hi, I\'m interested in life insurance and would like a quick quote.'
},
es: {
  step: 'Paso', of: 'de', back: 'Atrás', next: 'Siguiente', seeResult: 'Ver mi cobertura',
  ageQ: '¿Cuántos años tiene?', ageWhy: 'La edad es lo que más influye en el costo de la cobertura.',
  dobErrEmpty: 'Escriba el mes, el día y el año de su nacimiento.', dobErrDate: 'Escriba una fecha de nacimiento válida.', dobErrAge: 'Esta calculadora es para edades de 18 a 85 años. Revise su fecha de nacimiento.',
  ageOpts: [['u40','Menos de 40'],['40-54','40–54'],['55-64','55–64'],['65-74','65–74'],['75+','75+']],
  whoQ: '¿Quién depende de usted?', whoWhy: 'Elija todas las que apliquen.',
  whoOpts: [['spouse_kids','Pareja e hijos','family'],['kids','Mis hijos','child'],['spouse','Mi pareja','couple'],['parents','Mis padres','parents'],['business','Socio de negocio','briefcase'],['none','Solo gastos finales','leaf']],
  whoMulti: 'Elija todas las que apliquen.', tapToType: 'Toque la cantidad para escribirla', sliderLbl: 'Cantidad', brkTxt: '¡Ya casi!', brkSub: 'Solo un par de preguntas rápidas sobre su salud.', thinkTxt: 'Calculando sus números…', thinkSub: 'Estamos preparando su estimado personalizado.', midQ: '¡Buen comienzo!', midSub: 'Solo unas preguntas más para ver su estimado.', midSteps: ['Sus necesidades', 'Su estimado', 'Su tarifa exacta con un agente licenciado'], helpTitle: 'En qué puede ayudar esta cobertura', helpLiving: 'Gastos diarios del hogar', helpHome: 'Su hipoteca o su casa', helpKids: 'Educación de los hijos', helpFinal: 'Gastos finales', noneZero: 'Ninguno / $0', moneyErr: 'Escriba una cantidad en dólares o elija Ninguno / $0.', moneyMax: 'Escriba una cantidad menor de $50,000,000.',
  zipQ: '¿Cuál es su código postal?', zipWhy: 'Las aseguradoras y los precios varían según la zona. Atendemos todo Florida.', zipPh: 'ej. 33126', zipErr: 'Escriba un código postal de 5 dígitos.',
  childQ: '¿Qué edad tiene su hijo/a menor?', childWhy: 'Los hijos más pequeños necesitan su ingreso por más años.',
  childOpts: [[3,'Menos de 5'],[8,'5–10'],[14,'11–16'],[19,'17–21']],
  incomeQ: '¿Cuánto gana al año, aproximadamente?', incomeWhy: 'Un estimado está bien.',
  incomeOpts: [[30000,'Menos de $40,000'],[57500,'$40,000 – $75,000'],[100000,'$75,000 – $125,000'],[162500,'$125,000 – $200,000'],[250000,'$200,000+']],
  exact: 'Escribir mi número exacto', exactPh: 'Ingreso anual, ej. 85000', debtPh: 'Deuda total, ej. 240000',
  debtQ: '¿Tiene hipoteca u otros préstamos?', debtWhy: 'Un estimado está bien. Nos ayuda a calcular su cobertura.',
  debtOpts: [[0,'Ninguna'],[25000,'Menos de $50K'],[125000,'$50K – $200K'],[350000,'$200K – $500K'],[600000,'Más de $500K']],
  covQ: '¿Ya tiene seguro de vida?', covWhy: 'Incluya la cobertura que tenga por el trabajo.',
  covOpts: [[0,'Ninguno'],[-1,'Aprox. 1× mi salario'],[-2,'Aprox. 2× mi salario'],[250000,'$250K o más'],['unknown','No estoy seguro/a']],
  resultKicker: 'Su estimado de cobertura personalizado', resultLbl: 'en cobertura — término de 20 años', resultHi: 'de cobertura · término de 20 años',
  approvable: 'Probablemente aprobable con su ingreso', approvableNote: 'Esto es lo que, según los números, idealmente debería tener. Con su ingreso, las aseguradoras normalmente aprueban hasta unos {amt}. Su agente le ayudará a encontrar la cantidad para la que realmente califica.',
  howTitle: 'Cómo llegamos a ese número',
  rowIncome: 'Reemplazar su ingreso por {n} años', rowDebt: 'Pagar hipoteca y deudas', rowFinal: 'Gastos finales',
  rowSub: 'Subtotal', rowCov: 'Menos: cobertura que ya tiene', rowCalc: 'Necesidad calculada',
  rowNeed: 'Su necesidad de cobertura', estCost: 'Costo estimado: desde aprox. {low}–{high}/mes', estNote: 'Según sus respuestas ({ages}, {tob}, {health}). Su tarifa exacta está a un paso.', tobNo: 'sin tabaco', tobYes: 'tabaco o nicotina', hExc: 'salud excelente', hGood: 'buena salud', hStd: 'salud estándar', sexLbl: 'Género', errSex: 'Elija femenino o masculino.', tobWhy: 'Cigarrillos, puros, vapeo, tabaco de mascar, parches o chicles.', rowNeedNote: 'redondeada hacia arriba a los $50,000 más cercanos',
  seeRate: 'Ver mi tarifa exacta →', waCta: 'Escríbanos por WhatsApp', change: 'Cambiar mis respuestas', howToggle: 'Vea cómo llegamos a este número',
  resultDisc: 'Necesidad de cobertura estimada solo para fines ilustrativos. Las cotizaciones reales varían según asegurador, historial de salud y monto de cobertura.',
  fexTitle: 'Un seguro de gastos finales podría ser lo mejor para usted', fexMsg: 'Según lo que nos contó, quizás no necesite una póliza de término grande. Un seguro de gastos finales cubre el funeral y otros gastos al final de la vida. Los gastos finales de emisión garantizada no hacen preguntas de salud, tienen montos de cobertura más bajos, a menudo hasta unos $20,000 a $25,000, y por lo general un beneficio escalonado en los primeros dos años. Los de emisión simplificada hacen preguntas de salud, y la cobertura por lo general va de $5,000 a $50,000.',
  fexCta: 'Ver mis opciones →',
  preQ: 'Ahora calculemos el precio', preSub: 'Unas preguntas rápidas sobre su edad y su salud. Sin examen médico, sin compromiso.',
  preCta: 'Continuar →',
  introEye: 'Calculadora de seguro de vida', introH: 'Encontremos la cobertura adecuada para usted', introSub: 'Responda unas preguntas rápidas y vea su estimado de cobertura personalizado. Toma unos 2 minutos.', introRows: [['check', 'Gratis, sin compromiso'], ['lock', 'No necesita dar datos personales para ver su número'], ['chat', 'Ayuda real de un agente licenciado bilingüe']], introBtn: 'Empezar', introTalk: '¿Prefiere hablar? Llame al',
  dobQ: '¿Cuál es su fecha de nacimiento?', dobWhy: 'Nos ayuda a estimar su tarifa.',
  month: 'Mes', day: 'Día', year: 'Año', select: 'Elegir',
  months: ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'],
  stQ: 'Dos preguntas rápidas para el precio', stWhy: 'Unas preguntas rápidas sobre su edad y su salud. Sin examen médico, sin compromiso.', estReady: 'Estimado gratis listo', zipLbl: 'Código postal', errZip: 'Escriba su código postal de 5 dígitos.',
  sexQ: 'Sexo según su solicitud de seguro', sexOpts: [['F','Femenino'],['M','Masculino']],
  tobQ: '¿Ha usado tabaco o nicotina en el último año?', tobWhy: 'Nos ayuda a encontrar la tarifa adecuada para usted.',
  tobOpts: [['none','No'],['yes','Sí']],
  healthQ: 'En los últimos 5 años, ¿ha recibido tratamiento por alguna de estas condiciones?', healthWhy: 'Elija la más parecida. Solo nos ayuda a estimar su tarifa.',
  healthOpts: [['cardiac','Condición del corazón o derrame'],['cancer','Cáncer'],['diabetes','Diabetes'],['respiratory','EPOC o condición pulmonar grave'],['organ','Enfermedad del riñón o del hígado'],['controlled_bp','Presión alta (controlada)'],['none','Ninguna de estas']],
  gateQ: 'Obtenga su tarifa exacta', gateSub: '¿A dónde se la enviamos? Un agente licenciado bilingüe confirmará su tarifa exacta. Sin compromiso.',
  fname: 'Nombre', lname: 'Su apellido', phone: 'Teléfono celular', phonePh: '(305) 000-0000', email: 'Correo electrónico (opcional) — para una copia de su estimado', emailPh: 'usted@correo.com',
  privacy: 'Nunca vendemos ni compartimos su información personal.', privacyLink: 'Política de Privacidad', privacyHref: '/es/privacidad',
  consentShort: 'Acepto ser contactado/a por un agente licenciado de The Health Experts Insurance.',
  consentFullTitle: 'TCPA Notice & Consent', consentView: 'Ver consentimiento completo', consentHide: 'Ocultar consentimiento completo',
  consentFull: 'Al proporcionar su número de teléfono y marcar esta casilla, autoriza a The Health Experts Insurance, sus agentes y representantes a contactarle por teléfono, mensaje de texto, correo electrónico u otros medios electrónicos al número proporcionado, incluso si ese número está en el Registro Nacional de No Llamar. Se aplican tarifas estándar de mensajes y datos. Entiende que no está obligado/a a aceptar esto para adquirir servicios, y puede revocar este consentimiento en cualquier momento.',
  gateBtn: 'Ver mi tarifa exacta →', sending: 'Un momento…',
  errName: 'Por favor escriba su nombre.', errLast: 'Por favor escriba su apellido.', errPhone: 'Escriba un número de teléfono de EE. UU. válido de 10 dígitos.', errConsent: 'Marque la casilla para que un agente pueda contactarle.', errEmail: 'Ese correo no parece correcto (o déjelo en blanco).',
  sendErr: 'Algo salió mal al guardar sus datos. Por favor intente de nuevo o llame al ' + PHONE_TXT + '.',
  rateKicker: 'Su tarifa mensual estimada', rateTerm: 'término de 20 años', perMo: '/ mes', rateFor: 'por {amt} en cobertura de término de 20 años',
  rateAge: 'Las tarifas se basan en su edad de hoy.',
  rateNext: '¡Gracias, {name}! Esto es lo que sigue:', rateSteps: ['Un agente licenciado le llama para confirmar su tarifa exacta con varias aseguradoras', 'Comparamos sus opciones lado a lado', 'Gratis y sin compromiso'], rateHi: '{amt} de cobertura · {term}',
  rateFexTitle: 'Seguro de gastos finales', rateFexAmt: 'Emisión simplificada: por lo general de $5,000 a $50,000', rateFexSub: 'Su agente revisará sus opciones y precios con usted.',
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
  if (S.dob_m || S.dob_d || S.dob_y) applyDob(); else { S.dob_ok = false; S.age_exact = 0; S.dob = ''; }
  if (!Array.isArray(S.who_sel) && S.protecting) S.who_sel = String(S.protecting).split(',');
  if (S.who_sel) applyWhoMulti();
  // sessions saved before the exact-amount steps: a previously chosen value counts as answered
  if (S.income_set === undefined) { S.income_set = S.income > 0; S.income_none = false; }
  if (S.debt_none === undefined) S.debt_none = false;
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
/* Representative age per range, used ONLY to pick the existing rate-table band (no DOB is asked). */
var REP_AGE = { 'u40': 28, '40-54': 47, '55-64': 59, '65-74': 69, '75+': 77 };
var AGE_LABEL = { 'u40': 'Under 40', '40-54': '40–54', '55-64': '55–64', '65-74': '65–74', '75+': '75+' };
/* DOB step (replaces the age ranges). DOB is sent to GHL as date_of_birth + dateOfBirth (YYYY-MM-DD). */
function pad2(n) { n = String(n); return n.length < 2 ? '0' + n : n; }
function exactAge(m, d, y, today) {
  today = today || new Date();
  var a = today.getFullYear() - y;
  if ((today.getMonth() + 1) < m || ((today.getMonth() + 1) === m && today.getDate() < d)) a--;
  return a;
}
function rangeForAge(a) { return a < 40 ? 'u40' : a <= 54 ? '40-54' : a <= 64 ? '55-64' : a <= 74 ? '65-74' : '75+'; }
/* returns {ok:true, age} or {ok:false, err:'empty'|'date'|'age'} */
function checkDob(mv, dv, yv) {
  mv = String(mv || '').trim(); dv = String(dv || '').trim(); yv = String(yv || '').trim();
  if (!mv || !dv || yv.length !== 4) return { ok: false, err: 'empty' };
  if (!/^\d{1,2}$/.test(mv) || !/^\d{1,2}$/.test(dv) || !/^\d{4}$/.test(yv)) return { ok: false, err: 'date' };
  var m = +mv, d = +dv, y = +yv;
  var dt = new Date(y, m - 1, d);
  if (m < 1 || m > 12 || d < 1 || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return { ok: false, err: 'date' };
  if (dt > new Date()) return { ok: false, err: 'date' };
  var a = exactAge(m, d, y);
  if (a < 18 || a > 85) return { ok: false, err: 'age' };
  return { ok: true, age: a, m: m, d: d, y: y };
}
function applyDob() {
  var r = checkDob(S.dob_m, S.dob_d, S.dob_y);
  if (!r.ok) { S.age_exact = 0; S.dob_ok = false; S.dob = ''; return r; }
  S.dob_ok = true; S.age_exact = r.age; S.age = r.age;
  S.age_range = rangeForAge(r.age); // same range buckets as before, derived from the exact age (payload unchanged)
  S.dob = r.y + '-' + pad2(r.m) + '-' + pad2(r.d); // YYYY-MM-DD, sent as date_of_birth + dateOfBirth
  return r;
}
function dobHtml() {
  var mo = '<option value="">' + esc(t('select')) + '</option>' + t('months').map(function (nm, i) {
    var v = String(i + 1); return '<option value="' + v + '"' + (String(S.dob_m) === v ? ' selected' : '') + '>' + pad2(v) + ' – ' + esc(nm) + '</option>'; }).join('');
  return '<div class="lc-dob" role="group" aria-label="' + esc(t('dobQ')) + '">' +
    '<label class="lc-sel"><span>' + esc(t('month')) + '</span><select id="lc-dob-m" autocomplete="bday-month">' + mo + '</select></label>' +
    '<label class="lc-sel"><span>' + esc(t('day')) + '</span><input id="lc-dob-d" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="bday-day" placeholder="DD" value="' + esc(S.dob_d) + '"></label>' +
    '<label class="lc-sel"><span>' + esc(t('year')) + '</span><input id="lc-dob-y" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="bday-year" placeholder="YYYY" value="' + esc(S.dob_y) + '"></label>' +
    '</div><p class="lc-err" id="lc-dob-err" role="alert" hidden></p>';
}
function showDobErr(r) {
  var e = ROOT.querySelector('#lc-dob-err'); if (!e) return;
  if (r && !r.ok) { e.textContent = t({ empty: 'dobErrEmpty', date: 'dobErrDate', age: 'dobErrAge' }[r.err]); e.hidden = false; }
  else e.hidden = true;
}
var STEPS = ['age', 'who', 'income', 'debt', 'cov', 'tob', 'health', 'gate']; // 8 steps counted in the progress bar
var SHOW_HEALTH_BREAK = true; // v12 preview: optional 'Almost there!' break screen before the health questions. Set to false to remove it from the flow (EN+ES).
function path() { var p = ['intro', 'age', 'who', 'income', 'mid', 'debt', 'cov', 'tob', 'health', 'think', 'result', 'gate', 'rate']; if (SHOW_HEALTH_BREAK) p.splice(p.indexOf('tob'), 0, 'brk'); return p; } // 'think' = short 'crunching your numbers' loader before the estimate // 'mid' = gentle reassurance card, not a numbered step
var SINGLE_AUTO = { cov: 1, tob: 1, health: 1 }; // one-tap steps: show the selection, pause ~550ms, then advance with the slide transition. DOB, who, income and debt use Next.
var AUTO_DELAY = 550;
var autoPending = null; // step id while an auto-advance is pending or transitioning (ignores extra taps so a double-click cannot skip a step)
var autoTimer = null;
function autoUnlockLater() { setTimeout(function () { autoPending = null; }, reducedMotion() ? 60 : 480); }
function cancelAuto() { if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; } autoPending = null; }

var WHO_ORDER = ['spouse_kids', 'kids', 'spouse', 'parents', 'business', 'none'];
function whoSel() {
  if (Array.isArray(S.who_sel)) return S.who_sel;
  return S.protecting ? String(S.protecting).split(',').filter(function (x) { return WHO_ORDER.indexOf(x) >= 0; }) : [];
}
function applyWhoMulti() {
  var map = { spouse_kids: ['spouse', 'children'], kids: ['children'], spouse: ['spouse'], parents: ['parents'], business: ['business'], none: ['none'] };
  var sel = whoSel().slice().sort(function (a, b) { return WHO_ORDER.indexOf(a) - WHO_ORDER.indexOf(b); });
  S.who_sel = sel;
  S.protecting = sel.join(','); // same field as before; comma-joined when several are picked
  var deps = [];
  sel.forEach(function (v) { (map[v] || []).forEach(function (d) { if (deps.indexOf(d) < 0) deps.push(d); }); });
  S.dependents = deps;
  S.has_children = S.dependents.indexOf('children') >= 0; // youngest child still assumed 0 when kids are selected
  if (!S.has_children) { S.child_count = 0; S.youngest_child_age = 0; }
}
function toggleWho(v) {
  var sel = whoSel().slice();
  if (v === 'none') sel = sel.indexOf('none') >= 0 ? [] : ['none']; // exclusive
  else {
    sel = sel.filter(function (x) { return x !== 'none'; });
    var i = sel.indexOf(v);
    if (i >= 0) sel.splice(i, 1); else sel.push(v);
  }
  S.who_sel = sel;
  applyWhoMulti();
}
function applyWho(v) {
  var map = { spouse_kids: ['spouse', 'children'], kids: ['children'], spouse: ['spouse'], parents: ['parents'], business: ['business'], none: ['none'] };
  S.protecting = v;
  S.dependents = (map[v] || []).slice();
  S.has_children = S.dependents.indexOf('children') >= 0;
  if (!S.has_children) { S.child_count = 0; S.youngest_child_age = 0; }
}
function answered(id) {
  switch (id) {
    case 'age': return !!S.dob_ok && !!S.age_exact;
    case 'who': return whoSel().length > 0;
    case 'income': return (!S.income_set && !S.income) || (!!S.income_set && S.income >= 0 && S.income <= MONEY_MAX); // slider starts at $0, which is a valid answer
    case 'debt': return !S.debt_set ? !S.mortgage_balance : true;
    case 'cov': return S.existing_choice !== null && S.existing_choice !== undefined;
    case 'tob': return S.tobacco !== null && S.tobacco !== undefined;
    case 'health': return S.conditions.length > 0;
    default: return true;
  }
}
var thinkTimer = null;
function scheduleThink(id) {
  if (thinkTimer) { clearTimeout(thinkTimer); thinkTimer = null; }
  if (id !== 'think') return;
  thinkTimer = setTimeout(function () { thinkTimer = null; if (S.screen === 'think') go('result', { noScroll: false }); }, 2300);
}
function scrollQuizTop() { try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); } }
function go(id, opts) {
  opts = opts || {};
  if (!opts.back && S.screen && S.screen !== id) S.history.push(S.screen);
  S.screen = id;
  if (id === 'result') { computeCoverage(); if (!S.needViewed) { S.needViewed = true; track('calc_need_viewed', { coverage_estimate: S.recommended || 0, product_fit: S.product_fit || '' }); } }
  if (id === 'gate') track('calc_rate_gate_viewed', {});
  track('calc_step', { step: id });
  render(opts.back ? -1 : 1);
  scheduleThink(id);
  save();
  if (!opts.noScroll) {
    // v13: every step change starts at the very top, so the progress bar / Back / headline sit fully below the sticky header
    // (the old target scrolled ROOT - 12px to the viewport top, which tucked the progress bar and Back under the header on mobile)
    scrollQuizTop();
    setTimeout(scrollQuizTop, 320); // again after the slide/height transition settles (iOS can keep the old offset)
  }
}
function next() {
  var p = path(); var i = p.indexOf(S.screen);
  if (S.screen === 'age') {
    var dr = applyDob();
    if (!dr.ok) { showDobErr(dr); return; }
    showDobErr(dr); save();
  } else if (!answered(S.screen)) {
    var c = ROOT.querySelector('.lc-err');
    if (c && (S.screen === 'income' || S.screen === 'debt')) {
      var amt = S.screen === 'income' ? S.income : S.mortgage_balance;
      c.textContent = amt > MONEY_MAX ? t('moneyMax') : t('moneyErr');
    }
    if (c) c.hidden = false; return;
  }
  if (!S.started) { S.started = true; track('calc_start', {}); }
  if (S.screen === 'cov') { computeCoverage(); }
  if (i >= 0 && i < p.length - 1) go(p[i + 1]);
}
function back() {
  if (S.screen === 'rate') return; // rate is final
  cancelAuto();
  var prev = S.history.pop();
  while (prev === 'think') prev = S.history.pop(); // Back from the estimate skips the loader
  if (!prev && S.screen === 'age') prev = 'intro';
  if (!prev) return;
  go(prev, { back: true });
}

/* ---------- free rough price range (display only; existing LIFE_RATES + calcRate's 0.85/1.20 spread) ---------- */
var RANGE_BANDS = { 'u40': ['18-24','25-29','30-34','35-39'], '40-54': ['40-44','45-49','50-54'], '55-64': ['55-59','60-64'] };
function exactBand() {
  var a = S.age, b = null;
  if (a >= 18 && a < 25) b = '18-24'; else if (a < 30) b = '25-29'; else if (a < 35) b = '30-34'; else if (a < 40) b = '35-39';
  else if (a < 45) b = '40-44'; else if (a < 50) b = '45-49'; else if (a < 55) b = '50-54'; else if (a < 60) b = '55-59'; else if (a < 65) b = '60-64';
  return b;
}
function freeRange() {
  var band = S.age_exact ? exactBand() : null; // exact age from DOB -> its own rate band
  var bands = band ? [band] : RANGE_BANDS[S.age_range]; // fallback for sessions saved before the DOB step
  if (!bands || !S.recommended || S.tobacco === null || !S.conditions.length) return null;
  getRateClass(); // existing health + tobacco class logic (verbatim)
  var cls = S.rate_class;
  if (cls === 'graded') return null; // existing calcRate() routes these to final expense
  var mult = S.tobacco ? window.LIFE_RATES.tobacco_multiplier : 1;
  var lo = Infinity, hi = 0;
  ['F','M'].forEach(function (sx) { bands.forEach(function (b) {
    var monthly = (S.recommended / 1000) * window.LIFE_RATES.term20[sx][b][cls] / 12 * mult; // same math as calcRate()
    lo = Math.min(lo, monthly * 0.85); hi = Math.max(hi, monthly * 1.20);
  }); });
  var agesTxt = S.age_exact ? (LANG === 'es' ? 'edad ' : 'age ') + S.age_exact : (function () { var r = AGE_RANGES[S.age_range]; return (LANG === 'es' ? 'edades ' : 'ages ') + r[0] + '–' + r[1]; })();
  return { low: Math.max(5, Math.floor(lo / 5) * 5), high: Math.ceil(hi / 5) * 5, ages: agesTxt,
    tob: t(S.tobacco ? 'tobYes' : 'tobNo'), health: t({ preferred_plus: 'hExc', preferred: 'hGood', standard: 'hStd' }[cls] || 'hStd') };
}

/* ---------- rendering ---------- */
function progressHtml() {
  var n = STEPS.length, k = STEPS.indexOf((S.screen === 'mid' ? 'income' : S.screen === 'think' ? 'health' : S.screen === 'brk' ? 'cov' : S.screen)), isResult = S.screen === 'result', isIntro = S.screen === 'intro';
  var pos = isResult ? 7.5 : S.screen === 'brk' ? k + 1.5 : k + 1; // break screen sits between coverage and tobacco // result sits between question 7 and the gate
  var pct = isIntro ? 0 : Math.max(4, Math.round((pos / n) * 100));
  var label = isIntro ? '' : isResult ? t('estReady') : t('step') + ' ' + (k + 1) + ' ' + t('of') + ' ' + n;
  return '<div class="lc-progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + Math.floor(pos) + '">' +
    '<div class="lc-progress-top"><span>' + label + '</span><span>' + pct + '%</span></div>' +
    '<div class="lc-progress-track"><div class="lc-progress-fill" style="width:' + pct + '%"></div></div></div>';
}
function navHtml(opts) {
  opts = opts || {};
  var canBack = S.history.length > 0 || S.screen === 'age'; // Back from the DOB step returns to the intro
  var ok = answered(S.screen);
  return '<div class="lc-nav">' +
    '<button type="button" class="lc-btn lc-btn-ghost" data-act="back"' + (canBack ? '' : ' disabled') + '>← ' + t('back') + '</button>' +
    (opts.noNext ? '' : '<button type="button" class="lc-btn lc-btn-primary" data-act="next"' + (ok ? '' : ' aria-disabled="true"') + '>' + esc(opts.nextLabel || t('next')) + ' →</button>') +
    '</div>';
}
/* small thin-line icons, self-made inline SVG, brand purple (muted) */
var ICON_PATHS = {
  family: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><circle cx="17" cy="9" r="2.3"/><path d="M15.5 14.4c2.6-.4 5 1.4 5 4.6"/>',
  child: '<circle cx="12" cy="7" r="3"/><path d="M6.5 20c0-3.3 2.5-6 5.5-6s5.5 2.7 5.5 6"/><path d="M10.5 4.5c.5-1 2.5-1 3 0"/>',
  couple: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 19c0-3 2.2-5 5-5s5 2 5 5"/><path d="M11 19c0-3 2.2-5 5-5s5 2 5 5"/>',
  parents: '<circle cx="12" cy="7.5" r="3.2"/><path d="M5.5 20c0-3.6 2.9-6.3 6.5-6.3s6.5 2.7 6.5 6.3"/><path d="M9.6 6.2c1.4-.9 3.4-.9 4.8 0"/>',
  briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5"/><path d="M3.5 12.5h17"/>',
  leaf: '<path d="M5 19c0-8 5-13 14-14 0 9-5 14-14 14z"/><path d="M5 19c3-4 6-7 10-9"/>',
  home: '<path d="M4 11l8-6.5 8 6.5"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5.5h4V20"/>',
  cart: '<circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/><path d="M3 4.5h2.2l2.2 10.5h10.3l1.8-7.5H6.3"/>',
  book: '<path d="M12 6.5C10.3 5.2 7.8 4.7 4.5 5v13c3.3-.3 5.8.2 7.5 1.5 1.7-1.3 4.2-1.8 7.5-1.5V5c-3.3-.3-5.8.2-7.5 1.5z"/><path d="M12 6.5v13"/>',
  flower: '<circle cx="12" cy="9" r="2.2"/><path d="M12 6.8c-2.4-3.6-6-.6-3.4 1.6M14.2 9c3.6-2.4.6-6-1.6-3.4M12 11.2c2.4 3.6 6 .6 3.4-1.6M9.8 9c-3.6 2.4-.6 6 1.6 3.4"/><path d="M12 13v7"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  chat: '<path d="M20.5 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 20.5 12z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7L16 9.5"/>'
};
function icon(name, cls) {
  return '<svg class="lc-svg ' + (cls || '') + '" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICON_PATHS[name] || '') + '</svg>';
}
function qHead(qk, whyk) { return '<h2 class="lc-q" tabindex="-1">' + esc(t(qk)) + '</h2><p class="lc-why">' + esc(t(whyk)) + '</p>'; }
function optList(name, opts, isSel, cls, multi) {
  return '<div class="lc-opts ' + (cls || '') + (multi ? ' lc-opts-multi' : '') + '" role="group"' + (multi ? ' aria-multiselectable="true"' : '') + '>' + opts.map(function (o) {
    var sel = isSel(o[0]);
    return '<button type="button" class="lc-opt' + (sel ? ' is-sel' : '') + '" ' + (multi ? 'role="checkbox" aria-checked="' + sel + '"' : 'aria-pressed="' + sel + '"') + ' data-q="' + name + '" data-v="' + esc(o[0]) + '">' +
      (o[2] ? '<span class="lc-ico" aria-hidden="true">' + icon(o[2]) + '</span>' : '') + '<span class="lc-opt-l">' + esc(o[1]) + '</span><span class="lc-check" aria-hidden="true">✓</span></button>';
  }).join('') + '</div>';
}
function waHref(msgKey, vars) { return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(tf(msgKey, vars || {})); }

function introHtml() {
  return '<div class="lc-welcome">' +
    '<p class="lc-intro-eye">' + esc(t('introEye')) + '</p>' +
    '<h1 class="lc-q lc-intro-h" tabindex="-1">' + esc(t('introH')) + '</h1>' +
    '<p class="lc-why lc-intro-sub">' + esc(t('introSub')) + '</p>' +
    '<ul class="lc-intro-rows">' + t('introRows').map(function (r) { return '<li>' + icon(r[0], 'lc-svg-sm') + '<span>' + esc(r[1]) + '</span></li>'; }).join('') + '</ul>' +
    '<button type="button" class="lc-btn lc-btn-primary lc-intro-btn" data-act="next">' + esc(t('introBtn')) + '</button>' +
    '<p class="lc-intro-talk">' + esc(t('introTalk')) + ' <a href="tel:+' + PHONE_TEL + '">' + PHONE_TXT + '</a></p>' +
    '</div>';
}
function screenHtml(id) {
  switch (id) {
    case 'intro': return introHtml();
    case 'age': return qHead('dobQ', 'dobWhy') + dobHtml() + navHtml();
    case 'who': return qHead('whoQ', 'whoWhy') + optList('who', t('whoOpts'), function (v) { return whoSel().indexOf(v) >= 0; }, 'lc-opts-tiles', true) + navHtml();
    case 'income': return qHead('incomeQ', 'incomeWhy') + moneyHtml('income', S.income_set && !S.income_none ? S.income : (S.income_none ? 0 : ''), t('exactPh'), !!S.income_none) + navHtml();
    case 'mid': return midHtml();
    case 'brk': return brkHtml();
    case 'debt': return qHead('debtQ', 'debtWhy') + moneyHtml('debt', S.debt_set && !S.debt_none ? S.mortgage_balance : (S.debt_none ? 0 : ''), t('debtPh'), !!S.debt_none) + navHtml();
    case 'cov': return qHead('covQ', 'covWhy') + optList('cov', t('covOpts'), function (v) { return String(S.existing_choice) === String(v); }) + navHtml();
    case 'think': return thinkHtml();
    case 'result': return resultHtml();
    case 'tob': return qHead('tobQ', 'tobWhy') + optList('tob', t('tobOpts'), function (v) { return S.tobacco !== null && (S.tobacco ? 'yes' : 'none') === v; }, 'lc-opts-2col') + navHtml();
    case 'health': return qHead('healthQ', 'healthWhy') + optList('health', t('healthOpts'), function (v) { return S.conditions.indexOf(v) >= 0; }) + navHtml();
    case 'gate': return gateHtml();
    case 'rate': return rateHtml();
  }
  return '';
}
var MONEY_MAX = 50000000;
function fmtMoneyInput(n) { return n === '' || n === null || n === undefined ? '' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
var SLIDER_MAX = 1000000;
function sliderLabel(n) { return n >= SLIDER_MAX ? '$1M+' : '$' + fmtMoneyInput(n); }
function moneyHtml(name, val, ph, none) {
  var n = (val === '' || val === null || val === undefined) ? 0 : Number(val);
  var answeredAny = !(val === '' || val === null || val === undefined);
  return '<div class="lc-money">' +
    '<div class="lc-money-top"><button type="button" class="lc-money-big' + (answeredAny ? '' : ' is-empty') + '" data-act="type-' + name + '" aria-label="' + esc(t('tapToType')) + '"><span id="lc-money-num-' + name + '">' + (answeredAny ? esc(sliderLabel(n)) : '$0') + '</span><span class="lc-money-pen" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg></span></button>' +
    '<p class="lc-money-hint">' + esc(t('tapToType')) + '</p></div>' +
    '<input class="lc-slider" id="lc-slider-' + name + '" type="range" min="0" max="' + SLIDER_MAX + '" step="5000" value="' + Math.min(n, SLIDER_MAX) + '" style="--lc-fill:' + (Math.min(n, SLIDER_MAX) / SLIDER_MAX * 100) + '%" aria-label="' + esc(t('sliderLbl')) + '" aria-valuetext="' + esc(sliderLabel(n)) + '">' +
    '<div class="lc-slider-ends" aria-hidden="true"><span>$0</span><span>$1M+</span></div>' +
    '<div class="lc-field lc-field-money" id="lc-type-' + name + '" hidden><span class="lc-prefix">$</span><input id="lc-custom-' + name + '" type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" maxlength="10" aria-label="' + esc(ph) + '" placeholder="' + esc(ph) + '" value="' + esc(answeredAny && !none ? fmtMoneyInput(n) : (none ? '0' : '')) + '"></div>' +
    '<p class="lc-err" id="lc-money-err" role="alert" hidden></p></div>';
}
function setMoneyUI(name, n, answeredAny) {
  var num = ROOT.querySelector('#lc-money-num-' + name); if (num) { num.textContent = answeredAny ? sliderLabel(n) : '$0'; num.parentNode.classList.toggle('is-empty', !answeredAny); }
  var sl = ROOT.querySelector('#lc-slider-' + name); if (sl) { sl.value = Math.min(n, SLIDER_MAX); sl.style.setProperty('--lc-fill', (Math.min(n, SLIDER_MAX) / SLIDER_MAX * 100) + '%'); sl.setAttribute('aria-valuetext', sliderLabel(n)); }
}
function thinkHtml() {
  return '<div class="lc-think" role="status" aria-live="polite">' +
    '<svg class="lc-think-art" viewBox="0 0 200 160" width="200" height="160" fill="none" aria-hidden="true" focusable="false">' +
      '<ellipse cx="100" cy="146" rx="62" ry="6" fill="#f1ebf8"/>' +
      '<rect x="62" y="18" width="76" height="116" rx="12" fill="#f7f3fc" stroke="#3f2566" stroke-width="2.2"/>' +
      '<rect x="74" y="30" width="52" height="24" rx="5" fill="#fff" stroke="#b9a8d6" stroke-width="1.6"/>' +
      '<path d="M112 42h8" stroke="#3f2566" stroke-width="2" stroke-linecap="round"/>' +
      '<g fill="#e9e0f5">' +
        '<circle cx="82" cy="68" r="5"/><circle cx="100" cy="68" r="5"/><circle cx="118" cy="68" r="5"/>' +
        '<circle cx="82" cy="86" r="5"/><circle cx="100" cy="86" r="5"/>' +
        '<circle cx="82" cy="104" r="5"/><circle cx="100" cy="104" r="5"/>' +
        '<circle cx="82" cy="122" r="5"/><circle cx="100" cy="122" r="5"/>' +
      '</g>' +
      '<rect x="113" y="81" width="10" height="46" rx="5" fill="#3f2566"/>' +
      '<circle cx="118" cy="68" r="5" fill="#cdbdea"/>' +
      '<g class="lc-think-spark" stroke="#8f78b8" stroke-width="2" stroke-linecap="round"><path d="M150 30v10M145 35h10"/><path d="M44 52v8M40 56h8"/><path d="M156 70v6M153 73h6"/></g>' +
      '<path d="M40 112c6-14 16-20 22-8" stroke="#cdbdea" stroke-width="2" stroke-linecap="round"/>' +
    '</svg>' +
    '<h2 class="lc-q lc-think-txt" tabindex="-1">' + esc(t('thinkTxt')) + '</h2>' +
    '<p class="lc-why lc-think-sub">' + esc(t('thinkSub')) + '</p>' +
    '<div class="lc-think-bar" aria-hidden="true"><span></span></div>' +
    '<div class="lc-think-dots" aria-hidden="true"><i></i><i></i><i></i></div>' +
  '</div>';
}
function brkHtml() {
  return '<div class="lc-think lc-brk">' +
    '<svg class="lc-think-art" viewBox="0 0 200 160" width="200" height="160" fill="none" aria-hidden="true" focusable="false">' +
      '<ellipse cx="100" cy="146" rx="62" ry="6" fill="#f1ebf8"/>' +
      '<path d="M70 30h60a8 8 0 0 1 8 8v90a8 8 0 0 1-8 8H70a8 8 0 0 1-8-8V38a8 8 0 0 1 8-8z" fill="#f7f3fc" stroke="#3f2566" stroke-width="2.2"/>' +
      '<rect x="86" y="22" width="28" height="14" rx="4" fill="#fff" stroke="#3f2566" stroke-width="2"/>' +
      '<path d="M76 62h34M76 76h26" stroke="#cdbdea" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M76 104c6-4 10 4 16 0s10-4 16 0" stroke="#cdbdea" stroke-width="3" stroke-linecap="round"/>' +
      '<circle cx="126" cy="100" r="22" fill="#fff" stroke="#3f2566" stroke-width="2.2"/>' +
      '<path d="M126 111s-11-6.6-11-13.2c0-3.4 2.6-5.6 5.4-5.6 2.3 0 4.3 1.2 5.6 3.1 1.3-1.9 3.3-3.1 5.6-3.1 2.8 0 5.4 2.2 5.4 5.6 0 6.6-11 13.2-11 13.2z" fill="#cdbdea" stroke="#3f2566" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<g stroke="#8f78b8" stroke-width="2" stroke-linecap="round"><path d="M156 40v10M151 45h10"/><path d="M42 60v8M38 64h8"/></g>' +
    '</svg>' +
    '<h2 class="lc-q lc-think-txt" tabindex="-1">' + esc(t('brkTxt')) + '</h2>' +
    '<p class="lc-why lc-think-sub">' + esc(t('brkSub')) + '</p>' +
  '</div>' + navHtml();
}
function midHtml() {
  var steps = t('midSteps');
  return '<div class="lc-mid-card"><h2 class="lc-q" tabindex="-1">' + esc(t('midQ')) + '</h2><p class="lc-why">' + esc(t('midSub')) + '</p>' +
    '<ol class="lc-timeline">' + steps.map(function (x, i) { return '<li class="' + (i === 0 ? 'is-done' : '') + '"><span class="lc-tl-dot" aria-hidden="true">' + (i + 1) + '</span><span class="lc-tl-txt">' + esc(x) + '</span></li>'; }).join('') + '</ol></div>' + navHtml();
}
function helpListHtml() {
  var items = [['cart', t('helpLiving')]];
  if (S.mortgage_balance > 0 || S.dependents.indexOf('spouse') >= 0) items.push(['home', t('helpHome')]);
  if (S.has_children) items.push(['book', t('helpKids')]);
  items.push(['flower', t('helpFinal')]);
  if (items.length < 3) items.splice(1, 0, ['home', t('helpHome')]);
  return '<div class="lc-help"><h3 class="lc-help-title">' + esc(t('helpTitle')) + '</h3><ul class="lc-help-list">' +
    items.map(function (it) { return '<li>' + icon(it[0], 'lc-svg-sm') + '<span>' + esc(it[1]) + '</span></li>'; }).join('') + '</ul></div>';
}
function customHtml(name, open, val, ph) {
  return '<button type="button" class="lc-link" data-act="custom-' + name + '">' + esc(t('exact')) + '</button>' +
    '<div class="lc-field"' + (open ? '' : ' hidden') + '><span class="lc-prefix">$</span><input id="lc-custom-' + name + '" type="text" inputmode="numeric" placeholder="' + esc(ph) + '" value="' + esc(val ? val : '') + '"></div>';
}
function resultHtml() {
  if (S.product_fit === 'final_expense' || !S.recommended) {
    return '<div class="lc-result lc-result-fex lc-est-hero"><p class="lc-kicker">' + esc(t('resultKicker')) + '</p><h2 class="lc-q" tabindex="-1">' + esc(t('fexTitle')) + '</h2><p class="lc-why">' + esc(t('fexMsg')) + '</p></div>' +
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
  var h = '<div class="lc-result lc-est-result"><div class="lc-est-hero"><p class="lc-kicker">' + esc(t('resultKicker')) + '</p>' +
    '<div class="lc-figures' + (showApprox ? ' has-approx' : '') + '">' +
      '<div class="lc-fig"><div class="lc-big" id="lc-headline">' + money(S.recommended) + '</div><div class="lc-highlight">' + esc(t('resultHi')) + '</div></div>' +
      (showApprox ? '<div class="lc-fig lc-fig-approx"><div class="lc-mid">≈ ' + money(approx) + '</div><div class="lc-big-lbl">' + esc(t('approvable')) + '</div></div>' : '') +
    '</div>' +
    (function () { var fr = freeRange(); return fr ? '<div class="lc-est"><p class="lc-est-line" id="lc-est">' + esc(tf('estCost', { low: '$' + fr.low, high: '$' + fr.high })) + '</p><p class="lc-est-note">' + esc(tf('estNote', { ages: fr.ages, tob: fr.tob, health: fr.health })) + '</p></div>' : ''; })() +
    (showApprox ? '<p class="lc-approx-note">' + esc(tf('approvableNote', { amt: money(approx) })) + '</p>' : '') +
    '</div>' +
    '<div class="lc-actions"><button type="button" class="lc-btn lc-btn-primary lc-btn-wide" data-act="next">' + esc(t('seeRate')) + '</button>' +
    '<a class="lc-btn lc-btn-wa lc-btn-wide" href="' + waHref('waResult', { amt: money(S.recommended) }) + '" target="_blank" rel="noopener" data-wa="result">' + waIcon() + esc(t('waCta')) + '</a></div>' +
    helpListHtml() +
    '<details class="lc-how"><summary class="lc-how-sum">' + esc(t('howToggle')) + '</summary><table class="lc-table lc-table-calm"><tbody>' +
    rows.map(function (r) { return '<tr' + (r[2] ? ' class="is-sub"' : '') + '><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') +
    '<tr class="is-total"><td>' + esc(t('rowNeed')) + '<small>' + esc(t('rowNeedNote')) + '</small></td><td id="lc-table-need">' + money(S.recommended) + '</td></tr>' +
    '</tbody></table></details>' +
    '<p class="lc-restart lc-restart-sm"><button type="button" class="lc-link" data-act="restart">' + esc(t('change')) + '</button></p>' +
    '<p class="lc-disc lc-disc-sm">' + esc(t('resultDisc')) + '</p></div>';
  return h + navHtml({ noNext: true });
}
function gateHtml() {
  return '<div class="lc-gate"><div class="lc-gate-ico" aria-hidden="true">' + icon('check', 'lc-svg-gate') + '</div>' + '<h2 class="lc-q" tabindex="-1">' + esc(t('gateQ')) + '</h2><p class="lc-why">' + esc(t('gateSub')) + '</p>' +
    '<form id="lc-gate-form" novalidate>' +
    '<div class="lc-row2 lc-row-names"><label class="lc-lbl">' + esc(t('fname')) + '<input id="lc-fname" name="first_name" type="text" autocomplete="given-name" value="' + esc(S.fname) + '" required></label>' +
    '<label class="lc-lbl">' + esc(t('lname')) + '<input id="lc-lname" name="last_name" type="text" autocomplete="family-name" value="' + esc(S.lname) + '" required></label></div>' +
    '<div class="lc-row2"><label class="lc-lbl">' + esc(t('phone')) + '<input id="lc-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="' + esc(t('phonePh')) + '" value="' + esc(S.phone) + '" required></label>' +
    '<label class="lc-lbl">' + esc(t('zipLbl')) + '<input id="lc-zip" name="zip" type="text" inputmode="numeric" autocomplete="postal-code" maxlength="5" placeholder="' + esc(t('zipPh')) + '" value="' + esc(S.zip) + '" required></label>' +
    '</div><div class="lc-row2"><label class="lc-lbl">' + esc(t('email')) + '<input id="lc-email" name="email" type="email" autocomplete="email" placeholder="' + esc(t('emailPh')) + '" value="' + esc(S.email) + '"></label></div>' +
    '<p class="lc-grp lc-grp-sm">' + esc(t('sexLbl')) + '</p><div class="lc-opts lc-opts-row lc-opts-sm" role="group">' + t('sexOpts').map(function (o) { var on = S.sex === o[0]; return '<button type="button" class="lc-opt' + (on ? ' is-sel' : '') + '" aria-pressed="' + on + '" data-sex="' + o[0] + '"><span class="lc-opt-l">' + esc(o[1]) + '</span><span class="lc-check" aria-hidden="true">✓</span></button>'; }).join('') + '</div>' +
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
  var check = '<span class="lc-rate-ck" aria-hidden="true">' + icon('check', 'lc-svg-sm') + '</span>';
  var steps = '<p class="lc-next lc-rate-next-title">' + esc(tf('rateNext', { name: S.fname })) + '</p><ul class="lc-rate-steps">' +
    t('rateSteps').map(function (x) { return '<li>' + check + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul>';
  var callBtns = '<div class="lc-actions"><a class="lc-btn lc-btn-primary lc-btn-wide" href="tel:' + PHONE_TEL + '" data-call="rate">' + esc(t('callNow')) + '</a>';
  if (S.product_fit === 'final_expense') {
    return '<div class="lc-result lc-rate-card"><p class="lc-kicker">' + esc(t('rateKicker')) + '</p><div class="lc-big lc-big-sm">' + esc(t('rateFexTitle')) + '</div><div class="lc-highlight">' + esc(t('rateFexAmt')) + '</div>' +
      '<p class="lc-why">' + esc(t('rateFexSub')) + '</p>' + steps +
      callBtns + '<a class="lc-btn lc-btn-wa lc-btn-wide" href="' + waHref('waFex') + '" target="_blank" rel="noopener" data-wa="rate-fex">' + waIcon() + esc(t('waCta')) + '</a></div>' +
      '</div>';
  }
  var low = '$' + S.quoted_low, high = '$' + S.quoted_high;
  return '<div class="lc-result lc-rate-card"><p class="lc-kicker">' + esc(t('rateKicker')) + '</p>' +
    '<div class="lc-big" id="lc-rate">' + low + ' – ' + high + ' <span class="lc-permo">' + esc(t('perMo')) + '</span></div>' +
    '<div class="lc-highlight">' + esc(tf('rateHi', { amt: money(S.recommended), term: t('rateTerm') })) + '</div>' +
    '<p class="lc-rate-age">' + esc(t('rateAge')) + '</p>' + steps +
    callBtns + '<a class="lc-btn lc-btn-wa lc-btn-wide" href="' + waHref('waRate', { age: S.age_exact ? String(S.age_exact) : (AGE_LABEL[S.age_range] || ''), amt: money(S.recommended), low: low, high: high }) + '" target="_blank" rel="noopener" data-wa="rate">' + waIcon() + esc(t('waCta')) + '</a></div>' +
    '</div>';
}
function waIcon() { return '<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="M12.04 2C6.5 2 2 6.48 2 12c0 1.77.46 3.45 1.28 4.9L2 22l5.25-1.38A9.96 9.96 0 0 0 12.04 22C17.56 22 22 17.52 22 12S17.56 2 12.04 2zm5.8 14.13c-.24.68-1.43 1.32-1.97 1.37-.5.05-.98.24-3.3-.69-2.8-1.1-4.56-3.96-4.7-4.15-.14-.18-1.12-1.49-1.12-2.84 0-1.35.71-2.02.96-2.29.25-.27.55-.34.73-.34l.53.01c.17 0 .4-.06.62.48.24.56.8 1.93.87 2.07.07.14.12.3.02.48-.09.18-.14.3-.27.45-.14.16-.29.36-.41.48-.14.13-.28.28-.12.55.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.12.59-.07.16-.18.68-.79.86-1.07.18-.27.36-.23.61-.14.25.09 1.59.75 1.86.89.27.14.45.2.52.32.07.11.07.66-.17 1.34z"/></svg>'; }

var renderSeq = 0;
function reducedMotion() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
function focusScreen(card, id) {
  if (id === 'gate') setTimeout(function () { var f = document.getElementById('lc-fname'); if (f && !f.value && window.innerWidth > 760) f.focus({ preventScroll: true }); }, 30);
  else { var q = card.querySelector('.lc-q'); if (q) q.focus({ preventScroll: true }); else { var h = card.querySelector('.lc-screen'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } } }
}
function paintScreen(card, id) {
  var prog = document.querySelector('.lc-progress');
  var scr = card.querySelector('.lc-screen');
  if (id === 'rate') { if (prog) prog.parentNode.removeChild(prog); }
  else {
    var tmp = document.createElement('div'); tmp.innerHTML = progressHtml();
    var np = tmp.firstChild;
    if (prog) {
      // keep the existing fill so its width transitions smoothly
      var fill = prog.querySelector('.lc-progress-fill'), nf = np.querySelector('.lc-progress-fill');
      var top = prog.querySelector('.lc-progress-top'), nt = np.querySelector('.lc-progress-top');
      if (top && nt) top.innerHTML = nt.innerHTML;
      ['aria-valuenow'].forEach(function (a) { prog.setAttribute(a, np.getAttribute(a)); });
      if (fill && nf) fill.style.width = nf.style.width;
    } else { var hdr = document.querySelector('header.shared-header'); if (hdr) hdr.parentNode.insertBefore(np, hdr.nextSibling); else card.insertBefore(np, scr || null); }
  }
  var ns = document.createElement('div'); ns.innerHTML = '<div class="lc-screen" data-id="' + id + '">' + screenHtml(id) + '</div>';
  ns = ns.firstChild;
  if (scr) card.replaceChild(ns, scr); else card.appendChild(ns);
  return ns;
}
/* dir: 1 = forward, -1 = back, 0/undefined = no animation (re-render of the same step) */
function render(dir) {
  var card = document.getElementById('lc-card');
  var id = S.screen || 'age';
  ROOT.classList.toggle('is-started', id !== 'age' || S.history.length > 0);
  ROOT.setAttribute('data-screen', id);
  var seq = ++renderSeq;
  var scr = card.querySelector('.lc-screen');
  var sameStep = scr && scr.getAttribute('data-id') === id;
  if (!dir || !scr || sameStep || reducedMotion()) {
    card.style.height = ''; card.style.transition = ''; card.classList.remove('lc-anim');
    paintScreen(card, id);
    if (dir) focusScreen(card, id);
    else if (id === 'gate') setTimeout(function () { var f = document.getElementById('lc-fname'); if (f && !f.value && window.innerWidth > 760) f.focus({ preventScroll: true }); }, 30);
    else { var q = card.querySelector('.lc-q'); if (q && S.history.length) q.focus({ preventScroll: true }); }
    return;
  }
  var h0 = card.getBoundingClientRect().height;
  card.style.transition = 'none'; card.style.height = h0 + 'px'; card.classList.add('lc-anim');
  scr.classList.remove('lc-in-fwd', 'lc-in-back', 'lc-in-on');
  scr.classList.add(dir > 0 ? 'lc-out-fwd' : 'lc-out-back');
  setTimeout(function () {
    if (seq !== renderSeq) return;
    var ns = paintScreen(card, id);
    ns.classList.add(dir > 0 ? 'lc-in-fwd' : 'lc-in-back');
    // measure new natural height, then animate card height from old to new (no flash)
    card.style.transition = 'none'; card.style.height = 'auto';
    var h1 = card.getBoundingClientRect().height;
    card.style.height = h0 + 'px';
    void card.offsetHeight;
    card.style.transition = 'height .22s ease-out';
    card.style.height = h1 + 'px';
    void ns.offsetWidth;
    ns.classList.add('lc-in-on');
    focusScreen(card, id);
    setTimeout(function () {
      if (seq !== renderSeq) return;
      card.style.height = ''; card.style.transition = ''; card.classList.remove('lc-anim');
      ns.classList.remove('lc-in-fwd', 'lc-in-back', 'lc-in-on');
    }, 260);
  }, 150);
}

/* ---------- answers ---------- */
function choose(q, v) {
  switch (q) {
    case 'age': break; // replaced by the DOB fields
    case 'age_unused': break;
    case 'who': toggleWho(v); break;
    case 'income': S.income = 0; S.income_custom = true; S.income_set = true; S.income_none = true; break; // None / $0
    case 'debt': S.mortgage_balance = 0; S.other_debt = 0; S.debt_custom = true; S.debt_set = true; S.debt_none = true; break; // None / $0
    case 'cov':
      S.existing_choice = v;
      if (v === 'unknown') { S.existing_coverage = 0; S.existing_unknown = true; }
      else if (v === '-1') { S.existing_coverage = S.income; S.existing_unknown = false; }
      else if (v === '-2') { S.existing_coverage = S.income * 2; S.existing_unknown = false; }
      else { S.existing_coverage = Number(v); S.existing_unknown = false; }
      break;
    case 'sex': S.sex = v; break;
    case 'tob': S.tobacco = v === 'yes'; S.tobacco_type = v === 'yes' ? 'yes' : 'none'; break;
    case 'health': S.conditions = [v]; break;
  }
  if (!S.started) { S.started = true; track('calc_start', {}); }
  save();
  var single = !!SINGLE_AUTO[q];
  if (single) {
    autoPending = q;
    render();
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = setTimeout(function () {
      autoTimer = null;
      if (S.screen === q) { next(); autoUnlockLater(); } else autoPending = null;
    }, AUTO_DELAY);
  } else render();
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
    last_name: S.lname, lastName: S.lname,
    phone: S.phone,
    email: S.email || '',
    postal_code: S.zip,
    date_of_birth: S.dob, dateOfBirth: S.dob,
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
      life_calc_youngest_age: '', life_calc_years_support: S.years_to_replace,
      life_calc_debt_total: S.mortgage_balance,
      life_calc_existing_coverage: S.existing_coverage,
      life_calc_existing_unknown: S.existing_unknown,
      life_calc_recommended: S.recommended,
      life_calc_gross_need: S.gross_need,
      life_calc_dob: S.dob,
      life_calc_age: S.age_exact && REP_AGE[S.age_range] ? REP_AGE[S.age_range] : S.age, // representative age of the derived range, as before DOB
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
  var l = document.getElementById('lc-lname').value.trim();
  var p = document.getElementById('lc-phone').value.trim();
  var z = document.getElementById('lc-zip').value.replace(/\D/g, '').slice(0, 5);
  var e = document.getElementById('lc-email').value.trim();
  var c = document.getElementById('lc-consent').checked;
  S.fname = f; S.lname = l; S.phone = p; S.zip = z; S.email = e; S.consent = c; save();
  var msg = !f ? t('errName') : !l ? t('errLast') : !validPhone(p) ? t('errPhone') : !/^\d{5}$/.test(z) ? t('errZip') : !S.sex ? t('errSex') : (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) ? t('errEmail') : !c ? t('errConsent') : '';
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
  S.screen = 'intro'; render(); save();
}

/* ---------- events ---------- */
ROOT.addEventListener('click', function (e) {
  var sx = e.target.closest('[data-sex]');
  if (sx && ROOT.contains(sx)) { S.sex = sx.getAttribute('data-sex'); save(); ROOT.querySelectorAll('[data-sex]').forEach(function (b) { var on = b === sx; b.classList.toggle('is-sel', on); b.setAttribute('aria-pressed', String(on)); }); return; }
  var opt = e.target.closest('.lc-opt');
  if (opt && ROOT.contains(opt)) { if (autoPending) return; choose(opt.getAttribute('data-q'), opt.getAttribute('data-v')); return; }
  var a = e.target.closest('[data-act]');
  if (a && ROOT.contains(a)) {
    var act = a.getAttribute('data-act');
    if (act === 'next') { e.preventDefault(); if (autoPending) return; next(); }
    else if (act === 'back') { e.preventDefault(); back(); }
    else if (act === 'restart') restart();
    else if (act === 'type-income' || act === 'type-debt') {
      var tn = act === 'type-income' ? 'income' : 'debt';
      var box = ROOT.querySelector('#lc-type-' + tn); if (box) { box.hidden = false; var inp2 = box.querySelector('input'); inp2.focus(); try { inp2.select(); } catch (x) {} }
    }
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
  if (id === 'lc-zip') { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 5); S.zip = e.target.value; return; }
  else if (id === 'lc-slider-income' || id === 'lc-slider-debt') {
    var sname = id === 'lc-slider-income' ? 'income' : 'debt';
    var sv = parseInt(e.target.value, 10) || 0;
    if (sname === 'income') { S.income = sv; S.income_custom = true; S.income_set = true; S.income_none = sv === 0; }
    else { S.mortgage_balance = sv; S.other_debt = 0; S.debt_custom = true; S.debt_set = true; S.debt_none = sv === 0; }
    setMoneyUI(sname, sv, true);
    var ti = ROOT.querySelector('#lc-custom-' + sname); if (ti) ti.value = fmtMoneyInput(sv);
      var me0 = ROOT.querySelector('#lc-money-err'); if (me0) me0.hidden = true;
    save(); syncNextState(); return;
  }
  else if (id === 'lc-custom-income' || id === 'lc-custom-debt') {
    var raw = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 9);
    var num = raw === '' ? 0 : parseInt(raw, 10);
    e.target.value = raw === '' ? '' : fmtMoneyInput(num);
    if (id === 'lc-custom-income') { S.income = num; S.income_custom = true; S.income_set = raw !== ''; S.income_none = false; }
    else { S.mortgage_balance = num; S.other_debt = 0; S.debt_custom = true; S.debt_set = raw !== ''; S.debt_none = false; }
    var me = ROOT.querySelector('#lc-money-err'); if (me) me.hidden = true;
    setMoneyUI(id === 'lc-custom-income' ? 'income' : 'debt', num, raw !== '');
    save(); syncNextState(); return;
  }
  else if (id === 'lc-dob-d' || id === 'lc-dob-y') {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, id === 'lc-dob-d' ? 2 : 4);
    S[id === 'lc-dob-d' ? 'dob_d' : 'dob_y'] = e.target.value;
    applyDob(); showDobErr(null); save(); syncNextState(); return;
  }
  else return;
  save(); syncNextState();
});
ROOT.addEventListener('change', function (e) {
  if (e.target.id === 'lc-dob-m') { S.dob_m = e.target.value; applyDob(); showDobErr(null); save(); syncNextState(); }
});
ROOT.addEventListener('keydown', function (e) { if (e.key === 'Enter' && /^lc-dob-/.test(e.target.id)) { e.preventDefault(); next(); } });
ROOT.addEventListener('keydown', function (e) { if (e.key === 'Enter' && /^lc-custom-/.test(e.target.id)) { e.preventDefault(); next(); } });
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
if (!SHOW_HEALTH_BREAK && S.screen === 'brk') S.screen = 'tob'; if (path().indexOf(S.screen) < 0) S.screen = 'intro';
if (S.screen === 'rate' && !alreadySent()) S.screen = 'gate';
if (S.screen === 'result' || S.screen === 'rate') computeCoverage();
render();
scheduleThink(S.screen);
/* keep the sticky progress bar directly under the sticky site header */
(function () {
  var hdr = document.querySelector('header.shared-header'); if (!hdr) return;
  var set = function () { document.body.style.setProperty('--lc-hdrH', Math.round(hdr.getBoundingClientRect().height) + 'px'); };
  set(); window.addEventListener('resize', set); window.addEventListener('load', set);
  if (window.ResizeObserver) { try { new ResizeObserver(set).observe(hdr); } catch (e) {} }
})();
window.LifeCalc = { state: S, path: path, money: money, computeCoverage: computeCoverage };
})();
