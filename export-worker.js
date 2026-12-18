// The offline build includes the two local dependencies in the worker itself.
if (typeof workbook==='undefined') importScripts('vendor/fflate-0.8.4.js','workbook.js?v=120');
self.onmessage=({data})=>{
  try {
    const bytes=workbook(data.report,data.tooLong);
    self.postMessage({bytes},[bytes.buffer]);
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
