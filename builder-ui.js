const builderForm=el('builderForm');
const endpoint=el('endpoint');
const draftField=name=>builderForm.elements.namedItem(name);
let imported=null, candidate=null;

function showDraftCode(show) {
  draftField(promoKey).type=show?'text':'password';
  el('revealDraft').textContent=show?tr('Скрыть промокод'):tr('Показать промокод');
  el('draftUrl').value=candidate ? (show ? candidate.url : candidate.preview) : '';
}
function setArrivalMode() {
  const offset=el('arrivalKind').value==='offset';
  el('fixedArrival').hidden=offset;
  el('relativeArrival').hidden=!offset;
  draftField('date').disabled=offset;
  draftField(offsetKey).disabled=!offset;
}
function draftProblem({code,summary,keys,level}) {
  const note=add(el('draftStatus'),'p','',level);
  const text=add(note,'span',summary);
  text.id='draft-'+code;
  const fields=[...new Set(keys.map(editKey).filter(Boolean).map(draftField))].filter(field=>!field.disabled);
  if (!fields.length && (level==='error' || code==='RULE_HOTEL')) fields.push(endpoint);
  let description=text.id;
  if (code==='AGE_COUNT') {
    const hint=el('ageIssue');
    hint.hidden=false;
    hint.textContent=summary;
    description=hint.id;
  }
  for (const field of fields) {
    if (level==='error') field.setAttribute('aria-invalid','true');
    const old=field.getAttribute('aria-describedby');
    field.setAttribute('aria-describedby',old ? old+' '+description : description);
  }
  if (!fields.length) return;
  const jump=add(note,'button',tr('К полю'));
  jump.type='button';
  jump.setAttribute('aria-describedby',text.id);
  jump.onclick=()=>{
    const field=fields[0];
    const panel=field.closest('details');
    if (panel) panel.open=true;
    field.focus({preventScroll:true});
    field.scrollIntoView({block:'center'});
  };
}
function renderDraft() {
  const status=el('draftStatus');
  const summary=el('draftSummary');
  status.replaceChildren();
  summary.replaceChildren();
  el('draftFeedback').textContent='';
  candidate=null;
  el('copyDraft').disabled=true;
  el('checkDraft').disabled=true;
  el('compareDraft').hidden=true;
  el('fillDraft').hidden=true;
  el('promoHint').hidden=true;
  el('draftUrl').value='';
  el('revealDraft').hidden=!draftField(promoKey).value;
  endpoint.removeAttribute('aria-invalid');
  endpoint.setAttribute('aria-describedby','baseHint');
  const ageHint=el('ageIssue');
  ageHint.hidden=true;
  ageHint.textContent='';
  for (const name of editableKeys) {
    draftField(name).removeAttribute('aria-describedby');
    draftField(name).removeAttribute('aria-invalid');
  }
  if (!endpoint.value.trim()) {
    add(status,'p',tr('Укажите адрес страницы бронирования или выберите пример.'),'info');
    return;
  }
  try {
    const source=imported && imported.base===endpoint.value ? imported : readDraft(endpoint.value);
    if (source!==imported && Object.keys(source.values).length) {
      el('fillDraft').hidden=false;
      add(status,'p',tr('В адресе уже есть параметры. Заполните из него форму, чтобы заменить текущие значения.'),'info');
      return;
    }
    const values=Object.fromEntries(new FormData(builderForm));
    const result=buildBooking(source,values,activeRules);
    const {report,issues}=result;
    if (issues.length) {
      issues.forEach(draftProblem);
    } else if (!report.hasBooking) {
      add(status,'p',tr('Укажите хотя бы одно условие бронирования.'),'info');
    } else {
      candidate=result;
      el('copyDraft').disabled=false;
      el('checkDraft').disabled=false;
      el('compareDraft').hidden=!imported || imported.original===candidate.url;
      el('promoHint').hidden=!values[promoKey];
      showDraftCode(draftField(promoKey).type==='text');
      const newAddress=imported && new URL(imported.address).origin!==new URL(result.url).origin;
      if (newAddress) add(status,'p',tr('Сайт изменился. Проверьте, относятся ли промокод, номер и тариф к новому отелю.'),'warning');
      if (!report.notes.length && !newAddress) add(status,'p',tr('Ссылка готова к проверке в модуле отеля'),'ok');
      report.diagnostics.forEach(draftProblem);
    }
    function detail(label,value) {
      const line=add(summary,'div','');
      add(line,'dt',label);
      add(line,'dd',value);
    }
    detail(tr('Сайт'),new URL(result.url).hostname);
    for (const row of report.rows) {
      if (row.unknown || row.key.startsWith('utm_') || isPromo(row.key)) continue;
      detail(row.label,row.value);
      if (row.key==='date' && report.departure) detail(tr('Расчётный выезд'),report.departure);
    }
    const tags=report.rows.filter(row=>row.key.startsWith('utm_')).length;
    if (tags) detail(tr('UTM-меток'),String(tags));
  } catch (error) {
    draftProblem({code:'SOURCE',summary:error.message,keys:[],level:'error'});
  }
}
function openDraft(raw) {
  let draft;
  try { draft=raw ? readDraft(raw) : null; }
  catch(error) { return error.message; }
  imported=draft;
  builderForm.reset();
  endpoint.value=draft?.base || '';
  for (const [name,value] of Object.entries(draft?.values || {})) draftField(name).value=value;
  el('arrivalKind').value=draft?.values[offsetKey]?'offset':'fixed';
  el('utmPanel').open=Object.keys(draft?.values || {}).some(key=>key.startsWith('utm_'));
  setArrivalMode();
  showDraftCode(false);
  renderDraft();
}
el('builderMode').onclick=()=>mode('builder');
el('editLink').onclick=()=>{
  if (!original) { el('notice').textContent=tr('Вставьте ссылку для редактирования.'); input.focus(); return; }
  const error=openDraft(original);
  if (error) { el('notice').textContent=error; return; }
  mode('builder');
  endpoint.focus();
};
el('fillDraft').onclick=()=>openDraft(endpoint.value);
el('familyDraft').onclick=()=>openDraft(examples[0].url);
el('offerDraft').onclick=()=>openDraft(examples[1].url);
el('clearDraft').onclick=()=>{openDraft('');endpoint.focus();};
el('revealDraft').onclick=()=>showDraftCode(draftField(promoKey).type==='password');
el('draftUrl').oncopy=event=>{
  if (candidate && candidate.url!==el('draftUrl').value) {
    event.preventDefault();
    el('draftFeedback').textContent=tr('Промокод скрыт. Нажмите «Скопировать ссылку», чтобы получить полный адрес.');
  }
};
builderForm.oninput=()=>{
  setArrivalMode();
  if (!draftField(promoKey).value) showDraftCode(false);
  renderDraft();
};
builderForm.onsubmit=event=>{event.preventDefault();renderDraft();};
el('copyDraft').onclick=async()=>{
  const current=candidate;
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current.url);
    if (current===candidate) el('draftFeedback').textContent=tr('Ссылка скопирована.');
  } catch {
    if (current!==candidate) return;
    if (el('draftUrl').value!==current.url) {
      el('draftFeedback').textContent=tr('Буфер недоступен. Покажите промокод перед ручным копированием.');
    } else {
      el('draftUrl').focus();
      el('draftUrl').select();
      el('draftFeedback').textContent=tr('Скопируйте выделенную ссылку вручную.');
    }
  }
};
el('checkDraft').onclick=()=>{
  if (!candidate) return;
  masked=true;
  load(candidate.url);
  mode('single');
  el('report').focus();
  el('single').scrollIntoView();
};
el('compareDraft').onclick=()=>{
  if (!candidate || !imported) return;
  setPair(imported.original,candidate.url);
  hideSources(true);
  mode('pair');
  comparison.focus();
  el('pair').scrollIntoView();
};
openDraft(location.hash==='#builder' ? examples[0].url : '');
if (location.hash==='#builder') mode('builder');
