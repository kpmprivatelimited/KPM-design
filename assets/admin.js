// Shared shortcuts use the original navigation buttons and their permission checks.
(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const menu=$('ka-sections'), input=menu.querySelector('input'), list=menu.querySelector('nav');
  const links=[...document.querySelectorAll('.shell > aside .nav :is(button,a)')];
  const signedIn=()=>window.KPMAuth?.getUser()?.role==='admin';
  for(const b of document.querySelectorAll('.ka-tasks [data-go="payments"],.ka-tasks [data-go="delivery"]')){
    b.addEventListener('click',()=>{
      $('tab-'+b.dataset.go).querySelector('[data-live]').dataset.review='1';
    },true);
  }
  function current(){
    for(const button of links){
      if(button.classList.contains('active')){
        $('ka-current').textContent=button.textContent;
        button.setAttribute('aria-current','page');
      }else button.removeAttribute('aria-current');
    }
  }
  new MutationObserver(current).observe(document.querySelector('.shell > aside .nav'),{subtree:true,attributes:true,attributeFilter:['class']});
  current();
  function identity(){
    const user=window.KPMAuth?.getUser();
    const name=user?.name||user?.username||'';
    $('ka-name').textContent=name;
    $('ka-initials').textContent=name.split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
    $('ka-date').textContent=new Date().toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'});
  }
  identity();
  window.addEventListener('kpm-signed-in',identity);
  window.addEventListener('kpm-signed-out',()=>{
    menu.close();list.replaceChildren();identity();
    for(const key of ['products','customers','partners'])adminSummary(key);
    $('ka-partners').textContent='';
  });
  function filter(){
    const query=input.value.trim().toLowerCase();
    list.replaceChildren();
    for(const link of links){
      if(link.hidden||link.style.display==='none'||link.disabled||!link.textContent.toLowerCase().includes(query))continue;
      const item=document.createElement('button');
      item.append(link.querySelector('svg').cloneNode(true),link.textContent);
      item.onclick=()=>{
        menu.close();
        if(signedIn()&&!link.hidden&&link.style.display!=='none')link.click();
      };
      list.append(item);
    }
    menu.querySelector('p').hidden=!!list.childElementCount;
  }
  function openMenu(){
    if(!signedIn()||document.querySelector('dialog[open]'))return;
    input.value='';filter();menu.showModal();
    if(matchMedia('(min-width:901px)').matches)input.focus();
  }
  input.oninput=filter;
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();list.firstElementChild?.click()}};
  menu.querySelector('.panel-head button').onclick=()=>menu.close();
  document.querySelectorAll('.ka-menu,.ka-find').forEach(b=>b.onclick=openMenu);
  document.querySelectorAll('.ka-signout').forEach(b=>b.onclick=()=>{
    menu.close();document.querySelector('header.top .kpm-header-logout')?.click();
  });
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&signedIn()){
      e.preventDefault();openMenu();
    }
  });
  // Retain table semantics while providing the column names beside stacked values.
  for(const table of document.querySelectorAll('.shell > main .tab:not(#tab-support):not(#tab-login-monitor) table')){
    if(!table.tHead||table.tHead.rows.length!==1)continue;
    const headings=Array.from(table.tHead.rows[0].cells,c=>c.textContent.trim());
    table.classList.add('ka-stack');
    const label=row=>{
      if(row?.cells.length===headings.length)
        Array.from(row.cells).forEach((cell,j)=>cell.dataset.column=headings[j]);
    };
    for(const body of table.tBodies){
      Array.from(body.rows).forEach(label);
      new MutationObserver(changes=>{
        for(const change of changes)for(const node of change.addedNodes)if(node.tagName==='TR')label(node);
      }).observe(body,{childList:true});
    }
  }
})();
