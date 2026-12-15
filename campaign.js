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
  const data=item.rules;
  el('minStay').value=data.min || '';
  el('ruleRate').value=data.rate || '';
  el('needPromo').checked=!!data.promo;
  el('needSource').checked=!!data.source;
  el('needCampaign').checked=!!data.campaign;
  el('ruleName').value=i<builtIns.length?'':item.name;
  el('removeRule').disabled=i<builtIns.length;
  el('ruleNotice').textContent='';
};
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
  if (!Object.values(rules).some(Boolean)) {
    el('ruleNotice').textContent=tr('Укажите хотя бы одно условие.');
    return;
  }
  return rules;
}
function applyRules(rules) {
  activeRules=rules;
  const status=el('rulesActive');
  status.hidden=!rules;
  status.replaceChildren();
  if (rules) {
    const summary=[rules.min && tr('Ночей от ')+rules.min,rules.rate && tr('Тариф ')+rules.rate,
      rules.promo && tr('Промокод'),rules.source && 'utm_source',rules.campaign && 'utm_campaign'].filter(Boolean);
    add(status,'strong',summary.join(' · '));
    add(status,'button',tr('Отключить')).onclick=()=>applyRules(null);
  }
  rulePanel(false);
  render();
  renderPair();
  renderDraft();
  if (results.length || el('runBatch').disabled) runBatch();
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
