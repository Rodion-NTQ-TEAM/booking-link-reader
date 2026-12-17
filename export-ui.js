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
function cancelExport() {
  exportVersion++;
  if (exportJob) {
    disposeWorker(exportJob);
    exportJob=null;
    exportStatus.textContent=tr('Выгрузка отменена.');
  }
  exportControls(false);
}
function downloadReport(excel) {
  if (exportJob || !filtered.length) return;
  exportVersion++;
  const job=exportJob={};
  const kind=excel ? 'Excel' : 'CSV';
  const count=filtered.length;
  const tooLong=tr('В Excel не помещается длинное значение. Скройте названия или скачайте CSV.');
  const failed=tr('Не удалось создать файл. Повторите выгрузку или скачайте CSV.');
  const description=' '+kind+tr(' · строк — ')+count+'.';
  exportControls(true);
  exportStatus.textContent=tr('Готовим файл')+description;
  function finish(data,error) {
    if (job!==exportJob) return;
    disposeWorker(job);
    exportJob=null;
    exportControls(false);
    if (error) {
      exportStatus.textContent=error===tooLong ? tooLong : failed;
      return;
    }
    try {
      const type=excel ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv;charset=utf-8';
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([data],{type}));
      link.download='booking-report'+(excel?'.xlsx':'.csv');
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      link.click();
      exportStatus.textContent=tr('Подготовлен ')+description.trimStart();
    } catch { exportStatus.textContent=failed; }
  }
  function start() {
    if (job!==exportJob) return;
    let report;
    try { report=makeReport(filtered,el('includeNames').checked); }
    catch { finish(null,failed); return; }
    function local() {
      if (job!==exportJob) return;
      try { finish(excel ? workbook(report) : csvText(report)); }
      catch (error) { finish(null,error.message); }
    }
    const bundled=typeof localWorkerSource==='string';
    if (!excel || count<250 || !window.Worker || (!bundled && location.protocol==='file:')) return local();
    try {
      if (bundled) job.blob=URL.createObjectURL(new Blob([localWorkerSource],{type:'text/javascript'}));
      const worker=job.worker=new Worker(job.blob || 'export-worker.js?v=110');
      worker.onmessage=({data})=>finish(data.bytes,data.error);
      worker.onerror=event=>{event.preventDefault();local();};
      worker.onmessageerror=local;
      job.timer=setTimeout(()=>finish(null,failed),30000);
      // Only the report projection crosses the boundary, never the source URLs.
      worker.postMessage({report,tooLong});
    } catch { local(); }
  }
  job.timer=setTimeout(start,16);
}
el('cancelExport').onclick=cancelExport;
el('saveExcel').onclick=()=>downloadReport(true);
el('saveCsv').onclick=()=>downloadReport(false);
