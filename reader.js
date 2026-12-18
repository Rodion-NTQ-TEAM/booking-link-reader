if (typeof module!=='undefined') var tr=require('./locale').tr;
const fields = new Map([
  ['date',tr('Дата заезда')], ['arrival-date-offset',tr('Сдвиг заезда, дней')],
  ['arrival-day-of-week',tr('День недели заезда')], ['nights',tr('Ночей')],
  ['adults',tr('Взрослых')], ['children',tr('Детей')], ['children-age',tr('Возраст детей')],
  ['be-offer',tr('Тариф')], ['special-offer',tr('Тариф')], ['be-room',tr('Категория номера')],
  ['room-type',tr('Категория номера')], ['promo-code-plain',tr('Промокод')]
]);

const bookingKeys = new Set([...fields.keys(),'tl-room']);
const fieldCode = key => key.toUpperCase().replaceAll('-','_');
const examples = [
  [tr('Семейный заезд'),'date='+(new Date().getFullYear()+1)+'-02-13&nights=3&adults=2&children=2&children-age=4,9&room-type=120&special-offer=42'],
  [tr('Промоакция'),'be-offer=42&arrival-date-offset=%2B2&nights=3&promo-code-plain=WEEKEND&utm_source=email'],
  [tr('Потерянный плюс'),'be-offer=42&arrival-date-offset=+2'],
  [tr('Два тарифа'),'be-offer=42&special-offer=81']
].map(([label, query]) => ({label,url:'https://hotel.example/booking/?'+query}));

function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
}

function validInputDate(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value) || value.startsWith('0000')) return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}

function isPromo(key) {
  return key.trim().toLowerCase() === 'promo-code-plain';
}

function needsMask(row) {
  return row.suspect || isPromo(row.key);
}

// Inspect the original separators. An encoded "=" can belong to a legitimate value.
function checkSeparator(key,value,raw) {
  const clean=key.trim().toLowerCase();
  const htmlKey=clean.replace(/^(?:amp;)+/,'');
  if (clean!==htmlKey && (bookingKeys.has(htmlKey) || htmlKey.startsWith('utm_')))
    return {code:'HTML_SEPARATOR',message:tr('В ссылке остался HTML-разделитель &amp;. Сверьте адрес с оригиналом и замените его на & между параметрами.')};
  if (!bookingKeys.has(clean) || isPromo(clean) || !value.includes('=')) return;
  const joined=/^[+ -]?\d+(?:[-,]\d+)*([a-z][a-z_-]*)=/i.exec(value);
  if (joined && bookingKeys.has(joined[1].toLowerCase()) && raw.indexOf('=',raw.indexOf('=')+1)>=0)
    return {code:'MISSING_SEPARATOR',message:tr('Похоже, между параметрами пропущен знак &. Проверьте разделители в исходной ссылке.')};
}

const MAX_LINK_LENGTH = 65536;
function campaignIssues(rows,rules,address) {
  if (!rules) return [];
  const issues=[];
  if (rules.hotel && rules.hotel!==address)
    return [{code:'RULE_HOTEL',keys:[],message:tr('Сайт или путь не совпадает с профилем отеля. Проверьте выбор шаблона.')}];
  if (rules.pairs?.length) {
    const ids=keys=>rows.filter(r=>keys.includes(r.key)).map(r=>r.value);
    const keys=['be-room','room-type','be-offer','special-offer'];
    const rooms=ids(keys.slice(0,2)), rates=ids(keys.slice(2));
    if (rooms.length!==1 || rates.length!==1 || !rules.pairs.includes(rooms[0]+'/'+rates[0]))
      issues.push({code:'RULE_PAIR',keys,message:tr('Укажите одну разрешённую пару категории и тарифа для отеля.')});
  }
  function requireField(code,keys,valid,message) {
    const matches=rows.filter(row=>keys.includes(row.key));
    if (!matches.length || !matches.every(row=>valid(row.value))) issues.push({code,keys,message});
  }
  const present=value=>!!value.trim();
  if (rules.promo) requireField('RULE_PROMO',['promo-code-plain'],present,tr('Кампания · Нужен промокод.'));
  if (rules.rate) requireField('RULE_RATE',['be-offer','special-offer'],v=>v===rules.rate,tr('Кампания · Укажите тариф из шаблона.'));
  if (rules.min) requireField('RULE_MIN',['nights'],v=>/^\d+$/.test(v) && Number.isSafeInteger(+v) && +v>=rules.min,tr('Кампания · Проверьте минимальное число ночей.'));
  if (rules.source) requireField('RULE_SOURCE',['utm_source'],present,tr('Кампания · Нужна метка utm_source.'));
  if (rules.campaign) requireField('RULE_CAMPAIGN',['utm_campaign'],present,tr('Кампания · Нужна метка utm_campaign.'));
  return issues;
}

function linkError(code,message) {
  return Object.assign(Error(message),{code});
}

function readLink(input, today = localDate(), rules=null) {
  if (typeof input !== 'string') throw linkError('URL_TYPE',tr('Введите ссылку текстом.'));
  if (input.length > MAX_LINK_LENGTH) throw linkError('URL_LENGTH',tr('Ссылка слишком длинная. Допустимо до 65 536 символов.'));
  let url;
  try { url = new URL(input.trim()); } catch { throw linkError('URL_INVALID',tr('Введите полный адрес, начиная с https:// или http://.')); }
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password)
    throw linkError('URL_AUTH',tr('Нужна HTTP(S)-ссылка без логина и пароля в адресе.'));
  if (!/^https?:\/\/[^/\\]/i.test(input.trim()) || /[\r\n\t]/.test(input.trim()) || input.split(/[?#]/,1)[0].includes('\\'))
    throw linkError('URL_SYNTAX',tr('Введите одну ссылку с протоколом http:// или https://.'));
  const rows = [], warnings = [], errors = [], values = new Map();
  const seen = new Map(), repeated = new Set();
  // A code identifies the rule independently of the language. Only the safe
  // summary goes into briefs and files. Details can contain original values.
  const findings = new Map(), severity = new Map(), details={error:[],warning:[]};
  function record(code,level,summary,keys=[]) {
    const known=key=>bookingKeys.has(key) || key==='utm_campaign' || key==='utm_source';
    if (!findings.has(code)) findings.set(code,{code,level,summary,keys:keys.filter(known)});
  }
  function issue(list, code, keys, summary, message = summary) {
    list.push(message);
    const level=list===errors?'error':'warning';
    details[level].push({code,message});
    record(code,level,summary,keys);
    for (const key of keys)
      if (severity.get(key) !== 'error') severity.set(key,level);
  }
  let validDate = false, separatorIssue;
  const parts=url.search.slice(1).split('&').filter(Boolean);
  try { decodeURIComponent(url.search); }
  catch { issue(errors, 'ENCODING', [], tr('Повреждённая кодировка. Скопируйте исходную ссылку заново, часть текста могла потеряться.')); }
  for (const [key,value] of url.searchParams) {
    if (rows.length >= 250) throw linkError('URL_FIELDS',tr('Слишком много параметров. Допустимо до 250 полей.'));
    if (seen.has(key) && !repeated.has(key)) {
      repeated.add(key);
      if (seen.get(key) === value || !fields.has(key))
        issue(warnings, 'REPEATED_KEY', [key], tr('Удалите ненужные повторы параметров.'), tr('Параметр «')+key+tr('» повторяется. Проверьте, нужен ли повтор.'));
    }
    seen.set(key,value);
    if (key.startsWith('utm_') && !value.trim())
      issue(warnings, 'EMPTY_UTM', [key], tr('Заполните пустую метку кампании.'), tr('Заполните метку ')+key+tr(' или удалите её из ссылки.'));
    const label = fields.get(key) ?? (key === 'tl-room' ? tr('Категория номера') : null);
    const unknown = !label && !key.startsWith('utm_');
    const row = {key,value,label:label ?? (unknown ? tr('Неизвестный параметр') : tr('Метка кампании')),unknown};
    const problem=checkSeparator(key,value,parts[rows.length]);
    if (problem) {
      row.suspect=true;
      separatorIssue ??= problem.message;
      issue(warnings,problem.code,[key],problem.message);
    }
    rows.push(row);
    if (!label) {
      if (unknown && key.length <= 24) {
        const suggestion = [...fields.keys()].find(name => oneEdit(key.toLowerCase(),name));
        if (suggestion) issue(warnings, 'KEY_TYPO', [key], tr('Проверьте написание имени параметра.'), tr('Возможно, опечатка в «')+key+tr('». Проверьте имя «')+suggestion+tr('» в исходной ссылке.'));
      }
      continue;
    }
    if (key === 'tl-room') issue(warnings, 'ROOM_ALIAS', [key], tr('Проверьте выбор категории номера в модуле отеля.'),
      tr('tl-room встречается у Ranovsky Park. Проверьте выбор категории в модуле отеля.'));
    if (!values.has(label)) values.set(label,new Set());
    values.get(label).add(value);
    if (value.trim() === '') {
      issue(warnings, 'EMPTY_'+fieldCode(key), [key], tr('Пустое значение: ') + key + tr('. Заполните поле или уберите параметр.'));
      continue;
    }
    if (['nights','adults','children'].includes(key) && (!/^\d+$/.test(value) ||
        !Number.isSafeInteger(Number(value)) || (key !== 'children' && Number(value) === 0)))
      issue(errors, 'INVALID_'+fieldCode(key), [key], key + tr(': укажите целое число от ') + (key === 'children' ? '0' : '1') + tr('. Сейчас количество нельзя использовать в расчёте.'));
    if (key === 'children-age' && !/^\d+(,\d+)*$/.test(value))
      issue(errors, 'AGE_FORMAT', [key], tr('Возраст детей укажите целыми числами через запятую, например 4,9.'));
    if (key === 'arrival-day-of-week')
      issue(warnings, 'ARRIVAL_WEEKDAY', [key], tr('Сверьте день недели заезда в модуле отеля. Формат arrival-day-of-week не проверен.'));
    if (key === 'date') {
      if (!validInputDate(value))
        issue(errors, 'DATE_INVALID', [key], tr('Дата заезда некорректна. Проверьте календарь и формат ГГГГ-ММ-ДД.'));
      else {
        validDate = true;
        if (value < today) issue(warnings, 'DATE_PAST', [key], tr('Дата заезда уже прошла по календарю устройства. Обновите дату перед отправкой.'));
      }
    }
    if (key === 'arrival-date-offset' && !/^[+-]?\d+$/.test(value)) {
      if (/^ \d+$/.test(value)) issue(warnings, 'OFFSET_PLUS', [key], tr('Замените плюс перед смещением на %2B.'), tr('Перед числом получился пробел. Используйте arrival-date-offset=%2B')+value.trim()+'.');
      else issue(warnings, 'OFFSET_FORMAT', [key], tr('Проверьте смещение заезда. Для заезда через два дня используйте arrival-date-offset=%2B2.'));
    }
  }
  for (const [label,distinct] of values) {
    if (distinct.size<2) continue;
    const keys=rows.filter(r=>r.label===label).map(r=>r.key);
    const canonical=[...fields.keys()].find(key=>fields.get(key)===label);
    issue(warnings,'CONFLICT_'+fieldCode(canonical),keys,tr('Устраните противоречие в поле «')+label+tr('».'),
      tr('Разные значения для поля «')+label+tr('». Оставьте одно значение.') +
      (label === tr('Промокод') || separatorIssue ? '' : tr(' Получены ') + [...distinct].join(', ')));
  }
  if (url.hash) issue(warnings, 'URL_FRAGMENT', [], tr('Часть адреса после # отделена от параметров запроса.'));
  function single(key) {
    const group = values.get(fields.get(key));
    return group?.size === 1 ? [...group][0] : undefined;
  }
  if (/^\d+$/.test(single('children')) && /^\d+(,\d+)*$/.test(single('children-age')) && Number(single('children')) !== single('children-age').split(',').length)
    issue(warnings, 'AGE_COUNT', ['children','children-age'], tr('Количество детей и возрастов различается. Укажите по одному возрасту для каждого ребёнка.'));
  if (/^\d+$/.test(single('children')) && Number(single('children')) > 0 && !seen.has('children-age'))
    issue(warnings, 'AGES_MISSING', ['children'], tr('Уточните возраст каждого ребёнка. Для двух детей пример записи — children-age=4,9.'));
  if (single('children-age')?.trim() && !seen.has('children'))
    issue(warnings, 'CHILDREN_MISSING', ['children-age'], tr('Укажите количество детей в children и сверьте его со списком возрастов.'));
  const date = single('date'), nights = single('nights');
  const mixed = values.has(tr('Дата заезда')) && (values.has(tr('Сдвиг заезда, дней')) || values.has(tr('День недели заезда')));
  if (mixed) issue(warnings, 'ARRIVAL_CONFLICT', ['date','arrival-date-offset','arrival-day-of-week'], tr('Вместе с датой указано смещение или день недели. Уточните дату заезда в модуле отеля.'));
  let departure;
  if (date && validDate && /^\d+$/.test(nights) && Number.isSafeInteger(Number(nights)) && Number(nights)>0 && !mixed) {
    const end = new Date(Date.parse(date+'T00:00:00Z') + Number(nights)*86400000);
    if (Number.isFinite(end.getTime()) && end.getUTCFullYear() <= 9999) departure = end.toISOString().slice(0,10);
    else issue(errors, 'DEPARTURE_RANGE', ['date','nights'], tr('Проверьте длительность поездки. Дата выезда за пределами календаря.'));
  }
  const violations=campaignIssues(rows,rules,url.origin+url.pathname);
  for (const {code,keys,message} of violations) issue(warnings,code,keys,message);
  for (const row of rows) row.severity = severity.get(row.key);
  const hasBooking = rows.some(r=>!r.unknown && !r.key.startsWith('utm_'));
  const unknown = rows.filter(r=>r.unknown).length;
  const verdict = errors.length ? tr('Исправьте ошибки перед отправкой') :
    !hasBooking ? tr('Условия проживания не распознаны') :
    warnings.length || unknown ? tr('Проверьте ссылку перед отправкой') : tr('Ошибок формата не найдено');
  const hint = tr('Проверьте цену, доступность и применение скидки в модуле отеля.');
  if (!hasBooking) record('STAY_MISSING','warning',tr('Сверьте параметры проживания с исходным предложением.'));
  if (unknown) record('UNKNOWN_FIELD','warning',tr('Есть неизвестные параметры. Уточните их назначение.'));
  const diagnostics=[...findings.values()];
  const notes=diagnostics.map(d=>'['+d.code+'] '+d.summary);
  const brief = [tr('Проверка ссылки бронирования'), verdict, ...notes, hint].join('\n');
  return {address:url.origin+url.pathname, fragment:url.hash, rows, warnings, errors, departure, verdict, hint, brief, hasBooking, unknown, notes,diagnostics,details,violations,separatorIssue};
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
    const status = !right.length ? tr('Удалено') : !left.length ? tr('Добавлено') : tr('Изменено');
    changes.push({group,label,key,status,left,right});
  }
  compare(tr('Адрес'),tr('Сайт и путь'),[before.address],[after.address]);
  if (before.fragment !== after.fragment) {
    const presence = report => report.fragment ? [tr('Содержимое скрыто')] : [];
    changes.push({group:tr('Адрес'),label:tr('Фрагмент после #'),key:'',
      left:presence(before),right:presence(after),
      status:!before.fragment ? tr('Добавлено') : !after.fragment ? tr('Удалено') : tr('Изменено')});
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
    changes.push({group:same ? tr('Формат ссылки') : tr('Бронирование'),label,
      key:oldEntry.row.key,newKey:newEntry.row.key,left:oldEntry.values[0],right:newEntry.values[1],
      status:same ? tr('Смена имени') : tr('Изменено')});
    groups.delete(a);
    groups.delete(b);
  }
  for (const {row,values} of groups.values()) {
    const group = fields.has(row.key) && unchanged.has(row.label) ? tr('Формат ссылки') :
      row.unknown ? tr('Другие параметры') :
      row.key.startsWith('utm_') ? tr('Метки кампании') : tr('Бронирование');
    compare(group,row.label,values[0],values[1],row.key);
  }
  const priority = [];
  if (after.errors.length) priority.push(tr('Исправьте ошибки в новой ссылке перед отправкой.'));
  const present = report => new Set(report.rows.filter(r=>fields.has(r.key) && r.value.trim()).map(r=>r.label));
  const remaining = present(after);
  const lost = [...present(before)].filter(label=>!remaining.has(label));
  if (lost.length === 1) priority.push(tr('В новой ссылке не заполнено поле «')+lost[0]+tr('».'));
  if (lost.length > 1) priority.push(tr('В новой ссылке нет значений для полей «')+lost.join(tr('», «'))+tr('».'));
  const departureChanged = before.departure && after.departure && before.departure !== after.departure;
  if (departureChanged) priority.push(tr('Изменилась расчётная дата выезда.'));
  const title = !changes.length && (before.errors.length || after.errors.length) ? tr('Различий не найдено, но есть ошибки') :
    !changes.length ? tr('Адрес и параметры запроса совпадают') :
    changes.every(c=>c.group === tr('Метки кампании')) ? tr('Отличаются только UTM-метки') :
    changes.every(c=>c.group === tr('Формат ссылки')) ? tr('Значения совпадают, отличаются имена или повторы полей') :
    changes.every(c=>[tr('Метки кампании'),tr('Формат ссылки')].includes(c.group)) ? tr('Отличаются формат ссылки и UTM-метки') :
    before.address !== after.address ? tr('Изменился сайт или путь') :
    changes.some(c=>c.group === tr('Бронирование')) ? tr('Изменились параметры бронирования') :
    before.fragment !== after.fragment ? tr('Изменился фрагмент после #') :
    tr('Есть различия в дополнительных параметрах');
  const hiddenKeys=new Set([...before.rows,...after.rows].filter(needsMask).map(row=>row.key));
  const lines = new Map();
  for (const change of changes) {
    if (hiddenKeys.has(change.key) || hiddenKeys.has(change.newKey)) change.masked=true;
    const line = change.newKey ? change.status+' · '+change.label+' ('+change.key+' → '+change.newKey+')' :
      change.group === tr('Формат ссылки') ? tr('Изменена запись поля «')+change.label+tr('»') : change.status+' · '+change.label;
    if (change.group === tr('Формат ссылки') && lines.has(line)) continue;
    lines.set(line,(lines.get(line) || 0)+1);
  }
  const brief = [tr('Сравнение ссылок'), title, ...priority,
    ...Array.from(lines,([line,n])=>n===1 ? line : line+' × '+n),
    tr('Исходная — ')+before.verdict, ...before.notes,
    tr('Новая — ')+after.verdict, ...after.notes, before.hint].join('\n');
  return {changes,title,brief,priority,lost};
}

function recoverable(before, after) {
  if (before.address !== after.address || before.errors.length || after.errors.length || before.separatorIssue || after.separatorIssue) return [];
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
    throw Error(tr('Выберите только отсутствующие или пустые поля без ошибок и повторов.'));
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
    throw Error(report.notes.join(' ') || tr('Проверьте совместимость выбранных полей.'));
  return {url, report, remaining:compareLinks(before,report).changes};
}
if (typeof module !== 'undefined') module.exports = {readLink, examples, isPromo, compareLinks, recoverable, restoreLink, bookingKeys, validInputDate};
