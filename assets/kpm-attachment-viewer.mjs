// Attachment bytes stay in memory. Never navigate to an uploaded file or insert
// its HTML. This module receives no credentials or remote storage identifiers.
const element=(tag,value)=>{
  const node=document.createElement(tag);
  if(value!==undefined)node.textContent=value;
  return node;
};
function button(label,action){
  const node=element('button',label);
  node.type='button';
  node.onclick=action;
  return node;
}

async function pdfPreview({blob,content,tools,hint,signal}){
  const pdf=await import('./vendor/pdfjs/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.min.mjs',import.meta.url).href;
  const data=await blob.arrayBuffer();
  signal.throwIfAborted();
  const task=pdf.getDocument({data,isEvalSupported:false,enableXfa:false,useWasm:false,
    maxImageSize:25000000,canvasMaxAreaInBytes:32000000});
  signal.addEventListener('abort',()=>task.destroy().catch(()=>{}),{once:true});
  const doc=await task.promise;
  signal.throwIfAborted();
  let number=1,zoom=1;
  const previous=button('Previous',()=>draw(number-1));
  const next=button('Next',()=>draw(number+1));
  const position=element('span');
  position.setAttribute('aria-live','polite');
  const enlarge=button('Zoom in',()=>{zoom=zoom===1?2:1;draw(number)});
  tools.append(previous,position,next,enlarge);
  async function draw(target){
    previous.disabled=next.disabled=enlarge.disabled=true;
    number=target;
    position.textContent=number+' / '+doc.numPages;
    enlarge.textContent=zoom===1?'Zoom in':'Fit width';
    try{
      const page=await doc.getPage(target);
      signal.throwIfAborted();
      const base=page.getViewport({scale:1});
      const width=Math.max(220,content.clientWidth-24)*zoom;
      const scale=Math.min(width*2/base.width,3600/Math.max(base.width,base.height),
        Math.sqrt(6000000/(base.width*base.height)));
      const view=page.getViewport({scale});
      const canvas=element('canvas');
      canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
      canvas.style.width=width+'px';canvas.style.maxWidth='none';
      canvas.setAttribute('aria-label','PDF page '+number);
      await page.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;
      page.cleanup();
      if(!signal.aborted){content.replaceChildren(canvas);content.scrollTo(0,0)}
    }catch{
      if(!signal.aborted)content.replaceChildren(element('p','This PDF page could not be displayed. Try Download.'));
    }finally{
      previous.disabled=number<=1;next.disabled=number>=doc.numPages;enlarge.disabled=false;
    }
  }
  hint.textContent='PDF';
  await draw(1);
}

// Only read the specific text parts needed from an Office ZIP. Bound both
// compressed input and expanded output, including archives with false sizes.
async function officeParts(blob,signal){
  const data=new Uint8Array(await blob.arrayBuffer());
  const view=new DataView(data.buffer);
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  let end=data.length-22;
  while(end>=Math.max(0,data.length-65557)&&u32(end)!==0x06054b50)end--;
  if(end<0||u32(end)!==0x06054b50||u16(end+10)>2048)throw Error();
  const parts=new Map();
  let pos=u32(end+16);
  for(let i=0;i<u16(end+10);i++){
    if(u32(pos)!==0x02014b50)throw Error();
    const name=decode(data.subarray(pos+46,pos+46+u16(pos+28)));
    if(/^(word\/document|xl\/(sharedStrings|worksheets\/sheet\d+))\.xml$/.test(name)){
      parts.set(name,{offset:u32(pos+42),size:u32(pos+20),length:u32(pos+24),method:u16(pos+10)});
    }
    pos+=46+u16(pos+28)+u16(pos+30)+u16(pos+32);
  }
  const xml=async name=>{
    const {offset,size,length,method}=parts.get(name);
    if(length>3*1024*1024||u32(offset)!==0x04034b50||![0,8].includes(method))throw Error();
    const start=offset+30+u16(offset+26)+u16(offset+28);
    if(start+size>end)throw Error();
    let stream=blob.slice(start,start+size).stream();
    if(method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
    const bytes=new Uint8Array(length),reader=stream.getReader();
    let n=0;
    try{
      while(true){
        signal.throwIfAborted();
        const {value,done}=await reader.read();
        if(done)break;
        bytes.set(value,n);n+=value.length;
      }
    }finally{await reader.cancel().catch(()=>{})}
    if(n!==length)throw Error();
    const raw=decode(bytes);
    if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error();
    const doc=new DOMParser().parseFromString(raw,'application/xml');
    if(doc.querySelector('parsererror'))throw Error();
    return doc;
  };
  return {parts,xml};
}
const nodes=(root,tag)=>Array.from(root.getElementsByTagNameNS('*',tag));
const valueOf=root=>nodes(root,'t').map(n=>n.textContent).join('');
async function officePreview({blob,signal,content,hint,tools},ext){
  const {parts,xml}=await officeParts(blob,signal);
  if(ext==='docx'){
    const doc=await xml('word/document.xml');
    const text=nodes(doc,'p').map(valueOf).join('\n');
    if(!text.trim())throw Error();
    hint.textContent='Word · Text only';
    content.replaceChildren(element('pre',text));
    return;
  }
  const sheets=[...parts.keys()].filter(key=>key.startsWith('xl/worksheets/')).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  if(!sheets.length)throw Error();
  const shared=parts.has('xl/sharedStrings.xml')?nodes(await xml('xl/sharedStrings.xml'),'si').map(valueOf):[];
  const picker=element('select');
  picker.setAttribute('aria-label','Worksheet');
  sheets.forEach((path,i)=>picker.add(new Option('Sheet '+(i+1),path)));
  if(sheets.length>1)tools.append(picker);
  async function draw(){
    picker.disabled=true;
    try{
      const sheet=await xml(picker.value);
      const rows=nodes(sheet,'row');
      const table=element('table');
      const header=element('tr');header.append(element('th','#'));table.append(header);
      let width=0;
      for(const row of rows.slice(0,200)){
        const tr=element('tr');
        tr.append(element('th',row.getAttribute('r')||table.rows.length));
        let col=0;
        for(const cell of nodes(row,'c')){
          const ref=cell.getAttribute('r')||'';
          const column=ref.match(/^[A-Z]+/)?.[0];
          if(column&&column.length>1)continue;
          const index=column?column.charCodeAt(0)-65:col;
          if(index>=26||index<col)continue;
          while(col<index){tr.append(element('td'));col++}
          const raw=nodes(cell,'v')[0]?.textContent||'';
          const type=cell.getAttribute('t');
          const value=type==='s'?(shared[Number(raw)]??''):type==='inlineStr'?valueOf(cell):raw;
          tr.append(element('td',value.slice(0,1000)));col++;
        }
        width=Math.max(width,col);table.append(tr);
      }
      for(let i=0;i<width;i++)header.append(element('th',String.fromCharCode(65+i)));
      content.replaceChildren(table);content.scrollTo(0,0);
      hint.textContent='Values only · Up to 200 rows, columns A–Z';
    }catch{
      content.replaceChildren(element('p','This worksheet cannot be previewed. Try Download.'));
    }finally{picker.disabled=false}
  }
  picker.onchange=draw;
  await draw();
}

export async function show(context){
  const {blob,name,content,hint,signal}=context;
  const ext=name.split('.').pop().toLowerCase();
  if(ext==='pdf')return pdfPreview(context);
  if(ext==='docx'||ext==='xlsx')return officePreview(context,ext);
  if(ext==='txt'||ext==='csv'){
    const limit=256*1024;
    const text=await blob.slice(0,limit).text();
    signal.throwIfAborted();
    content.replaceChildren(element('pre',text));
    if(blob.size>limit)hint.textContent='Showing first 256 KB';
    return;
  }
  const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
  const starts=(...bytes)=>bytes.every((b,i)=>head[i]===b);
  let type;
  if(ext==='png'&&starts(137,80,78,71,13,10,26,10))type='image/png';
  if(['jpg','jpeg'].includes(ext)&&starts(255,216,255))type='image/jpeg';
  if(ext==='webp'&&starts(82,73,70,70)&&String.fromCharCode(...head.slice(8))==='WEBP')type='image/webp';
  if(!type)throw Error();
  signal.throwIfAborted();
  const url=URL.createObjectURL(blob.slice(0,blob.size,type));
  signal.addEventListener('abort',()=>URL.revokeObjectURL(url),{once:true});
  const img=element('img');img.alt=name;img.src=url;
  img.onclick=()=>img.classList.toggle('kpm-full');
  await img.decode();
  signal.throwIfAborted();
  content.replaceChildren(img);
  hint.textContent='Tap image to zoom';
}
