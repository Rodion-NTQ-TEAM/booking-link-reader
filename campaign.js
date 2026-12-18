const templateSelect=el('template');
const builtIns=[
  {name:tr('Свои условия'),rules:{}},
  {name:tr('Проморассылка'),rules:{promo:true,source:true,campaign:true}},
  {name:tr('Длинные выходные'),rules:{min:3,campaign:true}},
  {name:tr('Реклама'),rules:{source:true,campaign:true}}
];
const templateKey='blr-campaigns-v1';
const recordPrefix='blr-campaign-v2:';
let customs=[],editing=null;
function readTemplates() {
  // Independent keys prevent concurrent edits of unrelated templates from
  // replacing each other. Keep an array for readers of the previous format.
  const legacy=JSON.parse(localStorage.getItem(templateKey) ?? '[]');
  if (!Array.isArray(legacy)) throw Error();
  for (const t of legacy) {
    if (t?.id || typeof t?.name!=='string' || !t.rules || typeof t.rules!=='object') continue;
    const key=recordPrefix+t.name;
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({...t,id:'legacy:'+t.name,version:1}));
  }
  const list=Object.keys(localStorage).filter(key=>key.startsWith(recordPrefix)).sort()
    .map(key=>JSON.parse(localStorage.getItem(key)))
    .filter(t=>typeof t?.name==='string' && t.rules && typeof t.rules==='object');
  if (legacy.length || list.length) localStorage.setItem(templateKey,JSON.stringify(list));
  return list;
}
function drawTemplates(selected) {
  templateSelect.replaceChildren();
  [...builtIns,...customs].forEach((item,i)=>{
    const duplicate=i>=builtIns.length && builtIns.some(entry=>entry.name===item.name);
    add(templateSelect,'option',item.name+(duplicate ? tr(' (свой шаблон)') : '')).value=i;
  });
  templateSelect.selectedIndex=selected;
  el('removeRule').disabled=selected<builtIns.length;
}
templateSelect.onchange=()=>{
  const i=templateSelect.selectedIndex;
  const item=[...builtIns,...customs][i];
  editing=i<builtIns.length ? null : item;
  fillRules(item.rules);
  el('ruleName').value=i<builtIns.length?'':item.name;
  el('removeRule').disabled=i<builtIns.length;
  el('ruleNotice').textContent='';
};
function fillRules(data) {
  el('minStay').value=data.min || '';
  el('ruleRate').value=data.rate || '';
  el('needPromo').checked=!!data.promo;
  el('needSource').checked=!!data.source;
  el('needCampaign').checked=!!data.campaign;
  el('ruleHotel').value=data.hotel || '';
  el('rulePairs').value=Array.isArray(data.pairs) ? data.pairs.join(', ') : '';
  el('hotelOptions').open=!!data.hotel;
}
try { customs=readTemplates(); } catch {}
drawTemplates(0);
templateSelect.onchange();

// Keep the draft intact when another tab changes the menu. A new name saves a copy.
function syncTemplates() {
  const latest=readTemplates();
  let selected=templateSelect.selectedIndex;
  if (editing) {
    const index=latest.findIndex(t=>t.name===editing.name);
    const same=index>=0 && latest[index].id===editing.id && latest[index].version===editing.version;
    selected=same ? builtIns.length+index : -1;
    if (!same) el('ruleNotice').textContent=tr('Шаблон изменён или удалён в другой вкладке. Выберите его заново или сохраните под другим именем.');
  }
  customs=latest;
  drawTemplates(selected);
}
window.addEventListener('storage',event=>{
  if (event.key!==null && !event.key.startsWith(recordPrefix)) return;
  try { syncTemplates(); } catch { el('ruleNotice').textContent=tr('Хранилище недоступно. Шаблоны не изменены.'); }
});
function rulePanel(open) {
  el('rulesForm').hidden=!open;
  el('rulesToggle').setAttribute('aria-expanded',String(open));
}
el('rulesToggle').onclick=()=>rulePanel(el('rulesForm').hidden);
function selectedRules() {
  const rules={min:Number(el('minStay').value),rate:el('ruleRate').value.trim(),
    promo:el('needPromo').checked,source:el('needSource').checked,campaign:el('needCampaign').checked};
  if (!el('rulesForm').reportValidity()) return;
  if (!Number.isSafeInteger(rules.min) || !/^\d*$/.test(rules.rate)) {
    el('ruleNotice').textContent=tr('Используйте числа для тарифа и срока проживания.');
    return;
  }
  rules.hotel=el('ruleHotel').value.trim();
  rules.pairs=el('rulePairs').value.split(/[,\s]+/).filter(Boolean);
  try { return validateProfile({version:1,rules}); }
  catch (error) {
    el('ruleNotice').textContent=error.message;
  }
}
let profileRevision=0;
for (const event of ['input','change','click']) el('rulesForm').addEventListener(event,()=>profileRevision++,true);
el('saveProfile').onclick=()=>{
  const rules=selectedRules();
  if (rules) saveFile('booking-rules.json',JSON.stringify({version:1,rules},null,2),'application/json');
};
el('loadProfile').onclick=()=>el('profileFile').click();
el('profileFile').onchange=async()=>{
  const [file]=el('profileFile').files;
  if (!file) return;
  el('profileFile').value='';
  const current=++profileRevision;
  try {
    if (file.size>32768) throw Error();
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    const rules=validateProfile(JSON.parse(text));
    if (current!==profileRevision) return;
    templateSelect.selectedIndex=0;
    templateSelect.onchange();
    fillRules(rules);
    el('hotelOptions').open=true;
    el('ruleNotice').textContent=tr('Правила загружены в черновик. Проверьте поля и нажмите «Применить».');
  } catch {
    if (current===profileRevision) el('ruleNotice').textContent=tr('Не удалось загрузить правила. Нужен JSON версии 1 до 32 КБ в UTF-8.');
  }
};
function applyRules(rules) {
  profileRevision++;
  activeRules=rules;
  const status=el('rulesActive');
  status.hidden=!rules;
  status.replaceChildren();
  if (rules) {
    const summary=[rules.hotel,rules.pairs && tr('Пар ID — ')+rules.pairs.length,rules.min && tr('Ночей от ')+rules.min,rules.rate && tr('Тариф ')+rules.rate,
      rules.promo && tr('Промокод'),rules.source && 'utm_source',rules.campaign && 'utm_campaign'].filter(Boolean);
    add(status,'strong',summary.join(' · '));
    add(status,'button',tr('Отключить')).onclick=()=>applyRules(null);
  }
  rulePanel(false);
  render();
  renderPair();
  renderDraft();
  if (results.length || el('runBatch').disabled) runBatch();
  refreshRegistry();
}
el('rulesForm').onsubmit=event=>{
  event.preventDefault();
  const rules=selectedRules();
  if (rules) applyRules(rules);
};
el('disableRules').onclick=()=>applyRules(null);
function updateTemplate(name,rules) {
  // Finish the local write before navigation or reload can discard the click.
  try {
    syncTemplates();
    if (editing?.name===name && templateSelect.selectedIndex<0) return;
    const index=customs.findIndex(t=>t.name===name);
    if (index>=0 && editing?.name!==name) {
      el('ruleNotice').textContent=tr('Для обновления выберите существующий шаблон из списка.');
      return;
    }
    const key=recordPrefix+name;
    if (rules) {
      const id=customs[index]?.id ?? crypto.randomUUID?.() ?? String(Date.now());
      const version=crypto.randomUUID?.() ?? Date.now()+'-'+Math.random();
      localStorage.setItem(key,JSON.stringify({id,version,name,rules}));
    } else localStorage.removeItem(key);
    customs=readTemplates();
    drawTemplates(rules ? builtIns.length+customs.findIndex(t=>t.name===name) : 0);
    templateSelect.onchange();
    el('ruleNotice').textContent=rules ? tr('Шаблон сохранён. Нажмите «Применить» для проверки.') : tr('Шаблон удалён.');
  } catch { el('ruleNotice').textContent=tr('Хранилище недоступно. Шаблоны не изменены.'); }
}
el('saveRule').onclick=()=>{
  const rules=selectedRules();
  if (!rules) return;
  const name=el('ruleName').value.trim();
  if (!name) {el('ruleNotice').textContent=tr('Введите название шаблона.');return;}
  return updateTemplate(name,rules);
};
el('removeRule').onclick=()=>{
  if (editing) return updateTemplate(editing.name,null);
};
