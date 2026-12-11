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
    add(el('history'),'button',(i+1)+' · '+new URL(url).hostname).onclick = () => load(url);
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
  el('summary').textContent = 'Параметров: '+report.rows.length+'   ·   Ошибок: '+report.errors.length+'   ·   Предупреждений: '+report.warnings.length;
  for (const id of ['stay','issues','params']) el(id).replaceChildren();
  for (const message of report.errors) add(el('issues'),'p','Ошибка · '+message,'error');
  for (const message of report.warnings) add(el('issues'),'p','Проверить · '+message,'warning');
  if (!el('issues').childElementCount)
    add(el('issues'),'p',report.rows.length ? 'В проверенных полях ошибок формата не найдено.' : 'В адресе нет параметров запроса.', 'ok');
  function row(parent,label,value) {
    const group = add(el(parent),'div','');
    add(group,'dt',label);
    add(group,'dd',value.replace(/^ +/,s=>'␣'.repeat(s.length)) || 'Пусто');
    return group;
  }
  for (const {key,label,value,unknown} of report.rows) {
    const hidden = masked && key === 'promo-code-plain';
    const display = hidden ? '••••••' : value;
    if (!unknown && !key.startsWith('utm_')) row('stay',label,display);
    const group = row('params',label,display);
    add(group.firstChild,'code',key || '(без имени)',unknown ? 'unknown' : '');
    if (!hidden) add(group,'button','Копировать').onclick = async () => {
      try { await navigator.clipboard.writeText(value); el('notice').textContent = 'Значение скопировано'; }
      catch { el('notice').textContent = 'Выделите значение и скопируйте вручную.'; }
    };
  }
  if (report.departure) row('stay','Выезд по расчёту',report.departure);
  if (!el('stay').childElementCount) add(el('stay'),'p','Условия проживания в запросе не распознаны.');
  if (save && el('remember').checked) {
    recent = [original, ...recent.filter(item=>item!==original)].slice(0,10);
    persist();
  }
}
function render(save=false) {
  el('notice').textContent = '';
  el('report').hidden = true;
  el('mask').hidden = true;
  if (!original) return;
  try {
    const result = readLink(original);
    el('mask').hidden = !result.rows.some(r=>r.key==='promo-code-plain');
    show(result,save);
  } catch (error) { el('notice').textContent = error.message; }
}
function load(url) {
  masked = false;
  el('mask').textContent = 'Скрыть промокод';
  input.readOnly = false;
  input.value = url;
  original = url.trim();
  render();
}
el('mask').onclick = () => {
  masked = !masked;
  input.readOnly = masked;
  input.value = masked ? 'Адрес скрыт для показа отчёта' : original;
  el('mask').textContent = masked ? 'Показать промокод' : 'Скрыть промокод';
  render();
};
input.oninput = () => { original = input.value.trim(); render(); };
document.querySelector('form').onsubmit = event => {event.preventDefault();render(true);};
el('paste').onclick = async () => {
  try { load(await navigator.clipboard.readText()); }
  catch { input.focus(); el('notice').textContent = 'Буфер недоступен. Вставьте адрес вручную.'; }
};
el('theme').onclick = () => {
  const dark = document.documentElement.classList.toggle('dark');
  el('theme').textContent = dark ? 'Светлая тема' : 'Тёмная тема';
};
for (const example of examples) add(el('samples'),'button',example.label).onclick = () => load(example.url);
load(examples[0].url);
