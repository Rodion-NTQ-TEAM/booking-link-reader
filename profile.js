if (typeof module!=='undefined') var {tr}=require('./locale');

// The file contains one draft. No template names, saved records, history or link data.
function validateProfile(data) {
  function check(condition) {
    if (!condition) throw Error(tr('Проверьте версию и поля файла правил.'));
  }
  check(data?.version===1 && Object.keys(data).every(k=>['version','rules'].includes(k)));
  const rules=data.rules;
  check(rules && typeof rules==='object' && !Array.isArray(rules));
  check(Object.keys(rules).every(k=>['min','rate','promo','source','campaign','hotel','pairs'].includes(k)));
  const {min=0,rate='',promo=false,source=false,campaign=false,hotel='',pairs=[]}=rules;
  check(Number.isSafeInteger(min) && min>=0 && typeof rate==='string' && /^\d{0,24}$/.test(rate));
  check([promo,source,campaign].every(v=>typeof v==='boolean') && typeof hotel==='string' && Array.isArray(pairs));
  const result={min,rate,promo,source,campaign};
  if (hotel) {
    let url;
    try { url=new URL(hotel); } catch {}
    if (!url || !/^https?:\/\/[^/\\]/i.test(hotel) || /[?#\\\s]/.test(hotel) ||
        url.username || url.password || (url.origin+url.pathname).length>1024)
      throw Error(tr('Укажите адрес отеля с http:// или https:// без параметров, фрагмента и логина.'));
    result.hotel=url.origin+url.pathname;
  }
  if (pairs.length) {
    if (!hotel || pairs.length>200 || !pairs.every(p=>typeof p==='string' && /^\d{1,24}\/\d{1,24}$/.test(p)))
      throw Error(tr('Укажите адрес отеля и до 200 пар ID в формате 120/42 через запятую.'));
    result.pairs=[...new Set(pairs)];
  }
  if (!Object.values(result).some(Boolean)) throw Error(tr('Укажите хотя бы одно условие.'));
  return result;
}
if (typeof module!=='undefined') module.exports={validateProfile};
