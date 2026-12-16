(() => {
  const form = document.getElementById('aca-extension-form');
  if (!form) return;
  const spanish = document.documentElement.lang === 'es';
  const language = spanish ? 'spanish' : 'english';
  const button = form.querySelector('button[type=submit]');
  const error = document.getElementById('aca-extension-error');
  const success = document.getElementById('aca-extension-success');
  const label = button.textContent;
  const loaded = Date.now();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    error.hidden = true;
    button.disabled = true;
    button.textContent = spanish ? 'Enviando…' : 'Sending…';
    const fields = Object.fromEntries(new FormData(form));
    const params = new URLSearchParams(location.search);
    const payload = {
      ...fields, source_key: spanish ? 'es-aca' : 'en-aca',
      source: document.querySelector('meta[name="thei-blog-title"]').content,
      looking_for: fields.private_reason, coverage_type: 'ACA Marketplace',
      tags: 'aca,blog,organic,' + language, channel: 'organic', lang: language, language,
      utm_source: params.get('utm_source') || '', utm_medium: params.get('utm_medium') || '',
      utm_campaign: params.get('utm_campaign') || '', page: location.href, page_url: location.href,
      page_path: location.pathname, _form_loaded_at: loaded, submitted_at: new Date().toISOString()
    };
    try {
      const res = await fetch('/.netlify/functions/submit-lead', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Request rejected');
      const result = await res.json();
      if (!result.ok || result.filtered) throw new Error('Request not accepted');
      success.hidden = false;
      form.hidden = true;
      success.focus();
      if (typeof gtag === 'function') {
        gtag('event', 'generate_lead', {campaign: 'aca_extension_2027', language: spanish ? 'es' : 'en'});
      }
    } catch {
      button.disabled = false;
      button.textContent = label;
      error.hidden = false;
    }
  });
})();
