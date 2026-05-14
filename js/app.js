// ================================================================
// APP.JS — Main Navigation, State, Company, PIN, Init
// CashBook Pro — Complete Accounting Application
// ================================================================

const APP = {
  cid: null,        // current company ID
  page: 'dash',     // current page
  sub: null,        // sub-page / detail
  voucherType: null,// active voucher type for editing
  editVoucherId: null,
  ledgerFilter: { from: fyStart(), to: todayStr(), lid: null },
  ledgerSearch: '',
  dbookDate: todayStr(),
  reportPeriod: { from: fyStart(), to: todayStr() },
  // Sales/Purchase form temp state
  _invoiceItems: [],
  _invoiceParty: null,
};

// ================================================================
// SCREEN MANAGEMENT
// ================================================================
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

// ================================================================
// PIN SYSTEM
// ================================================================
let _pin = '', _pinConfirm = '', _pinStep = 'enter', _wrongCount = 0;

function initLogin() {
  _pin=''; _pinConfirm=''; _wrongCount=0; updateDots(0);
  const saved = DB.getPin();
  _pinStep = saved ? 'enter' : 'setup';
  show('loginMsg', saved ? 'Enter PIN' : 'Create 4-digit PIN');
  show('loginHint', saved ? 'Tip: ⚙️ then 0000 resets all data' : 'This PIN protects all companies');
  // Hide AI on login screen
  const aiFab   = document.getElementById('aiFab');
  const aiPanel = document.getElementById('aiPanel');
  if (aiFab)   aiFab.style.display   = 'none';
  if (aiPanel) aiPanel.classList.remove('open');
  showScreen('loginScreen');
}

function pinKey(v) {
  try {
    if (v === '.') { APP._gearTap = true; return; }
    if (_pin.length >= 6) return;
    _pin += v; updateDots(_pin.length);
    if (_pin.length >= 4) setTimeout(processPIN, 200);
  } catch(e) { console.error('pinKey:', e); }
}

function pinDel() { _pin = _pin.slice(0, -1); updateDots(_pin.length); }
function updateDots(n) { document.querySelectorAll('.pin-dot').forEach((d,i) => d.classList.toggle('filled', i < n)); }
function show(id, msg) { const e = document.getElementById(id); if (e) e.textContent = msg; }

function processPIN() {
  try {
    if (_pinStep === 'setup') {
      if (_pin.length < 4) { show('loginMsg','PIN must be 4+ digits'); _pin=''; updateDots(0); return; }
      _pinConfirm = _pin; _pin = ''; updateDots(0); _pinStep = 'confirm';
      show('loginMsg', 'Confirm your PIN');
      show('loginHint', 'Enter same PIN again to confirm');

    } else if (_pinStep === 'confirm') {
      if (_pin !== _pinConfirm) {
        show('loginMsg', 'PINs do not match — start again');
        _pin = ''; updateDots(0); _pinStep = 'setup'; _pinConfirm = ''; return;
      }
      DB.setPin(_pin); _pin = '';
      show('loginMsg', '✓ PIN set! Welcome!');
      setTimeout(afterLogin, 600);

    } else {
      // Verify mode
      const saved = DB.getPin();

      // Emergency full reset: tap ⚙️ then 0000
      if (APP._gearTap && _pin === '0000') {
        APP._gearTap = false; _pin = ''; updateDots(0);
        const yes = confirm('⚠️ RESET ALL DATA?\n\nThis will permanently delete all companies, vouchers and settings.\nThis cannot be undone.\n\nClick OK only if you are sure.');
        if (yes) { 
          localStorage.clear(); 
          if (typeof ServerStorage !== 'undefined') ServerStorage.saveAll(); // Overwrite USB file with empty state
          setTimeout(() => location.reload(), 500); 
        }
        return;
      }
      APP._gearTap = false;

      if (_pin === saved) {
        _wrongCount = 0;
        show('loginMsg', '✓ Welcome!');
        setTimeout(afterLogin, 400);
      } else {
        _wrongCount++;
        _pin = ''; updateDots(0);
        if (_wrongCount >= 5) {
          show('loginMsg', '❌ Too many wrong attempts');
          show('loginHint', 'Tap ⚙️ then 0000 to reset ALL data');
        } else {
          show('loginMsg', '❌ Wrong PIN — ' + (5 - _wrongCount) + ' attempt(s) left');
        }
      }
    }
  } catch(e) {
    console.error('processPIN:', e);
    show('loginMsg', 'Error — try again');
    _pin = ''; updateDots(0);
  }
}

function lockApp() {
  _pin = ''; updateDots(0);
  // Hide AI panel when locking
  const aiFab   = document.getElementById('aiFab');
  const aiPanel = document.getElementById('aiPanel');
  if (aiFab)   aiFab.style.display   = 'none';
  if (aiPanel) aiPanel.classList.remove('open');
  initLogin();
}

function afterLogin() {
  // Show AI button now that user is logged in
  const aiFab = document.getElementById('aiFab');
  if (aiFab) aiFab.style.display = '';
  renderCompanySelector();
  showScreen('appScreen');
  navigateTo('dash');
  // Init AI context for the active company
  if (typeof AI !== 'undefined' && APP.cid) {
    AI.switchCompanyHistory(APP.cid);
  }
}

function manualRestore(input) {
  const file = input.files[0];
  if (!file) return;
  console.log('Starting manual restore for:', file.name);
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const text = e.target.result;
      const data = JSON.parse(text);
      
      // Look for any keys that look like accounting data
      const keys = Object.keys(data);
      const hasCompanies = keys.includes('__companies__') || keys.includes('businesses');
      const hasCData = keys.some(k => k.startsWith('c_'));
      
      if (!hasCompanies && !hasCData) {
        throw new Error('This file does not contain any recognizable CashBook Pro data (no companies or ledger records found).');
      }
      
      // Clear current session to avoid mixups
      localStorage.clear();
      
      // Support for old data format
      if (data.businesses && !data.__companies__) {
        data.__companies__ = JSON.stringify(data.businesses);
      }

      // Populate localStorage
      let count = 0;
      for (const [key, value] of Object.entries(data)) {
        if (key === 'ok' || key.startsWith('__meta') || key === '__savedAt__') continue;
        
        // We expect values to be strings (JSON-encoded). If they are objects, we encode them.
        const valStr = typeof value === 'string' ? value : JSON.stringify(value);
        localStorage.setItem(key, valStr);
        count++;
      }
      
      alert(`✅ Successfully restored ${count} data records from ${file.name}!\n\nThe page will now refresh.`);
      location.reload();
    } catch(err) {
      console.error('Restore failed:', err);
      alert('❌ FAILED TO RECOGNIZE BACKUP:\n' + err.message + '\n\nPlease ensure you are selecting a .json file from your USB drive.');
    }
  };
  reader.onerror = () => alert('Failed to read file.');
  reader.readAsText(file);
}

function showChangePIN() { openModal('changePinModal'); }

function changePIN() {
  const old = document.getElementById('cpOldPin')?.value || '';
  const nw  = document.getElementById('cpNewPin')?.value  || '';
  const cf  = document.getElementById('cpConfirmPin')?.value || '';
  if (old !== DB.getPin()) { showToast('Current PIN is wrong', 'error'); return; }
  if (nw.length < 4) { showToast('PIN must be 4+ digits', 'error'); return; }
  if (nw !== cf) { showToast('New PINs do not match', 'error'); return; }
  DB.setPin(nw);
  closeModal('changePinModal');
  showToast('PIN changed successfully!', 'success');
}

// Keyboard support for PIN entry
document.addEventListener('keydown', function(e) {
  const ls = document.getElementById('loginScreen');
  if (!ls || !ls.classList.contains('active')) return;
  if (e.key >= '0' && e.key <= '9') pinKey(e.key);
  else if (e.key === 'Backspace') pinDel();
  else if (e.key === 'Enter' && _pin.length >= 4) processPIN();
});


// ================================================================
// COMPANY
// ================================================================
function renderCompanySelector() {
  const companies = DB.getCompanies();
  if(!APP.cid && companies.length>0) APP.cid=companies[0].id;
  const el=document.getElementById('companySwitcher');
  if(!el) return;
  if(companies.length===0) {
    el.innerHTML=`<option value="">No Companies — Go to Settings</option>`; return;
  }
  el.innerHTML=companies.map(c=>`<option value="${c.id}"${APP.cid===c.id?' selected':''}>${c.name}</option>`).join('');
  updateCompanyHeader();
}

function switchCompany(cid) {
  APP.cid=cid;
  updateCompanyHeader();
  if (typeof AI !== 'undefined') AI.switchCompanyHistory(cid);
  navigateTo('dash');
}

function updateCompanyHeader() {
  if(!APP.cid) return;
  const co=DB.getCompany(APP.cid);
  if(!co) return;
  const s=DB.getSettings(APP.cid);
  const nameEl=document.getElementById('coName');
  const gstEl=document.getElementById('coGST');
  if(nameEl) nameEl.textContent=co.name||'';
  if(gstEl) gstEl.textContent=s.gst?'GST ✓':'';
  // Auto-hide GST-related nav items when GST is disabled
  const gstNav=document.getElementById('nav-gst');
  const ewayNav=document.getElementById('nav-ewaybill');
  if(gstNav) gstNav.style.display=s.gst?'':'none';
  if(ewayNav) ewayNav.style.display=s.gst?'':'none';
}

function showAddCompany() {
  document.getElementById('editCompanyId').value='';
  document.getElementById('coFormName').value='';
  document.getElementById('coFormType').value='Individual';
  document.getElementById('coFormColor').value='#4f46e5';
  document.getElementById('companyModalTitle').textContent='New Company';
  openModal('companyModal');
}

function showEditCompany(cid) {
  const co=DB.getCompany(cid);
  if(!co) return;
  document.getElementById('editCompanyId').value=co.id;
  document.getElementById('coFormName').value=co.name||'';
  document.getElementById('coFormType').value=co.type||'Individual';
  document.getElementById('coFormColor').value=co.color||'#4f46e5';
  document.getElementById('companyModalTitle').textContent='Edit Company';
  openModal('companyModal');
}

function saveCompany() {
  const name=document.getElementById('coFormName').value.trim();
  if(!name) { showToast('Enter company name','error'); return; }
  const type=document.getElementById('coFormType').value;
  const color=document.getElementById('coFormColor').value;
  const editId=document.getElementById('editCompanyId').value;

  const companies=DB.getCompanies();
  if(editId) {
    const idx=companies.findIndex(c=>c.id===editId);
    if(idx>=0) { companies[idx].name=name; companies[idx].type=type; companies[idx].color=color; }
    DB.setCompanies(companies);
  } else {
    const id=uid();
    companies.push({ id, name, type, color, created: todayStr() });
    DB.setCompanies(companies);
    // Create default ledgers
    const defs=defaultLedgers(id);
    DB.setLedgers(id, defs);
    DB.setSettings(id, DB.getSettings(id)); // init settings
    APP.cid=id;
  }
  closeModal('companyModal');
  renderCompanySelector();
  renderCurrentPage();
  showToast('Company saved!','success');
}

function deleteCompanyConfirm(cid) {
  const co=DB.getCompany(cid);
  confirmAction(`Delete "${co?.name}"? All data will be lost.`, ()=>{
    const companies=DB.getCompanies().filter(c=>c.id!==cid);
    DB.setCompanies(companies);
    // Clear company data
    const keys=Object.keys(localStorage).filter(k=>k.startsWith(`c_${cid}_`));
    keys.forEach(k=>localStorage.removeItem(k));
    if(APP.cid===cid) APP.cid=companies.length>0?companies[0].id:null;
    renderCompanySelector();
    renderCurrentPage();
    showToast('Company deleted');
  });
}

// ================================================================
// NAVIGATION
// ================================================================
const NAV_STACK = [];   // history stack of {page, sub}

function navigateTo(page, sub=null, pushHistory=true) {
  if(!APP.cid && !['companies','settings'].includes(page)) {
    const companies=DB.getCompanies();
    if(companies.length===0) { page='companies'; }
    else { APP.cid=companies[0].id; }
  }
  // Save current page to back-stack before navigating
  if(pushHistory && APP.page && APP.page !== page) {
    NAV_STACK.push({ page: APP.page, sub: APP.sub });
    if(NAV_STACK.length > 20) NAV_STACK.shift(); // cap stack
  }
  APP.page=page; APP.sub=sub;
  document.querySelectorAll('.page-content').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(n=>n.classList.remove('active'));
  const pg=document.getElementById('page-'+page);
  if(pg) pg.classList.add('active');
  const nav=document.getElementById('nav-'+page);
  if(nav) nav.classList.add('active');
  closeSidebar();
  renderCurrentPage();
}

function navigateBack() {
  // Clear any edit state
  APP.editVoucherId = null;
  APP._invoiceItems = [];
  APP._invoiceParty = null;
  if(NAV_STACK.length > 0) {
    const prev = NAV_STACK.pop();
    navigateTo(prev.page, prev.sub, false); // false = don't push current to stack
  } else {
    navigateTo('dash', null, false);
  }
}

function renderCurrentPage() {
  if(!APP.cid && APP.page!=='companies') {
    const companies=DB.getCompanies();
    if(companies.length===0) { navigateTo('companies'); return; }
    APP.cid=companies[0].id;
  }
  const p=APP.page;
  if(p==='dash')        renderDashboard();
  else if(p==='cashbook')  renderCashbook();
  else if(p==='ledgers')   renderLedgersMaster();
  else if(p==='stock')     renderStockMaster();
  else if(p==='voucher')   renderVoucherForm(APP.voucherType);
  else if(p==='sales')     renderSalesVoucher();
  else if(p==='purchase')  renderPurchaseVoucher();
  else if(p==='reports')   renderReports();
  else if(p==='gst')       renderGSTPage();
  else if(p==='ewaybill')  renderEwayPage();
  else if(p==='companies') renderCompaniesPage();
  else if(p==='settings')  renderSettingsPage();
  else if(p==='dbook')     renderDayBook();
  else if(p==='audit')     renderAuditPage();
}

function toggleSidebar() { document.getElementById('sidebar').classList.toggle('open'); }
function closeSidebar()   { document.getElementById('sidebar')?.classList.remove('open'); }

// ================================================================
// DASHBOARD
// ================================================================
function renderDashboard() {
  const cid=APP.cid; const el=document.getElementById('page-dash'); if(!el) return;
  const co=DB.getCompany(cid); const s=DB.getSettings(cid);
  const cashBal  = DB.getLedgerBalance(cid, cid+'_cash');
  const vouchers = DB.getVouchers(cid);
  const today    = todayStr();
  const mo=new Date().getMonth(), yr=new Date().getFullYear();

  const todayVouchers = vouchers.filter(v=>v.date===today);
  const moVouchers    = vouchers.filter(v=>{ const d=new Date(v.date); return d.getMonth()===mo&&d.getFullYear()===yr; });

  // Today's cash receipts and payments
  let todayReceipts=0, todayPayments=0;
  todayVouchers.forEach(v=>{
    (v.entries||[]).forEach(e=>{
      if(e.ledgerId===cid+'_cash'){todayReceipts+=parseFloat(e.debit)||0;todayPayments+=parseFloat(e.credit)||0;}
    });
  });

  // Monthly sales and purchases
  let moSales=0, moPurchase=0;
  moVouchers.forEach(v=>{
    if(v.type==='SALES') moSales+=parseFloat(v.totalAmount)||0;
    if(v.type==='PURCHASE') moPurchase+=parseFloat(v.totalAmount)||0;
  });

  // Receivables (Sundry Debtors total)
  const debtors = DB.getLedgers(cid).filter(l=>l.groupId==='g_deb');
  let totalReceivable=0;
  debtors.forEach(l=>{ const b=DB.getLedgerBalance(cid,l.id); totalReceivable+=Math.max(0,b.balance); });

  // Payables (Sundry Creditors total)
  const creditors = DB.getLedgers(cid).filter(l=>l.groupId==='g_cred');
  let totalPayable=0;
  creditors.forEach(l=>{ const b=DB.getLedgerBalance(cid,l.id); totalPayable+=Math.max(0,-b.balance); });

  // Recent transactions
  const recent = [...vouchers].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8);

  el.innerHTML=`
  <div class="page-header"><h1>Dashboard</h1><div class="ph-sub">${co?.name||''} · ${s.gst?'GST':'Non-GST'} · FY ${s.fy||fiscalYear()}</div></div>
  <div class="dash-grid">
    <div class="stat-card primary">
      <div class="stat-icon">💵</div><div class="stat-body">
        <div class="stat-label">Cash in Hand</div>
        <div class="stat-val">${fmtMoney(Math.abs(cashBal.balance))}</div>
        <div class="stat-sub">${cashBal.balance>=0?'Balance Available':'Overdraft'}</div>
      </div>
    </div>
    <div class="stat-card green">
      <div class="stat-icon">⬆️</div><div class="stat-body">
        <div class="stat-label">Today's Receipts</div>
        <div class="stat-val">${fmtMoney(todayReceipts)}</div>
        <div class="stat-sub">Cash received today</div>
      </div>
    </div>
    <div class="stat-card red">
      <div class="stat-icon">⬇️</div><div class="stat-body">
        <div class="stat-label">Today's Payments</div>
        <div class="stat-val">${fmtMoney(todayPayments)}</div>
        <div class="stat-sub">Cash paid today</div>
      </div>
    </div>
    <div class="stat-card blue">
      <div class="stat-icon">🧾</div><div class="stat-body">
        <div class="stat-label">Monthly Sales</div>
        <div class="stat-val">${fmtMoney(moSales)}</div>
        <div class="stat-sub">${monthNames()[mo]} ${yr}</div>
      </div>
    </div>
    <div class="stat-card orange">
      <div class="stat-icon">📦</div><div class="stat-body">
        <div class="stat-label">Monthly Purchase</div>
        <div class="stat-val">${fmtMoney(moPurchase)}</div>
        <div class="stat-sub">${monthNames()[mo]} ${yr}</div>
      </div>
    </div>
    <div class="stat-card purple">
      <div class="stat-icon">👤</div><div class="stat-body">
        <div class="stat-label">Receivables</div>
        <div class="stat-val">${fmtMoney(totalReceivable)}</div>
        <div class="stat-sub">Total outstanding from debtors</div>
      </div>
    </div>
    <div class="stat-card gray">
      <div class="stat-icon">🏪</div><div class="stat-body">
        <div class="stat-label">Payables</div>
        <div class="stat-val">${fmtMoney(totalPayable)}</div>
        <div class="stat-sub">Total due to creditors</div>
      </div>
    </div>
    <div class="stat-card" style="background:#f0fdf4;cursor:pointer;" onclick="printQuickDayBook()">
      <div class="stat-icon">📅</div><div class="stat-body">
        <div class="stat-label">Today's Entries</div>
        <div class="stat-val">${todayVouchers.length}</div>
        <div class="stat-sub" style="color:var(--primary);">Click to print today's book</div>
      </div>
    </div>
  </div>

  <div class="quick-actions">
    <div class="qa-label">Quick Entry</div>
    <div class="qa-buttons">
      <button class="qa-btn green" onclick="openVoucher('RECEIPT')">📥 Receipt</button>
      <button class="qa-btn red" onclick="openVoucher('PAYMENT')">📤 Payment</button>
      <button class="qa-btn blue" onclick="navigateTo('sales')">🧾 Sale</button>
      <button class="qa-btn orange" onclick="navigateTo('purchase')">📦 Purchase</button>
      <button class="qa-btn purple" onclick="openVoucher('JOURNAL')">📋 Journal</button>
      <button class="qa-btn gray" onclick="openVoucher('CONTRA')">🔄 Contra</button>
      <button class="btn-scan" onclick="openBillScanner()">📷 Scan Bill</button>
      <button class="btn-scan" style="background:#0f172a;" onclick="BankImport.open()">🏦 Import Bank Statement</button>
    </div>
  </div>

  <div class="section-hdr" style="margin-top:24px;"><span>Recent Transactions</span><button class="link-btn" onclick="navigateTo('dbook')">Day Book ›</button></div>
  <div class="table-wrap">
    <table class="data-table">
      <thead><tr><th>Date</th><th>Voucher No</th><th>Type</th><th>Narration</th><th class="tr">Amount</th></tr></thead>
      <tbody>
        ${recent.length===0?`<tr><td colspan="5" class="empty-cell">No transactions yet</td></tr>`:
        recent.map(v=>`<tr onclick="openEditVoucher('${v.id}')" style="cursor:pointer;">
          <td>${fmtDate(v.date)}</td><td><b>${v.voucherNo||'—'}</b></td>
          <td><span class="vtype-badge" style="background:${VTYPES[v.type]?.color||'#64748b'}20;color:${VTYPES[v.type]?.color||'#64748b'}">${VTYPES[v.type]?.icon||''} ${VTYPES[v.type]?.label||v.type}</span></td>
          <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${v.narration||'—'}</td>
          <td class="tr bold">${fmtMoney(v.totalAmount||0)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

// ================================================================
// CASHBOOK
// ================================================================
function renderCashbook() {
  const cid=APP.cid; const el=document.getElementById('page-cashbook'); if(!el) return;
  const cashLid=cid+'_cash';
  const dateFrom=document.getElementById('cbFrom')?.value||fyStart();
  const dateTo=document.getElementById('cbTo')?.value||todayStr();

  const { openingBal, periodDebit, periodCredit, closingBal } = DB.getLedgerBalanceRange(cid, cashLid, dateFrom, dateTo);
  const txns = DB.getLedgerTransactions(cid, cashLid, dateFrom, dateTo);

  el.innerHTML=`
  <div class="page-header">
    <h1>📒 Cash Book</h1>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
      <input type="date" id="cbFrom" value="${dateFrom}" onchange="renderCashbook()" class="date-input">
      <span>to</span>
      <input type="date" id="cbTo" value="${dateTo}" onchange="renderCashbook()" class="date-input">
      <button class="action-btn" onclick="printCashbook('${dateFrom}','${dateTo}')">🖨️ Print</button>
      <button class="btn-add" onclick="openVoucher('RECEIPT')">+ Receipt</button>
      <button class="btn-add" style="background:#dc2626;" onclick="openVoucher('PAYMENT')">+ Payment</button>
    </div>
  </div>
  <div class="cash-summary">
    <div class="cs-box"><div class="cs-lbl">Opening Balance</div><div class="cs-val">${fmtMoney(Math.abs(openingBal))} ${openingBal>=0?'Dr':'Cr'}</div></div>
    <div class="cs-box green"><div class="cs-lbl">Total Receipts (Dr)</div><div class="cs-val">${fmtMoney(periodDebit)}</div></div>
    <div class="cs-box red"><div class="cs-lbl">Total Payments (Cr)</div><div class="cs-val">${fmtMoney(periodCredit)}</div></div>
    <div class="cs-box blue"><div class="cs-lbl">Closing Balance</div><div class="cs-val">${fmtMoney(Math.abs(closingBal))} ${closingBal>=0?'Dr':'Cr'}</div></div>
  </div>
  <div class="table-wrap">
    <table class="data-table">
      <thead><tr><th>Date</th><th>Voucher No</th><th>Particulars/Narration</th><th class="tr">Receipts (Dr)</th><th class="tr">Payments (Cr)</th><th class="tr">Balance</th></tr></thead>
      <tbody>
        <tr class="subtotal-row"><td colspan="3"><b>Opening Balance</b></td><td class="tr">${openingBal>=0?fmtMoney(openingBal):''}</td><td class="tr">${openingBal<0?fmtMoney(Math.abs(openingBal)):''}</td><td class="tr bold">${fmtMoney(Math.abs(openingBal))} ${openingBal>=0?'Dr':'Cr'}</td></tr>
        ${(()=>{
          let running=openingBal;
          return txns.map(t=>{
            running = running + t.debit - t.credit;
            return `<tr onclick="openEditVoucher('${t.voucherId}')" style="cursor:pointer;">
              <td>${fmtDate(t.date)}</td>
              <td>${t.voucherNo||'—'}</td>
              <td>${t.particulars||t.narration||'—'}</td>
              <td class="tr grn">${t.debit>0?fmtMoney(t.debit):''}</td>
              <td class="tr red">${t.credit>0?fmtMoney(t.credit):''}</td>
              <td class="tr bold">${fmtMoney(Math.abs(running))} ${running>=0?'Dr':'Cr'}</td>
            </tr>`;}).join('');
        })()}
        <tr class="subtotal-row">
          <td colspan="3"><b>TOTAL / CLOSING BALANCE</b></td>
          <td class="tr bold">${fmtMoney(periodDebit)}</td>
          <td class="tr bold">${fmtMoney(periodCredit)}</td>
          <td class="tr bold">${fmtMoney(Math.abs(closingBal))} ${closingBal>=0?'Dr':'Cr'}</td>
        </tr>
      </tbody>
    </table>
  </div>`;
}

// ================================================================
// LEDGERS MASTER
// ================================================================
function renderLedgersMaster() {
  const cid=APP.cid; const el=document.getElementById('page-ledgers'); if(!el) return;
  const ledgers=DB.getLedgers(cid);
  const search=APP.ledgerSearch||'';
  const filtered=ledgers.filter(l=>l.name.toLowerCase().includes(search.toLowerCase()));

  const grouped={Asset:[],Liability:[],Income:[],Expense:[]};
  filtered.forEach(l=>{
    const g=GROUPS.find(x=>x.id===l.groupId);
    const nature=g?.nature||'Asset';
    if(grouped[nature]) grouped[nature].push(l);
  });

  el.innerHTML=`
  <div class="page-header">
    <h1>Chart of Accounts</h1>
    <div style="display:flex;gap:8px;">
      <input class="search-input" placeholder="Search ledger..." value="${search}" oninput="APP.ledgerSearch=this.value;renderLedgersMaster()">
      <button class="btn-add" onclick="showAddLedger()">+ New Ledger</button>
    </div>
  </div>
  ${Object.entries(grouped).map(([nature, list]) => list.length===0?'': `
  <div class="ledger-group">
    <div class="lg-header nature-${nature.toLowerCase()}">${nature==='Asset'?'🏦 Assets':nature==='Liability'?'🏛️ Liabilities':nature==='Income'?'📈 Income':nature==='Expense'?'📉 Expenses':nature}</div>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Ledger Name</th><th>Group</th><th class="tr">Opening Bal</th><th class="tr">Closing Bal</th><th>Actions</th></tr></thead>
        <tbody>
          ${list.map(l=>{
            const g=GROUPS.find(x=>x.id===l.groupId);
            const bal=DB.getLedgerBalance(cid,l.id);
            return `<tr>
              <td><b>${l.name}</b>${l.isSystem?` <span style="font-size:9px;color:#94a3b8;">[SYS]</span>`:''}</td>
              <td>${g?.name||l.groupId}</td>
              <td class="tr">${fmtMoney(Math.abs(l.openBal||0))} ${l.type||'Dr'}</td>
              <td class="tr bold" style="color:${bal.balance>=0?'#059669':'#dc2626'}">${fmtMoney(Math.abs(bal.balance))} ${bal.balance>=0?'Dr':'Cr'}</td>
              <td>
                <button class="act-btn" onclick="showLedgerReport('${l.id}')">📋 Statement</button>
                <button class="act-btn" onclick="showEditLedger('${l.id}')">✏️</button>
                ${!l.isSystem?`<button class="act-btn danger" onclick="deleteLedgerConfirm('${l.id}')">🗑️</button>`:''}
              </td>
            </tr>`;}).join('')}
        </tbody>
      </table>
    </div>
  </div>`).join('')}`;
}

// ---- Ledger CRUD ----
function showAddLedger() {
  document.getElementById('editLedgerId').value='';
  document.getElementById('lgFormName').value='';
  document.getElementById('lgFormOpenBal').value='0';
  document.getElementById('lgFormType').value='Dr';
  populateGroupSelect('lgFormGroup');
  document.getElementById('ledgerModalTitle').textContent='New Ledger';
  openModal('ledgerModal');
}

function showEditLedger(lid) {
  const l=DB.getLedger(APP.cid, lid);
  if(!l) return;
  document.getElementById('editLedgerId').value=l.id;
  document.getElementById('lgFormName').value=l.name;
  document.getElementById('lgFormOpenBal').value=l.openBal||0;
  document.getElementById('lgFormType').value=l.type||'Dr';
  populateGroupSelect('lgFormGroup', l.groupId);
  document.getElementById('ledgerModalTitle').textContent='Edit Ledger';
  openModal('ledgerModal');
}

function populateGroupSelect(selectId, selected='') {
  const sel=document.getElementById(selectId);
  if(!sel) return;
  sel.innerHTML=GROUPS.map(g=>`<option value="${g.id}"${g.id===selected?' selected':''}>${g.name} (${g.nature})</option>`).join('');
}

function saveLedger() {
  const cid=APP.cid;
  const name=document.getElementById('lgFormName').value.trim();
  if(!name) { showToast('Enter ledger name','error'); return; }
  const groupId=document.getElementById('lgFormGroup').value;
  const openBal=parseFloat(document.getElementById('lgFormOpenBal').value)||0;
  const type=document.getElementById('lgFormType').value;
  const editId=document.getElementById('editLedgerId').value;

  DB.commit(cid);
  if(editId) {
    const l=DB.getLedger(cid, editId);
    if(l) { l.name=name; l.groupId=groupId; l.openBal=openBal; l.type=type; DB.updateLedger(cid, l); }
  } else {
    DB.addLedger(cid, { id:uid(), name, groupId, openBal, type, isSystem:false });
  }
  closeModal('ledgerModal');
  renderLedgersMaster();
  showToast('Ledger saved!','success');
}

function deleteLedgerConfirm(lid) {
  const l=DB.getLedger(APP.cid, lid);
  confirmAction(`Delete ledger "${l?.name}"?`, ()=>{
    DB.commit(APP.cid);
    DB.deleteLedger(APP.cid, lid);
    renderLedgersMaster();
    showToast('Ledger deleted');
  });
}

function filterLedgerSelector(input) {
  const q=input.value.toLowerCase();
  const list=document.getElementById('ledgerSelectorList');
  if(!list) return;
  Array.from(list.children).forEach(el=>{
    el.style.display = el.textContent.toLowerCase().includes(q)?'':'none';
  });
}

// ================================================================
// VOUCHER ENTRY (Receipt/Payment/Journal/Contra)
// ================================================================
function openVoucher(type, editId=null) {
  APP.voucherType=type;
  APP.editVoucherId=editId;
  APP._veCounter = 0; // Reset unique entry counter for this voucher session
  const vt=VTYPES[type];
  const cid=APP.cid;
  const v=editId?DB.getVoucher(cid,editId):null;
  const ledgers=DB.getLedgers(cid);

  let defaultEntries;
  if(v) {
    defaultEntries=v.entries||[];
  } else {
    if(type==='RECEIPT') {
      defaultEntries=[
        { ledgerId: cid+'_cash', debit:'', credit:'', narration:'' },
        { ledgerId:'', debit:'', credit:'', narration:'' }
      ];
    } else if(type==='PAYMENT') {
      defaultEntries=[
        { ledgerId:'', debit:'', credit:'', narration:'' },
        { ledgerId: cid+'_cash', debit:'', credit:'', narration:'' }
      ];
    } else {
      defaultEntries=[
        { ledgerId:'', debit:'', credit:'', narration:'' },
        { ledgerId:'', debit:'', credit:'', narration:'' }
      ];
    }
  }

  APP._voucherEntries=defaultEntries;

  const body=document.getElementById('voucherModalBody');
  document.getElementById('voucherModalTitle').textContent=editId?`Edit ${vt?.label||type} Voucher`:`New ${vt?.label||type} Voucher`;

  body.innerHTML=`
    <div class="fg-row">
      <div class="fg"><label>Date</label><input class="fi" type="date" id="vDate" value="${v?.date||todayStr()}"></div>
      <div class="fg"><label>Voucher No</label><input class="fi" id="vNo" value="${v?.voucherNo||''}" placeholder="Auto-generated"></div>
    </div>
    <div class="fg"><label>Narration</label><input class="fi" id="vNarration" value="${v?.narration||''}" placeholder="Description of transaction"></div>
    <div style="font-weight:700;margin:14px 0 8px;">Entries</div>
    <div class="voucher-entries">
      <table>
        <thead><tr><th style="width:40%">Ledger Account</th><th style="width:22%">Debit (₹)</th><th style="width:22%">Credit (₹)</th><th style="width:16%">Narration</th><th></th></tr></thead>
        <tbody id="vEntries">
          ${defaultEntries.map((e,i)=>`<tr>
            <td><select class="fi" id="veLedger_${i}">
              <option value="">-- Select Ledger --</option>
              ${ledgers.map(l=>`<option value="${l.id}"${e.ledgerId===l.id?' selected':''}>${l.name}</option>`).join('')}
            </select></td>
            <td><input class="fi tr" type="number" id="veDebit_${i}" value="${e.debit||''}" step="0.01" placeholder="0.00" oninput="syncVoucherEntry(${i},'dr')"></td>
            <td><input class="fi tr" type="number" id="veCredit_${i}" value="${e.credit||''}" step="0.01" placeholder="0.00" oninput="syncVoucherEntry(${i},'cr')"></td>
            <td><input class="fi" id="veNarr_${i}" value="${e.narration||''}" placeholder=""></td>
            <td><button class="item-del-btn" onclick="removeVoucherEntry(${i})">✕</button></td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
    <button class="item-add-btn" onclick="addVoucherEntry()">+ Add Entry</button>
    <div class="inv-summary" style="margin-top:12px;">
      <div class="inv-row"><span>Total Debit:</span><span id="vTotalDr">₹0.00</span></div>
      <div class="inv-row"><span>Total Credit:</span><span id="vTotalCr">₹0.00</span></div>
      <div class="inv-row total"><span>Difference:</span><span id="vDiff">₹0.00</span></div>
    </div>
    <div style="display:flex;gap:10px;margin-top:16px;">
      <button class="btn-save" onclick="saveVoucher('${type}','${editId||''}')" style="flex:1;">💾 Save Voucher</button>
      ${editId?`<button class="btn-danger" onclick="deleteVoucherConfirm('${editId}')" style="padding:10px 20px;">🗑️ Delete</button>`:''}
    </div>
  `;
  // Set counter to match the number of pre-rendered rows so addVoucherEntry() won't collide
  APP._veCounter = defaultEntries.length - 1;
  updateVoucherTotals();
  openModal('voucherModal');
}

function openEditVoucher(vid) {
  const v=DB.getVoucher(APP.cid, vid);
  if(!v) return;
  if(v.type==='SALES') { APP.editVoucherId=vid; navigateTo('sales'); return; }
  if(v.type==='PURCHASE') { APP.editVoucherId=vid; navigateTo('purchase'); return; }
  openVoucher(v.type, vid);
}

function syncVoucherEntry(idx, which) {
  // Auto-fill: if only 2 entries, mirror amounts
  updateVoucherTotals();
}

function updateVoucherTotals() {
  let dr=0, cr=0;
  document.querySelectorAll('[id^="veDebit_"]').forEach(el=>{ dr+=parseFloat(el.value)||0; });
  document.querySelectorAll('[id^="veCredit_"]').forEach(el=>{ cr+=parseFloat(el.value)||0; });
  const drEl=document.getElementById('vTotalDr');
  const crEl=document.getElementById('vTotalCr');
  const diffEl=document.getElementById('vDiff');
  if(drEl) drEl.textContent=fmtMoney(dr);
  if(crEl) crEl.textContent=fmtMoney(cr);
  if(diffEl) { const diff=dr-cr; diffEl.textContent=fmtMoney(Math.abs(diff)); diffEl.style.color=Math.abs(diff)<0.01?'var(--green)':'var(--red)'; }
}

// Monotonically increasing counter to avoid ID collisions when rows are added/removed
if (!APP._veCounter) APP._veCounter = 0;

function addVoucherEntry() {
  const tbody=document.getElementById('vEntries');
  if(!tbody) return;
  // Use a unique counter — NOT tbody.children.length — to prevent ID collisions after deletions
  const i = ++APP._veCounter;
  const ledgers=DB.getLedgers(APP.cid);
  const tr=document.createElement('tr');
  tr.innerHTML=`
    <td><select class="fi" id="veLedger_${i}">
      <option value="">-- Select Ledger --</option>
      ${ledgers.map(l=>`<option value="${l.id}">${l.name}</option>`).join('')}
    </select></td>
    <td><input class="fi tr" type="number" id="veDebit_${i}" step="0.01" placeholder="0.00" oninput="updateVoucherTotals()"></td>
    <td><input class="fi tr" type="number" id="veCredit_${i}" step="0.01" placeholder="0.00" oninput="updateVoucherTotals()"></td>
    <td><input class="fi" id="veNarr_${i}" placeholder=""></td>
    <td><button class="item-del-btn" onclick="this.closest('tr').remove();updateVoucherTotals()">✕</button></td>`;
  tbody.appendChild(tr);
}

function removeVoucherEntry(idx) {
  const row=document.getElementById(`veLedger_${idx}`)?.closest('tr');
  if(row) row.remove();
  updateVoucherTotals();
}

function saveVoucher(type, editId) {
  const cid=APP.cid;
  const date=document.getElementById('vDate').value;
  if(!date) { showToast('Select date','error'); return; }
  const narration=document.getElementById('vNarration').value.trim();
  let voucherNo=document.getElementById('vNo').value.trim();

  // Collect entries
  const entries=[];
  const tbody=document.getElementById('vEntries');
  Array.from(tbody.children).forEach((tr,i)=>{
    const ledgerId=tr.querySelector('select')?.value;
    const debit=parseFloat(tr.querySelectorAll('input[type="number"]')[0]?.value)||0;
    const credit=parseFloat(tr.querySelectorAll('input[type="number"]')[1]?.value)||0;
    const narr=tr.querySelectorAll('input:not([type="number"])')[0]?.value||'';
    if(ledgerId && (debit>0||credit>0)) {
      entries.push({ ledgerId, debit, credit, narration:narr, particulars: DB.getLedger(cid,ledgerId)?.name||'' });
    }
  });

  if(entries.length<2) { showToast('At least 2 entries required','error'); return; }

  const totalDr=entries.reduce((s,e)=>s+e.debit,0);
  const totalCr=entries.reduce((s,e)=>s+e.credit,0);
  if(Math.abs(totalDr-totalCr)>0.01) {
    showToast(`Debit (${fmtMoney(totalDr)}) ≠ Credit (${fmtMoney(totalCr)})`,'error'); return;
  }

  DB.commit(cid);
  if(!voucherNo && !editId) voucherNo=DB.nextVoucherNo(cid, type);

  const voucher={
    id: editId || uid(),
    type, date, voucherNo, narration, entries,
    totalAmount: totalDr,
    createdAt: editId ? (DB.getVoucher(cid,editId)?.createdAt||new Date().toISOString()) : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if(editId) DB.updateVoucher(cid, voucher);
  else DB.addVoucher(cid, voucher);

  closeModal('voucherModal');
  showToast(`${VTYPES[type]?.label||type} saved!`,'success');
  renderCurrentPage();
}

function deleteVoucherConfirm(vid) {
  confirmAction('Delete this voucher?', ()=>{
    DB.commit(APP.cid);
    DB.deleteVoucher(APP.cid, vid);
    ServerStorage.saveAll();
    closeModal('voucherModal');
    // Always clear the edit state after deletion
    APP.editVoucherId = null;
    APP._veCounter = 0;
    showToast('Voucher deleted');
    
    // If we are deleting from a dedicated page (Sales/Purchase), go back
    if (APP.page === 'sales' || APP.page === 'purchase') {
      navigateBack();
    } else {
      renderCurrentPage();
    }
  });
}

// ================================================================
// SALES INVOICE
// ================================================================
function renderSalesVoucher() {
  const cid=APP.cid; const el=document.getElementById('page-sales'); if(!el) return;
  const s=DB.getSettings(cid);
  const ledgers=DB.getLedgers(cid);
  const debtors=ledgers.filter(l=>l.groupId==='g_deb');
  const stockItems=DB.getStockItems(cid);
  const editId=APP.editVoucherId;
  const v=editId?DB.getVoucher(cid,editId):null;

  if(v && v.type==='SALES' && APP._invoiceItems.length===0) {
    APP._invoiceItems=v.items||[{itemId:'',name:'',hsn:'',qty:1,rate:0,gstRate:0,amount:0}];
    APP._invoiceParty=v.partyLedgerId||'';
  }
  if(!APP._invoiceItems.length) APP._invoiceItems=[{itemId:'',name:'',hsn:'',qty:1,rate:0,gstRate:0,amount:0}];

  el.innerHTML=`
  <div class="page-header"><h1>🧾 ${editId?'Edit':'New'} Sales Invoice</h1>
    <button class="action-btn" onclick="navigateBack()">← Back</button>
  </div>
  <div class="sf-section">
    <div class="fg-row">
      <div class="fg"><label>Invoice Date</label><input class="fi" type="date" id="salDate" value="${v?.date||todayStr()}"></div>
      <div class="fg"><label>Invoice No</label><input class="fi" id="salNo" value="${v?.voucherNo||''}" placeholder="Auto"></div>
    </div>
    <div class="fg-row">
      <div class="fg"><label>Customer (Debtor)</label>
        <select class="fi" id="salParty" onchange="APP._invoiceParty=this.value">
          <option value="">Walk-in Customer</option>
          ${debtors.map(l=>`<option value="${l.id}"${(v?.partyLedgerId||APP._invoiceParty)===l.id?' selected':''}>${l.name}</option>`).join('')}
        </select>
        <button class="item-add-btn" onclick="showAddLedger()">+ New Customer</button>
      </div>
      <div class="fg"><label>Supplier Ref / PO No</label><input class="fi" id="salRef" value="${v?.refNo||''}" placeholder="Optional"></div>
    </div>
  </div>
  <div class="sf-section">
    <div style="font-weight:700;margin-bottom:10px;">Items</div>
    <div style="overflow-x:auto;">
    <table class="items-table">
      <thead><tr><th>#</th><th>Item / Description</th><th>HSN</th><th>Qty</th><th>Rate</th><th>GST%</th><th class="tr">Amount</th><th></th></tr></thead>
      <tbody id="salItems">
        ${APP._invoiceItems.map((item,i)=>`<tr>
          <td>${i+1}</td>
          <td><select class="fi" onchange="salItemChanged(${i},this.value)">
            <option value="">-- Select / Type --</option>
            ${stockItems.map(si=>`<option value="${si.id}"${item.itemId===si.id?' selected':''}>${si.name}</option>`).join('')}
          </select></td>
          <td><input class="fi" id="salHsn_${i}" value="${item.hsn||''}" style="width:70px;"></td>
          <td><input class="fi tr" type="number" id="salQty_${i}" value="${item.qty||1}" step="0.001" style="width:70px;" oninput="calcSaleLine(${i})"></td>
          <td><input class="fi tr" type="number" id="salRate_${i}" value="${item.rate||0}" step="0.01" style="width:90px;" oninput="calcSaleLine(${i})"></td>
          <td><select class="fi" id="salGst_${i}" onchange="calcSaleLine(${i})" style="width:70px;">
            ${GST_RATES.map(r=>`<option value="${r}"${(item.gstRate||0)==r?' selected':''}>${r}%</option>`).join('')}
          </select></td>
          <td class="tr bold" id="salAmt_${i}">${fmtMoney((item.qty||1)*(item.rate||0))}</td>
          <td><button class="item-del-btn" onclick="removeSaleItem(${i})">✕</button></td>
        </tr>`).join('')}
      </tbody>
    </table>
    </div>
    <button class="item-add-btn" onclick="addSaleItem()">+ Add Item</button>
  </div>
  <div class="sf-section">
    <div class="inv-summary" id="salSummary"></div>
    <div class="fg"><label>Narration / Notes</label><input class="fi" id="salNarration" value="${v?.narration||''}" placeholder="Optional notes"></div>
    <div style="display:flex;gap:10px;margin-top:12px;">
      <button class="btn-save" onclick="saveSalesInvoice('${editId||''}')" style="flex:1;">💾 Save Invoice</button>
      ${editId?`<button class="btn-danger" onclick="deleteVoucherConfirm('${editId}')" style="padding:10px 20px;">🗑️</button>`:''}
    </div>
  </div>`;
  calcSaleTotal();
}

function salItemChanged(idx, itemId) {
  const si=DB.getStockItem(APP.cid, itemId);
  if(si) {
    document.getElementById('salHsn_'+idx).value=si.hsn||'';
    document.getElementById('salRate_'+idx).value=si.openRate||0;
    document.getElementById('salGst_'+idx).value=si.gstRate||0;
    APP._invoiceItems[idx]={ itemId:si.id, name:si.name, hsn:si.hsn||'', qty:parseFloat(document.getElementById('salQty_'+idx).value)||1, rate:si.openRate||0, gstRate:si.gstRate||0 };
    calcSaleLine(idx);
  }
}

function calcSaleLine(idx) {
  const qty=parseFloat(document.getElementById('salQty_'+idx)?.value)||0;
  const rate=parseFloat(document.getElementById('salRate_'+idx)?.value)||0;
  const amt=qty*rate;
  const amtEl=document.getElementById('salAmt_'+idx);
  if(amtEl) amtEl.textContent=fmtMoney(amt);
  // Update APP state
  if(APP._invoiceItems[idx]) {
    APP._invoiceItems[idx].qty=qty; APP._invoiceItems[idx].rate=rate;
    APP._invoiceItems[idx].gstRate=parseFloat(document.getElementById('salGst_'+idx)?.value)||0;
    APP._invoiceItems[idx].hsn=document.getElementById('salHsn_'+idx)?.value||'';
    APP._invoiceItems[idx].amount=amt;
  }
  calcSaleTotal();
}

function calcSaleTotal() {
  let taxable=0, totalGST=0;
  APP._invoiceItems.forEach((item,i)=>{
    const qty=parseFloat(document.getElementById('salQty_'+i)?.value)||0;
    const rate=parseFloat(document.getElementById('salRate_'+i)?.value)||0;
    const gstRate=parseFloat(document.getElementById('salGst_'+i)?.value)||0;
    const lineAmt=qty*rate;
    const lineGST=roundTo(lineAmt*gstRate/100);
    taxable+=lineAmt;
    totalGST+=lineGST;
  });
  const total=taxable+totalGST;
  const el=document.getElementById('salSummary');
  if(el) el.innerHTML=`
    <div class="inv-row"><span>Taxable Amount:</span><span>${fmtMoney(taxable)}</span></div>
    <div class="inv-row"><span>GST:</span><span>${fmtMoney(totalGST)}</span></div>
    <div class="inv-row total"><span>Total Invoice:</span><span>${fmtMoney(total)}</span></div>
    <div class="inv-row" style="font-size:11px;color:var(--text-muted);"><span>${amountInWords(total)}</span></div>
  `;
}

function addSaleItem() {
  APP._invoiceItems.push({itemId:'',name:'',hsn:'',qty:1,rate:0,gstRate:0,amount:0});
  renderSalesVoucher();
}

function removeSaleItem(idx) {
  APP._invoiceItems.splice(idx,1);
  if(APP._invoiceItems.length===0) APP._invoiceItems=[{itemId:'',name:'',hsn:'',qty:1,rate:0,gstRate:0,amount:0}];
  renderSalesVoucher();
}

function saveSalesInvoice(editId) {
  const cid=APP.cid;
  const date=document.getElementById('salDate').value;
  if(!date) { showToast('Select date','error'); return; }
  let voucherNo=document.getElementById('salNo').value.trim();
  const partyLedgerId=document.getElementById('salParty').value;
  const narration=document.getElementById('salNarration').value.trim();
  const s=DB.getSettings(cid);

  // Build items and calc totals
  const items=[];
  let taxableAmount=0, totalGST=0, cgst=0, sgst=0, igst=0;
  APP._invoiceItems.forEach((item,i)=>{
    const qty=parseFloat(document.getElementById('salQty_'+i)?.value)||0;
    const rate=parseFloat(document.getElementById('salRate_'+i)?.value)||0;
    const gstRate=parseFloat(document.getElementById('salGst_'+i)?.value)||0;
    const hsn=document.getElementById('salHsn_'+i)?.value||'';
    if(qty>0 && rate>0) {
      const lineAmt=qty*rate;
      const lineGST=roundTo(lineAmt*gstRate/100);
      taxableAmount+=lineAmt;
      totalGST+=lineGST;
      items.push({ itemId:item.itemId, name:item.name||'Item', hsn, qty, rate, gstRate, amount:lineAmt, gstAmount:lineGST });
    }
  });
  if(items.length===0) { showToast('Add at least one item','error'); return; }

  const totalAmount=roundTo(taxableAmount+totalGST);
  // Determine CGST/SGST vs IGST — simplified: if no party or same state = intra-state
  const isInterState=false; // simplified
  if(isInterState) { igst=totalGST; } else { cgst=roundTo(totalGST/2); sgst=roundTo(totalGST/2); }

  DB.commit(cid);
  if(!voucherNo && !editId) voucherNo=DB.nextVoucherNo(cid, 'inv');

  // Build double-entry
  const entries=[];
  // Dr: Debtor or Cash
  const drLedger=partyLedgerId||cid+'_cash';
  entries.push({ ledgerId:drLedger, debit:totalAmount, credit:0, particulars:DB.getLedger(cid,drLedger)?.name||'Cash' });
  // Cr: Sales
  entries.push({ ledgerId:cid+'_sales', debit:0, credit:taxableAmount, particulars:'Sales Account' });
  // Cr: GST
  if(cgst>0) entries.push({ ledgerId:cid+'_ocgst', debit:0, credit:cgst, particulars:'Output CGST' });
  if(sgst>0) entries.push({ ledgerId:cid+'_osgst', debit:0, credit:sgst, particulars:'Output SGST' });
  if(igst>0) entries.push({ ledgerId:cid+'_oigst', debit:0, credit:igst, particulars:'Output IGST' });

  // Stock entries
  const stockEntries=items.filter(it=>it.itemId).map(it=>({ itemId:it.itemId, qty:it.qty, rate:it.rate, direction:'out' }));

  const partyName=partyLedgerId?DB.getLedger(cid,partyLedgerId)?.name:'Walk-in';

  const voucher={
    id: editId || uid(), type:'SALES', date, voucherNo, narration,
    entries, items, stockEntries,
    partyLedgerId, partyName,
    taxableAmount, gstAmount:totalGST, cgst, sgst, igst, totalAmount,
    refNo: document.getElementById('salRef')?.value||'',
    createdAt: editId?(DB.getVoucher(cid,editId)?.createdAt||new Date().toISOString()):new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if(editId) DB.updateVoucher(cid, voucher);
  else DB.addVoucher(cid, voucher);

  APP.editVoucherId=null; APP._invoiceItems=[];
  showToast('Sales Invoice saved!','success');
  ServerStorage.saveAll();
  navigateBack();
}

// ================================================================
// PURCHASE BILL
// ================================================================
function renderPurchaseVoucher() {
  const cid=APP.cid; const el=document.getElementById('page-purchase'); if(!el) return;
  const ledgers=DB.getLedgers(cid);
  const creditors=ledgers.filter(l=>l.groupId==='g_cred');
  const stockItems=DB.getStockItems(cid);
  const editId=APP.editVoucherId;
  const v=editId?DB.getVoucher(cid,editId):null;

  if(v && v.type==='PURCHASE' && APP._invoiceItems.length===0) {
    APP._invoiceItems=v.items||[{itemId:'',name:'',hsn:'',qty:1,rate:0,gstRate:0,amount:0}];
    APP._invoiceParty=v.partyLedgerId||'';
  }
  if(!APP._invoiceItems.length) APP._invoiceItems=[{itemId:'',name:'',hsn:'',qty:1,rate:0,gstRate:0,amount:0}];

  el.innerHTML=`
  <div class="page-header"><h1>📦 ${editId?'Edit':'New'} Purchase Bill</h1>
    <div style="display:flex;gap:8px;">
      <button class="btn-scan" onclick="openBillScanner()">📷 Scan Bill (Auto-Fill)</button>
      <button class="action-btn" onclick="navigateBack()">← Back</button>
    </div>
  </div>
  <div class="sf-section">
    <div class="fg-row">
      <div class="fg"><label>Bill Date</label><input class="fi" type="date" id="purDate" value="${v?.date||todayStr()}"></div>
      <div class="fg"><label>Bill No</label><input class="fi" id="purNo" value="${v?.billNo||v?.voucherNo||''}" placeholder="Supplier bill no"></div>
    </div>
    <div class="fg-row">
      <div class="fg"><label>Supplier (Creditor)</label>
        <select class="fi" id="purParty" onchange="APP._invoiceParty=this.value">
          <option value="">-- Select Supplier --</option>
          ${creditors.map(l=>`<option value="${l.id}"${(v?.partyLedgerId||APP._invoiceParty)===l.id?' selected':''}>${l.name}</option>`).join('')}
        </select>
        <button class="item-add-btn" onclick="showAddLedger()">+ New Supplier</button>
      </div>
      <div class="fg"><label>Voucher No</label><input class="fi" id="purVNo" value="${v?.voucherNo||''}" placeholder="Auto"></div>
    </div>
  </div>
  <div class="sf-section">
    <div style="font-weight:700;margin-bottom:10px;">Items</div>
    <div style="overflow-x:auto;">
    <datalist id="purStockList">
      ${stockItems.map(si=>`<option value="${si.name}">`).join('')}
    </datalist>
    <table class="items-table">
      <thead><tr><th>#</th><th>Item / Description</th><th>HSN</th><th>Qty</th><th>Rate</th><th>GST%</th><th class="tr">Amount</th><th></th></tr></thead>
      <tbody id="purItems">
        ${APP._invoiceItems.map((item,i)=>`<tr>
          <td>${i+1}</td>
          <td><input class="fi" type="text" id="purItemName_${i}" list="purStockList" value="${item.name||''}" placeholder="Item Description" oninput="purItemNameChanged(${i},this.value)"></td>
          <td><input class="fi" id="purHsn_${i}" value="${item.hsn||''}" style="width:70px;"></td>
          <td><input class="fi tr" type="number" id="purQty_${i}" value="${item.qty||1}" step="0.001" style="width:70px;" oninput="calcPurLine(${i})"></td>
          <td><input class="fi tr" type="number" id="purRate_${i}" value="${item.rate||0}" step="0.01" style="width:90px;" oninput="calcPurLine(${i})"></td>
          <td><select class="fi" id="purGst_${i}" onchange="calcPurLine(${i})" style="width:70px;">
            ${GST_RATES.map(r=>`<option value="${r}"${(item.gstRate||0)==r?' selected':''}>${r}%</option>`).join('')}
          </select></td>
          <td class="tr bold" id="purAmt_${i}">${fmtMoney((item.qty||1)*(item.rate||0))}</td>
          <td><button class="item-del-btn" onclick="removePurItem(${i})">✕</button></td>
        </tr>`).join('')}
      </tbody>
    </table>
    </div>
    <button class="item-add-btn" onclick="addPurItem()">+ Add Item</button>
  </div>
  <div class="sf-section">
    <div class="inv-summary" id="purSummary"></div>
    <div class="fg"><label>Narration</label><input class="fi" id="purNarration" value="${v?.narration||''}" placeholder="Optional"></div>
    <div style="display:flex;gap:10px;margin-top:12px;">
      <button class="btn-save" onclick="savePurchaseBill('${editId||''}')" style="flex:1;">💾 Save Purchase Bill</button>
      ${editId?`<button class="btn-danger" onclick="deleteVoucherConfirm('${editId}')" style="padding:10px 20px;">🗑️</button>`:''}
    </div>
  </div>`;
  calcPurTotal();
}

function purItemNameChanged(idx, nameVal) {
  APP._invoiceItems[idx].name = nameVal;
  const si = DB.getStockItems(APP.cid).find(x => x.name.toLowerCase() === nameVal.toLowerCase());
  if(si) {
    APP._invoiceItems[idx].itemId = si.id;
    document.getElementById('purHsn_'+idx).value=si.hsn||'';
    document.getElementById('purRate_'+idx).value=si.openRate||0;
    document.getElementById('purGst_'+idx).value=si.gstRate||0;
    APP._invoiceItems[idx].hsn=si.hsn||'';
    APP._invoiceItems[idx].rate=si.openRate||0;
    APP._invoiceItems[idx].gstRate=si.gstRate||0;
    calcPurLine(idx);
  } else {
    APP._invoiceItems[idx].itemId = '';
  }
}

function calcPurLine(idx) {
  const qty=parseFloat(document.getElementById('purQty_'+idx)?.value)||0;
  const rate=parseFloat(document.getElementById('purRate_'+idx)?.value)||0;
  document.getElementById('purAmt_'+idx).textContent=fmtMoney(qty*rate);
  if(APP._invoiceItems[idx]) {
    APP._invoiceItems[idx].qty=qty; APP._invoiceItems[idx].rate=rate;
    APP._invoiceItems[idx].gstRate=parseFloat(document.getElementById('purGst_'+idx)?.value)||0;
    APP._invoiceItems[idx].hsn=document.getElementById('purHsn_'+idx)?.value||'';
  }
  calcPurTotal();
}

function calcPurTotal() {
  let taxable=0, totalGST=0;
  APP._invoiceItems.forEach((item,i)=>{
    const qty=parseFloat(document.getElementById('purQty_'+i)?.value)||0;
    const rate=parseFloat(document.getElementById('purRate_'+i)?.value)||0;
    const gstRate=parseFloat(document.getElementById('purGst_'+i)?.value)||0;
    taxable+=qty*rate;
    totalGST+=roundTo(qty*rate*gstRate/100);
  });
  const el=document.getElementById('purSummary');
  if(el) el.innerHTML=`
    <div class="inv-row"><span>Taxable Amount:</span><span>${fmtMoney(taxable)}</span></div>
    <div class="inv-row"><span>GST:</span><span>${fmtMoney(totalGST)}</span></div>
    <div class="inv-row total"><span>Total Bill:</span><span>${fmtMoney(taxable+totalGST)}</span></div>`;
}

function addPurItem() {
  APP._invoiceItems.push({itemId:'',name:'',hsn:'',qty:1,rate:0,gstRate:0});
  renderPurchaseVoucher();
}

function removePurItem(idx) {
  APP._invoiceItems.splice(idx,1);
  if(!APP._invoiceItems.length) APP._invoiceItems=[{itemId:'',name:'',hsn:'',qty:1,rate:0,gstRate:0}];
  renderPurchaseVoucher();
}

function savePurchaseBill(editId) {
  const cid=APP.cid;
  const date=document.getElementById('purDate').value;
  if(!date) { showToast('Select date','error'); return; }
  const billNo=document.getElementById('purNo').value.trim();
  let voucherNo=document.getElementById('purVNo').value.trim();
  const partyLedgerId=document.getElementById('purParty').value;
  const narration=document.getElementById('purNarration').value.trim();
  const s=DB.getSettings(cid);

  const items=[];
  let taxableAmount=0, totalGST=0, cgst=0, sgst=0, igst=0;
  APP._invoiceItems.forEach((item,i)=>{
    const qty=parseFloat(document.getElementById('purQty_'+i)?.value)||0;
    const rate=parseFloat(document.getElementById('purRate_'+i)?.value)||0;
    const gstRate=parseFloat(document.getElementById('purGst_'+i)?.value)||0;
    const hsn=document.getElementById('purHsn_'+i)?.value||'';
    if(qty>0 && rate>0) {
      const lineAmt=qty*rate;
      const lineGST=roundTo(lineAmt*gstRate/100);
      taxableAmount+=lineAmt; totalGST+=lineGST;
      items.push({ itemId:item.itemId, name:item.name||'Item', hsn, qty, rate, gstRate, amount:lineAmt, gstAmount:lineGST });
    }
  });
  if(items.length===0) { showToast('Add at least one item','error'); return; }

  const totalAmount=roundTo(taxableAmount+totalGST);
  cgst=roundTo(totalGST/2); sgst=roundTo(totalGST/2);

  DB.commit(cid);
  if(!voucherNo && !editId) voucherNo=DB.nextVoucherNo(cid, 'pur');

  const entries=[];
  // Dr: Purchase
  entries.push({ ledgerId:cid+'_pur', debit:taxableAmount, credit:0, particulars:'Purchase Account' });
  // Dr: Input GST
  if(cgst>0) entries.push({ ledgerId:cid+'_icgst', debit:cgst, credit:0, particulars:'Input CGST' });
  if(sgst>0) entries.push({ ledgerId:cid+'_isgst', debit:sgst, credit:0, particulars:'Input SGST' });
  // Cr: Creditor or Cash
  const crLedger=partyLedgerId||cid+'_cash';
  entries.push({ ledgerId:crLedger, debit:0, credit:totalAmount, particulars:DB.getLedger(cid,crLedger)?.name||'Cash' });

  const stockEntries=items.filter(it=>it.itemId).map(it=>({ itemId:it.itemId, qty:it.qty, rate:it.rate, direction:'in' }));
  const partyName=partyLedgerId?DB.getLedger(cid,partyLedgerId)?.name:'Cash Purchase';

  const voucher={
    id: editId||uid(), type:'PURCHASE', date, voucherNo, billNo, narration,
    entries, items, stockEntries,
    partyLedgerId, partyName,
    taxableAmount, gstAmount:totalGST, cgst, sgst, igst, totalAmount,
    createdAt: editId?(DB.getVoucher(cid,editId)?.createdAt||new Date().toISOString()):new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if(editId) DB.updateVoucher(cid, voucher);
  else DB.addVoucher(cid, voucher);

  APP.editVoucherId=null; APP._invoiceItems=[];
  showToast('Purchase Bill saved!','success');
  ServerStorage.saveAll();
  navigateBack();
}

// ================================================================
// STOCK MASTER
// ================================================================
function renderStockMaster() {
  const cid=APP.cid; const el=document.getElementById('page-stock'); if(!el) return;
  const items=DB.getStockItems(cid);

  el.innerHTML=`
  <div class="page-header"><h1>🏷️ Stock / Inventory</h1>
    <button class="btn-add" onclick="showAddStockItem()">+ New Item</button>
  </div>
  ${items.length===0?`<div class="empty-state"><div class="empty-icon">📦</div><div>No stock items yet. Create items to track inventory.</div></div>`:`
  <div class="table-wrap">
    <table class="data-table">
      <thead><tr><th>Item Name</th><th>HSN</th><th>Unit</th><th>GST%</th><th class="tr">Opening Qty</th><th class="tr">Current Qty</th><th class="tr">Avg Rate</th><th class="tr">Value</th><th>Actions</th></tr></thead>
      <tbody>
        ${items.map(item=>{
          const bal=DB.getStockBalance(cid,item.id);
          return `<tr>
            <td><b>${item.name}</b></td><td>${item.hsn||'—'}</td><td>${item.unit||'pcs'}</td><td>${item.gstRate||0}%</td>
            <td class="tr">${fmtNum(item.openQty||0,3)}</td>
            <td class="tr bold" style="color:${bal.qty>0?'var(--green)':'var(--red)'}">${fmtNum(bal.qty,3)}</td>
            <td class="tr">${fmtMoney(bal.avgRate)}</td>
            <td class="tr bold">${fmtMoney(bal.value)}</td>
            <td>
              <button class="act-btn" onclick="showEditStockItem('${item.id}')">✏️</button>
              <button class="act-btn danger" onclick="deleteStockConfirm('${item.id}')">🗑️</button>
            </td>
          </tr>`;}).join('')}
      </tbody>
    </table>
  </div>`}`;
}

function showAddStockItem() {
  document.getElementById('editStockId').value='';
  document.getElementById('stFormName').value='';
  populateHSNSelect('stFormHSN');
  document.getElementById('stFormUnit').value='pcs';
  populateGSTSelect('stFormGST');
  document.getElementById('stFormOpenQty').value='0';
  document.getElementById('stFormOpenRate').value='0';
  document.getElementById('stockModalTitle').textContent='New Stock Item';
  openModal('stockModal');
}

function showEditStockItem(sid) {
  const item=DB.getStockItem(APP.cid, sid);
  if(!item) return;
  document.getElementById('editStockId').value=item.id;
  document.getElementById('stFormName').value=item.name||'';
  populateHSNSelect('stFormHSN', item.hsn||'');
  document.getElementById('stFormUnit').value=item.unit||'pcs';
  populateGSTSelect('stFormGST', item.gstRate);
  document.getElementById('stFormOpenQty').value=item.openQty||0;
  document.getElementById('stFormOpenRate').value=item.openRate||0;
  document.getElementById('stockModalTitle').textContent='Edit Stock Item';
  openModal('stockModal');
}

function populateHSNSelect(selectId, selected='') {
  const el=document.getElementById(selectId);
  if(!el) return;
  el.innerHTML=HSN_COMMON.map(h=>`<option value="${h.code}"${h.code===selected?' selected':''}>${h.code} — ${h.desc}</option>`).join('');
}

function populateGSTSelect(selectId, selected=0) {
  const el=document.getElementById(selectId);
  if(!el) return;
  el.innerHTML=GST_RATES.map(r=>`<option value="${r}"${r==selected?' selected':''}>${r}%</option>`).join('');
}

function saveStockItem() {
  const cid=APP.cid;
  const name=document.getElementById('stFormName').value.trim();
  if(!name) { showToast('Enter item name','error'); return; }

  const item={
    id: document.getElementById('editStockId').value || uid(),
    name,
    hsn: document.getElementById('stFormHSN').value,
    unit: document.getElementById('stFormUnit').value,
    gstRate: parseFloat(document.getElementById('stFormGST').value)||0,
    openQty: parseFloat(document.getElementById('stFormOpenQty').value)||0,
    openRate: parseFloat(document.getElementById('stFormOpenRate').value)||0,
  };

  const editId=document.getElementById('editStockId').value;
  if(editId) { DB.updateStockItem(cid, item); }
  else { DB.addStockItem(cid, item); }

  closeModal('stockModal');
  renderStockMaster();
  showToast('Stock item saved!','success');
}

function deleteStockConfirm(sid) {
  const item=DB.getStockItem(APP.cid, sid);
  confirmAction(`Delete stock item "${item?.name}"?`, ()=>{
    DB.deleteStockItem(APP.cid, sid);
    renderStockMaster();
    showToast('Item deleted');
  });
}

// ================================================================
// REPORTS
// ================================================================
function renderReports() {
  const cid=APP.cid; const el=document.getElementById('page-reports'); if(!el) return;
  el.innerHTML=`
  <div class="page-header"><h1>Reports</h1></div>
  <div class="rpt-period">
    <span>Period:</span>
    <input type="date" id="rptFrom" value="${APP.reportPeriod.from}" onchange="APP.reportPeriod.from=this.value" class="date-input">
    <span>to</span>
    <input type="date" id="rptTo" value="${APP.reportPeriod.to}" onchange="APP.reportPeriod.to=this.value" class="date-input">
  </div>
  <div class="rpt-grid">
    <div class="rpt-card" onclick="generateTrialBalance()"><div class="rpt-icon">⚖️</div><div class="rpt-title">Trial Balance</div><div class="rpt-desc">All ledger balances</div></div>
    <div class="rpt-card" onclick="generatePL()"><div class="rpt-icon">📊</div><div class="rpt-title">Profit & Loss</div><div class="rpt-desc">Income vs Expenses</div></div>
    <div class="rpt-card" onclick="generateBS()"><div class="rpt-icon">🏛️</div><div class="rpt-title">Balance Sheet</div><div class="rpt-desc">Assets & Liabilities</div></div>
    <div class="rpt-card" onclick="navigateTo('dbook')"><div class="rpt-icon">📅</div><div class="rpt-title">Day Book</div><div class="rpt-desc">All daily entries</div></div>
    <div class="rpt-card" onclick="printCashbook(APP.reportPeriod.from,APP.reportPeriod.to)"><div class="rpt-icon">💵</div><div class="rpt-title">Cash Book</div><div class="rpt-desc">Cash receipts & payments</div></div>
    <div class="rpt-card" onclick="generateStockSummary()"><div class="rpt-icon">📦</div><div class="rpt-title">Stock Summary</div><div class="rpt-desc">Item-wise stock position</div></div>
    <div class="rpt-card" onclick="generateGSTSummary()"><div class="rpt-icon">🧾</div><div class="rpt-title">GST Summary</div><div class="rpt-desc">Input & Output GST</div></div>
    <div class="rpt-card" onclick="showLedgerReportSelector()"><div class="rpt-icon">📋</div><div class="rpt-title">Ledger Statement</div><div class="rpt-desc">Individual ledger history</div></div>
    <div class="rpt-card" onclick="navigateTo('audit')" style="border:1px solid var(--primary);"><div class="rpt-icon">🔍</div><div class="rpt-title" style="color:var(--primary);">AI Auditor</div><div class="rpt-desc">Find duplicates & AI insights</div></div>
  </div>`;
}

// ================================================================
// AUDIT & AI ANALYTICS PAGE
// ================================================================
function renderAuditPage() {
  const cid=APP.cid; const el=document.getElementById('page-audit'); if(!el) return;
  const dups=DB.findAllPotentialDuplicates(cid);
  
  el.innerHTML=`
  <div class="page-header">
    <h1>🔍 AI Auditor & Analytics</h1>
    <button class="action-btn" onclick="runAIAudit()">🤖 Run Full AI Health Check</button>
  </div>

  <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:20px;">
    
    <div>
      <div class="section-hdr">
        <span>Potential Duplicate Entries (${dups.length})</span>
        ${dups.length > 0 ? `<button class="action-btn" style="background:var(--red); font-size:12px; padding:6px 12px;" onclick="deleteSelectedDuplicates()">🗑️ Delete Selected</button>` : ''}
      </div>
      ${dups.length===0?`<div class="empty-state"><div class="empty-icon">✅</div><div>No duplicate entries found. Your data looks clean!</div></div>`:`
      <div style="margin-bottom:10px; font-size:12px; color:var(--text-secondary); display:flex; gap:15px; align-items:center;">
        <label style="display:flex; align-items:center; gap:5px; cursor:pointer;"><input type="checkbox" onchange="selectAllDuplicates(this.checked)"> Select All Duplicates</label>
        <span>(Keeping original entries safe)</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th style="width:40px">Sel</th><th>Role</th><th>Date</th><th>Type</th><th>Voucher No</th><th class="tr">Amount</th><th>Action</th></tr></thead>
          <tbody>
            ${dups.map(([a,b])=>`
              <tr style="background:#f8fafc; border-left:4px solid #94a3b8;">
                <td></td>
                <td style="font-size:10px; color:#64748b; font-weight:700;">ORIGINAL</td>
                <td>${fmtDate(a.date)}</td>
                <td>${a.type}</td>
                <td><b>${a.voucherNo}</b></td>
                <td class="tr">${fmtMoney(a.totalAmount)}</td>
                <td><button class="act-btn" onclick="openEditVoucher('${a.id}')">View</button></td>
              </tr>
              <tr style="background:#fff5f5; border-left:4px solid #fecaca; border-bottom:2px solid #fee2e2;">
                <td><input type="checkbox" class="dup-check" data-id="${b.id}"></td>
                <td style="font-size:10px; color:var(--red); font-weight:700;">DUPLICATE</td>
                <td>${fmtDate(b.date)}</td>
                <td>${b.type}</td>
                <td><b>${b.voucherNo}</b></td>
                <td class="tr bold">${fmtMoney(b.totalAmount)}</td>
                <td><button class="act-btn danger" onclick="openEditVoucher('${b.id}')">Review</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`}
    </div>

    <div>
      <div class="section-hdr"><span>AI Business Insights</span></div>
      <div id="aiAuditResult" class="stat-card" style="min-height:300px;background:#f8fafc;padding:20px;line-height:1.6;">
        <div style="color:var(--text-secondary);text-align:center;padding-top:100px;">
          Click "Run Full AI Health Check" to analyze your business performance, cash flow, and growth.
        </div>
      </div>
    </div>

  </div>
  `;
}

async function runAIAudit() {
  const cid=APP.cid;
  const resultEl=document.getElementById('aiAuditResult');
  if(!resultEl) return;
  
  resultEl.innerHTML=`<div style="text-align:center;padding-top:100px;"><div class="loading-spinner"></div><br>AI Auditor is analyzing your company books...</div>`;
  
  // Collect detailed data for AI
  const pl = DB.getTrialBalance(cid);
  const balances = DB.getAllLedgerBalances(cid);
  const company = DB.getCompany(cid);
  const s = DB.getSettings(cid);
  
  const prompt = `Perform a rigorous financial audit for "${company?.name}" (FY ${s.fy}). 
  Identify any accounting anomalies (like negative cash, unbalanced journals).
  Provide:
  1. Audit Summary: High-level overview.
  2. The Good: Top 3 strengths.
  3. The Bad: Critical concerns or red flags.
  4. Strategic Roadmap: Specific steps for growth and stability.
  
  Current Trial Balance: ${JSON.stringify(pl.rows)}
  Ledger Balances: ${JSON.stringify(balances)}
  
  Output the report body in professional HTML. 
  RULES:
  - Use <h3> for section titles.
  - Use <ul>/<li> for points.
  - Use <b> for emphasis.
  - Use colors like #059669 for good and #dc2626 for bad (apply only to headers or specific values).
  - DO NOT use inline font-family or font-size styles.
  - DO NOT include <html> or <body> tags.`;

  try {
    const res = await AI.ask(prompt);
    APP._lastAuditReport = res.text; // Store for printing
    resultEl.innerHTML = `
      <div class="audit-report-container" style="background:white; border-radius:12px; box-shadow:0 10px 30px rgba(0,0,0,0.1); border:1px solid #e2e8f0; overflow:hidden;">
        <div style="background:var(--primary); color:white; padding:20px; display:flex; justify-content:space-between; align-items:center;">
          <div>
            <div style="font-size:20px; font-weight:800; font-family:'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;">FINANCIAL HEALTH CERTIFICATE</div>
            <div style="font-size:12px; opacity:0.9;">Generated by AI Auditor Pro • ${fmtDate(todayStr())}</div>
          </div>
          <button class="action-btn" onclick="printAIAudit()" style="background:rgba(255,255,255,0.2); color:white; border:1px solid rgba(255,255,255,0.4);">🖨️ Print Report</button>
        </div>
        <div style="padding:24px; font-size:14px; color:#334155; line-height:1.7; font-family:'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;">
          ${formatAIText(res.text)}
        </div>
        <div style="background:#f8fafc; padding:15px 24px; border-top:1px solid #e2e8f0; font-size:11px; color:#64748b; display:flex; align-items:center; gap:10px;">
          <span style="font-size:18px;">🛡️</span>
          <div><b>Official Disclaimer:</b> This analysis is generated by Artificial Intelligence based on your recorded transactions. It serves as a management tool and should not be used as a substitute for a statutory audit by a Chartered Accountant.</div>
        </div>
      </div>`;
  } catch(e) {
    resultEl.innerHTML = `<div style="color:var(--red); text-align:center; padding-top:100px;">⚠️ Failed to connect to AI engine. Please check your internet and API settings.</div>`;
  }
}

function printAIAudit() {
  const co = DB.getCompany(APP.cid);
  const body = APP._lastAuditReport || 'No report found.';
  const html = `
    <div style="max-width:800px; margin:0 auto; padding:40px; border:10px double #4f46e5; background:white;">
      <div style="text-align:center; margin-bottom:40px;">
        <div style="font-size:28px; font-weight:900; color:#4f46e5; margin-bottom:5px;">AI FINANCIAL AUDIT REPORT</div>
        <div style="font-size:16px; font-weight:700;">${co?.name}</div>
        <div style="width:100px; height:3px; background:#4f46e5; margin:15px auto;"></div>
        <div style="font-size:12px; color:#64748b;">Report Date: ${fmtDate(todayStr())}</div>
      </div>
      <div style="font-size:14px; line-height:1.8; color:#1e293b;">
        ${formatAIText(body)}
      </div>
      <div style="margin-top:50px; padding-top:20px; border-top:1px solid #e2e8f0; font-size:10px; color:#64748b; font-style:italic;">
        This document is an AI-generated business intelligence report. It is intended for internal decision-making and performance monitoring.
      </div>
    </div>
  `;
  printWindow(html, `Audit Report — ${co?.name}`);
}

function selectAllDuplicates(checked) {
  document.querySelectorAll('.dup-check').forEach(cb => cb.checked = checked);
}

function deleteSelectedDuplicates() {
  const selected = Array.from(document.querySelectorAll('.dup-check:checked')).map(cb => cb.dataset.id);
  if (selected.length === 0) { showToast('No duplicates selected', 'error'); return; }
  
  confirmAction(`Delete ${selected.length} duplicate entries? This cannot be undone easily.`, () => {
    DB.commit(APP.cid);
    selected.forEach(id => DB.deleteVoucher(APP.cid, id));
    showToast(`Deleted ${selected.length} duplicates`, 'success');
    renderAuditPage();
  });
}

// ================================================================
// DAY BOOK
// ================================================================
 function renderDayBook() {
  const cid=APP.cid; const el=document.getElementById('page-dbook'); if(!el) return;
  const date=APP.dbookDate;
  const vouchers=DB.getVouchers(cid).filter(v=>v.date===date).sort((a,b)=>a.voucherNo?.localeCompare(b.voucherNo));

  let totalDebit=0, totalCredit=0;
  vouchers.forEach(v=>{ (v.entries||[]).forEach(e=>{totalDebit+=parseFloat(e.debit)||0;totalCredit+=parseFloat(e.credit)||0;}); });

  el.innerHTML=`
  <div class="page-header">
    <h1>📅 Day Book</h1>
    <div style="display:flex;gap:8px;align-items:center;">
      <input type="date" id="dbDate" value="${date}" onchange="APP.dbookDate=this.value;renderDayBook()" class="date-input">
      <button class="action-btn" onclick="printDayBook('${date}')">🖨️ Print</button>
    </div>
  </div>
  <div class="report-summary-cards" style="display:flex;gap:12px;margin-bottom:20px;flex-wrap:wrap;">
    <div class="stat-card" style="padding:12px 16px;min-width:140px;flex:1;">
      <div class="stat-label">Transactions</div>
      <div class="stat-val" style="font-size:18px;">${vouchers.length}</div>
    </div>
    <div class="stat-card" style="padding:12px 16px;min-width:140px;flex:1;">
      <div class="stat-label">Total Debit</div>
      <div class="stat-val grn" style="font-size:18px;">${fmtMoney(totalDebit)}</div>
    </div>
    <div class="stat-card" style="padding:12px 16px;min-width:140px;flex:1;">
      <div class="stat-label">Total Credit</div>
      <div class="stat-val red" style="font-size:18px;">${fmtMoney(totalCredit)}</div>
    </div>
    <div class="stat-card" style="padding:12px 16px;min-width:140px;flex:1;background:${Math.abs(totalDebit-totalCredit)<0.01?'#f0fdf4':'#fef2f2'};">
      <div class="stat-label">Status</div>
      <div class="stat-val" style="font-size:18px;color:${Math.abs(totalDebit-totalCredit)<0.01?'var(--green)':'var(--red)'};">${Math.abs(totalDebit-totalCredit)<0.01?'Balanced':'Unbalanced'}</div>
    </div>
  </div>
  ${vouchers.length===0?`<div class="empty-state">No transactions on ${fmtDate(date)}</div>`:`
  <div class="table-wrap">
    <table class="data-table">
      <thead><tr><th style="width:120px">Voucher No</th><th style="width:100px">Type</th><th>Ledger Account / Narration</th><th class="tr" style="width:120px">Debit (₹)</th><th class="tr" style="width:120px">Credit (₹)</th></tr></thead>
      <tbody>
        ${vouchers.map(v=>{
          const ledgers=DB.getLedgers(cid);
          return (v.entries||[]).map((e,i)=>{
            const l=ledgers.find(x=>x.id===e.ledgerId);
            const isLast = i === v.entries.length - 1;
            return `<tr onclick="openEditVoucher('${v.id}')" style="cursor:pointer;${isLast?'border-bottom:2px solid #e2e8f0;':''}">
              ${i===0?`
              <td rowspan="${v.entries.length}" style="background:#f8fafc;vertical-align:top;padding-top:12px;"><b>${v.voucherNo}</b></td>
              <td rowspan="${v.entries.length}" style="background:#f8fafc;vertical-align:top;padding-top:12px;"><span class="vtype-badge" style="background:${VTYPES[v.type]?.color||'#888'}20;color:${VTYPES[v.type]?.color||'#888'}">${VTYPES[v.type]?.label||v.type}</span></td>
              `:''}
              <td style="${i>0?'padding-left:30px;':''}">
                <div style="font-weight:600;color:var(--text);">${l?.name||e.ledgerId}</div>
                ${e.narration || (i===0 && v.narration) ? `<div style="font-size:11px;color:var(--text-secondary);margin-top:2px;">${e.narration||v.narration}</div>` : ''}
              </td>
              <td class="tr grn bold">${e.debit>0?fmtMoney(e.debit):''}</td>
              <td class="tr red bold">${e.credit>0?fmtMoney(e.credit):''}</td>
            </tr>`;}).join('');
          }).join('')}
        <tr class="subtotal-row" style="background:#f1f5f9 !important;">
          <td colspan="3" class="tr"><b>GRAND TOTAL</b></td>
          <td class="tr bold" style="font-size:15px;color:var(--green);">${fmtMoney(totalDebit)}</td>
          <td class="tr bold" style="font-size:15px;color:var(--red);">${fmtMoney(totalCredit)}</td>
        </tr>
      </tbody>
    </table>
  </div>`}`;
}

// ================================================================
// GST PAGE
// ================================================================
function renderGSTPage() {
  const cid=APP.cid; const el=document.getElementById('page-gst'); if(!el) return;
  const s=DB.getSettings(cid);
  const salesVouchers=DB.getVouchers(cid).filter(v=>v.type==='SALES');
  const purchVouchers=DB.getVouchers(cid).filter(v=>v.type==='PURCHASE');

  el.innerHTML=`
  <div class="page-header"><h1>GST Management</h1></div>
  ${!s.gst?`<div class="info-box warn">⚠️ GST is not enabled for this company. Go to Settings to enable GST and enter GSTIN.</div>`:''}
  <div class="rpt-grid" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr));margin-bottom:24px;">
    <div class="rpt-card" onclick="navigateTo('sales')"><div class="rpt-icon">🧾</div><div class="rpt-title">New Sales Invoice</div></div>
    <div class="rpt-card" onclick="navigateTo('purchase')"><div class="rpt-icon">📦</div><div class="rpt-title">New Purchase Bill</div></div>
    <div class="rpt-card" onclick="generateGSTSummary()"><div class="rpt-icon">📊</div><div class="rpt-title">GST Summary</div></div>
    <div class="rpt-card" onclick="navigateTo('ewaybill')"><div class="rpt-icon">🚚</div><div class="rpt-title">E-Way Bills</div></div>
  </div>

  <div class="section-hdr"><span>Sales Invoices (${salesVouchers.length})</span><button class="link-btn" onclick="navigateTo('sales')">+ New Sale</button></div>
  <div class="table-wrap" style="margin-bottom:24px;">
    <table class="data-table">
      <thead><tr><th>Invoice No</th><th>Date</th><th>Customer</th><th class="tr">Taxable</th><th class="tr">GST</th><th class="tr">Total</th><th>Action</th></tr></thead>
      <tbody>
        ${salesVouchers.length===0?`<tr><td colspan="7" class="empty-cell">No sales invoices</td></tr>`:
        salesVouchers.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10).map(v=>`<tr>
          <td><b>${v.voucherNo}</b></td><td>${fmtDate(v.date)}</td>
          <td>${v.partyName||'Walk-in'}</td>
          <td class="tr">${fmtMoney(v.taxableAmount||0)}</td>
          <td class="tr">${fmtMoney(v.gstAmount||0)}</td>
          <td class="tr bold">${fmtMoney(v.totalAmount||0)}</td>
          <td><button class="act-btn" onclick="printSalesInvoice('${v.id}')">🖨️ Print</button></td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>

  <div class="section-hdr"><span>Purchase Bills (${purchVouchers.length})</span><button class="link-btn" onclick="navigateTo('purchase')">+ New Purchase</button></div>
  <div class="table-wrap">
    <table class="data-table">
      <thead><tr><th>Bill No</th><th>Date</th><th>Supplier</th><th class="tr">Taxable</th><th class="tr">GST</th><th class="tr">Total</th><th>Action</th></tr></thead>
      <tbody>
        ${purchVouchers.length===0?`<tr><td colspan="7" class="empty-cell">No purchase bills</td></tr>`:
        purchVouchers.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10).map(v=>`<tr>
          <td><b>${v.billNo||v.voucherNo}</b></td><td>${fmtDate(v.date)}</td>
          <td>${v.partyName||'Unknown'}</td>
          <td class="tr">${fmtMoney(v.taxableAmount||0)}</td>
          <td class="tr">${fmtMoney(v.gstAmount||0)}</td>
          <td class="tr bold">${fmtMoney(v.totalAmount||0)}</td>
          <td><button class="act-btn" onclick="printPurchaseBill('${v.id}')">🖨️ Print</button></td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

// ================================================================
// E-WAY BILL PAGE
// ================================================================
function renderEwayPage() {
  const cid=APP.cid; const el=document.getElementById('page-ewaybill'); if(!el) return;
  const bills=[...DB.getEwayBills(cid)].sort((a,b)=>new Date(b.date)-new Date(a.date));

  el.innerHTML=`
  <div class="page-header">
    <h1>🚚 E-Way Bills</h1>
    <div style="display:flex;gap:8px;">
      <button class="btn-add" onclick="showAddEwayBill()">+ New E-Way Bill</button>
      <button class="action-btn" onclick="exportEwayJSON()">📥 Export JSON</button>
    </div>
  </div>
  <div class="info-box warn">⚠️ E-way bill is required for goods > ₹50,000. Actual e-way bill numbers must be generated on the GST portal (ewaybillgst.gov.in). This module helps you record and print e-way bill details.</div>
  ${bills.length===0?`<div class="empty-state"><div class="empty-icon">🚚</div><div>No E-Way Bills. Click "+ New E-Way Bill" to create one.</div></div>`:`
  <div class="table-wrap">
    <table class="data-table">
      <thead><tr><th>EWB No</th><th>Date</th><th>From → To</th><th>Vehicle</th><th>Mode</th><th class="tr">Value</th><th>Actions</th></tr></thead>
      <tbody>
        ${bills.map(b=>`<tr>
          <td><b>${b.ewbNo||'(Pending)'}</b></td><td>${fmtDate(b.date)}</td>
          <td>${b.fromName||''} → ${b.toName||''}</td>
          <td>${b.vehicleNo||'—'}</td><td>${b.transportMode||'Road'}</td>
          <td class="tr bold">${fmtMoney(b.totalValue||0)}</td>
          <td>
            <button class="act-btn" onclick="printEwayBill('${b.id}')">🖨️</button>
            <button class="act-btn" onclick="showAddEwayBill('${b.id}')">✏️</button>
            <button class="act-btn danger" onclick="deleteEwayBill('${b.id}')">🗑️</button>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`}`;
}

// ================================================================
// COMPANIES PAGE
// ================================================================
function renderCompaniesPage() {
  const el=document.getElementById('page-companies'); if(!el) return;
  const companies=DB.getCompanies();
  el.innerHTML=`
  <div class="page-header"><h1>Companies</h1><button class="btn-add" onclick="showAddCompany()">+ New Company</button></div>
  <div class="company-cards">
    ${companies.length===0?`<div class="empty-state">No companies yet. Click "+ New Company" to start.</div>`:
    companies.map(co=>{
      const s=DB.getSettings(co.id);
      const ledgerCount=DB.getLedgers(co.id).length;
      const vCount=DB.getVouchers(co.id).length;
      const hasCoPIN = !!DB.getCompanyPin(co.id);
      return `<div class="co-card${co.id===APP.cid?' active':''}">
        <div class="co-avatar" style="background:${co.color||'#4f46e5'}">${co.name.charAt(0)}</div>
        <div class="co-info">
          <div class="co-name">${co.name} ${hasCoPIN?'<span title="Company PIN set" style="font-size:12px">🔒</span>':''}</div>
          <div class="co-type">${co.type||'Business'}${s.gst?' · GST ✓':''}</div>
          <div class="co-stats">${ledgerCount} ledgers · ${vCount} transactions</div>
        </div>
        <div class="co-actions">
          <button class="btn-add" onclick="openCompanyWithPIN('${co.id}')">Open ›</button>
          <button class="act-btn" onclick="showEditCompany('${co.id}')">✏️</button>
          <button class="act-btn" title="${hasCoPIN?'Change/Remove':'Set'} Company PIN" onclick="setCompanyPINPrompt('${co.id}','${co.name}')">${hasCoPIN?'🔑':'🔓'}</button>
          <button class="act-btn danger" onclick="deleteCompanyConfirm('${co.id}')">🗑️</button>
          <button class="act-btn" onclick="backupCompany('${co.id}')">💾</button>
        </div>
      </div>`;
    }).join('')}
  </div>
  <div style="margin-top:20px;">
    <button class="action-btn" onclick="restoreBackup()">📥 Restore from Backup</button>
  </div>`;
}

// ================================================================
// SETTINGS PAGE
// ================================================================
function renderSettingsPage() {
  if(!APP.cid) return;
  const cid=APP.cid; const s=DB.getSettings(cid); const co=DB.getCompany(cid);
  const el=document.getElementById('page-settings'); if(!el) return;

  el.innerHTML=`
  <div class="page-header"><h1>⚙️ Settings — ${co?.name||''}</h1></div>
  <div class="settings-form">
    <div class="sf-section"><div class="sf-title">Company Information</div>
      <div class="fg"><label>GST Enabled</label>
        <div class="toggle-row">
          <button class="tog-btn${s.gst?' active':''}" onclick="togglesettingGST(true)">✅ GST Company</button>
          <button class="tog-btn${!s.gst?' active':''}" onclick="togglesettingGST(false)">Non-GST</button>
        </div>
      </div>
      ${s.gst?`
      <div class="fg"><label>GSTIN</label><input class="fi" id="sGSTIN" value="${s.gstin||''}" placeholder="15-digit GSTIN" maxlength="15"></div>
      <div class="fg"><label>Legal Name (as per GST)</label><input class="fi" id="sLegalName" value="${s.legalName||''}" placeholder="Legal business name"></div>
      <div class="fg"><label>State</label>
        <select class="fi" id="sState">
          ${STATES.map(st=>`<option value="${st.name}" data-code="${st.code}"${s.state===st.name?' selected':''}>${st.name}</option>`).join('')}
        </select>
      </div>
      `:''}
      <div class="fg"><label>Business Address</label><textarea class="fi" id="sAddress" rows="2" placeholder="Full address">${s.address||''}</textarea></div>
      <div class="fg"><label>Phone</label><input class="fi" id="sPhone" value="${s.phone||''}" placeholder="Phone number"></div>
      <div class="fg"><label>Email</label><input class="fi" id="sEmail" value="${s.email||''}" placeholder="Email"></div>
    </div>
    <div class="sf-section"><div class="sf-title">Banking Details (for invoices)</div>
      <div class="fg"><label>Bank Name</label><input class="fi" id="sBankName" value="${s.bankName||''}" placeholder="e.g. State Bank of India"></div>
      <div class="fg"><label>Account Number</label><input class="fi" id="sBankAcc" value="${s.bankAcc||''}" placeholder="Account number"></div>
      <div class="fg"><label>IFSC Code</label><input class="fi" id="sBankIFSC" value="${s.bankIFSC||''}" placeholder="e.g. SBIN0001234"></div>
    </div>
    <div class="sf-section"><div class="sf-title">Voucher Numbering</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="fg"><label>Sales Invoice Prefix</label><input class="fi" id="sInvPrefix" value="${s.invPrefix||'INV'}" placeholder="INV" maxlength="6"></div>
        <div class="fg"><label>Purchase Bill Prefix</label><input class="fi" id="sPurPrefix" value="${s.purPrefix||'PUR'}" placeholder="PUR" maxlength="6"></div>
        <div class="fg"><label>Receipt Prefix</label><input class="fi" id="sRecPrefix" value="${s.recPrefix||'REC'}" placeholder="REC" maxlength="6"></div>
        <div class="fg"><label>Payment Prefix</label><input class="fi" id="sPayPrefix" value="${s.payPrefix||'PAY'}" placeholder="PAY" maxlength="6"></div>
      </div>
      <div class="fg"><label>Credit Days (for overdue)</label><input class="fi" type="number" id="sCreditDays" value="${s.creditDays||30}" min="1"></div>
    </div>
    <div class="sf-section"><div class="sf-title">Security</div>
      <button class="action-btn" onclick="showChangePIN()">🔒 Change PIN</button>
      <button class="action-btn" onclick="lockApp();showScreen('loginScreen')" style="margin-left:8px;">🚪 Lock App</button>
    </div>
    <div class="sf-section">
      <div class="sf-title">☁️ Google Drive Cloud Sync</div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;line-height:1.6;">
        Your data will auto-sync to Google Drive whenever you make changes. Works offline — syncs when internet is available.
        <br>Status: <b id="gdriveStatusText">${typeof GDrive!=='undefined' ? GDrive.statusText() : 'Loading...'}</b>
      </div>
      <div class="fg"><label>Google OAuth Client ID</label>
        <input class="fi" id="gdriveClientId" value="${typeof GDrive!=='undefined' ? GDrive.CLIENT_ID : ''}" placeholder="Paste your Client ID here (ends with .apps.googleusercontent.com)">
        <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Get free Client ID at <a href="https://console.cloud.google.com" target="_blank" style="color:var(--primary);">console.cloud.google.com</a> → APIs &amp; Services → Credentials → OAuth 2.0 Client ID (Web app, origin: http://localhost:54321)</div>
      </div>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
        <button class="btn-add" onclick="saveGDriveClientId()">💾 Save Client ID</button>
        <button class="action-btn" onclick="GDrive.connect()" id="gdrivConnectBtn">☁️ Connect Google Drive</button>
        <button class="action-btn" onclick="GDrive.upload();showToast('Syncing to Drive...','success')" style="display:${typeof GDrive!=='undefined'&&GDrive._connected?'inline-block':'none'}" id="gdriveSyncBtn">🔄 Sync Now</button>
        <button class="act-btn danger" onclick="GDrive.disconnect()" style="display:${typeof GDrive!=='undefined'&&GDrive._connected?'inline-block':'none'}" id="gdriveDisconnectBtn">✕ Disconnect</button>
      </div>
    </div>
    <div class="sf-section" style="border: 1px solid #fecaca; background: #fff5f5;">
      <div class="sf-title" style="color:var(--red);">🚨 Data Recovery & Safety</div>
      <div style="font-size:11px; margin-bottom:12px; color:#b91c1c;">
        If your data is lost or corrupted, you can restore from these automatic USB backups.
        <br><b>Note:</b> Restoring will overwrite your current browser data.
      </div>
      <button class="action-btn" style="background:var(--red); color:white; width:100%; margin-bottom:10px; padding:10px;" onclick="loadUSBBackupsList()">🔍 Scan USB for Backups</button>
      <div id="usbBackupsList" style="max-height:250px; overflow-y:auto; background:white; border:1px solid #fecaca; border-radius:8px; font-size:12px;">
        <div style="padding:15px; text-align:center; color:#94a3b8; font-style:italic;">History will appear here after scanning.</div>
      </div>
    </div>
    <button class="btn-add" style="margin-top:8px;width:100%;" onclick="saveSettings()">💾 Save Settings</button>
  </div>`;
}

function togglesettingGST(val) {
  const s=DB.getSettings(APP.cid); s.gst=val; DB.setSettings(APP.cid,s);
  const companies=DB.getCompanies(); const idx=companies.findIndex(c=>c.id===APP.cid);
  if(idx>=0){companies[idx].gst=val;DB.setCompanies(companies);}
  updateCompanyHeader(); renderSettingsPage();
}

function saveGDriveClientId() {
  const id = document.getElementById('gdriveClientId')?.value?.trim();
  if (!id) { showToast('Enter a Client ID first', 'error'); return; }
  if (typeof GDrive !== 'undefined') GDrive.saveClientId(id);
}


function saveSettings() {
  const cid=APP.cid; const s=DB.getSettings(cid);
  const g=id=>{const e=document.getElementById(id);return e?.value?.trim()||'';};
  if(s.gst){
    s.gstin=g('sGSTIN'); s.legalName=g('sLegalName');
    const stEl=document.getElementById('sState');
    if(stEl){s.state=stEl.value;s.stateCode=stEl.options[stEl.selectedIndex]?.dataset?.code||'';}
  }
  s.address=g('sAddress'); s.phone=g('sPhone'); s.email=g('sEmail');
  s.bankName=g('sBankName'); s.bankAcc=g('sBankAcc'); s.bankIFSC=g('sBankIFSC');
  s.invPrefix=g('sInvPrefix')||'INV'; s.purPrefix=g('sPurPrefix')||'PUR';
  s.recPrefix=g('sRecPrefix')||'REC'; s.payPrefix=g('sPayPrefix')||'PAY';
  s.creditDays=parseInt(document.getElementById('sCreditDays')?.value)||30;
  DB.setSettings(cid,s); showToast('Settings saved!','success'); updateCompanyHeader();
}

// ================================================================
// BACKUP
// ================================================================
function backupCompany(cid) {
  const co=DB.getCompany(cid);
  const data=JSON.stringify(DB.exportCompany(cid),null,2);
  dload(`${co?.name||cid}_backup_${todayStr()}.json`,'application/json',data);
  DB.markBackupDone();
  showToast('Backup downloaded!','success');
}

function restoreBackup() {
  const input=document.createElement('input'); input.type='file'; input.accept='.json';
  input.onchange=e=>{
    const file=e.target.files[0]; if(!file) return;
    const r=new FileReader();
    r.onload=ev=>{try{if(DB.importCompany(JSON.parse(ev.target.result))){showToast('Restored!','success');renderCompanySelector();renderCurrentPage();}else showToast('Invalid file','error');}catch{showToast('Failed to read file','error');}};
    r.readAsText(file);
  };
  input.click();
}

let _backupDir=null;
async function setupFolderBackup() {
  if(!window.showDirectoryPicker){showToast('Use Chrome browser for folder backup','error');backupCompany(APP.cid);return;}
  try{_backupDir=await window.showDirectoryPicker({mode:'readwrite'});showToast('Folder set! Auto-backup active.','success');doFolderBackup();}catch(e){if(e.name!=='AbortError')showToast('Folder selection failed','error');}
}
async function doFolderBackup(){
  if(!_backupDir) return;
  try{const companies=DB.getCompanies();const data=companies.reduce((a,co)=>{a[co.id]=DB.exportCompany(co.id);return a;},{});const fh=await _backupDir.getFileHandle(`cashbook_backup_${todayStr()}.json`,{create:true});const w=await fh.createWritable();await w.write(JSON.stringify(data,null,2));await w.close();}catch(e){console.warn('Folder backup failed',e);}
}
setInterval(()=>{if(_backupDir)doFolderBackup();},5*60*1000);

// ================================================================
// PRINT REPORTS
// ================================================================
function printQuickDayBook() { APP.dbookDate=todayStr(); printDayBook(todayStr()); }

function printDayBook(date) {
  const cid=APP.cid; const co=DB.getCompany(cid); const s=DB.getSettings(cid);
  const vouchers=DB.getVouchers(cid).filter(v=>v.date===date).sort((a,b)=>a.voucherNo?.localeCompare(b.voucherNo));
  const ledgers=DB.getLedgers(cid);
  let totalDr=0,totalCr=0;
  vouchers.forEach(v=>{(v.entries||[]).forEach(e=>{totalDr+=parseFloat(e.debit)||0;totalCr+=parseFloat(e.credit)||0;});});
  const html=`
  <div class="hdr"><div><div class="logo">${co?.name}</div>${s.gst&&s.gstin?`<div class="sub">GSTIN: ${s.gstin}</div>`:''}<div class="sub">${s.address||''}</div></div><div style="text-align:right;"><div style="font-size:14px;font-weight:700;">DAY BOOK</div><div>${fmtDate(date)}</div></div></div>
  <div class="sum">
    <div class="sum-box"><div class="sum-val">${vouchers.length}</div><div class="sum-lbl">Vouchers</div></div>
    <div class="sum-box"><div class="sum-val grn">${fmtMoney(totalDr)}</div><div class="sum-lbl">Total Debit</div></div>
    <div class="sum-box"><div class="sum-val red">${fmtMoney(totalCr)}</div><div class="sum-lbl">Total Credit</div></div>
  </div>
  <table><thead><tr><th>Voucher No</th><th>Type</th><th>Ledger</th><th>Narration</th><th class="tr">Debit</th><th class="tr">Credit</th></tr></thead><tbody>
  ${vouchers.map(v=>{return (v.entries||[]).map((e,i)=>{const l=ledgers.find(x=>x.id===e.ledgerId);return `<tr>${i===0?`<td rowspan="${v.entries.length}"><b>${v.voucherNo}</b></td><td rowspan="${v.entries.length}">${v.type}</td>`:''}<td>${l?.name||''}</td><td>${e.narration||v.narration||''}</td><td class="tr">${e.debit>0?fmtMoney(e.debit):''}</td><td class="tr">${e.credit>0?fmtMoney(e.credit):''}</td></tr>`;}).join('');}).join('')}
  <tr class="bold"><td colspan="4">TOTAL</td><td class="tr">${fmtMoney(totalDr)}</td><td class="tr">${fmtMoney(totalCr)}</td></tr></tbody></table>`;
  printWindow(html, `Day Book — ${fmtDate(date)} — ${co?.name}`);
}

function printCashbook(from, to) {
  const cid=APP.cid; const co=DB.getCompany(cid); const cashLid=cid+'_cash';
  const {openingBal,periodDebit,periodCredit,closingBal}=DB.getLedgerBalanceRange(cid,cashLid,from,to);
  const txns=DB.getLedgerTransactions(cid,cashLid,from,to);
  let running=openingBal;
  const html=`
  <div class="hdr"><div><div class="logo">${co?.name}</div></div><div style="text-align:right;"><div style="font-weight:700;">CASH BOOK</div><div>${fmtDate(from)} to ${fmtDate(to)}</div></div></div>
  <table><thead><tr><th>Date</th><th>Voucher No</th><th>Narration</th><th class="tr">Receipts</th><th class="tr">Payments</th><th class="tr">Balance</th></tr></thead><tbody>
  <tr class="bold"><td colspan="3">Opening Balance</td><td class="tr">${openingBal>=0?fmtMoney(openingBal):''}</td><td class="tr">${openingBal<0?fmtMoney(Math.abs(openingBal)):''}</td><td class="tr">${fmtMoney(Math.abs(openingBal))} ${openingBal>=0?'Dr':'Cr'}</td></tr>
  ${txns.map(t=>{running=running+t.debit-t.credit;return`<tr><td>${fmtDate(t.date)}</td><td>${t.voucherNo||''}</td><td>${t.particulars||t.narration||''}</td><td class="tr grn">${t.debit>0?fmtMoney(t.debit):''}</td><td class="tr red">${t.credit>0?fmtMoney(t.credit):''}</td><td class="tr bold">${fmtMoney(Math.abs(running))} ${running>=0?'Dr':'Cr'}</td></tr>`;}).join('')}
  <tr class="bold bg"><td colspan="3">CLOSING BALANCE</td><td class="tr">${fmtMoney(periodDebit)}</td><td class="tr">${fmtMoney(periodCredit)}</td><td class="tr">${fmtMoney(Math.abs(closingBal))} ${closingBal>=0?'Dr':'Cr'}</td></tr></tbody></table>`;
  printWindow(html, `Cash Book — ${co?.name}`);
}

// ================================================================
// GENERATE FINANCIAL REPORTS
// ================================================================
 function generateTrialBalance() {
  const cid=APP.cid; const co=DB.getCompany(cid);
  const ledgers=DB.getLedgers(cid);
  const rows=[];
  let totalDr=0, totalCr=0;
  
  // Categorize by group
  const grouped = {};
  ledgers.forEach(l => {
    const bal=DB.getLedgerBalanceRange(cid,l.id,'1970-01-01',APP.reportPeriod.to);
    if(bal.closingBal === 0) return;
    
    const dr = bal.closingBal >= 0 ? bal.closingBal : 0;
    const cr = bal.closingBal < 0 ? Math.abs(bal.closingBal) : 0;
    totalDr += dr; totalCr += cr;
    
    const g = GROUPS.find(x => x.id === l.groupId);
    const gName = g ? g.name : 'Other';
    if (!grouped[gName]) grouped[gName] = { name: gName, dr: 0, cr: 0, items: [] };
    grouped[gName].dr += dr;
    grouped[gName].cr += cr;
    grouped[gName].items.push({ name: l.name, dr, cr });
  });

  const balanced = Math.abs(totalDr - totalCr) < 0.01;
  const html = `
    <div class="hdr">
      <div class="logo">${co?.name}</div>
      <div style="text-align:right;">
        <div style="font-size:16px;font-weight:700;">TRIAL BALANCE</div>
        <div>As of ${fmtDate(APP.reportPeriod.to)}</div>
      </div>
    </div>
    
    <div style="margin-top:20px;">
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="text-align:left;padding:8px;border:1px solid #e2e8f0;">Particulars (Ledger Name)</th>
            <th style="text-align:right;padding:8px;border:1px solid #e2e8f0;width:120px;">Debit (₹)</th>
            <th style="text-align:right;padding:8px;border:1px solid #e2e8f0;width:120px;">Credit (₹)</th>
          </tr>
        </thead>
        <tbody>
          ${Object.values(grouped).sort((a,b)=>a.name.localeCompare(b.name)).map(g => `
            <tr style="background:#f8fafc;font-weight:700;">
              <td style="padding:8px;border:1px solid #e2e8f0;">${g.name}</td>
              <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${g.dr > 0 ? fmtNum(g.dr) : ''}</td>
              <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${g.cr > 0 ? fmtNum(g.cr) : ''}</td>
            </tr>
            ${g.items.sort((a,b)=>a.name.localeCompare(b.name)).map(it => `
              <tr>
                <td style="padding:6px 6px 6px 30px;border:1px solid #e2e8f0;font-size:12px;color:#475569;">${it.name}</td>
                <td style="padding:6px;border:1px solid #e2e8f0;text-align:right;font-size:12px;">${it.dr > 0 ? fmtNum(it.dr) : ''}</td>
                <td style="padding:6px;border:1px solid #e2e8f0;text-align:right;font-size:12px;">${it.cr > 0 ? fmtNum(it.cr) : ''}</td>
              </tr>
            `).join('')}
          `).join('')}
          <tr style="font-weight:800;background:#f1f5f9;font-size:14px;">
            <td style="padding:8px;border:1px solid #e2e8f0;">GRAND TOTAL</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;color:var(--green);">${fmtNum(totalDr)}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;color:var(--red);">${fmtNum(totalCr)}</td>
          </tr>
        </tbody>
      </table>
      <div style="margin-top:10px;font-weight:700;color:${balanced?'var(--green)':'var(--red)'};">
        ${balanced ? '✓ Trial Balance is Matched' : `⚠ Difference: ${fmtMoney(Math.abs(totalDr - totalCr))}`}
      </div>
    </div>
  `;
  printWindow(html, `Trial Balance — ${co?.name}`);
}

 function generatePL() {
  const cid=APP.cid; const co=DB.getCompany(cid);
  const ledgers=DB.getLedgers(cid);
  
  // Categorize
  const groups = {
    directIncome: [], indirectIncome: [],
    directExpense: [], indirectExpense: []
  };
  
  let totalDirectIncome=0, totalIndirectIncome=0;
  let totalDirectExpense=0, totalIndirectExpense=0;

  ledgers.forEach(l => {
    const g = GROUPS.find(x => x.id === l.groupId);
    if (!g) return;
    const bal = DB.getLedgerBalanceRange(cid, l.id, APP.reportPeriod.from, APP.reportPeriod.to);
    if (bal.periodicBal === 0) return;

    const amt = Math.abs(bal.periodicBal);
    if (g.nature === 'Income') {
      if (g.id === 'g_sales' || g.id === 'g_di') {
        groups.directIncome.push({ name: l.name, amount: amt });
        totalDirectIncome += amt;
      } else {
        groups.indirectIncome.push({ name: l.name, amount: amt });
        totalIndirectIncome += amt;
      }
    } else if (g.nature === 'Expense') {
      if (g.id === 'g_pur' || g.id === 'g_de') {
        groups.directExpense.push({ name: l.name, amount: amt });
        totalDirectExpense += amt;
      } else {
        groups.indirectExpense.push({ name: l.name, amount: amt });
        totalIndirectExpense += amt;
      }
    }
  });

  // Stock
  const stockItems = DB.getStockItems(cid);
  let opStockVal = 0, clStockVal = 0;
  stockItems.forEach(si => {
    opStockVal += (parseFloat(si.openQty) || 0) * (parseFloat(si.openRate) || 0);
    clStockVal += DB.getStockBalance(cid, si.id).value;
  });

  const grossProfit = (totalDirectIncome + clStockVal) - (totalDirectExpense + opStockVal);
  const netProfit = (grossProfit + totalIndirectIncome) - totalIndirectExpense;

  const html = `
    <div class="hdr">
      <div class="logo">${co?.name}</div>
      <div style="text-align:right;">
        <div style="font-size:16px;font-weight:700;">PROFIT & LOSS ACCOUNT</div>
        <div>${fmtDate(APP.reportPeriod.from)} to ${fmtDate(APP.reportPeriod.to)}</div>
      </div>
    </div>

    <div style="margin-top:20px;">
      <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="text-align:left;padding:8px;border:1px solid #e2e8f0;width:35%;">Particulars</th>
            <th style="text-align:right;padding:8px;border:1px solid #e2e8f0;width:15%;">Amount (₹)</th>
            <th style="text-align:left;padding:8px;border:1px solid #e2e8f0;width:35%;">Particulars</th>
            <th style="text-align:right;padding:8px;border:1px solid #e2e8f0;width:15%;">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          <!-- TRADING ACCOUNT SECTION -->
          <tr>
            <td style="padding:8px;border:1px solid #e2e8f0;">Opening Stock</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${fmtNum(opStockVal)}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;">Direct Incomes</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${fmtNum(totalDirectIncome)}</td>
          </tr>
          <tr>
            <td style="padding:8px;border:1px solid #e2e8f0;">Direct Expenses</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${fmtNum(totalDirectExpense)}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;">Closing Stock</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${fmtNum(clStockVal)}</td>
          </tr>
          <tr style="font-weight:700;background:#f8fafc;">
            <td style="padding:8px;border:1px solid #e2e8f0;">Gross Profit c/d</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;color:var(--green);">${grossProfit > 0 ? fmtNum(grossProfit) : ''}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;">Gross Loss c/d</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;color:var(--red);">${grossProfit < 0 ? fmtNum(Math.abs(grossProfit)) : ''}</td>
          </tr>
          
          <!-- PROFIT & LOSS SECTION -->
          <tr>
            <td style="padding:8px;border:1px solid #e2e8f0;">Indirect Expenses</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${fmtNum(totalIndirectExpense)}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;">Gross Profit b/d</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${grossProfit > 0 ? fmtNum(grossProfit) : ''}</td>
          </tr>
          <tr>
            <td style="padding:8px;border:1px solid #e2e8f0;"></td>
            <td style="padding:8px;border:1px solid #e2e8f0;"></td>
            <td style="padding:8px;border:1px solid #e2e8f0;">Indirect Incomes</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${fmtNum(totalIndirectIncome)}</td>
          </tr>
          <tr style="font-weight:800;background:#f1f5f9;">
            <td style="padding:8px;border:1px solid #e2e8f0;">NET PROFIT</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;color:var(--green);">${netProfit > 0 ? fmtNum(netProfit) : ''}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;">NET LOSS</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;color:var(--red);">${netProfit < 0 ? fmtNum(Math.abs(netProfit)) : ''}</td>
          </tr>
        </tbody>
      </table>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
        <div class="sf-section" style="padding:15px;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-weight:700;color:var(--red);margin-bottom:10px;">Expense Details</div>
          ${[...groups.directExpense, ...groups.indirectExpense].map(e => `
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
              <span>${e.name}</span><span>${fmtMoney(e.amount)}</span>
            </div>
          `).join('')}
        </div>
          <div style="font-weight:700;color:var(--green);margin-bottom:10px;">Income Details</div>
          ${[...groups.directIncome, ...groups.indirectIncome].map(i => `
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
              <span>${i.name}</span><span>${fmtMoney(i.amount)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
  printWindow(html, `P&L — ${co?.name}`);
}

function generateBS() {
  const cid=APP.cid; const co=DB.getCompany(cid);
  const ledgers=DB.getLedgers(cid);
  
  const sections = {
    cap: [], liab: [],
    fix: [], cur: []
  };
  
  let totalCap=0, totalLiab=0, totalFix=0, totalCur=0;
  let totalIncome=0, totalExpense=0;

  ledgers.forEach(l => {
    const g = GROUPS.find(x => x.id === l.groupId);
    if (!g) return;
    const bal = DB.getLedgerBalanceRange(cid, l.id, '1970-01-01', APP.reportPeriod.to);
    if (bal.closingBal === 0) return;

    if (g.nature === 'Liability') {
      const amt = -bal.closingBal;
      if (g.id === 'g_cap') { sections.cap.push({ name: l.name, amount: amt }); totalCap += amt; }
      else { sections.liab.push({ name: l.name, amount: amt }); totalLiab += amt; }
    } else if (g.nature === 'Asset') {
      const amt = bal.closingBal;
      if (g.id === 'g_fa' || g.id === 'g_inv') { sections.fix.push({ name: l.name, amount: amt }); totalFix += amt; }
      else { sections.cur.push({ name: l.name, amount: amt }); totalCur += amt; }
    }
  });

  // Calculate Net Profit for current period
  const plLedgers = DB.getLedgers(cid);
  plLedgers.forEach(l => {
    const g = GROUPS.find(x => x.id === l.groupId);
    if (g && (g.nature === 'Income' || g.nature === 'Expense')) {
      const bal = DB.getLedgerBalanceRange(cid, l.id, APP.reportPeriod.from, APP.reportPeriod.to);
      if (g.nature === 'Income') totalIncome += -bal.periodicBal;
      else totalExpense += bal.periodicBal;
    }
  });
  
  // Stock
  let clStockVal = 0, opStockVal = 0;
  DB.getStockItems(cid).forEach(si => {
    clStockVal += DB.getStockBalance(cid, si.id).value;
    opStockVal += (parseFloat(si.openQty) || 0) * (parseFloat(si.openRate) || 0);
  });
  
  const currentNetProfit = (totalIncome + clStockVal) - (totalExpense + opStockVal);
  
  // Add Closing Stock to Current Assets
  if (clStockVal > 0) { sections.cur.push({ name: 'Closing Stock', amount: clStockVal }); totalCur += clStockVal; }

  const html = `
    <div class="hdr">
      <div class="logo">${co?.name}</div>
      <div style="text-align:right;">
        <div style="font-size:16px;font-weight:700;">BALANCE SHEET</div>
        <div>As of ${fmtDate(APP.reportPeriod.to)}</div>
      </div>
    </div>

    <div style="margin-top:20px;">
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="text-align:left;padding:8px;border:1px solid #e2e8f0;width:35%;">Liabilities</th>
            <th style="text-align:right;padding:8px;border:1px solid #e2e8f0;width:15%;">Amount (₹)</th>
            <th style="text-align:left;padding:8px;border:1px solid #e2e8f0;width:35%;">Assets</th>
            <th style="text-align:right;padding:8px;border:1px solid #e2e8f0;width:15%;">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="padding:8px;border:1px solid #e2e8f0;vertical-align:top;">
              <div style="font-weight:700;margin-bottom:5px;">Capital Account</div>
              ${sections.cap.map(c => `<div style="display:flex;justify-content:space-between;font-size:11px;margin-left:10px;"><span>${c.name}</span><span>${fmtNum(c.amount)}</span></div>`).join('')}
              <div style="display:flex;justify-content:space-between;font-size:11px;margin-left:10px;font-weight:700;margin-top:5px;border-top:1px dashed #ccc;"><span>Profit (Current)</span><span>${fmtNum(currentNetProfit)}</span></div>
            </td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;vertical-align:top;font-weight:700;">${fmtNum(totalCap + currentNetProfit)}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;vertical-align:top;">
              <div style="font-weight:700;margin-bottom:5px;">Fixed Assets / Investments</div>
              ${sections.fix.map(a => `<div style="display:flex;justify-content:space-between;font-size:11px;margin-left:10px;"><span>${a.name}</span><span>${fmtNum(a.amount)}</span></div>`).join('')}
            </td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;vertical-align:top;font-weight:700;">${fmtNum(totalFix)}</td>
          </tr>
          <tr>
            <td style="padding:8px;border:1px solid #e2e8f0;vertical-align:top;">
              <div style="font-weight:700;margin-bottom:5px;">Current Liabilities</div>
              ${sections.liab.map(l => `<div style="display:flex;justify-content:space-between;font-size:11px;margin-left:10px;"><span>${l.name}</span><span>${fmtNum(l.amount)}</span></div>`).join('')}
            </td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;vertical-align:top;font-weight:700;">${fmtNum(totalLiab)}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;vertical-align:top;">
              <div style="font-weight:700;margin-bottom:5px;">Current Assets</div>
              ${sections.cur.map(a => `<div style="display:flex;justify-content:space-between;font-size:11px;margin-left:10px;"><span>${a.name}</span><span>${fmtNum(a.amount)}</span></div>`).join('')}
            </td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;vertical-align:top;font-weight:700;">${fmtNum(totalCur)}</td>
          </tr>
          <tr style="font-weight:800;background:#f1f5f9;font-size:14px;">
            <td style="padding:8px;border:1px solid #e2e8f0;">TOTAL</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${fmtNum(totalCap + currentNetProfit + totalLiab)}</td>
            <td style="padding:8px;border:1px solid #e2e8f0;">TOTAL</td>
            <td style="padding:8px;border:1px solid #e2e8f0;text-align:right;">${fmtNum(totalFix + totalCur)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
  printWindow(html, `Balance Sheet — ${co?.name}`);
}

function generateStockSummary() {
  const cid=APP.cid; const co=DB.getCompany(cid);
  const items=DB.getStockItems(cid);
  let totalValue=0;
  const html=`
  <div class="hdr"><div class="logo">${co?.name}</div><div style="text-align:right;"><b>STOCK SUMMARY</b><br>${fmtDate(todayStr())}</div></div>
  <table><thead><tr><th>Item Name</th><th>HSN</th><th>GST%</th><th class="tr">Opening Qty</th><th class="tr">Closing Qty</th><th>Unit</th><th class="tr">Avg Rate</th><th class="tr">Value</th></tr></thead><tbody>
  ${items.length===0?`<tr><td colspan="8" class="tc">No stock items</td></tr>`:items.map(item=>{
    const bal=DB.getStockBalance(cid,item.id);
    totalValue+=bal.value;
    return`<tr><td><b>${item.name}</b></td><td>${item.hsn||'—'}</td><td>${item.gstRate||0}%</td><td class="tr">${fmtNum(item.openQty||0,3)}</td><td class="tr bold">${fmtNum(bal.qty,3)}</td><td>${item.unit||'pcs'}</td><td class="tr">${fmtMoney(bal.avgRate)}</td><td class="tr bold">${fmtMoney(bal.value)}</td></tr>`;}).join('')}
  <tr class="bold bg"><td colspan="7">TOTAL STOCK VALUE</td><td class="tr">${fmtMoney(totalValue)}</td></tr></tbody></table>`;
  printWindow(html, `Stock Summary — ${co?.name}`);
}

function generateGSTSummary() {
  const cid=APP.cid; const co=DB.getCompany(cid);
  const s=DB.getSettings(cid); const vouchers=DB.getVouchers(cid);
  const salesV=vouchers.filter(v=>v.type==='SALES');
  const purchV=vouchers.filter(v=>v.type==='PURCHASE');
  const totSalesTax=salesV.reduce((s,v)=>s+(v.gstAmount||0),0);
  const totPurchTax=purchV.reduce((s,v)=>s+(v.gstAmount||0),0);
  const netGST=totSalesTax-totPurchTax;
  const html=`
  <div class="hdr"><div class="logo">${co?.name}</div><div style="text-align:right;"><b>GST SUMMARY REPORT</b><br>GSTIN: ${s.gstin||'N/A'}</div></div>
  <div class="sum">
    <div class="sum-box"><div class="sum-val">${fmtMoney(salesV.reduce((s,v)=>s+(v.taxableAmount||0),0))}</div><div class="sum-lbl">Sales Taxable</div></div>
    <div class="sum-box"><div class="sum-val red">${fmtMoney(totSalesTax)}</div><div class="sum-lbl">Output GST</div></div>
    <div class="sum-box"><div class="sum-val">${fmtMoney(purchV.reduce((s,v)=>s+(v.taxableAmount||0),0))}</div><div class="sum-lbl">Purchase Taxable</div></div>
    <div class="sum-box"><div class="sum-val grn">${fmtMoney(totPurchTax)}</div><div class="sum-lbl">Input GST</div></div>
    <div class="sum-box"><div class="sum-val bold">${fmtMoney(Math.abs(netGST))}</div><div class="sum-lbl">${netGST>=0?'GST Payable':'GST Refundable'}</div></div>
  </div>
  <h3>Sales (Output GST)</h3>
  <table><thead><tr><th>Invoice No</th><th>Date</th><th>Customer</th><th class="tr">Taxable</th><th class="tr">CGST</th><th class="tr">SGST</th><th class="tr">IGST</th><th class="tr">Total GST</th></tr></thead><tbody>
  ${salesV.length===0?`<tr><td colspan="8" class="tc">No sales</td></tr>`:salesV.map(v=>`<tr><td>${v.voucherNo}</td><td>${fmtDate(v.date)}</td><td>${v.partyName||''}</td><td class="tr">${fmtMoney(v.taxableAmount||0)}</td><td class="tr">${fmtMoney(v.cgst||0)}</td><td class="tr">${fmtMoney(v.sgst||0)}</td><td class="tr">${fmtMoney(v.igst||0)}</td><td class="tr bold">${fmtMoney(v.gstAmount||0)}</td></tr>`).join('')}
  <tr class="bold bg"><td colspan="3">TOTAL</td><td class="tr">${fmtMoney(salesV.reduce((s,v)=>s+(v.taxableAmount||0),0))}</td><td colspan="3"></td><td class="tr">${fmtMoney(totSalesTax)}</td></tr></tbody></table>
  <h3>Purchases (Input GST)</h3>
  <table><thead><tr><th>Bill No</th><th>Date</th><th>Supplier</th><th class="tr">Taxable</th><th class="tr">CGST</th><th class="tr">SGST</th><th class="tr">IGST</th><th class="tr">Total GST</th></tr></thead><tbody>
  ${purchV.length===0?`<tr><td colspan="8" class="tc">No purchases</td></tr>`:purchV.map(v=>`<tr><td>${v.billNo||v.voucherNo}</td><td>${fmtDate(v.date)}</td><td>${v.partyName||''}</td><td class="tr">${fmtMoney(v.taxableAmount||0)}</td><td class="tr">${fmtMoney(v.cgst||0)}</td><td class="tr">${fmtMoney(v.sgst||0)}</td><td class="tr">${fmtMoney(v.igst||0)}</td><td class="tr bold">${fmtMoney(v.gstAmount||0)}</td></tr>`).join('')}
  <tr class="bold bg"><td colspan="3">TOTAL</td><td class="tr">${fmtMoney(purchV.reduce((s,v)=>s+(v.taxableAmount||0),0))}</td><td colspan="3"></td><td class="tr">${fmtMoney(totPurchTax)}</td></tr></tbody></table>
  <div style="font-size:14px;font-weight:700;padding:12px;border:1px solid #ccc;margin-top:12px;border-radius:4px;">Net GST ${netGST>=0?'Payable':'Refundable'}: <span style="color:${netGST>=0?'red':'green'};">${fmtMoney(Math.abs(netGST))}</span></div>`;
  printWindow(html, `GST Summary — ${co?.name}`);
}

// ================================================================
// LEDGER REPORT
// ================================================================
function showLedgerReportSelector() {
  const cid=APP.cid; const ledgers=DB.getLedgers(cid);
  const el=document.createElement('div');
  el.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:1000;display:flex;align-items:center;justify-content:center;';
  el.innerHTML=`<div style="background:#fff;border-radius:14px;padding:24px;width:360px;max-height:80vh;overflow-y:auto;">
    <div style="font-size:16px;font-weight:700;margin-bottom:16px;">Select Ledger for Statement</div>
    <input class="search-input" placeholder="Search..." oninput="filterLedgerSelector(this)" style="margin-bottom:12px;width:100%;">
    <div id="ledgerSelectorList">
      ${ledgers.map(l=>`<div onclick="showLedgerReport('${l.id}');this.closest('[style]').remove()" style="padding:10px;border-radius:8px;cursor:pointer;" onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background=''">
        <b>${l.name}</b><span style="font-size:12px;color:#64748b;margin-left:8px;">${GROUPS.find(g=>g.id===l.groupId)?.name||''}</span>
      </div>`).join('')}
    </div>
    <button onclick="this.closest('[style]').remove()" style="margin-top:12px;padding:8px 20px;background:#f1f5f9;border:none;border-radius:8px;cursor:pointer;">Cancel</button>
  </div>`;
  document.body.appendChild(el);
  el.onclick=ev=>{if(ev.target===el)el.remove();};
}

 function showLedgerReport(lid) {
  const cid=APP.cid; const co=DB.getCompany(cid);
  const ledger=DB.getLedger(cid,lid);
  if(!ledger) return;
  const {openingBal,periodDebit,periodCredit,closingBal}=DB.getLedgerBalanceRange(cid,lid,APP.reportPeriod.from,APP.reportPeriod.to);
  const txns=DB.getLedgerTransactions(cid,lid,APP.reportPeriod.from,APP.reportPeriod.to);
  let running=openingBal;
  const g=GROUPS.find(x=>x.id===ledger.groupId);

  const html=`
  <div class="hdr">
    <div>
      <div class="logo">${co?.name}</div>
      <div class="hdr-sub">Account Group: ${g?.name||ledger.groupId}</div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:16px;font-weight:700;">LEDGER STATEMENT</div>
      <div>${fmtDate(APP.reportPeriod.from)} to ${fmtDate(APP.reportPeriod.to)}</div>
    </div>
  </div>

  <div style="margin-bottom:20px;display:flex;justify-content:space-between;align-items:flex-end;">
    <div style="font-size:18px;font-weight:800;color:var(--primary);">${ledger.name}</div>
    <div style="text-align:right;font-size:12px;color:var(--text-light);">
      Opening Balance: <b style="color:var(--text);">${fmtMoney(Math.abs(openingBal))} ${openingBal>=0?'Dr':'Cr'}</b>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:100px;">Date</th>
        <th style="width:100px;">Voucher No</th>
        <th>Particulars / Narration</th>
        <th class="tr" style="width:110px;">Debit (₹)</th>
        <th class="tr" style="width:110px;">Credit (₹)</th>
        <th class="tr" style="width:130px;">Balance</th>
      </tr>
    </thead>
    <tbody>
      <tr style="background:#f8fafc;font-weight:700;">
        <td colspan="3">Opening Balance</td>
        <td class="tr">${openingBal>=0?fmtNum(openingBal):''}</td>
        <td class="tr">${openingBal<0?fmtNum(Math.abs(openingBal)):''}</td>
        <td class="tr">${fmtNum(Math.abs(openingBal))} ${openingBal>=0?'Dr':'Cr'}</td>
      </tr>
      ${txns.map(t=>{
        running = running + t.debit - t.credit;
        return `<tr>
          <td>${fmtDate(t.date)}</td>
          <td>${t.voucherNo||''}</td>
          <td>
            <div style="font-weight:700;color:var(--text);">${t.particulars}</div>
            ${t.narration ? `<div style="font-size:9px;color:var(--text-light);margin-top:2px;">${t.narration}</div>` : ''}
          </td>
          <td class="tr grn bold">${t.debit>0?fmtNum(t.debit):''}</td>
          <td class="tr red bold">${t.credit>0?fmtNum(t.credit):''}</td>
          <td class="tr bold">${fmtNum(Math.abs(running))} ${running>=0?'Dr':'Cr'}</td>
        </tr>`;
      }).join('')}
      <tr style="background:#f1f5f9;font-weight:800;font-size:12px;">
        <td colspan="3">CURRENT TOTAL / CLOSING BALANCE</td>
        <td class="tr">${fmtNum(periodDebit)}</td>
        <td class="tr">${fmtNum(periodCredit)}</td>
        <td class="tr" style="color:var(--primary);">${fmtNum(Math.abs(closingBal))} ${closingBal>=0?'Dr':'Cr'}</td>
      </tr>
    </tbody>
  </table>
  
  <div style="margin-top:30px;display:grid;grid-template-columns:repeat(3,1fr);gap:20px;">
    <div style="border-top:1px solid #ccc;padding-top:8px;text-align:center;font-size:10px;">Prepared By</div>
    <div style="border-top:1px solid #ccc;padding-top:8px;text-align:center;font-size:10px;">Verified By</div>
    <div style="border-top:1px solid #ccc;padding-top:8px;text-align:center;font-size:10px;">Authorized Signatory</div>
  </div>
  `;
  printWindow(html, `${ledger.name} — Statement`);
}

// ================================================================
// PRINT SALES INVOICE
// ================================================================
function printSalesInvoice(vid) {
  const cid=APP.cid; const v=DB.getVoucher(cid,vid);
  if(!v) return;
  const co=DB.getCompany(cid); const s=DB.getSettings(cid);
  const items=v.items||[];
  const html=`
  <div style="border:2px solid #000;">
    <div style="text-align:center;padding:10px;border-bottom:2px solid #000;">
      <div style="font-size:18px;font-weight:700;">${co?.name||''}</div>
      ${s.address?`<div style="font-size:10px;">${s.address}</div>`:''}
      ${s.gst&&s.gstin?`<div style="font-size:10px;font-weight:700;">GSTIN: ${s.gstin}</div>`:''}
      ${s.phone?`<div style="font-size:10px;">Phone: ${s.phone}</div>`:''}
      <div style="font-size:14px;font-weight:700;margin-top:6px;letter-spacing:2px;">TAX INVOICE</div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #000;">
      <div style="padding:8px;border-right:1px solid #000;">
        <div><b>Invoice No:</b> ${v.voucherNo}</div>
        <div><b>Date:</b> ${fmtDate(v.date)}</div>
      </div>
      <div style="padding:8px;">
        <div><b>Customer:</b> ${v.partyName||'Walk-in'}</div>
        ${v.refNo?`<div><b>Ref:</b> ${v.refNo}</div>`:''}
      </div>
    </div>
    <table>
      <thead><tr><th>#</th><th>Description</th><th>HSN</th><th class="tr">Qty</th><th class="tr">Rate</th><th class="tr">GST%</th><th class="tr">Amount</th></tr></thead>
      <tbody>
        ${items.map((it,i)=>`<tr><td>${i+1}</td><td>${it.name||'Item'}</td><td>${it.hsn||''}</td><td class="tr">${fmtNum(it.qty||0,3)}</td><td class="tr">${fmtMoney(it.rate||0)}</td><td class="tr">${it.gstRate||0}%</td><td class="tr bold">${fmtMoney(it.amount||0)}</td></tr>`).join('')}
      </tbody>
    </table>
    <div style="display:grid;grid-template-columns:1fr auto;border-top:2px solid #000;">
      <div style="padding:8px;border-right:1px solid #000;font-size:10px;">
        <b>Amount in Words:</b><br>${amountInWords(v.totalAmount)}
        ${s.bankName?`<div style="margin-top:8px;"><b>Bank Details:</b><br>${s.bankName}<br>A/C: ${s.bankAcc||''}<br>IFSC: ${s.bankIFSC||''}</div>`:''}
      </div>
      <div style="padding:8px;min-width:220px;text-align:right;">
        <div>Taxable: <b>${fmtMoney(v.taxableAmount||0)}</b></div>
        ${v.cgst?`<div>CGST: ${fmtMoney(v.cgst)}</div>`:''}
        ${v.sgst?`<div>SGST: ${fmtMoney(v.sgst)}</div>`:''}
        ${v.igst?`<div>IGST: ${fmtMoney(v.igst)}</div>`:''}
        <div style="font-size:16px;font-weight:700;margin-top:6px;border-top:2px solid #000;padding-top:6px;">Total: ${fmtMoney(v.totalAmount||0)}</div>
      </div>
    </div>
    <div style="text-align:right;padding:8px;font-size:10px;border-top:1px solid #000;">
      For <b>${co?.name}</b><br><br><br>Authorised Signatory
    </div>
  </div>`;
  printWindow(html, `Invoice ${v.voucherNo} — ${co?.name}`);
}

function printPurchaseBill(vid) {
  const cid=APP.cid; const v=DB.getVoucher(cid,vid);
  if(!v) return;
  const co=DB.getCompany(cid); const s=DB.getSettings(cid);
  const items=v.items||[];
  const html=`
  <div style="border:2px solid #000;">
    <div style="text-align:center;padding:10px;border-bottom:2px solid #000;">
      <div style="font-size:18px;font-weight:700;">${co?.name}</div>
      ${s.gstin?`<div style="font-size:10px;font-weight:700;">GSTIN: ${s.gstin}</div>`:''}
      <div style="font-size:14px;font-weight:700;margin-top:6px;">PURCHASE BILL</div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #000;">
      <div style="padding:8px;border-right:1px solid #000;">
        <div><b>Bill No:</b> ${v.billNo||v.voucherNo}</div><div><b>Date:</b> ${fmtDate(v.date)}</div>
      </div>
      <div style="padding:8px;"><div><b>Supplier:</b> ${v.partyName||'—'}</div></div>
    </div>
    <table>
      <thead><tr><th>#</th><th>Description</th><th>HSN</th><th class="tr">Qty</th><th class="tr">Rate</th><th class="tr">GST%</th><th class="tr">Amount</th></tr></thead>
      <tbody>${items.map((it,i)=>`<tr><td>${i+1}</td><td>${it.name||'Item'}</td><td>${it.hsn||''}</td><td class="tr">${fmtNum(it.qty||0,3)}</td><td class="tr">${fmtMoney(it.rate||0)}</td><td class="tr">${it.gstRate||0}%</td><td class="tr bold">${fmtMoney(it.amount||0)}</td></tr>`).join('')}</tbody>
    </table>
    <div style="text-align:right;padding:12px;border-top:2px solid #000;">
      <div>Taxable: <b>${fmtMoney(v.taxableAmount||0)}</b></div>
      <div>GST: <b>${fmtMoney(v.gstAmount||0)}</b></div>
      <div style="font-size:16px;font-weight:700;margin-top:6px;">Total: ${fmtMoney(v.totalAmount||0)}</div>
    </div>
  </div>`;
  printWindow(html, `Purchase Bill — ${co?.name}`);
}

// ================================================================
// INIT
// ================================================================
window.addEventListener('load', ()=>{
  // NOTE: initLogin() is called from index.html AFTER data is restored
  // so the PIN is found correctly in localStorage
  document.querySelectorAll('.modal-overlay').forEach(m=>{m.addEventListener('click',e=>{if(e.target===m)m.classList.remove('active');});});
  // Keyboard shortcuts
  document.addEventListener('keydown', e=>{
    if(e.altKey){
      if(e.key==='r') openVoucher('RECEIPT');
      else if(e.key==='p') openVoucher('PAYMENT');
      else if(e.key==='j') openVoucher('JOURNAL');
      else if(e.key==='s') navigateTo('sales');
      else if(e.key==='u') navigateTo('purchase');
      else if(e.key==='d') navigateTo('dash');
    }
    // Ctrl+Z / Ctrl+Y for undo/redo
    if(e.ctrlKey && !e.shiftKey && e.key==='z' && APP.cid) {
      e.preventDefault();
      if(DB.undo(APP.cid)) { showToast('↩ Undo',''); renderCurrentPage(); }
    }
    if(e.ctrlKey && e.key==='y' && APP.cid) {
      e.preventDefault();
      if(DB.redo(APP.cid)) { showToast('↪ Redo',''); renderCurrentPage(); }
    }
  });
});


function forceSync() {
  let synced = false;
  if (typeof ServerStorage !== 'undefined' && ServerStorage.isServerMode()) {
    ServerStorage.saveAll();
    synced = true;
  }
  if (typeof GDrive !== 'undefined' && GDrive._connected) {
    GDrive.upload();
    synced = true;
  }
  if (synced) {
    showToast('?? Force syncing data to USB and Google Drive...', 'success');
  } else {
    showToast('?? No active sync connection (USB/Drive).', 'error');
  }
}

async function logoutAndClose() {
  showToast('Saving data to USB and Google Drive...', 'success');
  
  // 1. Force Sync
  if (typeof ServerStorage !== 'undefined' && ServerStorage.isServerMode()) {
    await ServerStorage.saveAll();
  }
  if (typeof GDrive !== 'undefined' && GDrive._connected) {
    await GDrive.upload();
  }
  
  showToast('Data Synced! Shutting down system...', 'success');
  
  // 2. Lock UI
  lockApp();
  showScreen('loginScreen');
  
  // 3. Call Server Shutdown
  try {
    await fetch('http://localhost:54321/api/shutdown', { method: 'POST' });
  } catch(e) {}
  
  // 4. Close Browser Window
  setTimeout(() => {
    window.close();
  }, 500);
}
