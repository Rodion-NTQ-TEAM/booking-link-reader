const fields = new Map([
  ['date','Дата заезда'], ['arrival-date-offset','Сдвиг заезда, дней'],
  ['arrival-day-of-week','День недели заезда'], ['nights','Ночей'],
  ['adults','Взрослых'], ['children','Детей'], ['children-age','Возраст детей'],
  ['be-offer','Тариф'], ['special-offer','Тариф'], ['be-room','Категория номера'],
  ['room-type','Категория номера'], ['promo-code-plain','Промокод']
]);

const examples = [
  ['Семейный заезд','date='+(new Date().getFullYear()+1)+'-02-13&nights=3&adults=2&children=2&children-age=4,9&room-type=120&special-offer=42'],
  ['Промоакция','be-offer=42&arrival-date-offset=%2B2&nights=3&promo-code-plain=WEEKEND&utm_source=email'],
  ['Потерянный плюс','be-offer=42&arrival-date-offset=+2'],
  ['Два тарифа','be-offer=42&special-offer=81']
].map(([label, query]) => ({label,url:'https://hotel.example/booking/?'+query}));

function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
}

function isPromo(key) {
  return key.trim().toLowerCase() === 'promo-code-plain';
}

const MAX_LINK_LENGTH = 65536;
function readLink(input, today = localDate()) {
  if (typeof input !== 'string') throw Error('Введите ссылку текстом.');
  if (input.length > MAX_LINK_LENGTH) throw Error('Ссылка слишком длинная. Допустимо до 65 536 символов.');
  let url;
  try { url = new URL(input.trim()); } catch { throw Error('Введите полный адрес, начиная с https:// или http://.'); }
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password)
    throw Error('Нужна HTTP(S)-ссылка без логина и пароля в адресе.');
  if (!/^https?:\/\/[^/\\]/i.test(input.trim()) || /[\r\n\t]/.test(input.trim()) || input.split(/[?#]/,1)[0].includes('\\'))
    throw Error('Введите одну ссылку с протоколом http:// или https://.');
  const rows = [], warnings = [], errors = [], values = new Map();
  const seen = new Map(), repeated = new Set();
  const diagnostics = new Set(), severity = new Map();
  function issue(list, keys, summary, message = summary) {
    list.push(message);
    diagnostics.add(summary);
    for (const key of keys)
      if (severity.get(key) !== 'error') severity.set(key, list === errors ? 'error' : 'warning');
  }
  let validDate = false;
  try { decodeURIComponent(url.search); }
  catch { issue(errors, [], 'Повреждённая кодировка. Скопируйте исходную ссылку заново, часть текста могла потеряться.'); }
  for (const [key,value] of url.searchParams) {
    if (rows.length >= 250) throw Error('Слишком много параметров. Допустимо до 250 полей.');
    if (seen.has(key) && !repeated.has(key)) {
      repeated.add(key);
      if (seen.get(key) === value || !fields.has(key))
        issue(warnings, [key], 'Удалите ненужные повторы параметров.', 'Параметр «'+key+'» повторяется. Проверьте, нужен ли повтор.');
    }
    seen.set(key,value);
    if (key.startsWith('utm_') && !value.trim())
      issue(warnings, [key], 'Заполните пустую метку кампании.', 'Заполните метку '+key+' или удалите её из ссылки.');
    const label = fields.get(key) ?? (key === 'tl-room' ? 'Категория номера' : null);
    const unknown = !label && !key.startsWith('utm_');
    const row = {key,value,label:label ?? (unknown ? 'Неизвестный параметр' : 'Метка кампании'),unknown};
    rows.push(row);
    if (!label) {
      if (unknown && key.length <= 24) {
        const suggestion = [...fields.keys()].find(name => oneEdit(key.toLowerCase(),name));
        if (suggestion) issue(warnings, [key], 'Проверьте написание имени параметра.', 'Возможно, опечатка в «'+key+'». Проверьте имя «'+suggestion+'» в исходной ссылке.');
      }
      continue;
    }
    if (key === 'tl-room') issue(warnings, [key], 'tl-room встречается у Ranovsky Park. Проверьте выбор категории в модуле отеля.');
    if (!values.has(label)) values.set(label,new Set());
    values.get(label).add(value);
    if (value.trim() === '') {
      issue(warnings, [key], 'Пустое значение: ' + key + '. Заполните поле или уберите параметр.');
      continue;
    }
    if (['nights','adults','children'].includes(key) && (!/^\d+$/.test(value) ||
        !Number.isSafeInteger(Number(value)) || (key !== 'children' && Number(value) === 0)))
      issue(errors, [key], key + ': укажите целое число от ' + (key === 'children' ? '0' : '1') + '. Сейчас количество нельзя использовать в расчёте.');
    if (key === 'children-age' && !/^\d+(,\d+)*$/.test(value))
      issue(errors, [key], 'Возраст детей укажите целыми числами через запятую, например 4,9.');
    if (key === 'arrival-day-of-week')
      issue(warnings, [key], 'Сверьте день недели заезда в модуле отеля. Формат arrival-day-of-week не проверен.');
    if (key === 'date') {
      const date = new Date(value+'T00:00:00Z');
      if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==value)
        issue(errors, [key], 'Дата заезда некорректна. Проверьте календарь и формат ГГГГ-ММ-ДД.');
      else {
        validDate = true;
        if (value < today) issue(warnings, [key], 'Дата заезда уже прошла по календарю устройства. Обновите дату перед отправкой.');
      }
    }
    if (key === 'arrival-date-offset' && !/^[+-]?\d+$/.test(value)) {
      if (/^ \d+$/.test(value)) issue(warnings, [key], 'Замените плюс перед смещением на %2B.', 'Перед числом получился пробел. Используйте arrival-date-offset=%2B'+value.trim()+'.');
      else issue(warnings, [key], 'Проверьте смещение заезда. Для заезда через два дня используйте arrival-date-offset=%2B2.');
    }
  }
  for (const [label,distinct] of values)
    if (distinct.size > 1) issue(warnings, rows.filter(r=>r.label===label).map(r=>r.key), 'Устраните противоречие в поле «'+label+'».', 'Разные значения для поля «' + label + '». Оставьте одно значение.' +
      (label === 'Промокод' ? '' : ' Получены ' + [...distinct].join(', ')));
  if (url.hash) issue(warnings, [], 'Часть адреса после # отделена от параметров запроса.');
  function single(key) {
    const group = values.get(fields.get(key));
    return group?.size === 1 ? [...group][0] : undefined;
  }
  if (/^\d+$/.test(single('children')) && /^\d+(,\d+)*$/.test(single('children-age')) && Number(single('children')) !== single('children-age').split(',').length)
    issue(warnings, ['children','children-age'], 'Количество детей и возрастов различается. Укажите по одному возрасту для каждого ребёнка.');
  if (/^\d+$/.test(single('children')) && Number(single('children')) > 0 && !seen.has('children-age'))
    issue(warnings, ['children'], 'Уточните возраст каждого ребёнка. Для двух детей пример записи — children-age=4,9.');
  if (single('children-age')?.trim() && !seen.has('children'))
    issue(warnings, ['children-age'], 'Укажите количество детей в children и сверьте его со списком возрастов.');
  const date = single('date'), nights = single('nights');
  const mixed = values.has('Дата заезда') && (values.has('Сдвиг заезда, дней') || values.has('День недели заезда'));
  if (mixed) issue(warnings, ['date','arrival-date-offset','arrival-day-of-week'], 'Вместе с датой указано смещение или день недели. Уточните дату заезда в модуле отеля.');
  let departure;
  if (date && validDate && /^\d+$/.test(nights) && Number.isSafeInteger(Number(nights)) && Number(nights)>0 && !mixed) {
    const end = new Date(Date.parse(date+'T00:00:00Z') + Number(nights)*86400000);
    if (Number.isFinite(end.getTime()) && end.getUTCFullYear() <= 9999) departure = end.toISOString().slice(0,10);
    else issue(errors, ['date','nights'], 'Проверьте длительность поездки. Дата выезда за пределами календаря.');
  }
  for (const row of rows) row.severity = severity.get(row.key);
  const hasBooking = rows.some(r=>!r.unknown && !r.key.startsWith('utm_'));
  const unknown = rows.filter(r=>r.unknown).length;
  const verdict = errors.length ? 'Исправьте ошибки перед отправкой' :
    !hasBooking ? 'Условия проживания не распознаны' :
    warnings.length || unknown ? 'Проверьте ссылку перед отправкой' : 'Ошибок формата не найдено';
  const hint = 'Проверьте цену, доступность и применение скидки в модуле отеля.';
  if (!hasBooking) diagnostics.add('Сверьте параметры проживания с исходным предложением.');
  if (unknown) diagnostics.add('Есть неизвестные параметры. Уточните их назначение.');
  const brief = ['Проверка ссылки бронирования', verdict, ...diagnostics, hint].join('\n');
  return {address:url.origin+url.pathname, fragment:url.hash, rows, warnings, errors, departure, verdict, hint, brief, hasBooking, unknown, notes:[...diagnostics]};
}

function oneEdit(a,b) {
  if (Math.abs(a.length-b.length)>1) return false;
  let i=0;
  while (i<a.length && a[i]===b[i]) i++;
  return a.slice(i+Number(a.length>=b.length)) === b.slice(i+Number(b.length>=a.length));
}
// Only documented keys participate. A repeated conflicting value stays a booking change.
function unchangedFields(before,after) {
  const collect = report => {
    const values = new Map();
    for (const {key,value} of report.rows) {
      if (!fields.has(key)) continue;
      const label = fields.get(key);
      if (!values.has(label)) values.set(label,new Set());
      values.get(label).add(value);
    }
    return values;
  };
  const unchanged = new Set();
  const next = collect(after);
  for (const [label,values] of collect(before)) {
    const [value] = values;
    if (values.size===1 && value.trim() && next.get(label)?.size===1 && next.get(label).has(value))
      unchanged.add(label);
  }
  return unchanged;
}

function compareLinks(before, after) {
  const changes = [];
  const unchanged = unchangedFields(before,after);
  function compare(group, label, left, right, key = '') {
    if (left.length === right.length && left.every((v,i)=>v === right[i])) return;
    const status = !right.length ? 'Удалено' : !left.length ? 'Добавлено' : 'Изменено';
    changes.push({group,label,key,status,left,right});
  }
  compare('Адрес','Сайт и путь',[before.address],[after.address]);
  if (before.fragment !== after.fragment) {
    const presence = report => report.fragment ? ['Содержимое скрыто'] : [];
    changes.push({group:'Адрес',label:'Фрагмент после #',key:'',
      left:presence(before),right:presence(after),
      status:!before.fragment ? 'Добавлено' : !after.fragment ? 'Удалено' : 'Изменено'});
  }
  // Keep the order of repeated values, ignoring the order of unrelated keys.
  const groups = new Map();
  for (const [side,report] of [before,after].entries()) {
    for (const row of report.rows) {
      if (!groups.has(row.key)) groups.set(row.key, {row, values:[[],[]]});
      groups.get(row.key).values[side].push(row.value);
    }
  }
  // Combine only a one-to-one rename. Keep ambiguous and repeated inputs visible.
  for (const [a,b] of [['be-offer','special-offer'],['be-room','room-type']]) {
    const first = groups.get(a), second = groups.get(b);
    if (!first || !second) continue;
    const [oldEntry,newEntry] = first.values[0].length ? [first,second] : [second,first];
    if (oldEntry.values[0].length !== 1 || newEntry.values[1].length !== 1 ||
        oldEntry.values[1].length || newEntry.values[0].length) continue;
    const label = oldEntry.row.label;
    const same = unchanged.has(label);
    changes.push({group:same ? 'Формат ссылки' : 'Бронирование',label,
      key:oldEntry.row.key,newKey:newEntry.row.key,left:oldEntry.values[0],right:newEntry.values[1],
      status:same ? 'Смена имени' : 'Изменено'});
    groups.delete(a);
    groups.delete(b);
  }
  for (const {row,values} of groups.values()) {
    const group = fields.has(row.key) && unchanged.has(row.label) ? 'Формат ссылки' :
      row.unknown ? 'Другие параметры' :
      row.key.startsWith('utm_') ? 'Метки кампании' : 'Бронирование';
    compare(group,row.label,values[0],values[1],row.key);
  }
  const priority = [];
  if (after.errors.length) priority.push('Исправьте ошибки в новой ссылке перед отправкой.');
  const present = report => new Set(report.rows.filter(r=>fields.has(r.key) && r.value.trim()).map(r=>r.label));
  const remaining = present(after);
  const lost = [...present(before)].filter(label=>!remaining.has(label));
  if (lost.length === 1) priority.push('В новой ссылке не заполнено поле «'+lost[0]+'».');
  if (lost.length > 1) priority.push('В новой ссылке нет значений для полей «'+lost.join('», «')+'».');
  const departureChanged = before.departure && after.departure && before.departure !== after.departure;
  if (departureChanged) priority.push('Изменилась расчётная дата выезда.');
  const title = !changes.length && (before.errors.length || after.errors.length) ? 'Различий не найдено, но есть ошибки' :
    !changes.length ? 'Адрес и параметры запроса совпадают' :
    changes.every(c=>c.group === 'Метки кампании') ? 'Отличаются только UTM-метки' :
    changes.every(c=>c.group === 'Формат ссылки') ? 'Значения совпадают, отличаются имена или повторы полей' :
    changes.every(c=>['Метки кампании','Формат ссылки'].includes(c.group)) ? 'Отличаются формат ссылки и UTM-метки' :
    before.address !== after.address ? 'Изменился сайт или путь' :
    changes.some(c=>c.group === 'Бронирование') ? 'Изменились параметры бронирования' :
    before.fragment !== after.fragment ? 'Изменился фрагмент после #' :
    'Есть различия в дополнительных параметрах';
  const lines = new Map();
  for (const change of changes) {
    const line = change.newKey ? change.status+' · '+change.label+' ('+change.key+' → '+change.newKey+')' :
      change.group === 'Формат ссылки' ? 'Изменена запись поля «'+change.label+'»' : change.status+' · '+change.label;
    if (change.group === 'Формат ссылки' && lines.has(line)) continue;
    lines.set(line,(lines.get(line) || 0)+1);
  }
  const brief = ['Сравнение ссылок', title, ...priority,
    ...Array.from(lines,([line,n])=>n===1 ? line : line+' × '+n),
    'Исходная — '+before.verdict, ...before.notes,
    'Новая — '+after.verdict, ...after.notes, before.hint].join('\n');
  return {changes,title,brief,priority};
}

function recoverable(before, after) {
  if (before.address !== after.address || before.errors.length || after.errors.length) return [];
  const counts = new Map();
  for (const row of before.rows) counts.set(row.label,(counts.get(row.label)||0)+1);
  return before.rows.filter(row=>{
    if (!fields.has(row.key) || row.severity || !row.value.trim() || counts.get(row.label)!==1) return false;
    const existing = after.rows.filter(other=>other.label===row.label ||
      fields.get(other.key.trim().toLowerCase())===row.label);
    return !existing.length || (existing.length===1 && existing[0].key===row.key && !existing[0].value.trim());
  });
}

function restoreLink(before, target, keys) {
  const address = target.trim();
  const after = readLink(address);
  const chosen = recoverable(before,after).filter(row=>keys.includes(row.key));
  if (!chosen.length || chosen.length !== keys.length)
    throw Error('Выберите только отсутствующие или пустые поля без ошибок и повторов.');
  const extra = new Map(chosen.map(row=>[row.key,row.value]));
  // Encode selected fields only. Preserve unrelated query entries and the fragment.
  const split = address.indexOf('#');
  let main = split < 0 ? address : address.slice(0,split);
  const hash = address.slice(main.length);
  const queryStart = main.indexOf('?');
  if (queryStart >= 0) {
    let index = 0;
    const parts = main.slice(queryStart+1).split('&').map(part=>{
      if (!part) return part;
      const {key} = after.rows[index++];
      if (!extra.has(key)) return part;
      const replacement = new URLSearchParams([[key,extra.get(key)]]).toString();
      extra.delete(key);
      return replacement;
    });
    main = main.slice(0,queryStart+1)+parts.join('&');
  }
  let separator = '&';
  if (queryStart < 0) separator = '?';
  else if (queryStart === main.length-1 || main.endsWith('&')) separator = '';
  const url = main+(extra.size ? separator+new URLSearchParams(extra).toString() : '')+hash;
  const report = readLink(url);
  const warnings = report.rows.filter(row=>keys.includes(row.key) && row.severity);
  if (report.errors.length || warnings.length)
    throw Error(report.notes.join(' ') || 'Проверьте совместимость выбранных полей.');
  return {url, report, remaining:compareLinks(before,report).changes};
}
if (typeof module !== 'undefined') module.exports = {readLink, examples, isPromo, compareLinks, recoverable, restoreLink};
