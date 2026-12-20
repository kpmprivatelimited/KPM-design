(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const form = byId('billing-profile');
  const studio = byId('invoice');
  if (!form && !studio) return;

  const fields = ['seller','selleraddr','email','phone','gstin','pan','hsn','tax','payment','terms'];
  const control = key => form ? form.elements.namedItem(key) : byId('invoice-' + key) || byId(key);
  const message = byId('billing-status');
  const reload = byId('billing-reload');
  const block = byId('billing-fields');
  const current = () => window.KPMAuth?.getUser();
  const kpm = () => !!form || byId('kind').value === 'kpm';
  let version = null, sequence = 0, dirty = false, pending = false;
  const changed = new Set();

  function render(record, preserveEdits) {
    for (const key of fields) {
      if (preserveEdits && changed.has(key)) continue;
      control(key).value = record.fields[key] ?? (key === 'seller' && kpm() ? 'KPM Private Limited' : '');
    }
    version = record.version;
    if (!preserveEdits) changed.clear();
    dirty = changed.size > 0;
    if (studio) byId('refresh').click();
  }

  async function sync(save = false) {
    const account = current();
    if (!account || account.role !== 'admin' || !kpm() || pending) return;
    const seq = ++sequence;
    const local = save ? Object.fromEntries(fields.map(key => [key,control(key).value.trim()])) : null;
    pending = true;
    if (block) block.disabled = true;
    reload.disabled = true;
    message.textContent = save ? 'Saving invoice settings…' : 'Loading KPM invoice details…';
    try {
      const response = await KPMAuth.request('/api/commerce/portal/invoice-profile', {
        cache: 'no-store',signal: AbortSignal.timeout(12000),
        ...(save ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version,fields:local})} : {})
      });
      const {data} = await response.json();
      if (seq !== sequence || account !== current() || !kpm()) return;
      if (response.status === 409) {
        message.textContent = 'Another administrator saved newer details. Copy any edits you need, then reload settings.';
        return;
      }
      if (response.status === 400) {
        message.textContent = 'Check the business name, email, tax details and phone number.';
        return;
      }
      if (!response.ok || !data?.fields || !Number.isInteger(data.version)) throw Error();
      render(data, !!studio);
      message.textContent = save ? 'Saved. New KPM invoices will use these details.'
        : dirty ? 'Loaded saved details and kept your edits.'
        : !version ? 'No saved details yet. Enter them in Admin settings.'
        : studio ? 'KPM details loaded. Review the tax rate for this item.' : 'Shared settings loaded.';
    } catch {
      if (seq === sequence) message.textContent = save ? 'Save could not be confirmed. Reload to check.' : 'Could not load invoice details. Retry with Reload.';
    } finally {
      if (seq === sequence) {
        pending = false;
        reload.disabled = false;
        if (block) block.disabled = version === null;
      }
    }
  }
  function reset() {
    ++sequence;
    pending = false;
    reload.disabled = false;
    message.textContent = '';
    if (block) block.disabled = true;
    render({fields:{},version:null},false);
  }
  function activate() {
    if (form && !byId('tab-settings').classList.contains('active')) return;
    if (!dirty) sync();
  }
  for (const key of fields) {
    control(key).addEventListener('input', () => {
      dirty = true;
      changed.add(key);
      message.textContent = form ? 'Unsaved changes.' : 'Changes here apply only to this invoice.';
    });
  }
  reload.addEventListener('click', () => {
    if (dirty && !confirm('Replace your edits with the saved KPM invoice details?')) return;
    changed.clear();
    dirty = false;
    sync();
  });
  if (form) {
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (version !== null && form.reportValidity()) sync(true);
    });
    document.addEventListener('click', event => {
      if (event.target.closest('[data-tab="settings"],[data-go="settings"]')) activate();
    });
  } else {
    byId('kind').addEventListener('change', () => {
      reset();
      byId('invno').value = '';
      byId('billing-actions').hidden = !kpm();
      if (kpm()) sync();
      else message.textContent = 'Enter the partner’s own billing details.';
      byId('refresh').click();
    });
    document.querySelector('.panel').addEventListener('input', () => byId('refresh').click());
    window.addEventListener('pageshow', event => { if (event.persisted && !dirty) sync(); });
  }
  window.addEventListener('kpm-signed-in', activate);
  window.addEventListener('kpm-signed-out', () => {
    if (studio) {
      for (const input of document.querySelectorAll('.panel input,.panel textarea')) input.value = input.defaultValue;
      byId('kind').value = 'kpm';
      byId('billing-actions').hidden = false;
    }
    reset();
  });
  if (current()) activate();
})();
