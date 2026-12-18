const el = id => document.getElementById(id);
const input = el('url');
function mode(active) {
  pasteVersion++;
  if (active!=='single' && !el('rowContext').hidden && !masked && !el('mask').hidden) {
    masked=true;
    render(false,true);
  }
  if (active!=='batch' && !el('batch').hidden) cancelExport();
  if (active!=='pair' && !el('pair').hidden) hideRestoredAddress();
  if (active!=='builder' && !el('builder').hidden) showDraftCode(false);
  if (active!=='registry' && !el('registry').hidden) leaveRegistry();
  for (const [id,button] of [['single','singleMode'],['pair','compareMode'],['batch','batchMode'],['registry','registryMode'],['builder','builderMode']]) {
    el(id).hidden=id!==active;
    el(button).setAttribute('aria-pressed',String(id===active));
  }
}
el('singleMode').onclick = () => mode('single');
let masked = false;
let original = '';
let recent = [];
let activeRules=null;
function reviewLink(url) { return readLink(url,undefined,activeRules); }
let pasteVersion = 0;
function add(parent, tag, text, cls = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  parent.append(node);
  return node;
}
function historyList() {
  el('history').replaceChildren();
  recent.forEach((url,i) => {
    const report = readLink(url);
    const details = report.rows.filter(r => ['date','nights','be-offer','special-offer'].includes(r.key))
      .slice(0,4).map(r => r.label + ' ' + r.value.slice(0,40)).join(' · ');
    add(el('history'),'button',[i+1, new URL(url).hostname, details].filter(Boolean).join(' · ')).onclick = () => {
      masked = report.rows.some(needsMask);
      load(url);
    };
  });
}
function persist() {
  try {
    if (el('remember').checked) localStorage.setItem('reader-history', JSON.stringify(recent));
    else localStorage.removeItem('reader-history');
    el('historyStatus').textContent = '';
  } catch { el('historyStatus').textContent = tr('Хранилище недоступно. Изменения истории не сохранены.'); }
  historyList();
}
function restoreHistory() {
  recent = [];
  el('remember').checked = false;
  try {
    const saved = JSON.parse(localStorage.getItem('reader-history'));
    if (Array.isArray(saved)) {
      let suspect=false;
      recent = saved.slice(0,10).filter(url => {
        try {
          if (!readLink(url).separatorIssue) return true;
          suspect=true;
        } catch {}
        return false;
      });
      el('remember').checked = true;
      if (suspect) localStorage.setItem('reader-history',JSON.stringify(recent));
    }
  } catch { el('historyStatus').textContent = tr('Не удалось прочитать историю.'); }
  historyList();
}
restoreHistory();
window.addEventListener('storage',event=>{
  if (event.key === 'reader-history' || event.key === null) restoreHistory();
});
el('remember').onchange = () => { if (!el('remember').checked) recent = []; persist(); };
el('clear').onclick = () => { recent = []; persist(); };
function show(report, save) {
  el('report').hidden = false;
  el('address').textContent = report.address;
  const summary = el('summary');
  add(summary,'span',tr('Параметров: ')+report.rows.length);
  if (report.errors.length) add(summary,'span',tr('Ошибок: ')+report.errors.length,'error');
  if (report.warnings.length) add(summary,'span',tr('Предупреждений: ')+report.warnings.length,'warning');
  const level = report.errors.length ? 'error' : !report.hasBooking ? 'info' :
    report.warnings.length || report.unknown ? 'warning' : 'ok';
  add(el('issues'),'p',report.verdict,level+' verdict');
  for (const [kind,title] of [['error',tr('Ошибка · ')],['warning',tr('Проверить · ')]]) {
    for (const {code,message} of report.details[kind]) {
      const notice=add(el('issues'),'p',title+message,kind);
      add(notice,'code',code,'issueCode');
    }
  }
  if (report.unknown) add(el('issues'),'p',tr('Неизвестных параметров: ')+report.unknown+tr('. Их значения показаны ниже без проверки.'),'info');
  if (!report.rows.length) add(el('issues'),'p',tr('В адресе нет параметров запроса.'),'info');
  add(el('issues'),'p',report.hint,'hint');
  const brief = el('brief');
  brief.value = report.brief;
  brief.hidden = true;
  el('share').onclick = async () => {
    const version=++pasteVersion;
    try {
      await navigator.clipboard.writeText(report.brief);
      if (version!==pasteVersion) return;
      brief.hidden = true;
      el('notice').textContent = tr('Сводка скопирована без адреса и значений.');
    } catch {
      if (version!==pasteVersion) return;
      brief.hidden = false;
      brief.focus();
      brief.select();
      el('notice').textContent = tr('Скопируйте выделенную сводку вручную.');
    }
  };
  function row(parent,label,value,severity) {
    const group = add(el(parent),'div','');
    const term = add(group,'dt',label);
    if (severity) add(term,'span',severity === 'error' ? tr('Ошибка') : tr('Проверить'),severity+' badge');
    add(group,'dd',value.replace(/^ +/,s=>'␣'.repeat(s.length)) || tr('Пусто'));
    return group;
  }
  for (const item of report.rows) {
    const {key,label,value,unknown,severity} = item;
    const hidden = item.suspect || (masked && needsMask(item));
    const display = hidden ? '••••••' : value;
    if (!unknown && !key.startsWith('utm_')) {
      row('stay',label,display,severity);
      if (key === 'date' && report.departure && !el('departure')) row('stay',tr('Расчётный выезд'),report.departure).id = 'departure';
    }
    const group = row('params',label,display,severity);
    add(group.firstChild,'code',key || tr('(без имени)'),unknown ? 'unknown' : '');
    if (hidden) continue;
    const copy = add(add(group,'dd','','action'),'button',tr('Копировать'));
    copy.setAttribute('aria-label',tr('Копировать значение ')+key);
    copy.onclick = async () => {
      const version=++pasteVersion;
      let message;
      try { await navigator.clipboard.writeText(value); message = tr('Значение скопировано'); }
      catch { message = tr('Выделите значение и скопируйте вручную.'); }
      if (version===pasteVersion) el('notice').textContent=message;
    };
  }
  if (!el('stay').childElementCount) row('stay',tr('Условия проживания'),tr('Нет данных'));
  if (save && el('remember').checked) {
    if (report.separatorIssue) {
      el('notice').textContent = tr('Ссылка с повреждёнными разделителями не добавлена в историю.');
      return;
    }
    if (report.rows.some(needsMask)) {
      el('notice').textContent = tr('Ссылки с промокодом не добавляются в историю.');
      return;
    }
    recent = [original, ...recent.filter(item=>item!==original)].slice(0,10);
    persist();
  }
}
function render(save=false,replaceInput=false) {
  pasteVersion++;
  el('notice').textContent = '';
  el('report').hidden = true;
  for (const id of ['address','summary','stay','issues','params']) el(id).replaceChildren();
  el('brief').value = '';
  el('share').onclick = null;
  el('mask').hidden = true;
  for (const button of el('samples').querySelectorAll('button'))
    button.setAttribute('aria-pressed',String(button.dataset.url === original));
  let result;
  if (original) {
    try { result = reviewLink(original); }
    catch (error) { el('notice').textContent = (error.code ? '['+error.code+'] ' : '')+error.message; }
  }
  // A failed analysis cannot establish that a protected input is safe to show.
  const sensitive=result?.rows.some(needsMask);
  if (!original || sensitive===false) masked=false;
  if (save && result?.separatorIssue) masked=true;
  if (replaceInput || masked) {
    input.readOnly = masked;
    input.value = masked ? tr('Адрес скрыт для показа отчёта') : original;
  }
  const toggle=el('mask');
  toggle.hidden = result ? !sensitive : !original;
  toggle.textContent = !result || result.separatorIssue ?
    (masked ? tr('Показать адрес') : tr('Скрыть адрес')) :
    (masked ? tr('Показать промокод') : tr('Скрыть промокод'));
  if (result) show(result,save);
}
function load(url,example=false) {
  el('rowContext').hidden=true;
  el('demoHint').hidden=!example;
  original = url.trim();
  render(false,true);
}
el('mask').onclick = () => {
  masked = !masked;
  render(false,true);
};
el('reset').onclick = () => { load(''); input.focus(); };
input.oninput = () => {
  el('demoHint').hidden=true;
  el('rowContext').hidden=true;
  original = input.value.length > MAX_LINK_LENGTH ? input.value : input.value.trim();
  render();
};
document.querySelector('#single form').onsubmit = event => {
  event.preventDefault();
  render(true);
  if (!original) el('notice').textContent = tr('Вставьте ссылку или выберите пример.');
  if (el('report').hidden) input.focus();
  else { el('report').focus(); el('report').scrollIntoView({block:'start'}); }
};
el('paste').onclick = async () => {
  const version = ++pasteVersion;
  try {
    const text = await navigator.clipboard.readText();
    if (version !== pasteVersion || el('single').hidden) return;
    if (text.length > MAX_LINK_LENGTH) {
      load('');
      el('notice').textContent = tr('Ссылка слишком длинная. Допустимо до 65 536 символов.');
      return;
    }
    load(text);
  } catch {
    if (version !== pasteVersion || el('single').hidden) return;
    input.focus();
    el('notice').textContent = tr('Буфер недоступен. Вставьте адрес вручную.');
  }
};
function setTheme(dark) {
  document.documentElement.classList.toggle('dark',dark);
  el('theme').textContent = dark ? tr('Светлая тема') : tr('Тёмная тема');
}
try { setTheme(localStorage.getItem('reader-theme') === 'dark'); } catch {}
el('theme').onclick = () => {
  const dark = !document.documentElement.classList.contains('dark');
  setTheme(dark);
  try { localStorage.setItem('reader-theme',dark ? 'dark' : 'light'); } catch {}
};
for (const example of examples) {
  const button = add(el('samples'),'button',example.label);
  button.dataset.url = example.url;
  button.onclick = () => load(example.url,true);
}
load(examples[0].url,true);
