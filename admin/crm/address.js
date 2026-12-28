(() => {
 'use strict';
 const keys=['street','city','district','state','pin'];
 const labels={street:'Street / Address',city:'City',district:'District',state:'State',pin:'PIN Code'};
 const validPin=pin=>/^[1-9]\d{5}$/.test(pin);
 function parse(value){
  const source=String(value??'');
  const match=source.match(/^Street \/ Address: ([\s\S]*?)\nCity: ([^\n]*)\nDistrict: ([^\n]*)\nState: ([^\n]*)\nPIN Code: ([^\n]*)$/);
  return match?Object.fromEntries(keys.map((k,i)=>[k,match[i+1]])):{street:source,city:'',district:'',state:'',pin:''};
 }
 function format(parts){
  if(!keys.some(k=>String(parts[k]??'').trim()))return '';
  return keys.map(k=>labels[k]+': '+String(parts[k]??'').trim()).join('\n');
 }
 function clean(v){return typeof v==='string'&&v.trim()&&!/^(na|n\/a|null)$/i.test(v.trim())?v.trim().slice(0,120):'';}
 async function lookup(pin){
  if(!validPin(pin))throw Error('Invalid PIN');
  const res=await fetch('https://api.postalpincode.in/pincode/'+pin,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error('Lookup unavailable');
  const [data]=await res.json();
  if(data?.Status!=='Success'||!Array.isArray(data.PostOffice))throw Error('No matches');
  const rows=data.PostOffice.filter(x=>x&&(!x.Pincode||String(x.Pincode)===pin));
  if(!rows.length)throw Error('No matches');
  return Object.fromEntries(['State','District'].map(k=>[k.toLowerCase(),[...new Set(rows.map(x=>clean(x[k])).filter(Boolean))]]));
 }
 function mount(field,value){
  const root=document.createElement('div');root.className='crm-address';
  const original=value==null?'':String(value),parts=parse(value),controls={},choices={};
  const hidden=document.createElement('input');hidden.type='hidden';hidden.dataset.field=field.id;hidden.value=original;
  const status=document.createElement('p');status.className='muted crm-address-status';status.setAttribute('role','status');status.textContent='Enter a 6-digit Indian PIN to look up State and District. Manual entry is always available.';
  for(const k of ['pin','state','district','street','city']){
   const wrap=document.createElement('div');wrap.className='field';
   const label=document.createElement('label'),input=document.createElement(k==='street'?'textarea':'input');
   input.id='record-'+field.id+(k==='pin'?'':'-'+k);label.htmlFor=input.id;label.textContent=labels[k];input.value=parts[k]??'';input.maxLength=k==='pin'?6:k==='street'?8000:120;
   if(k==='pin'){input.inputMode='numeric';input.pattern='[1-9][0-9]{5}';input.autocomplete='postal-code';}
   if(k==='state'||k==='district'){
    const list=document.createElement('datalist');list.id=input.id+'-suggestions';input.setAttribute('list',list.id);wrap.append(list);choices[k]=list;
   }
   wrap.append(label,input);root.append(wrap);controls[k]=input;
  }
  root.append(status,hidden);
  let changed=false,sequence=0,timer,manual=new Set();
  const sync=()=>{hidden.value=changed?format(Object.fromEntries(keys.map(k=>[k,controls[k].value]))):original;
   const any=keys.some(k=>controls[k].value.trim());
   // Existing unstructured addresses can be saved without forced conversion.
   controls.street.setCustomValidity(field.required&&!any?'Enter an address.':'');
  };
  for(const k of keys)controls[k].addEventListener('input',()=>{changed=true;if(k==='state'||k==='district')manual.add(k);sync();});
  controls.pin.addEventListener('input',()=>{
   const n=++sequence;clearTimeout(timer);manual.clear();controls.pin.value=controls.pin.value.replace(/\D/g,'').slice(0,6);
   for(const k of ['state','district']){controls[k].value='';choices[k].replaceChildren();}
   sync();const pin=controls.pin.value;
   if(!validPin(pin)){status.textContent='Enter a valid six-digit PIN or fill the address manually.';return;}
   status.textContent='Looking up State and District…';
   timer=setTimeout(async()=>{
    try{
     const data=await lookup(pin);
     if(n!==sequence||pin!==controls.pin.value||!root.isConnected)return;
     for(const k of ['state','district']){
      choices[k].replaceChildren(...data[k].map(x=>new Option(x,x)));
      if(!manual.has(k)&&data[k].length===1)controls[k].value=data[k][0];
     }
     status.textContent='Check State and District; choose or enter manually if needed.';sync();
    }catch{if(n===sequence&&root.isConnected){status.textContent='PIN lookup unavailable. Enter State and District manually.';sync();}}
   },350);
  });
  sync();return root;
 }
 window.KPMCRMAddress={mount,parse,format,lookup};
})();
