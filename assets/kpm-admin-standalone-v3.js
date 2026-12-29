/* Read existing browser-only staff appearance choice. Screen CSS only. */
(()=>{const body=document.body;if(!body.matches('.ka-tool:is(.ka-crm,.ka-integrations,.ka-invoices)'))return;
 const themes=['v3','classic','midnight','blue','premium','custom'];
 const safe=value=>{if(!/^#[0-9a-f]{6}$/i.test(value||''))return false;const rgb=value.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return 1.05/(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]+.05)>=4.5};
 function sync(){const u=window.KPMAuth?.getUser?.();body.classList.remove('kpm-standalone-v3');delete body.dataset.kpmStandRole;delete body.dataset.kpmStandTheme;body.style.removeProperty('--stand-custom');if(u?.role!=='admin')return;
  const role=u.superAdmin===true?'superadmin':'admin';let theme='v3',color='#285D95';try{const saved=localStorage.getItem('kpm.staff.theme.'+role),hex=localStorage.getItem('kpm.staff.color.'+role);if(themes.includes(saved))theme=saved;if(safe(hex))color=hex}catch{}body.dataset.kpmStandRole=role;body.dataset.kpmStandTheme=theme;if(theme!=='classic')body.classList.add('kpm-standalone-v3');if(theme==='custom')body.style.setProperty('--stand-custom',color)}
 window.addEventListener('kpm-signed-in',sync);window.addEventListener('kpm-signed-out',sync);sync();
})();
