const el = id => document.getElementById(id);
const input = el('url');
let masked = false;
let original = '';
let recent = [];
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
      .map(r => r.label + ' ' + r.value).join(' · ');
    add(el('history'),'button',[i+1, new URL(url).hostname, details].filter(Boolean).join(' · ')).onclick = () => load(url);
  });
}
function persist() {
  try {
    localStorage.setItem('reader-history', JSON.stringify(el('remember').checked ? recent : null));
  } catch { el('notice').textContent = 'Браузер запретил запись истории.'; }
  historyList();
}
try {
  const saved = JSON.parse(localStorage.getItem('reader-history'));
  if (Array.isArray(saved)) {
    recent = saved.filter(url => {try {readLink(url);return true;} catch {return false;}}).slice(0,10);
    el('remember').checked = true;
    historyList();
  }
} catch {}
el('remember').onchange = () => { if (!el('remember').checked) recent = []; persist(); };
el('clear').onclick = () => { recent = []; persist(); };
function show(report, save) {
  el('report').hidden = false;
  el('address').textContent = report.address;
  const summary = el('summary');
  summary.replaceChildren();
  add(summary,'span','Параметров: '+report.rows.length);
  if (report.errors.length) add(summary,'span','Ошибок: '+report.errors.length,'error');
  if (report.warnings.length) add(summary,'span','Предупреждений: '+report.warnings.length,'warning');
  for (const id of ['stay','issues','params']) el(id).replaceChildren();
  const level = report.errors.length ? 'error' : !report.hasBooking ? 'info' :
    report.warnings.length || report.unknown ? 'warning' : 'ok';
  add(el('issues'),'p',report.verdict,level+' verdict');
  for (const message of report.errors) add(el('issues'),'p','Ошибка · '+message,'error');
  for (const message of report.warnings) add(el('issues'),'p','Проверить · '+message,'warning');
  if (report.unknown) add(el('issues'),'p','Неизвестных параметров: '+report.unknown+'. Их значения показаны ниже без проверки.','info');
  if (!report.rows.length) add(el('issues'),'p','В адресе нет параметров запроса.','info');
  add(el('issues'),'p',report.hint,'hint');
  const brief = el('brief');
  brief.value = report.brief;
  brief.hidden = true;
  el('share').onclick = async () => {
    try {
      await navigator.clipboard.writeText(report.brief);
      brief.hidden = true;
      el('notice').textContent = 'Сводка скопирована без адреса и значений.';
    } catch {
      brief.hidden = false;
      brief.focus();
      brief.select();
      el('notice').textContent = 'Скопируйте выделенную сводку вручную.';
    }
  };
  function row(parent,label,value,severity) {
    const group = add(el(parent),'div','');
    const term = add(group,'dt',label);
    if (severity) add(term,'span',severity === 'error' ? 'Ошибка' : 'Проверить',severity+' badge');
    add(group,'dd',value.replace(/^ +/,s=>'␣'.repeat(s.length)) || 'Пусто');
    return group;
  }
  for (const {key,label,value,unknown,severity} of report.rows) {
    const hidden = masked && isPromo(key);
    const display = hidden ? '••••••' : value;
    if (!unknown && !key.startsWith('utm_')) {
      row('stay',label,display,severity);
      if (key === 'date' && report.departure && !el('departure')) row('stay','Расчётный выезд',report.departure).id = 'departure';
    }
    const group = row('params',label,display,severity);
    add(group.firstChild,'code',key || '(без имени)',unknown ? 'unknown' : '');
    if (hidden) continue;
    const copy = add(add(group,'dd','','action'),'button','Копировать');
    copy.setAttribute('aria-label','Копировать значение '+key);
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(value); el('notice').textContent = 'Значение скопировано'; }
      catch { el('notice').textContent = 'Выделите значение и скопируйте вручную.'; }
    };
  }
  if (!el('stay').childElementCount) row('stay','Условия проживания','Нет данных');
  if (save && el('remember').checked) {
    recent = [original, ...recent.filter(item=>item!==original)].slice(0,10);
    persist();
  }
}
function render(save=false) {
  el('notice').textContent = '';
  el('report').hidden = true;
  el('mask').hidden = true;
  for (const button of el('samples').querySelectorAll('button'))
    button.setAttribute('aria-pressed',String(button.dataset.url === original));
  if (!original) return;
  try {
    const result = readLink(original);
    el('mask').hidden = !result.rows.some(r=>isPromo(r.key));
    show(result,save);
  } catch (error) { el('notice').textContent = error.message; }
}
function load(url) {
  original = url.trim();
  try { masked = masked && [...new URL(original).searchParams.keys()].some(isPromo); }
  catch { masked = false; }
  updateMask();
}
function updateMask() {
  input.readOnly = masked;
  input.value = masked ? 'Адрес скрыт для показа отчёта' : original;
  el('mask').textContent = masked ? 'Показать промокод' : 'Скрыть промокод';
  render();
}
el('mask').onclick = () => {
  masked = !masked;
  updateMask();
};
el('reset').onclick = () => { load(''); input.focus(); };
input.oninput = () => { original = input.value.trim(); render(); };
document.querySelector('form').onsubmit = event => {
  event.preventDefault();
  render(true);
  if (!original) el('notice').textContent = 'Вставьте ссылку или выберите пример.';
  if (el('report').hidden) input.focus();
  else { el('report').focus(); el('report').scrollIntoView({block:'start'}); }
};
el('paste').onclick = async () => {
  try { load(await navigator.clipboard.readText()); }
  catch { input.focus(); el('notice').textContent = 'Буфер недоступен. Вставьте адрес вручную.'; }
};
function setTheme(dark) {
  document.documentElement.classList.toggle('dark',dark);
  el('theme').textContent = dark ? 'Светлая тема' : 'Тёмная тема';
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
  button.onclick = () => load(example.url);
}
load(examples[0].url);
