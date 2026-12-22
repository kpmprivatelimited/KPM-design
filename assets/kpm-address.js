(() => {
 'use strict';
 const valid=pin=>/^[1-9]\d{5}$/.test(pin);
 const clean=v=>typeof v==='string'&&!/^(na|n\/a|null)$/i.test(v.trim())?v.trim().slice(0,120):'';
 const unique=(rows,key)=>[...new Set(rows.map(r=>clean(r[key])).filter(Boolean))];
 async function read(url){
  const response=await fetch(url,{referrerPolicy:'no-referrer',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw Error('Lookup unavailable');
  return response.json();
 }
 async function postal(pin){
  if(!valid(pin))throw Error('Invalid PIN');
  const [data]=await read('https://api.postalpincode.in/pincode/'+pin);
  if(data?.Status!=='Success'||!Array.isArray(data.PostOffice))throw Error('No matches');
  const offices=data.PostOffice.filter(r=>r&&(!r.Pincode||String(r.Pincode)===pin));
  if(!offices.length)throw Error('No matches');
  const blocks=unique(offices,'Block');
  return {state:unique(offices,'State'),district:unique(offices,'District'),village:unique(offices,'Name'),city:blocks.length===1?blocks[0]:''};
 }
 function attach(pin,status,apply){
  let run=0,timer;
  const find=document.createElement('button');
  find.type='button';find.className='kpm-locate';find.textContent='Use my location';
  const explanation=document.createElement('small');
  explanation.textContent='Optional. Shares your location with BigDataCloud to suggest your area and PIN. You can enter them manually.';
  const tools=document.createElement('div');
  tools.className='location-tools';tools.append(find,explanation);
  const reset=()=>{run++;clearTimeout(timer);find.disabled=false};
  async function lookup(geo){
   const n=++run,value=pin.value;
   if(!valid(value)){
    if(geo)apply(null,geo);
    status.textContent=geo?'Check your area and enter the six-digit PIN.':'Enter a six-digit PIN code.';
    return;
   }
   status.textContent='Looking up PIN code…';
   try{
    const data=await postal(value);
    if(run!==n||pin.value!==value||!pin.isConnected)return;
    apply(data,geo);
    status.textContent='PIN code found · '+[...data.district,...data.state].join(', ')+'. '+(data.village.length>1?'Check the correct post office.':'Check the address before continuing.');
   }catch{
    if(run!==n||pin.value!==value||!pin.isConnected)return;
    status.textContent='Postal lookup unavailable. Check the PIN and enter any missing details manually.';
   }
  }
  pin.addEventListener('input',()=>{
   reset();
   pin.value=pin.value.replace(/\D/g,'').slice(0,6);
   apply(null);
   status.textContent=valid(pin.value)?'Looking up PIN code…':'Enter a six-digit PIN code.';
   if(valid(pin.value))timer=setTimeout(()=>lookup(),300);
  });
  find.onclick=async()=>{
   reset();
   const n=run;
   find.disabled=true;status.textContent='Finding your area…';
   try{
    if(!navigator.geolocation)throw Error();
    const {coords}=await new Promise((ok,fail)=>navigator.geolocation.getCurrentPosition(ok,fail,{timeout:12000,maximumAge:0,enableHighAccuracy:true}));
    if(run!==n||!pin.isConnected)return;
    const data=await read('https://api.bigdatacloud.net/data/reverse-geocode-client?'+new URLSearchParams({latitude:coords.latitude,longitude:coords.longitude,localityLanguage:'en'}));
    if(run!==n||!pin.isConnected)return;
    if(data.countryCode!=='IN')throw Error();
    const areas=data.localityInfo?.administrative||[];
    const district=areas.find(x=>/district/i.test(x.description||''))?.name;
    const geo={city:clean(data.city),state:clean(data.principalSubdivision),district:clean(district),village:clean(data.locality)};
    pin.value=valid(data.postcode)?data.postcode:'';
    // Notify the fee calculator without triggering a second address lookup.
    pin.dispatchEvent(new Event('kpm-located'));
    apply(null,geo);
    await lookup(geo);
   }catch(e){
    if(run===n)status.textContent=e?.code===1?'Location permission declined. Enter your PIN instead.':'Location unavailable. Enter your PIN instead.';
   }finally{find.disabled=false}
  };
  return {tools,reset,lookup};
 }
 function addressForm(form){
  const fields=form.elements,info=document.createElement('p'),choices=document.createElement('datalist');
  choices.id='areas-'+crypto.randomUUID();
  fields.village.setAttribute('list',choices.id);
  info.setAttribute('role','status');
  const edited=new Set();
  for(const key of ['state','district','village','city'])fields[key].addEventListener('input',()=>edited.add(key));
  const binding=attach(fields.pin,info,(data,geo)=>{
   if(!data)edited.clear();
   choices.replaceChildren(...(data?.village||[]).map(name=>new Option(name,name)));
   for(const key of ['state','district','village']){
    const values=data?.[key]||[];
    if(!edited.has(key))fields[key].value=values.length===1?values[0]:geo?.[key]||'';
   }
   if(!edited.has('city'))fields.city.value=geo?.city||data?.city||'';
  });
  form.prepend(binding.tools,info,choices);
 }
 window.KPMAddress={attach,addressForm};
})();
