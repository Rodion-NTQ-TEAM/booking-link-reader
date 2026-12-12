const sources = [el('before'),el('after')];
const comparison = el('comparison');
const pairNotice = el('pairNotice');
const base = 'https://hotel.example/booking/?adults=2&nights=3';

function mode(pair) {
  el('single').hidden = pair;
  el('pair').hidden = !pair;
  el('singleMode').setAttribute('aria-pressed',String(!pair));
  el('compareMode').setAttribute('aria-pressed',String(pair));
}
el('singleMode').onclick = () => mode(false);
el('compareMode').onclick = () => {
  if (!el('pair').hidden) return;
  mode(true);
  if (masked && sources.some(field=>field.value)) hideSources(true);
  if (sources.every(field=>!field.value) && original && !masked) {
    if (examples.some(sample=>sample.url===original)) el('lost').click();
    else {
      sources[0].value = original;
      renderPair();
    }
  }
};

function hideSources(hidden) {
  el('sources').hidden = hidden;
  el('hideSources').setAttribute('aria-expanded',String(!hidden));
  el('hideSources').textContent = hidden ? 'Показать ввод' : 'Скрыть ввод';
}
el('hideSources').onclick = () => hideSources(!el('sources').hidden);

function setPair(left,right) {
  hideSources(false);
  sources[0].value = left;
  sources[1].value = right;
  renderPair();
}
el('lost').onclick = () => setPair(base+'&promo-code-plain=WEEKEND&utm_source=email',
  base.replace('nights=3','nights=2')+'&utm_source=newsletter');
el('tracking').onclick = () => setPair(base+'&utm_source=email',base+'&utm_source=social');
el('pairReset').onclick = () => { setPair('',''); sources[0].focus(); };
el('swap').onclick = () => {
  [sources[0].value,sources[1].value] = [sources[1].value,sources[0].value];
  renderPair();
};

function drawChange(parent, change) {
  const row = add(parent,'div','','change');
  const name = add(row,'div',change.label);
  if (change.group !== 'Адрес') add(name,'code',change.key || '(без имени)');
  const tone = {'Удалено':'error','Добавлено':'info','Изменено':'warning'};
  add(name,'span',change.status,'badge '+tone[change.status]);
  for (const [i,values] of [change.left,change.right].entries()) {
    const cell = add(row,'div','');
    add(cell,'small',i ? 'Стало' : 'Было');
    if (!values.length) add(cell,'em','Нет поля');
    for (const value of values) {
      if (!value) add(cell,'em','Пустое значение');
      else add(cell,'strong',isPromo(change.key) ? '••••••' : value.replace(/^ +/,s=>'␣'.repeat(s.length)));
    }
  }
}

function renderPair(submit=false) {
  pairNotice.textContent = '';
  comparison.hidden = true;
  el('pairBrief').hidden = true;
  const reports = [];
  for (const [i,field] of sources.entries()) {
    const title = i ? 'Новая ссылка' : 'Исходная ссылка';
    try {
      if (!field.value.trim()) throw Error('Вставьте адрес для сравнения.');
      reports.push(readLink(field.value));
    } catch (error) {
      if (submit || field.value.trim()) pairNotice.textContent = title+' — '+error.message;
      if (submit) { hideSources(false); field.focus(); }
      return;
    }
  }
  const {changes,title,brief} = compareLinks(...reports);
  el('outcome').textContent = title;
  el('counts').textContent = 'Различий — '+changes.length;
  const differences = el('differences');
  differences.replaceChildren();
  for (const group of ['Адрес','Бронирование','Метки кампании','Другие параметры']) {
    const rows = changes.filter(c=>c.group===group);
    if (!rows.length) continue;
    add(differences,'h3',group);
    for (const change of rows) drawChange(differences,change);
  }
  const checks = el('checks');
  checks.replaceChildren();
  for (const [i,report] of reports.entries()) {
    const box = add(checks,'div','');
    add(box,'strong',i ? 'Новая ссылка' : 'Исходная ссылка');
    add(box,'p',report.verdict);
    for (const note of report.notes) add(box,'p',note,'hint');
  }
  el('pairBrief').value = brief;
  comparison.hidden = false;
  if (submit) { comparison.focus(); comparison.scrollIntoView({block:'start'}); }
}
for (const field of sources) field.oninput = () => renderPair();
el('pairForm').onsubmit = event => { event.preventDefault(); renderPair(true); };
el('copyPair').onclick = async () => {
  const brief = el('pairBrief');
  try {
    await navigator.clipboard.writeText(brief.value);
    brief.hidden = true;
    pairNotice.textContent = 'Сводка скопирована без адресов и значений.';
  } catch {
    brief.hidden = false;
    brief.focus();
    brief.select();
    pairNotice.textContent = 'Скопируйте выделенную сводку вручную.';
  }
};
if (location.hash === '#compare') el('compareMode').click();
