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

function readLink(input, today = localDate()) {
  let url;
  try { url = new URL(input.trim()); } catch { throw Error('Введите полный адрес, начиная с https:// или http://.'); }
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password)
    throw Error('Нужна HTTP(S)-ссылка без логина и пароля в адресе.');
  if (!/^https?:\/\//i.test(input.trim()) || /[\r\n\t]/.test(input.trim()))
    throw Error('Введите одну ссылку с протоколом http:// или https://.');
  const rows = [], warnings = [], errors = [], values = new Map();
  const seen = new Map(), repeated = new Set();
  let validDate = false;
  try { decodeURIComponent(url.search); }
  catch { errors.push('Повреждённая кодировка. Скопируйте исходную ссылку заново, часть текста могла потеряться.'); }
  for (const [key,value] of url.searchParams) {
    if (rows.length >= 250) throw Error('Слишком много параметров. Допустимо до 250 полей.');
    if (seen.has(key) && !repeated.has(key)) {
      repeated.add(key);
      if (seen.get(key) === value || !fields.has(key))
        warnings.push('Параметр «'+key+'» повторяется. Проверьте, нужен ли повтор.');
    }
    seen.set(key,value);
    if (key.startsWith('utm_') && !value.trim())
      warnings.push('Заполните метку '+key+' или удалите её из ссылки.');
    const label = fields.get(key) ?? (key === 'tl-room' ? 'Категория номера' : null);
    const unknown = !label && !key.startsWith('utm_');
    const row = {key,value,label:label ?? (unknown ? 'Неизвестный параметр' : 'Метка кампании'),unknown};
    rows.push(row);
    if (!label) {
      if (unknown && key.length <= 24) {
        const suggestion = [...fields.keys()].find(name => oneEdit(key.toLowerCase(),name));
        if (suggestion) warnings.push('Возможно, опечатка в «'+key+'». Проверьте имя «'+suggestion+'» в исходной ссылке.');
      }
      continue;
    }
    if (key === 'tl-room') warnings.push('tl-room встречается у Ranovsky Park. Проверьте выбор категории в модуле отеля.');
    if (!values.has(label)) values.set(label,new Set());
    values.get(label).add(value);
    if (value.trim() === '') {
      warnings.push('Пустое значение: ' + key + '. Заполните поле или уберите параметр.');
      continue;
    }
    if (['nights','adults','children'].includes(key) && (!/^\d+$/.test(value) ||
        !Number.isSafeInteger(Number(value)) || (key !== 'children' && Number(value) === 0)))
      errors.push(key + ': укажите целое число от ' + (key === 'children' ? '0' : '1') + '. Сейчас количество нельзя использовать в расчёте.');
    if (key === 'children-age' && !/^\d+(,\d+)*$/.test(value))
      errors.push('Возраст детей укажите целыми числами через запятую, например 4,9.');
    if (key === 'arrival-day-of-week')
      warnings.push('Сверьте день недели заезда в модуле отеля. Формат arrival-day-of-week не проверен.');
    if (key === 'date') {
      const date = new Date(value+'T00:00:00Z');
      if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==value)
        errors.push('Дата заезда некорректна. Проверьте календарь и формат ГГГГ-ММ-ДД.');
      else {
        validDate = true;
        if (value < today) warnings.push('Дата заезда уже прошла по календарю устройства. Обновите дату перед отправкой.');
      }
    }
    if (key === 'arrival-date-offset' && !/^[+-]?\d+$/.test(value)) {
      if (/^ \d+$/.test(value)) warnings.push('Перед числом получился пробел. Используйте arrival-date-offset=%2B'+value.trim()+'.');
      else warnings.push('Проверьте смещение заезда. Для заезда через два дня используйте arrival-date-offset=%2B2.');
    }
  }
  for (const [label,distinct] of values)
    if (distinct.size > 1) warnings.push('Разные значения для поля «' + label + '». Оставьте одно значение.' +
      (label === 'Промокод' ? '' : ' Получены ' + [...distinct].join(', ')));
  if (url.hash) warnings.push('Часть адреса после # отделена от параметров запроса.');
  function single(key) {
    const group = values.get(fields.get(key));
    return group?.size === 1 ? [...group][0] : undefined;
  }
  if (/^\d+$/.test(single('children')) && /^\d+(,\d+)*$/.test(single('children-age')) && Number(single('children')) !== single('children-age').split(',').length)
    warnings.push('Количество детей и возрастов различается. Укажите по одному возрасту для каждого ребёнка.');
  if (/^\d+$/.test(single('children')) && Number(single('children')) > 0 && !seen.has('children-age'))
    warnings.push('Уточните возраст каждого ребёнка. Для двух детей пример записи — children-age=4,9.');
  if (single('children-age')?.trim() && !seen.has('children'))
    warnings.push('Укажите количество детей в children и сверьте его со списком возрастов.');
  const date = single('date'), nights = single('nights');
  const mixed = values.has('Дата заезда') && (values.has('Сдвиг заезда, дней') || values.has('День недели заезда'));
  if (mixed) warnings.push('Есть дата и смещение. Уточните дату заезда в модуле отеля.');
  let departure;
  if (date && validDate && /^\d+$/.test(nights) && Number.isSafeInteger(Number(nights)) && Number(nights)>0 && !mixed) {
    const end = new Date(Date.parse(date+'T00:00:00Z') + Number(nights)*86400000);
    if (Number.isFinite(end.getTime()) && end.getUTCFullYear() <= 9999) departure = end.toISOString().slice(0,10);
    else errors.push('Проверьте длительность поездки. Дата выезда за пределами календаря.');
  }
  return {address:url.origin+url.pathname, rows, warnings, errors, departure};
}

function oneEdit(a,b) {
  if (Math.abs(a.length-b.length)>1) return false;
  let i=0;
  while (i<a.length && a[i]===b[i]) i++;
  return a.slice(i+Number(a.length>=b.length)) === b.slice(i+Number(b.length>=a.length));
}
if (typeof module !== 'undefined') module.exports = {readLink, examples, isPromo};
