/* The release owner must set a verified future full Indian calendar day here.
   Null deliberately leaves all issued invoices on their original logo.
   Never derive historical branding from the browser clock or an editable date. */
(()=>{
 'use strict';
 const CUTOVER_IST_DATE="2026-12-30";
 const validIstDate=value=>{
  if(typeof value!=='string'||!(/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/).test(value))return false;
  const time=new Date(value+'T00:00:00.000Z');
  return Number.isFinite(time.getTime())&&time.toISOString().slice(0,10)===value;
 };
 const issuedVariant=(kind,assignedDate,cutover=CUTOVER_IST_DATE)=>
  kind==='invoice'&&validIstDate(cutover)&&validIstDate(assignedDate)&&assignedDate>=cutover?'wide':'legacy';
 const studioVariant=(kind,imported,cutover=CUTOVER_IST_DATE)=>{
  if(kind!=='kpm')return 'none';
  // Fresh Studio drafts are a preview, not issued invoice documents.
  if(!imported)return 'wide';
  // Existing/imported drafts cannot silently acquire new branding from an
  // editable display date. Only Marketplace's immutable assignment qualifies.
  return imported.source==='Marketplace order'&&typeof imported.invoiceNumber==='string'&&imported.invoiceNumber.trim()
   ?issuedVariant('invoice',imported.invoiceDate,cutover):'legacy';
 };
 window.KPMInvoiceLogo=Object.freeze({issuedVariant,studioVariant});
})();
