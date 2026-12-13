const sources = [el('before'),el('after')];
const comparison = el('comparison');
const pairNotice = el('pairNotice');
const base = 'https://hotel.example/booking/?adults=2&nights=3';

function mode(pair,batch=false) {
  pasteVersion++;
  el('single').hidden = pair || batch;
  el('batch').hidden = !batch;
  el('pair').hidden = !pair;
  el('batchMode').setAttribute('aria-pressed',String(batch));
  el('singleMode').setAttribute('aria-pressed',String(!pair && !batch));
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

function hideRestoredAddress() {
  const text = el('restore').querySelector('textarea');
  if (!text) return;
  text.remove();
  el('restore').querySelector('.reveal').textContent = 'Показать адрес';
}
function hideSources(hidden) {
  if (hidden) hideRestoredAddress();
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
el('rename').onclick = () => setPair(base+'&be-offer=42&room-type=120',base+'&special-offer=42&room-type=120&room-type=120');
el('emptyRate').onclick = () => setPair(base+'&be-offer=42',base+'&be-offer=&utm_source=email');
el('family').onclick = () => setPair(base+'&children=2&children-age=4,9&be-offer=42',base+'&utm_source=email');
el('dates').onclick = () => {
  const stay = base+'&date='+(new Date().getFullYear()+1)+'-12-30&be-offer=42';
  setPair(stay,stay.replace('nights=3','nights=4').replace('&be-offer=42','')+'&utm_source=email');
};
el('pairReset').onclick = () => { setPair('',''); sources[0].focus(); };
el('swap').onclick = () => {
  [sources[0].value,sources[1].value] = [sources[1].value,sources[0].value];
  renderPair();
};

function drawChange(parent, change) {
  const row = add(parent,'div','','change');
  const name = add(row,'div',change.label);
  if (change.group !== 'Адрес' && !change.newKey) add(name,'code',change.key || '(без имени)');
  const tone = {'Удалено':'error','Добавлено':'info','Изменено':'warning'};
  const format = change.group==='Формат ссылки';
  const repeat = format && change.left.length && change.right.length && change.left.length!==change.right.length;
  const status = repeat ? (change.left.length<change.right.length ? 'Добавлен повтор' : 'Убран повтор') : change.status;
  add(name,'span',status,'badge '+(format ? 'info' : tone[change.status]));
  for (const [i,values] of [change.left,change.right].entries()) {
    const cell = add(row,'div','');
    add(cell,'small',i ? 'Стало' : 'Было');
    if (change.newKey) add(cell,'code',i ? change.newKey : change.key);
    if (!values.length) add(cell,'em','Нет поля');
    const identical = values.length > 1 && values.every(value=>value===values[0]);
    for (const value of identical ? values.slice(0,1) : values) {
      if (!value) add(cell,'em','Пустое значение');
      else add(cell,'strong',isPromo(change.key) ? '••••••' : value.replace(/^ +/,s=>'␣'.repeat(s.length)));
    }
    if (identical) add(cell,'small','Число записей — '+values.length);
  }
}

function drawDifferences(changes) {
  const filters = el('filters');
  const differences = el('differences');
  const groups = ['Адрес','Бронирование','Формат ссылки','Метки кампании','Другие параметры'];
  const sections = [];
  for (const group of groups) {
    const rows = changes.filter(c=>c.group===group);
    if (!rows.length) continue;
    const section = add(differences,'div','');
    add(section,'h3',group);
    if (group==='Формат ссылки') add(section,'p','Значения этих полей совпадают. Проверьте имена и повторы в модуле отеля.','hint');
    const limit = 20;
    for (const change of rows.slice(0,limit)) drawChange(section,change);
    if (rows.length > limit) {
      const expandable = add(section,'details','','moreChanges');
      add(expandable,'summary','Ещё '+(rows.length-limit)+' · '+group);
      expandable.ontoggle = () => {
        if (!expandable.open || expandable.childElementCount>1) return;
        for (const change of rows.slice(limit)) drawChange(expandable,change);
      };
    }
    sections.push({group,section,count:rows.length});
  }
  filters.hidden = sections.length < 2;
  if (filters.hidden) return;
  for (const choice of [{group:'Все',count:changes.length},...sections]) {
    const button = add(filters,'button',choice.group+' · '+choice.count);
    button.setAttribute('aria-pressed',String(!choice.section));
    button.onclick = () => {
      for (const item of sections) item.section.hidden = !!choice.section && choice !== item;
      for (const other of filters.children) other.setAttribute('aria-pressed',String(other===button));
    };
  }
}

function drawRestore(before,after,changes) {
  if (!changes.some(c=>c.group==='Бронирование' && c.left.some(v=>v.trim()) && !c.right.some(v=>v.trim()))) return;
  const available = recoverable(before,after);
  if (!available.length) {
    const reason = before.address !== after.address ? 'Для переноса должны совпадать сайт и путь.' :
      before.errors.length || after.errors.length ? 'Сначала исправьте ошибки в ссылках.' :
      'Можно вернуть только отсутствующие или пустые поля без повторов и конфликтов.';
    add(el('restore'),'p',reason,'hint');
    return;
  }
  const panel = add(el('restore'),'details','');
  add(panel,'summary','Вернуть потерянные поля · '+available.length);
  add(panel,'p','Выберите, что заполнить в копии новой ссылки. Оба исходных адреса останутся без изменений.');
  const list = add(panel,'div','','choices');
  for (const row of available) {
    const label = add(list,'label','');
    const check = add(label,'input','');
    check.type = 'checkbox';
    check.value = row.key;
    add(label,'span',row.label);
    add(label,'code',row.key);
    if (after.rows.some(other=>other.key===row.key)) add(label,'span','Заполнить пустое поле','badge info');
  }
  const preview = add(panel,'div','','preview');
  preview.setAttribute('role','status');
  const actions = add(panel,'div','','bar');
  panel.ontoggle = () => { if (!panel.open && panel.isConnected) hideRestoredAddress(); };
  const target = sources[1].value;
  list.onchange = () => {
    preview.replaceChildren();
    actions.replaceChildren();
    const selected = Array.from(list.querySelectorAll(':checked'),node=>node.value);
    if (!selected.length) return;
    let result;
    try { result = restoreLink(before,target,selected); }
    catch (error) { add(preview,'p',error.message,'warning'); return; }
    const {url,report,remaining} = result;
    add(preview,'strong','Выбрано полей — '+selected.length);
    const labels = [...new Set(remaining.map(c=>c.label))];
    add(preview,'p',labels.length ? 'Останутся различия — '+labels.join(', ')+'.' : 'После добавления параметры совпадут.');
    if (report.departure) add(preview,'p','Расчётный выезд — '+report.departure);
    for (const note of report.notes) add(preview,'p',note,'hint');
    const promo = report.rows.some(row=>isPromo(row.key));
    if (promo) add(preview,'p','Полная ссылка содержит промокод.','warning');
    const copy = add(actions,'button','Скопировать новую ссылку','primary');
    const reveal = add(actions,'button','Показать адрес','reveal');
    reveal.onclick = () => {
      const current = actions.querySelector('textarea');
      if (current) { hideRestoredAddress(); return; }
      const text = add(actions,'textarea','');
      text.readOnly = true;
      text.value = url;
      text.rows = 3;
      text.setAttribute('aria-label','Новая ссылка с выбранными полями');
      reveal.textContent = 'Скрыть адрес';
      text.focus();
      text.select();
    };
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        if (copy.isConnected) copy.textContent = 'Ссылка скопирована';
      } catch {
        if (copy.isConnected) copy.textContent = 'Буфер недоступен. Покажите адрес и скопируйте вручную.';
      }
    };
  };
}

function renderPair(submit=false) {
  pairNotice.textContent = '';
  el('copyStatus').textContent = '';
  comparison.hidden = true;
  for (const id of ['differences','filters','checks','priority','counts','outcome','restore']) el(id).replaceChildren();
  el('pairBrief').value = '';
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
  const {changes,title,brief,priority} = compareLinks(...reports);
  el('outcome').textContent = title;
  el('counts').textContent = 'Различий — '+changes.length;
  for (const message of priority) add(el('priority'),'p',message,'warning');
  drawRestore(...reports,changes);
  drawDifferences(changes);
  const checks = el('checks');
  for (const [i,report] of reports.entries()) {
    const box = add(checks,'div','');
    add(box,'strong',i ? 'Новая ссылка' : 'Исходная ссылка');
    if (reports.some(r=>r.departure)) add(box,'p','Расчётный выезд — '+(report.departure || 'нет расчёта'));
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
  const text = brief.value;
  try {
    await navigator.clipboard.writeText(text);
    if (comparison.hidden || brief.value !== text) return;
    brief.hidden = true;
    el('copyStatus').textContent = 'Сводка скопирована без адресов и значений.';
  } catch {
    if (comparison.hidden || brief.value !== text) return;
    brief.hidden = false;
    brief.focus();
    brief.select();
    el('copyStatus').textContent = 'Скопируйте выделенную сводку вручную.';
  }
};
if (location.hash === '#compare') el('compareMode').click();
