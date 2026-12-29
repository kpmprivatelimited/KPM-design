/* Cosmetic staff preference only. Never changes role or server state. */
(()=>{
 const host=document.querySelector('#tab-settings > .pagehead');
 if(!document.body.classList.contains('ka-admin')||!host)return;
 const themes={v3:'Current V3',classic:'Classic Dark Green',midnight:'Midnight Dark',blue:'Corporate Blue',premium:'Premium Green & Gold',custom:'Custom Theme'};
 const defaultColor='#285D95';
 const validHex=value=>typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value);
 function contrastWithWhite(value){const rgb=value.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return 1.05/(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]+.05)}
 const safeColor=value=>validHex(value)&&contrastWithWhite(value)>=4.5;
 const own=id=>Object.prototype.hasOwnProperty.call(themes,id);
 const section=document.createElement('section');section.className='panel kpm-theme-panel';section.hidden=true;
 const title=document.createElement('h2');title.textContent='Appearance';section.append(title);
 const label=document.createElement('label');label.htmlFor='kpm-theme-choice';label.textContent='Workspace theme';
 const select=document.createElement('select');select.id='kpm-theme-choice';select.setAttribute('aria-describedby','kpm-theme-note');
 for(const [id,name] of Object.entries(themes)){const option=document.createElement('option');option.value=id;option.textContent=name;select.append(option)}
 const note=document.createElement('p');note.id='kpm-theme-note';note.textContent='This browser remembers the theme separately for Admin and Super Admin. Midnight uses a dark workspace with readable light record editors.';
 const status=document.createElement('p');status.setAttribute('role','status');status.className='kpm-theme-status';
 section.append(label,select,note,status);host.after(section);
 const custom=document.createElement('div');custom.className='kpm-theme-custom';custom.hidden=true;
 const colorLabel=document.createElement('label');colorLabel.htmlFor='kpm-theme-color';colorLabel.textContent='Primary color (HEX code)';
 const hex=document.createElement('input');hex.id='kpm-theme-color';hex.type='text';hex.maxLength=7;hex.pattern='#[0-9A-Fa-f]{6}';hex.value=defaultColor;hex.autocomplete='off';hex.spellcheck=false;hex.setAttribute('aria-describedby','kpm-theme-color-help');
 const pickerLabel=document.createElement('label');pickerLabel.htmlFor='kpm-theme-picker';pickerLabel.textContent='Choose primary color';
 const picker=document.createElement('input');picker.id='kpm-theme-picker';picker.type='color';picker.value=defaultColor;
 const preview=document.createElement('div');preview.className='kpm-theme-swatch';preview.textContent='Primary color preview';
 const help=document.createElement('p');help.id='kpm-theme-color-help';help.textContent='Use #RRGGBB (for example #285D95). The color must maintain at least 4.5:1 contrast with white text. This changes the primary accent only.';
 const applyButton=document.createElement('button');applyButton.type='button';applyButton.className='btn';applyButton.textContent='Apply custom color';
 const reset=document.createElement('button');reset.type='button';reset.className='btn light';reset.textContent='Reset custom color';
 const colorStatus=document.createElement('p');colorStatus.setAttribute('role','status');
 custom.append(colorLabel,hex,pickerLabel,picker,preview,help,applyButton,reset,colorStatus);section.append(custom);
 let role=null,color=defaultColor;
 function editColor(value){hex.value=value;if(validHex(value))picker.value=value;const ok=safeColor(value);preview.style.backgroundColor=ok?value:defaultColor;applyButton.disabled=!ok;colorStatus.textContent=ok?`Contrast ${contrastWithWhite(value).toFixed(2)}:1`:'Enter a darker valid #RRGGBB color for readable white text.'}
 function saveColor(value){if(!role||select.value!=='custom'||!safeColor(value))return;color=value.toUpperCase();document.body.style.setProperty('--kpm-custom-primary',color);editColor(color);try{localStorage.setItem('kpm.staff.color.'+role,color)}catch{};colorStatus.textContent='Custom color applied.'}
 hex.addEventListener('input',()=>editColor(hex.value));picker.addEventListener('input',()=>editColor(picker.value));applyButton.addEventListener('click',()=>saveColor(hex.value));reset.addEventListener('click',()=>saveColor(defaultColor));
 function apply(theme){
  if(!own(theme))theme='v3';
  document.body.classList.toggle('kpm-v3-staff',theme!=='classic');
  document.body.dataset.kpmStaffTheme=theme;select.value=theme;custom.hidden=theme!=='custom';if(theme==='custom'){document.body.style.setProperty('--kpm-custom-primary',color);editColor(color)}else document.body.style.removeProperty('--kpm-custom-primary');
  status.textContent=`${themes[theme]} selected.`;
 }
 function sync(){
  const user=window.KPMAuth?.getUser();
  if(user?.role!=='admin'){role=null;delete document.body.dataset.kpmStaffTheme;document.body.style.removeProperty('--kpm-custom-primary');document.body.classList.add('kpm-v3-staff');section.hidden=true;return}
  role=user.superAdmin===true?'superadmin':'admin';section.hidden=false;
  let theme='v3';color=defaultColor;try{theme=localStorage.getItem('kpm.staff.theme.'+role)||'v3';const saved=localStorage.getItem('kpm.staff.color.'+role);if(safeColor(saved))color=saved.toUpperCase()}catch{}
  apply(theme);
 }
 select.addEventListener('change',()=>{if(!role||!own(select.value))return;apply(select.value);try{localStorage.setItem('kpm.staff.theme.'+role,select.value)}catch{status.textContent+=' Preference could not be saved on this browser.'}});
 window.addEventListener('kpm-signed-in',sync);window.addEventListener('kpm-signed-out',()=>{role=null;delete document.body.dataset.kpmStaffTheme;document.body.style.removeProperty('--kpm-custom-primary');document.body.classList.add('kpm-v3-staff');section.hidden=true});sync();
})();
