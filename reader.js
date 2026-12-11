const fields = new Map([
  ['date','Дата заезда'], ['arrival-date-offset','Сдвиг заезда, дней'],
  ['arrival-day-of-week','День недели заезда'], ['nights','Ночей'],
  ['adults','Взрослых'], ['children','Детей'], ['children-age','Возраст детей'],
  ['be-offer','Тариф'], ['special-offer','Тариф'], ['be-room','Категория номера'],
  ['room-type','Категория номера'], ['promo-code-plain','Промокод']
]);

const examples = [
  ['Семейный заезд','date=2027-02-13&nights=3&adults=2&children=2&children-age=4,9&room-type=120&special-offer=42'],
  ['Промоакция','be-offer=42&arrival-date-offset=%2B2&nights=3&promo-code-plain=WEEKEND&utm_source=email'],
  ['Потерянный плюс','be-offer=42&arrival-date-offset=+2'],
  ['Два тарифа','be-offer=42&special-offer=81']
].map(([label, query]) => ({label,url:'https://hotel.example/booking/?'+query}));

function readLink(input) {
  let url;
  try { url = new URL(input.trim()); } catch { throw Error('Введите полный адрес, начиная с https:// или http://.'); }
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password)
    throw Error('Нужна HTTP(S)-ссылка без логина и пароля в адресе.');
  const rows = [], warnings = [], values = new Map();
  for (const [key,value] of url.searchParams) {
    const label = fields.get(key);
    rows.push({key,value,label:label ?? (key.startsWith('utm_') ? 'Метка кампании' : 'Другой параметр')});
    if (!label) continue;
    if (!values.has(label)) values.set(label,new Set());
    values.get(label).add(value);
    if (value === '') warnings.push('Пустое значение: ' + key);
    if (key === 'arrival-date-offset' && /^ \d+$/.test(value))
      warnings.push('Перед числом получился пробел. Для положительного смещения используйте %2B вместо пробела или знака +.');
  }
  for (const [label,distinct] of values)
    if (distinct.size > 1) warnings.push('Разные значения для поля «' + label + '»: ' + [...distinct].join(', '));
  if (url.hash) warnings.push('Часть адреса после # отделена от параметров запроса.');
  return {address:url.origin+url.pathname, rows, warnings};
}
if (typeof module !== 'undefined') module.exports = {readLink, examples};
