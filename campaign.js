const templateSelect=el('template');
const builtIns=[
  {name:tr('Свои условия'),rules:{}},
  {name:tr('Проморассылка'),rules:{promo:true,source:true,campaign:true}},
  {name:tr('Длинные выходные'),rules:{min:3,campaign:true}},
  {name:tr('Реклама'),rules:{source:true,campaign:true}}
];
const templateKey='blr-campaigns-v1';
let customs=[];
try {
  const list=JSON.parse(localStorage.getItem(templateKey));
  if (Array.isArray(list)) customs=list.filter(t=>typeof t?.name==='string' && t.rules && typeof t.rules==='object');
} catch {}
function drawTemplates(selected=0) {
  templateSelect.replaceChildren();
  [...builtIns,...customs].forEach((item,i)=>add(templateSelect,'option',item.name).value=i);
  templateSelect.selectedIndex=selected;
  templateSelect.onchange();
}
templateSelect.onchange=()=>{
  const i=templateSelect.selectedIndex;
  const item=[...builtIns,...customs][i];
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
drawTemplates();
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
function storeTemplates(next,selected,message) {
  try {
    localStorage.setItem(templateKey,JSON.stringify(next));
    customs=next;
    drawTemplates(selected);
    el('ruleNotice').textContent=message;
  } catch { el('ruleNotice').textContent=tr('Хранилище недоступно. Шаблоны не изменены.'); }
}
el('saveRule').onclick=()=>{
  const rules=selectedRules();
  if (!rules) return;
  const name=el('ruleName').value.trim();
  if (!name) {el('ruleNotice').textContent=tr('Введите название шаблона.');return;}
  const index=customs.findIndex(t=>t.name===name);
  if (index>=0 && index+builtIns.length!==templateSelect.selectedIndex) {
    el('ruleNotice').textContent=tr('Для обновления выберите существующий шаблон из списка.');
    return;
  }
  const next=customs.slice();
  const i=index<0?next.length:index;
  next[i]={name,rules};
  storeTemplates(next,builtIns.length+i,tr('Шаблон сохранён. Нажмите «Применить» для проверки.'));
};
el('removeRule').onclick=()=>{
  const index=templateSelect.selectedIndex-builtIns.length;
  if (index>=0) storeTemplates(customs.filter((_,i)=>i!==index),0,tr('Шаблон удалён.'));
};
