// ================================================================
// CORE.JS — Constants, Default Data, Helpers
// CashBook Pro — Accounting System
// ================================================================

// ---- HELPERS ----
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function todayStr() { return new Date().toISOString().split('T')[0]; }
function fmtDate(d) { if(!d) return '—'; try { return new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}); } catch{return d;} }
function fmtNum(n, dec=2) { return (parseFloat(n)||0).toLocaleString('en-IN',{minimumFractionDigits:dec,maximumFractionDigits:dec}); }
function fmtMoney(n) { const v=parseFloat(n)||0; return '₹'+Math.abs(v).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function roundTo(n, d=2) { return Math.round((parseFloat(n)||0)*Math.pow(10,d))/Math.pow(10,d); }
function monthNames() { return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; }
function fiscalYear(date) { const d=new Date(date||Date.now()); const y=d.getFullYear(); return d.getMonth()>=3?`${y}-${y+1}`:`${y-1}-${y}`; }
function fyStart() { const now=new Date(); return now.getMonth()>=3?`${now.getFullYear()}-04-01`:`${now.getFullYear()-1}-04-01`; }
function showToast(msg, type='') { const t=document.getElementById('toast'); if(!t) return; t.textContent=msg; t.className='toast '+type; setTimeout(()=>t.classList.add('show'),10); setTimeout(()=>t.classList.remove('show'),3000); }
function openModal(id)  { const e=document.getElementById(id); if(e) e.classList.add('active'); }
function closeModal(id) { const e=document.getElementById(id); if(e) e.classList.remove('active'); }
function confirmAction(msg, cb) { document.getElementById('confirmMsg').textContent=msg; document.getElementById('confirmOkBtn').onclick=()=>{closeModal('confirmModal');cb();}; openModal('confirmModal'); }
function dload(name, type, content) { const b=new Blob([content],{type}); const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=name; a.click(); URL.revokeObjectURL(a.href); }

function formatAIText(text) {
  if (!text) return '';
  // If it's already HTML (contains tags), just clean up extra newlines
  if (text.includes('<') && text.includes('>')) {
    return text.trim().replace(/\n\s*\n/g, '\n').replace(/\n/g, ' ');
  }
  // Otherwise treat as markdown
  let html = text
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.*?)\*/g, '<i>$1</i>')
    .replace(/\n/g, '<br>');
  return html;
}

// ---- PRINT ----
 function printWindow(html, title='Report') {
  const w=window.open('','_blank');
  w.document.write(`<!DOCTYPE html><html><head><title>${title}</title><style>
    :root { --primary: #4f46e5; --green: #059669; --red: #dc2626; --text: #1e293b; --text-light: #64748b; }
    *{box-sizing:border-box;margin:0;padding:0;} 
    body{font-family:'Segoe UI', Roboto, Helvetica, Arial, sans-serif;font-size:11px;padding:25px;color:var(--text);line-height:1.4;background:#fdfdfd;}
    h1{font-size:20px;margin-bottom:2px;color:var(--primary);} 
    h2{font-size:14px;color:var(--text-light);margin-bottom:12px;font-weight:400;}
    h3{font-size:13px;margin:15px 0 6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;color:var(--text);}
    table{width:100%;border-collapse:collapse;margin-bottom:16px;background:#fff;}
    th{background:#f8fafc;border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:10px;font-weight:700;text-transform:uppercase;color:var(--text-light);}
    td{border:1px solid #e2e8f0;padding:7px 10px;font-size:11px;vertical-align:top;}
    .tr{text-align:right;} .tc{text-align:center;} .bold{font-weight:700;} .bg{background:#f8fafc;}
    .red{color:var(--red);} .grn{color:var(--green);} .blue{color:var(--primary);}
    .hdr{display:flex;justify-content:space-between;border-bottom:3px solid var(--primary);padding-bottom:12px;margin-bottom:20px;}
    .logo{font-size:22px;font-weight:900;color:var(--primary);letter-spacing:-0.5px;}
    .hdr-sub{font-size:10px;color:var(--text-light);margin-top:2px;}
    .sum{display:flex;gap:15px;margin-bottom:20px;flex-wrap:wrap;}
    .sum-box{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:12px 18px;text-align:center;min-width:120px;box-shadow:0 1px 3px rgba(0,0,0,0.05);}
    .sum-val{font-size:18px;font-weight:800;color:var(--text);} .sum-lbl{font-size:10px;color:var(--text-light);margin-top:3px;text-transform:uppercase;letter-spacing:0.5px;}
    .section{margin-bottom:24px;} .divider{border-top:2px solid #e2e8f0;margin:12px 0;}
    .footer{margin-top:40px;padding-top:10px;border-top:1px solid #eee;font-size:9px;color:var(--text-light);display:flex;justify-content:space-between;}
    @media print{
      body{padding:0;background:#fff;}
      button{display:none!important;}
      .sum-box{box-shadow:none;border:1px solid #ddd;}
      table{page-break-inside:auto;} tr{page-break-inside:avoid;page-break-after:auto;}
    }
  </style></head><body>
  ${html}
  <div class="footer"><div>Generated by CashBook Pro</div><div>Printed on ${new Date().toLocaleString()}</div></div>
  <br><button onclick="window.print()" style="padding:10px 24px;background:#1e293b;color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:700;margin-top:12px;box-shadow:0 4px 12px rgba(0,0,0,0.2);">🖨️ Print / Save PDF</button>
  </body></html>`);
  w.document.close();
}

// ---- ACCOUNT GROUPS (Nature: Asset/Liability/Income/Expense) ----
const GROUPS = [
  // Capital & Reserves
  { id:'g_cap',   name:'Capital Account',     nature:'Liability', parent:null, isSystem:true },
  { id:'g_res',   name:'Reserves & Surplus',  nature:'Liability', parent:null, isSystem:true },
  // Liabilities
  { id:'g_clib',  name:'Current Liabilities', nature:'Liability', parent:null, isSystem:true },
  { id:'g_cred',  name:'Sundry Creditors',    nature:'Liability', parent:'g_clib', isSystem:true },
  { id:'g_tax',   name:'Duties & Taxes',      nature:'Liability', parent:'g_clib', isSystem:true },
  { id:'g_loans', name:'Loans (Liability)',    nature:'Liability', parent:null, isSystem:true },
  { id:'g_prov',  name:'Provisions',          nature:'Liability', parent:null, isSystem:true },
  // Assets
  { id:'g_fixed', name:'Fixed Assets',        nature:'Asset',     parent:null, isSystem:true },
  { id:'g_curr',  name:'Current Assets',      nature:'Asset',     parent:null, isSystem:true },
  { id:'g_deb',   name:'Sundry Debtors',      nature:'Asset',     parent:'g_curr', isSystem:true },
  { id:'g_cash',  name:'Cash in Hand',        nature:'Asset',     parent:'g_curr', isSystem:true },
  { id:'g_bank',  name:'Bank Accounts',       nature:'Asset',     parent:'g_curr', isSystem:true },
  { id:'g_stock', name:'Stock in Hand',       nature:'Asset',     parent:'g_curr', isSystem:true },
  { id:'g_loans_a',name:'Loans & Advances (Asset)', nature:'Asset', parent:null, isSystem:true },
  { id:'g_invest',name:'Investments',         nature:'Asset',     parent:null, isSystem:true },
  { id:'g_misc_a',name:'Misc. Expenses (Asset)',nature:'Asset',   parent:null, isSystem:true },
  // Income
  { id:'g_sales', name:'Sales Accounts',      nature:'Income',    parent:null, isSystem:true },
  { id:'g_dinc',  name:'Direct Incomes',      nature:'Income',    parent:null, isSystem:true },
  { id:'g_iinc',  name:'Indirect Incomes',    nature:'Income',    parent:null, isSystem:true },
  // Expenses
  { id:'g_pur',   name:'Purchase Accounts',   nature:'Expense',   parent:null, isSystem:true },
  { id:'g_dexp',  name:'Direct Expenses',     nature:'Expense',   parent:null, isSystem:true },
  { id:'g_iexp',  name:'Indirect Expenses',   nature:'Expense',   parent:null, isSystem:true },
  { id:'g_mfg',   name:'Manufacturing Expenses',nature:'Expense', parent:null, isSystem:true },
];

// ---- DEFAULT LEDGERS (created for each new company) ----
function defaultLedgers(cid) {
  return [
    { id:cid+'_cash',    cid, name:'Cash',             groupId:'g_cash',  openBal:0, type:'Dr', isSystem:true },
    { id:cid+'_capital', cid, name:'Capital Account',  groupId:'g_cap',   openBal:0, type:'Cr', isSystem:true },
    { id:cid+'_pur',     cid, name:'Purchase Account', groupId:'g_pur',   openBal:0, type:'Dr', isSystem:true },
    { id:cid+'_sales',   cid, name:'Sales Account',    groupId:'g_sales', openBal:0, type:'Cr', isSystem:true },
    { id:cid+'_stock',   cid, name:'Stock in Hand',    groupId:'g_stock', openBal:0, type:'Dr', isSystem:true },
    { id:cid+'_pl',      cid, name:'Profit & Loss A/c',groupId:'g_res',   openBal:0, type:'Cr', isSystem:true },
    // GST
    { id:cid+'_icgst',   cid, name:'Input CGST',       groupId:'g_tax',   openBal:0, type:'Dr', isSystem:true },
    { id:cid+'_isgst',   cid, name:'Input SGST',       groupId:'g_tax',   openBal:0, type:'Dr', isSystem:true },
    { id:cid+'_iigst',   cid, name:'Input IGST',       groupId:'g_tax',   openBal:0, type:'Dr', isSystem:true },
    { id:cid+'_ocgst',   cid, name:'Output CGST',      groupId:'g_tax',   openBal:0, type:'Cr', isSystem:true },
    { id:cid+'_osgst',   cid, name:'Output SGST',      groupId:'g_tax',   openBal:0, type:'Cr', isSystem:true },
    { id:cid+'_oigst',   cid, name:'Output IGST',      groupId:'g_tax',   openBal:0, type:'Cr', isSystem:true },
    // Common expenses
    { id:cid+'_rent',    cid, name:'Rent',             groupId:'g_iexp',  openBal:0, type:'Dr', isSystem:false },
    { id:cid+'_salary',  cid, name:'Salary',           groupId:'g_iexp',  openBal:0, type:'Dr', isSystem:false },
    { id:cid+'_disc',    cid, name:'Discount Allowed', groupId:'g_iexp',  openBal:0, type:'Dr', isSystem:false },
    { id:cid+'_discrec', cid, name:'Discount Received',groupId:'g_iinc',  openBal:0, type:'Cr', isSystem:false },
  ];
}

// ---- VOUCHER TYPES ----
const VTYPES = {
  RECEIPT:  { code:'REC', label:'Receipt',  prefix:'REC', icon:'📥', color:'#059669' },
  PAYMENT:  { code:'PAY', label:'Payment',  prefix:'PAY', icon:'📤', color:'#dc2626' },
  JOURNAL:  { code:'JNL', label:'Journal',  prefix:'JNL', icon:'📋', color:'#7c3aed' },
  CONTRA:   { code:'CON', label:'Contra',   prefix:'CON', icon:'🔄', color:'#0891b2' },
  SALES:    { code:'SAL', label:'Sales',    prefix:'SAL', icon:'🧾', color:'#4f46e5' },
  PURCHASE: { code:'PUR', label:'Purchase', prefix:'PUR', icon:'📦', color:'#d97706' },
  CRNOTE:   { code:'CRN', label:'Credit Note', prefix:'CRN', icon:'↩️', color:'#0891b2' },
  DRNOTE:   { code:'DRN', label:'Debit Note',  prefix:'DRN', icon:'↪️', color:'#9333ea' },
};

// ---- GST RATES ----
const GST_RATES = [0, 0.1, 0.25, 1.5, 3, 5, 12, 18, 28];

// ---- JEWELLERY HSN CODES ----
const HSN_COMMON = [
  {code:'7113', desc:'Jewellery of precious metal (Gold, Silver)'},
  {code:'7114', desc:'Articles of precious metal'},
  {code:'7115', desc:'Other articles of precious metal'},
  {code:'7116', desc:'Articles of natural/cultured pearls'},
  {code:'7117', desc:'Imitation jewellery'},
  {code:'7118', desc:'Coin (Gold/Silver)'},
  {code:'4011', desc:'Rubber / Moulded'},
  {code:'9999', desc:'Miscellaneous / Services'},
];

// ---- INDIAN STATES ----
const STATES = [
  {name:'Andhra Pradesh',code:'37'},{name:'Arunachal Pradesh',code:'12'},{name:'Assam',code:'18'},
  {name:'Bihar',code:'10'},{name:'Chhattisgarh',code:'22'},{name:'Goa',code:'30'},
  {name:'Gujarat',code:'24'},{name:'Haryana',code:'06'},{name:'Himachal Pradesh',code:'02'},
  {name:'Jharkhand',code:'20'},{name:'Karnataka',code:'29'},{name:'Kerala',code:'32'},
  {name:'Madhya Pradesh',code:'23'},{name:'Maharashtra',code:'27'},{name:'Manipur',code:'14'},
  {name:'Meghalaya',code:'17'},{name:'Mizoram',code:'15'},{name:'Nagaland',code:'13'},
  {name:'Odisha',code:'21'},{name:'Punjab',code:'03'},{name:'Rajasthan',code:'08'},
  {name:'Sikkim',code:'11'},{name:'Tamil Nadu',code:'33'},{name:'Telangana',code:'36'},
  {name:'Tripura',code:'16'},{name:'Uttar Pradesh',code:'09'},{name:'Uttarakhand',code:'05'},
  {name:'West Bengal',code:'19'},{name:'Delhi',code:'07'},{name:'Jammu & Kashmir',code:'01'},
  {name:'Ladakh',code:'38'},{name:'Chandigarh',code:'04'},{name:'Puducherry',code:'34'},
];

// ---- AMOUNT IN WORDS ----
function amountInWords(amount) {
  if (!amount || amount === 0) return 'Zero Rupees Only';
  const ones=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const tens=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  function toW(n) {
    if(n===0) return ''; if(n<20) return ones[n]+' ';
    if(n<100) return tens[Math.floor(n/10)]+(n%10?' '+ones[n%10]:'') +' ';
    if(n<1000) return ones[Math.floor(n/100)]+' Hundred '+toW(n%100);
    if(n<100000) return toW(Math.floor(n/1000))+'Thousand '+toW(n%1000);
    if(n<10000000) return toW(Math.floor(n/100000))+'Lakh '+toW(n%100000);
    return toW(Math.floor(n/10000000))+'Crore '+toW(n%10000000);
  }
  const r=Math.floor(Math.abs(amount)); const p=Math.round((Math.abs(amount)-r)*100);
  let w='Rupees '+toW(r).trim();
  if(p>0) w+=' and '+toW(p).trim()+' Paise';
  return w+' Only';
}
