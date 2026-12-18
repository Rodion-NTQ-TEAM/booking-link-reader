// One export owns the selection until it finishes or the user changes it.
let exportVersion=0, exportJob=null;
const exportStatus=el('exportStatus');
function exportControls(busy) {
  for (const id of ['saveExcel','saveCsv','copySupport']) el(id).disabled=busy || !filtered.length;
  el('cancelExport').hidden=!busy;
}
function disposeWorker(job) {
  clearTimeout(job.timer);
  job.worker?.terminate();
  if (job.blob) URL.revokeObjectURL(job.blob);
}
function saveFile(name,data,type) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([data],{type}));
  link.download=name;
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  link.click();
}
function cancelExport(owner=exportStatus) {
  if (exportJob && exportJob.status!==owner) return;
  exportVersion++;
  if (exportJob) {
    disposeWorker(exportJob);
    exportJob.controls(false);
    exportJob=null;
    owner.textContent=tr('Выгрузка отменена.');
  }
  if (owner===exportStatus) exportControls(false);
}
function downloadReport(excel) {
  if (exportJob || !filtered.length) return;
  exportVersion++;
  startExport({excel,count:filtered.length,name:'booking-report',status:exportStatus,controls:exportControls,
    project:()=>makeReport(filtered,el('includeNames').checked)});
}
function startExport({excel,count,name,status,controls,project,privateCopy=false}) {
  if (exportJob || !count) return;
  const job=exportJob={status,controls};
  const kind=excel ? 'Excel' : 'CSV';
  const tooLong=privateCopy ? tr('Копия не создана. В ячейке больше 32 767 символов.') : tr('В Excel не помещается длинное значение. Скройте названия или скачайте CSV.');
  const failed=privateCopy ? tr('Не удалось создать копию. Проверьте данные и повторите выгрузку.') : tr('Не удалось создать файл. Повторите выгрузку или скачайте CSV.');
  const description=' '+kind+tr(' · строк — ')+count+'.';
  controls(true);
  status.textContent=tr('Готовим файл')+description;
  function finish(data,error) {
    if (job!==exportJob) return;
    disposeWorker(job);
    exportJob=null;
    controls(false);
    if (error) {
      status.textContent=error===tooLong ? tooLong : failed;
      return;
    }
    try {
      const type=excel ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv;charset=utf-8';
      saveFile(name+(excel?'.xlsx':'.csv'),data,type);
      status.textContent=tr('Подготовлен ')+description.trimStart();
    } catch { status.textContent=failed; }
  }
  function start() {
    if (job!==exportJob) return;
    let report;
    try { report=project(); }
    catch { finish(null,failed); return; }
    function local() {
      if (job!==exportJob) return;
      try { finish(excel ? workbook(report,tooLong) : csvText(report)); }
      catch (error) { finish(null,error.message); }
    }
    const bundled=typeof localWorkerSource==='string';
    if (!excel || count<250 || !window.Worker || (!bundled && location.protocol==='file:')) return local();
    try {
      if (bundled) job.blob=URL.createObjectURL(new Blob([localWorkerSource],{type:'text/javascript'}));
      const worker=job.worker=new Worker(job.blob || 'export-worker.js?v=120');
      worker.onmessage=({data})=>finish(data.bytes,data.error);
      worker.onerror=event=>{event.preventDefault();local();};
      worker.onmessageerror=local;
      job.timer=setTimeout(()=>finish(null,failed),30000);
      // Only an explicitly requested private copy contains the original data.
      worker.postMessage({report,tooLong});
    } catch { local(); }
  }
  job.timer=setTimeout(start,16);
}
el('cancelExport').onclick=()=>cancelExport();
el('saveExcel').onclick=()=>downloadReport(true);
el('saveCsv').onclick=()=>downloadReport(false);
