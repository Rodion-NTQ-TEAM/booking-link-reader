async function openActiveTab(tabId) {
  const bar=el('extension');
  bar.hidden=false;
  const note=add(bar,'span','');
  note.setAttribute('role','status');
  let url;
  try {
    const tab=await chrome.tabs.get(tabId);
    if (!/^https?:\/\//i.test(tab.url)) throw Error();
    readLink(tab.url);
    url=tab.url;
  } catch {
    load('');
    note.textContent=tr('Эта вкладка недоступна. Вставьте ссылку вручную.');
    return;
  }
  masked=true;
  load(url);
  note.textContent=new URL(url).hostname;
  const compare=add(bar,'button',masked ? tr('Сравнить и показать полный адрес') : tr('Сравнить с текущей'));
  compare.onclick=()=>{
    setPair(url,'');
    mode('pair');
    sources[1].focus();
  };
  const scan=add(bar,'button',tr('Проверить ссылки на странице'));
  scan.onclick=async()=>{
    scan.disabled=true;
    if (fromPage) resetList();
    const started=revision;
    note.textContent=new URL(url).hostname;
    try {
      const [injection]=await chrome.scripting.executeScript({
        target:{tabId},
        args:[url,[...bookingKeys]],
        func:(expected,keys)=>{
          if (location.href!==expected) return null;
          const urls=[];
          let length=0;
          for (const anchor of document.links) {
            if (anchor.tagName!=='A' || !/^https?:$/.test(anchor.protocol)) continue;
            const link=new URL(anchor.href);
            if (link.username || link.password || !keys.some(key=>link.searchParams.has(key))) continue;
            length+=link.href.length+1;
            if (urls.length===1000 || length>5242880) return {urls,limited:true};
            urls.push(link.href);
          }
          return {urls,limited:false};
        }
      });
      if (started!==revision) return;
      if (!injection.result) throw Error();
      const {urls,limited}=injection.result;
      if (!urls.length) { note.textContent=tr('Ссылок с параметрами бронирования не найдено.'); return; }
      if ((uploaded || bulk.value.trim()) && !confirm(tr('Заменить введённый список ссылками со страницы?'))) return;
      resetList();
      fromPage=true;
      bulk.value=urls.join('\n');
      el('hideBatch').hidden=false;
      hideBatchInput(true);
      mode('batch');
      note.textContent=(limited?tr('Показана часть ссылок · '):tr('Найдено ссылок · '))+urls.length;
      await runBatch();
    } catch {
      if (started===revision) note.textContent=tr('Вкладка изменилась или недоступна. Откройте расширение заново.');
    }
    finally { scan.disabled=false; }
  };
}
const tabRequest=location.hash.match(/^#tab-(\d+)$/);
if (tabRequest) openActiveTab(Number(tabRequest[1]));
