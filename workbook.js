if (typeof module!=='undefined') var tr=require('./locale').tr;
// A small, text-only OOXML workbook. ZIP compression runs locally through fflate.
function workbook(report,tooLong=tr('В Excel не помещается длинное значение. Скройте названия или скачайте CSV.')) {
  const pack=typeof module==='undefined' ? fflate : require('./vendor/fflate-0.8.4');
  const files={};
  const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const types='application/vnd.openxmlformats-officedocument.spreadsheetml.';
  function put(path,xml) { files[path]=pack.strToU8('<?xml version="1.0" encoding="UTF-8"?>'+xml); }
  function xmlText(s) {
    if (s.length>32767) throw Error(tooLong);
    return s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,' ')
      .replace(/_x([0-9a-f]{4})_/gi,'_x005F_x$1_')
      .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  }
  const each=fn=>report.map((sheet,i)=>fn(i+1,sheet)).join('');
  const relationships=body=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+body+'</Relationships>';
  put('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
    '<Default Extension="xml" ContentType="application/xml"/>'+
    '<Override PartName="/xl/workbook.xml" ContentType="'+types+'sheet.main+xml"/>'+
    '<Override PartName="/xl/styles.xml" ContentType="'+types+'styles+xml"/>'+
    each(n=>'<Override PartName="/xl/worksheets/sheet'+n+'.xml" ContentType="'+types+'worksheet+xml"/>')+'</Types>');
  put('_rels/.rels',relationships('<Relationship Id="main" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/>'));
  put('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+
    each((n,s)=>'<sheet name="'+s.name+'" sheetId="'+n+'" r:id="r'+n+'"/>')+'</sheets></workbook>');
  put('xl/_rels/workbook.xml.rels',relationships(
    each(n=>'<Relationship Id="r'+n+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+n+'.xml"/>')+
    '<Relationship Id="styles" Type="'+rel+'/styles" Target="styles.xml"/>'));
  put('xl/styles.xml',`<styleSheet xmlns="${main}">
    <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
    <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF394DCC"/><bgColor indexed="64"/></patternFill></fill></fills>
    <borders count="1"><border/></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="2"><xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf xfId="0" fontId="1" fillId="2" borderId="0" numFmtId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  report.forEach(({head,rows,widths},i)=>{
    const col=j=>(j>=26 ? col(Math.floor(j/26)-1) : '')+String.fromCharCode(65+j%26);
    const cols=widths.map((w,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+w+'" customWidth="1"/>').join('');
    const data=(head ? [head,...rows] : rows).map((row,r)=>{
      const cells=row.map((v,j)=>{
        const ref=col(j)+(r+1);
        return typeof v==='number' ? '<c r="'+ref+'"><v>'+v+'</v></c>' :
          '<c r="'+ref+'" s="'+(r || !head?0:1)+'" t="inlineStr"><is><t xml:space="preserve">'+xmlText(v)+'</t></is></c>';
      }).join('');
      return '<row r="'+(r+1)+'"'+(r || !head?'':' ht="24" customHeight="1"')+'>'+cells+'</row>';
    }).join('');
    put('xl/worksheets/sheet'+(i+1)+'.xml','<worksheet xmlns="'+main+'">'+
      (head?'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>':'')+
      '<cols>'+cols+'</cols><sheetData>'+data+'</sheetData>'+
      (head && rows.length?'<autoFilter ref="A1:'+col(head.length-1)+(rows.length+1)+'"/>':'')+'</worksheet>');
  });
  return pack.zipSync(files,{level:1,mtime:new Date(2026,0,1)});
}
if (typeof module!=='undefined') module.exports={workbook};
