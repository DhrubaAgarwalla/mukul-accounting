// ================================================================
// DB.JS — Complete Data Layer (IndexedDB primary + localStorage cache)
// CashBook Pro — Persistent, crash-safe storage with incognito warning
// ================================================================

// ---- INCOGNITO / PRIVATE BROWSING DETECTION ----
const PrivateDetect = {
  async check() {
    // Method 1: Try writing to IndexedDB with persistence
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        // Very low quota often indicates private mode
        if (est.quota && est.quota < 120000000) {
          return true; // likely private
        }
      }
    } catch(e) {}

    // Method 2: Safari private mode — try writing to localStorage
    try {
      const testKey = '__incognito_test__';
      localStorage.setItem(testKey, '1');
      localStorage.removeItem(testKey);
    } catch(e) {
      return true; // Safari private mode blocks localStorage writes
    }

    // Method 3: Firefox private — IndexedDB open fails in some versions
    try {
      const db = indexedDB.open('__test_private__');
      await new Promise((res, rej) => {
        db.onsuccess = () => { db.result.close(); indexedDB.deleteDatabase('__test_private__'); res(); };
        db.onerror = rej;
      });
    } catch(e) {
      return true;
    }

    return false;
  },

  async warnIfPrivate() {
    const isPrivate = await this.check();
    if (isPrivate) {
      setTimeout(() => {
        const banner = document.getElementById('privateBanner');
        if (banner) {
          banner.style.display = 'flex';
        }
      }, 1000);
    }
  }
};

// ---- INDEXEDDB BACKEND ----
const IDB = {
  db: null,
  DB_NAME: 'CashBookProDB',
  DB_VERSION: 1,
  STORE_NAME: 'keyval',

  async open() {
    if (this.db) return this.db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(this.STORE_NAME)) {
          db.createObjectStore(this.STORE_NAME);
        }
      };
      req.onsuccess = (e) => {
        this.db = e.target.result;
        resolve(this.db);
      };
      req.onerror = (e) => {
        console.warn('IndexedDB open failed:', e);
        reject(e);
      };
    });
  },

  async get(key) {
    try {
      const db = await this.open();
      return new Promise((resolve) => {
        const tx = db.transaction(this.STORE_NAME, 'readonly');
        const req = tx.objectStore(this.STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      });
    } catch(e) {
      return undefined;
    }
  },

  async set(key, value) {
    try {
      const db = await this.open();
      return new Promise((resolve) => {
        const tx = db.transaction(this.STORE_NAME, 'readwrite');
        tx.objectStore(this.STORE_NAME).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch(e) {
      return false;
    }
  },

  async remove(key) {
    try {
      const db = await this.open();
      return new Promise((resolve) => {
        const tx = db.transaction(this.STORE_NAME, 'readwrite');
        tx.objectStore(this.STORE_NAME).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch(e) {
      return false;
    }
  },

  async getAllKeys() {
    try {
      const db = await this.open();
      return new Promise((resolve) => {
        const tx = db.transaction(this.STORE_NAME, 'readonly');
        const req = tx.objectStore(this.STORE_NAME).getAllKeys();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
    } catch(e) {
      return [];
    }
  }
};

// ---- MAIN DB OBJECT ----
const DB = {
  _dirty: new Set(), // track changed keys for background sync
  _lastSaved: null,
  _saveTimer: null,
  _initialized: false,

  // ---- DUAL STORAGE: localStorage (sync) + IndexedDB (persistent) ----
  _get(key, def=null) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : def;
    } catch {
      return def;
    }
  },

  _set(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch(e) {
      showToast('Storage full: ' + e.message, 'error');
    }
    // Mark dirty for IndexedDB sync
    this._dirty.add(key);
    this._scheduleSave();
  },

  // Schedule background save to IndexedDB
  _scheduleSave() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._syncToIDB();
      this._saveTimer = null;
    }, 2000); // save 2s after last write
  },

  // Sync dirty keys to IndexedDB
  async _syncToIDB() {
    const keys = [...this._dirty];
    this._dirty.clear();
    for (const key of keys) {
      try {
        const val = localStorage.getItem(key);
        if (val !== null) {
          await IDB.set(key, val);
        }
      } catch(e) {
        console.warn('IDB sync failed for key:', key, e);
      }
    }
    this._lastSaved = new Date();
    this._updateSaveIndicator();
  },

  // Force save all data NOW
  async forceSave() {
    // Save ALL localStorage keys to IDB
    const keys = Object.keys(localStorage);
    for (const key of keys) {
      try {
        await IDB.set(key, localStorage.getItem(key));
      } catch(e) {}
    }
    this._dirty.clear();
    this._lastSaved = new Date();
    this._updateSaveIndicator();
  },

  // Restore from IndexedDB if localStorage is empty
  async restoreFromIDB() {
    const companies = this._get('__companies__', null);
    if (companies && companies.length > 0) {
      // localStorage has data, we're fine
      this._initialized = true;
      return false;
    }

    // localStorage is empty — try restoring from IndexedDB
    try {
      const idbKeys = await IDB.getAllKeys();
      if (idbKeys.length === 0) {
        this._initialized = true;
        return false; // no backup either
      }

      let restored = 0;
      for (const key of idbKeys) {
        const val = await IDB.get(key);
        if (val !== null && val !== undefined) {
          try {
            localStorage.setItem(key, val);
            restored++;
          } catch(e) {}
        }
      }

      if (restored > 0) {
        this._initialized = true;
        showToast('✅ Data restored from backup storage!', 'success');
        return true;
      }
    } catch(e) {
      console.warn('IDB restore failed:', e);
    }

    this._initialized = true;
    return false;
  },

  // Update save indicator in UI
  _updateSaveIndicator() {
    const el = document.getElementById('saveIndicator');
    if (!el) return;
    if (this._lastSaved) {
      const t = this._lastSaved;
      el.textContent = `💾 Saved ${t.getHours().toString().padStart(2,'0')}:${t.getMinutes().toString().padStart(2,'0')}`;
      el.style.color = '#059669';
    }
  },

  // Check if auto-backup reminder is due
  checkBackupReminder() {
    const lastBackup = this._get('__lastBackupDate__', null);
    if (!lastBackup) {
      this._set('__lastBackupDate__', todayStr());
      return;
    }
    const daysSince = Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86400000);
    if (daysSince >= 7) {
      setTimeout(() => {
        showToast('⚠️ You haven\'t backed up in ' + daysSince + ' days. Go to Settings → Backup.', 'error');
      }, 5000);
    }
  },

  markBackupDone() {
    this._set('__lastBackupDate__', todayStr());
  },

  // PIN — stored as plain raw string (NOT JSON-encoded) to avoid all encoding issues
  getPin()  {
    return localStorage.getItem('__pin__') || null;
  },
  setPin(p) {
    if (p === null || p === undefined) {
      localStorage.removeItem('__pin__');
    } else {
      localStorage.setItem('__pin__', String(p));
    }
    // Also schedule server save so PIN persists to USB immediately
    if (typeof ServerStorage !== 'undefined') ServerStorage.scheduleSave();
  },

  // Per-Company PIN
  getCompanyPin(cid) { return localStorage.getItem('__copin__' + cid) || null; },
  setCompanyPin(cid, p) {
    const key = '__copin__' + cid;
    if (p === null || p === undefined || p === '') {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, String(p));
    }
    if (typeof ServerStorage !== 'undefined') ServerStorage.scheduleSave();
  },
  clearCompanyPin(cid) { this.setCompanyPin(cid, null); },

  // Companies
  getCompanies()    { return this._get('__companies__', []); },
  setCompanies(c)   { this._set('__companies__', c); },
  getCompany(cid)   { return this.getCompanies().find(c=>c.id===cid); },

  // Company Settings
  cKey: (cid, s) => `c_${cid}_${s}`,
  getSettings(cid)     { return this._get(this.cKey(cid,'settings'), { gst:false, gstin:'', state:'', stateCode:'', legalName:'', address:'', phone:'', email:'', invPrefix:'INV', invCounter:1, purPrefix:'PUR', purCounter:1, recPrefix:'REC', recCounter:1, payPrefix:'PAY', payCounter:1, jnlPrefix:'JNL', jnlCounter:1, conPrefix:'CON', conCounter:1, creditDays:30, fy:fiscalYear() }); },
  setSettings(cid, d)  { this._set(this.cKey(cid,'settings'), d); },

  // Next Voucher Number
  nextVoucherNo(cid, type) {
    const s = this.getSettings(cid);
    const prefixKey = type.toLowerCase()+'Prefix';
    const counterKey = type.toLowerCase()+'Counter';
    const prefix = s[prefixKey] || type.toUpperCase().substring(0,3);
    const counter = s[counterKey] || 1;
    const no = `${prefix}/${String(counter).padStart(4,'0')}`;
    s[counterKey] = counter + 1;
    this.setSettings(cid, s);
    return no;
  },

  // Ledgers
  getLedgers(cid)      { return this._get(this.cKey(cid,'ledgers'), []); },
  setLedgers(cid, d)   { this._set(this.cKey(cid,'ledgers'), d); },
  getLedger(cid, lid)  { return this.getLedgers(cid).find(l=>l.id===lid); },
  addLedger(cid, l)    { const ld=this.getLedgers(cid); ld.push({...l,cid}); this.setLedgers(cid,ld); return l; },
  updateLedger(cid, l) { const ld=this.getLedgers(cid); const i=ld.findIndex(x=>x.id===l.id); if(i>=0) ld[i]=l; this.setLedgers(cid,ld); },
  deleteLedger(cid, lid){ this.setLedgers(cid, this.getLedgers(cid).filter(l=>l.id!==lid)); },

  // Vouchers
  getVouchers(cid)         { return this._get(this.cKey(cid,'vouchers'), []); },
  setVouchers(cid, d)      { this._set(this.cKey(cid,'vouchers'), d); },
  getVoucher(cid, vid)     { return this.getVouchers(cid).find(v=>v.id===vid); },
  addVoucher(cid, v)       { const vs=this.getVouchers(cid); vs.push({...v,cid}); this.setVouchers(cid,vs); return v; },
  updateVoucher(cid, v)    { const vs=this.getVouchers(cid); const i=vs.findIndex(x=>x.id===v.id); if(i>=0) vs[i]=v; this.setVouchers(cid,vs); },
  deleteVoucher(cid, vid)  { this.setVouchers(cid, this.getVouchers(cid).filter(v=>v.id!==vid)); },

  // AI History & Memory (Per-Company)
  getAIHistory(cid)    { return cid ? this._get(this.cKey(cid,'ai_history'), []) : []; },
  setAIHistory(cid, h) { if(cid) this._set(this.cKey(cid,'ai_history'), h); },
  getAIMemory(cid)     { return cid ? this._get(this.cKey(cid,'ai_memory'), {}) : {}; },
  setAIMemory(cid, m)  { if(cid) this._set(this.cKey(cid,'ai_memory'), m); },
  getAINotes(cid)      { return cid ? this._get(this.cKey(cid,'ai_notes'), []) : []; },
  setAINotes(cid, n)   { if(cid) this._set(this.cKey(cid,'ai_notes'), n); },

  // Check for potential duplicate vouchers
  findPotentialDuplicate(cid, v) {
    const vs = this.getVouchers(cid);
    return vs.find(x => {
      if (x.id === v.id) return false; // don't match self
      // Basic check: same type, same date, same amount
      if (x.type === v.type && x.date === v.date && Math.abs((x.totalAmount||0) - (v.totalAmount||0)) < 0.01) {
        // If narration is also identical, it's a very strong match
        if (x.narration && v.narration && x.narration.trim().toLowerCase() === v.narration.trim().toLowerCase()) return true;
        
        // If entries are identical
        if (x.entries && v.entries && x.entries.length === v.entries.length) {
          const match = x.entries.every((e, idx) => {
            const ve = v.entries[idx];
            return e.ledgerId === ve.ledgerId && Math.abs(e.debit - ve.debit) < 0.01 && Math.abs(e.credit - ve.credit) < 0.01;
          });
          if (match) return true;
        }
      }
      return false;
    });
  },

  // Scan entire database for all duplicate pairs
  findAllPotentialDuplicates(cid) {
    const vs = this.getVouchers(cid);
    const dups = [];
    const seen = new Set();
    
    for (let i = 0; i < vs.length; i++) {
      if (seen.has(vs[i].id)) continue;
      for (let j = i + 1; j < vs.length; j++) {
        if (seen.has(vs[j].id)) continue;
        
        const a = vs[i];
        const b = vs[j];
        
        // Match logic
        if (a.type === b.type && a.date === b.date && Math.abs(a.totalAmount - b.totalAmount) < 0.01) {
          // Check if entries are identical
          const aE = a.entries || [];
          const bE = b.entries || [];
          if (aE.length === bE.length) {
            const match = aE.every((e, idx) => e.ledgerId === bE[idx].ledgerId && Math.abs(e.debit - bE[idx].debit) < 0.01);
            if (match) {
              dups.push([a, b]);
              seen.add(a.id);
              seen.add(b.id);
              break;
            }
          }
        }
      }
    }
    return dups;
  },

  // Stock Items
  getStockItems(cid)       { return this._get(this.cKey(cid,'stock'), []); },
  setStockItems(cid, d)    { this._set(this.cKey(cid,'stock'), d); },
  getStockItem(cid, sid)   { return this.getStockItems(cid).find(s=>s.id===sid); },
  addStockItem(cid, s)     { const si=this.getStockItems(cid); si.push({...s,cid}); this.setStockItems(cid,si); return s; },
  updateStockItem(cid, s)  { const si=this.getStockItems(cid); const i=si.findIndex(x=>x.id===s.id); if(i>=0) si[i]=s; this.setStockItems(cid,si); },
  deleteStockItem(cid, sid){ this.setStockItems(cid, this.getStockItems(cid).filter(s=>s.id!==sid)); },

  // E-way Bills
  getEwayBills(cid)        { return this._get(this.cKey(cid,'ewaybills'), []); },
  setEwayBills(cid, d)     { this._set(this.cKey(cid,'ewaybills'), d); },

  // ---- UNDO/REDO ENGINE ----
  _getHist(cid) { return this._get(this.cKey(cid,'history'), { undo:[], redo:[] }); },
  _setHist(cid, h) { this._set(this.cKey(cid,'history'), h); },
  
  commit(cid) {
    const hist = this._getHist(cid);
    const snap = JSON.stringify({
      ledgers: this.getLedgers(cid),
      vouchers: this.getVouchers(cid),
      stockItems: this.getStockItems(cid)
    });
    hist.undo.push(snap);
    if(hist.undo.length > 20) hist.undo.shift(); // keep last 20 actions
    hist.redo = []; // clear redo on new action
    this._setHist(cid, hist);
  },
  
  undo(cid) {
    const hist = this._getHist(cid);
    if(hist.undo.length === 0) return false;
    const currentState = JSON.stringify({
      ledgers: this.getLedgers(cid),
      vouchers: this.getVouchers(cid),
      stockItems: this.getStockItems(cid)
    });
    hist.redo.push(currentState);
    
    const prevState = JSON.parse(hist.undo.pop());
    this.setLedgers(cid, prevState.ledgers);
    this.setVouchers(cid, prevState.vouchers);
    this.setStockItems(cid, prevState.stockItems);
    this._setHist(cid, hist);
    return true;
  },

  redo(cid) {
    const hist = this._getHist(cid);
    if(hist.redo.length === 0) return false;
    const currentState = JSON.stringify({
      ledgers: this.getLedgers(cid),
      vouchers: this.getVouchers(cid),
      stockItems: this.getStockItems(cid)
    });
    hist.undo.push(currentState);

    const nextState = JSON.parse(hist.redo.pop());
    this.setLedgers(cid, nextState.ledgers);
    this.setVouchers(cid, nextState.vouchers);
    this.setStockItems(cid, nextState.stockItems);
    this._setHist(cid, hist);
    return true;
  },

  canUndo(cid) { return this._getHist(cid).undo.length > 0; },
  canRedo(cid) { return this._getHist(cid).redo.length > 0; },

  // ---- ACCOUNTING ENGINE ----

  // Get ledger balance (opening + all voucher entries)
  getLedgerBalance(cid, lid) {
    const ledger = this.getLedger(cid, lid);
    if (!ledger) return { debit:0, credit:0, balance:0, type:'Dr' };
    const openBal = parseFloat(ledger.openBal)||0;
    const openType = ledger.type || 'Dr'; // Dr or Cr

    let totalDebit = openType==='Dr' ? openBal : 0;
    let totalCredit = openType==='Cr' ? openBal : 0;

    const vouchers = this.getVouchers(cid);
    vouchers.forEach(v => {
      (v.entries||[]).forEach(e => {
        if (e.ledgerId === lid) {
          totalDebit  += parseFloat(e.debit) || 0;
          totalCredit += parseFloat(e.credit) || 0;
        }
      });
    });

    const balance = totalDebit - totalCredit;
    return { debit:totalDebit, credit:totalCredit, balance, type: balance>=0?'Dr':'Cr' };
  },

  // Optimized: Get all balances in one pass
  getAllLedgerBalances(cid) {
    const ledgers = this.getLedgers(cid);
    const balances = {};
    ledgers.forEach(l => {
      const openBal = parseFloat(l.openBal) || 0;
      const openType = l.type || 'Dr';
      balances[l.id] = { 
        debit: openType === 'Dr' ? openBal : 0, 
        credit: openType === 'Cr' ? openBal : 0 
      };
    });

    const vouchers = this.getVouchers(cid);
    vouchers.forEach(v => {
      (v.entries || []).forEach(e => {
        if (balances[e.ledgerId]) {
          balances[e.ledgerId].debit += parseFloat(e.debit) || 0;
          balances[e.ledgerId].credit += parseFloat(e.credit) || 0;
        }
      });
    });

    Object.keys(balances).forEach(lid => {
      const b = balances[lid];
      b.balance = b.debit - b.credit;
      b.type = b.balance >= 0 ? 'Dr' : 'Cr';
    });
    return balances;
  },

  // Get ledger balance for a date range
  getLedgerBalanceRange(cid, lid, fromDate, toDate) {
    const ledger = this.getLedger(cid, lid);
    if (!ledger) return { debit:0, credit:0, balance:0 };

    // Opening: all entries BEFORE fromDate + opening balance
    let openDebit = 0, openCredit = 0;
    const openBal = parseFloat(ledger.openBal)||0;
    const openType = ledger.type || 'Dr';
    if (openType==='Dr') openDebit = openBal; else openCredit = openBal;

    const vouchers = this.getVouchers(cid);
    vouchers.forEach(v => {
      if (v.date < fromDate) {
        (v.entries||[]).forEach(e => {
          if (e.ledgerId===lid) { openDebit+=parseFloat(e.debit)||0; openCredit+=parseFloat(e.credit)||0; }
        });
      }
    });

    let periodDebit=0, periodCredit=0;
    vouchers.forEach(v => {
      if (v.date>=fromDate && v.date<=toDate) {
        (v.entries||[]).forEach(e => {
          if (e.ledgerId===lid) { periodDebit+=parseFloat(e.debit)||0; periodCredit+=parseFloat(e.credit)||0; }
        });
      }
    });

    const openingBal = openDebit - openCredit;
    const periodicBal = periodDebit - periodCredit;
    const closingBal = openingBal + periodicBal;
    return { openingBal, periodDebit, periodCredit, closingBal };
  },

  // Get all ledger transactions within date range
  getLedgerTransactions(cid, lid, fromDate, toDate) {
    const vouchers = this.getVouchers(cid)
      .filter(v => (!fromDate||v.date>=fromDate) && (!toDate||v.date<=toDate));
    const txns = [];
    const ledgers = this.getLedgers(cid);
    vouchers.forEach(v => {
      (v.entries||[]).forEach(e => {
        if (e.ledgerId === lid) {
          // Find opposite side ledgers
          let opposite = '';
          const isDr = (parseFloat(e.debit)||0) > 0;
          const others = v.entries.filter(x => x.ledgerId !== lid && (isDr ? (parseFloat(x.credit)||0) > 0 : (parseFloat(x.debit)||0) > 0));
          
          if (others.length === 1) {
            const l = ledgers.find(x => x.id === others[0].ledgerId);
            opposite = l ? l.name : others[0].ledgerId;
          } else if (others.length > 1) {
            opposite = 'As per details';
          } else {
            // Fallback to any other ledger if sides aren't strictly opposite (e.g. journal with same side entries)
            const fallbackOthers = v.entries.filter(x => x.ledgerId !== lid);
            if (fallbackOthers.length === 1) {
              opposite = ledgers.find(x => x.id === fallbackOthers[0].ledgerId)?.name || fallbackOthers[0].ledgerId;
            } else if (fallbackOthers.length > 1) {
              opposite = 'As per details';
            }
          }
          
          txns.push({ 
            voucherId:v.id, date:v.date, voucherNo:v.voucherNo, type:v.type, 
            narration:e.narration||v.narration, debit:parseFloat(e.debit)||0, credit:parseFloat(e.credit)||0, 
            particulars:opposite || e.particulars || '' 
          });
        }
      });
    });
    return txns.sort((a,b)=>a.date.localeCompare(b.date));
  },

  // Trial Balance
  getTrialBalance(cid) {
    const ledgers = this.getLedgers(cid);
    const rows = [];
    let totalDr=0, totalCr=0;
    ledgers.forEach(l => {
      const bal = this.getLedgerBalance(cid, l.id);
      const dr = bal.balance>=0 ? Math.abs(bal.balance) : 0;
      const cr = bal.balance<0  ? Math.abs(bal.balance) : 0;
      totalDr+=dr; totalCr+=cr;
      rows.push({ lid:l.id, name:l.name, groupId:l.groupId, debit:dr, credit:cr, balance:bal.balance });
    });
    return { rows, totalDr, totalCr, balanced: Math.abs(totalDr-totalCr)<0.01 };
  },

  // Stock balance (Weighted Average Cost)
  getStockBalance(cid, stockId) {
    const item = this.getStockItem(cid, stockId);
    if (!item) return { qty:0, value:0, avgRate:0 };
    
    let totalQtyIn = parseFloat(item.openQty)||0;
    let totalCostIn = (parseFloat(item.openQty)||0) * (parseFloat(item.openRate)||0);
    let currentQty = totalQtyIn;
    
    const vouchers = this.getVouchers(cid);
    vouchers.forEach(v => {
      (v.stockEntries||[]).forEach(se => {
        if (se.itemId === stockId) {
          const q = parseFloat(se.qty) || 0;
          const r = parseFloat(se.rate) || 0;
          if (se.direction === 'in') {
            totalQtyIn += q;
            totalCostIn += q * r;
            currentQty += q;
          } else {
            currentQty -= q;
          }
        }
      });
    });
    
    const avgRate = totalQtyIn > 0 ? totalCostIn / totalQtyIn : 0;
    const value = currentQty * avgRate;
    return { qty: roundTo(currentQty,3), value: roundTo(value,2), avgRate: roundTo(avgRate,2) };
  },

  // Full export
  exportCompany(cid) {
    const co = this.getCompany(cid);
    return {
      company: co, settings: this.getSettings(cid),
      ledgers: this.getLedgers(cid), vouchers: this.getVouchers(cid),
      stockItems: this.getStockItems(cid), ewayBills: this.getEwayBills(cid),
    };
  },

  importCompany(data) {
    if (!data.company) return false;
    const cid = data.company.id;
    const companies = this.getCompanies();
    const idx = companies.findIndex(c=>c.id===cid);
    if(idx>=0) companies[idx]=data.company; else companies.push(data.company);
    this.setCompanies(companies);
    if(data.settings)    this.setSettings(cid, data.settings);
    if(data.ledgers)     this.setLedgers(cid, data.ledgers);
    if(data.vouchers)    this.setVouchers(cid, data.vouchers);
    if(data.stockItems)  this.setStockItems(cid, data.stockItems);
    if(data.ewayBills)   this.setEwayBills(cid, data.ewayBills);
    return true;
  }
};

// Auto-sync to IndexedDB every 30 seconds
setInterval(() => {
  if (DB._dirty.size > 0) {
    DB._syncToIDB();
  }
}, 30000);

// Save everything before page unload
window.addEventListener('beforeunload', () => {
  if (DB._dirty.size > 0) {
    DB._syncToIDB();
  }
});

// ================================================================
// DATA VALIDITY CHECK
// ================================================================
const DataSafety = {
  isValid(data) {
    if (!data) return false;
    // Check for core keys
    const keys = Object.keys(data);
    const hasCompanies = keys.includes('__companies__');
    if (!hasCompanies) return false;

    // Check if companies list is actually valid JSON and not empty
    try {
      const cos = JSON.parse(data['__companies__']);
      if (!Array.isArray(cos)) return false;
      // If we have companies but no ledger data for the first one, it might be a partial save
      if (cos.length > 0) {
        const firstCid = cos[0].id;
        if (!keys.some(k => k.startsWith(`c_${firstCid}_`))) {
          console.warn('DataSafety: Companies found but no ledger/voucher data for:', firstCid);
          // We still return true if there are companies, but this is a warning sign
        }
      }
      return true;
    } catch(e) {
      return false;
    }
  },

  // Compare two datasets to see if one is significantly "smaller" (potential loss)
  isSignificantLoss(oldData, newData) {
    if (!oldData || Object.keys(oldData).length === 0) return false;
    const oldKeys = Object.keys(oldData).length;
    const newKeys = Object.keys(newData).length;
    
    // If we lose more than 20% of keys or companies list is gone, it's a loss
    if (newKeys < oldKeys * 0.8) return true;
    
    try {
      const oldCos = JSON.parse(oldData['__companies__'] || '[]');
      const newCos = JSON.parse(newData['__companies__'] || '[]');
      if (newCos.length < oldCos.length) return true;
    } catch(e) {}

    return false;
  }
};

// ================================================================
// SERVER STORAGE — Automatic save/load via C# local server
// ================================================================
const ServerStorage = {
  SERVER_URL: 'http://localhost:54321',
  _saveTimer: null,
  _connected: false,
  _lastSave: null,
  _saving: false,
  _saveQueue: [],

  // Detect if we are running via the C# launcher (localhost)
  isServerMode() {
    return location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  },

  // Load all data from USB drive on startup
  async load(retries = 5) {
    if (!this.isServerMode()) return false;
    try {
      let res;
      for (let i = 0; i < retries; i++) {
        try {
          res = await fetch(this.SERVER_URL + '/api/data', { method: 'GET' });
          if (res.ok) break;
        } catch (e) {
          if (i === retries - 1) throw e;
          await new Promise(r => setTimeout(r, 1000));
        }
      }
      
      if (!res || !res.ok) return false;
      const text = await res.text();
      if (!text || text === '{}') return false;

      const data = JSON.parse(text);
      
      // SAFETY: Validate data before overwriting everything
      if (!DataSafety.isValid(data)) {
        console.error('ServerStorage: USB data is invalid or empty. Aborting load to protect local data.');
        return false;
      }

      // SAFETY: Check if we are about to overwrite a lot of local data with less server data
      const currentData = {};
      for(let i=0; i<localStorage.length; i++) {
        const k = localStorage.key(i);
        currentData[k] = localStorage.getItem(k);
      }
      if (DataSafety.isSignificantLoss(currentData, data)) {
        const confirm = window.confirm('⚠️ WARNING: The data on your USB drive seems to be older or smaller than the data currently in your browser.\n\nUSB Data: ' + Object.keys(data).length + ' records\nBrowser Data: ' + Object.keys(currentData).length + ' records\n\nDo you want to overwrite your browser data with the USB data? Click Cancel to keep browser data.');
        if (!confirm) return false;
      }

      let restored = 0;
      for (const key of Object.keys(data)) {
        if (key === 'ok' || key === '__savedAt__' || key === '__version__' || key === '__appName__') continue;

        const val = data[key];
        if (key === '__pin__') {
          let pinVal = val;
          if (typeof pinVal === 'string' && pinVal.startsWith('"') && pinVal.endsWith('"')) {
            try { pinVal = JSON.parse(pinVal); } catch(e) {}
          }
          if (pinVal) localStorage.setItem('__pin__', String(pinVal));
          else localStorage.removeItem('__pin__');
        } else {
          const rawVal = typeof val === 'string' ? val : JSON.stringify(val);
          try { localStorage.setItem(key, rawVal); restored++; } catch(e) {}
        }
      }

      if (!data.hasOwnProperty('__pin__')) {
        localStorage.removeItem('__pin__');
      }

      this._connected = true;
      this._updateUI();
      console.log('ServerStorage: restored ' + restored + ' keys from USB drive');
      return true;
    } catch(e) {
      console.warn('ServerStorage load failed:', e.message);
      return false;
    }
  },

  // Save all localStorage to USB drive
  async saveAll() {
    if (!this.isServerMode() || this._saving) return;
    
    const allData = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      allData[key] = localStorage.getItem(key);
    }

    // SAFETY: Never save empty data if we have multiple companies in current session
    if (!DataSafety.isValid(allData)) {
      console.error('ServerStorage: Local data is invalid or empty. Refusing to save to USB to prevent data loss.');
      return;
    }

    this._saving = true;
    try {
      allData.__savedAt__ = new Date().toISOString();
      allData.__version__ = '3.5'; // Security patch version
      await fetch(this.SERVER_URL + '/api/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(allData)
      });
      this._lastSave = new Date();
      this._connected = true;
      this._updateUI();
    } catch(e) {
      console.error('ServerStorage: Save failed', e);
    } finally {
      this._saving = false;
    }
  },

  // Debounced auto-save: triggered on every DB write
  scheduleSave() {
    if (!this.isServerMode()) return;
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this.saveAll();
      this._saveTimer = null;
    }, 1500); // save 1.5s after last write
  },

  _updateUI() {
    const el = document.getElementById('driveStatus');
    if (!el) return;
    if (this._connected && this._lastSave) {
      const t = this._lastSave;
      el.innerHTML = `<span style="color:#059669;font-size:10px;">💾 USB ${t.getHours().toString().padStart(2,'0')}:${t.getMinutes().toString().padStart(2,'0')}</span>`;
    } else if (this._connected) {
      el.innerHTML = '<span style="color:#059669;font-size:10px;">💾 USB ✓</span>';
    } else {
      el.innerHTML = '<span style="color:#94a3b8;font-size:10px;">📁 File Mode</span>';
    }
  }
};

// ================================================================
// LEGACY DriveStorage stub — kept for HTML button compatibility
// ================================================================
const DriveStorage = {
  connect() { showToast('✅ Auto-save is ON — data saves to USB automatically!', 'success'); },
  loadFromFile() { showToast('Data loads automatically on startup.', 'success'); return Promise.resolve(false); },
  checkOnStartup() { /* no-op: ServerStorage handles this */ },
  _connected: false,
  dirHandle: null,
  _updateUI(connected) {
    const indicator = document.getElementById('driveStatus');
    if (indicator) {
      if (connected && this._lastSave) {
        const t = this._lastSave;
        indicator.innerHTML = `<span style="color:#059669;">💾 USB Saved ${t.getHours().toString().padStart(2,'0')}:${t.getMinutes().toString().padStart(2,'0')}</span>`;
      } else if (connected) {
        indicator.innerHTML = '<span style="color:#059669;">💾 USB Connected</span>';
      } else {
        indicator.innerHTML = '<span style="color:#d97706;">⚠️ USB Not Connected</span>';
      }
    }
    // Show/hide the data restore banner
    const banner = document.getElementById('driveRestoreBanner');
    if (banner && connected) {
      banner.style.display = 'none';
    }
  },

  // Check on startup if data might be lost and show restore banner
  async checkOnStartup() {
    const companies = DB._get('__companies__', []);
    if (companies.length === 0) {
      // No data in localStorage — possibly lost on drive reconnect
      // Show the restore banner
      const banner = document.getElementById('driveRestoreBanner');
      if (banner) {
        banner.style.display = 'flex';
      }
    }
  }
};

// Hook ServerStorage + GDrive auto-save into every DB write
const _originalDBSet = DB._set.bind(DB);
DB._set = function(key, val) {
  _originalDBSet(key, val);
  ServerStorage.scheduleSave();
  // Also schedule Google Drive sync if connected
  if (typeof GDrive !== 'undefined' && GDrive._connected) {
    GDrive.scheduleSave();
  }
};

// Auto-save every 60s regardless
setInterval(() => ServerStorage.saveAll(), 60000);

// Save before tab/window closes
window.addEventListener('beforeunload', () => {
  if (ServerStorage.isServerMode()) ServerStorage.saveAll();
});

// ================================================================
// MUKUL SYNC DETECTION — Detect cross-company transactions
// ================================================================
DB.detectMukulEntry = function(voucher, sourceCid) {
  if (!voucher || !voucher.entries) return null;

  // Find all companies with 'mukul' in the name
  const companies = this.getCompanies();
  const mukulCompany = companies.find(c => c.name.toLowerCase().includes('mukul'));
  if (!mukulCompany) return null; // Mukul company doesn't exist yet
  if (mukulCompany.id === sourceCid) return null; // Don't self-sync

  // Check if any entry in this voucher involves a ledger named 'mukul'
  const ledgers = this.getLedgers(sourceCid);
  const mukulEntries = voucher.entries.filter(e => {
    const ledger = ledgers.find(l => l.id === e.ledgerId);
    return ledger && ledger.name.toLowerCase().includes('mukul');
  });

  if (mukulEntries.length === 0) return null;

  // Build the mirrored voucher for Mukul company
  // Find or create source company ledger in Mukul's books
  const sourceCo = this.getCompany(sourceCid);
  const mukulLedgers = this.getLedgers(mukulCompany.id);
  let sourceCoLedger = mukulLedgers.find(l => l.name.toLowerCase() === (sourceCo?.name||'').toLowerCase());

  const mirroredEntries = mukulEntries.map(e => ({
    ledgerId: sourceCoLedger ? sourceCoLedger.id : '__pending_' + sourceCid,
    ledgerName: sourceCo?.name || 'Source Company',
    debit: parseFloat(e.credit) || 0,   // Invert: Dr becomes Cr and vice versa
    credit: parseFloat(e.debit) || 0
  }));

  // Add cash/bank leg in Mukul (mirror of the entry)
  const totalAmount = mukulEntries.reduce((s,e) => s + (parseFloat(e.debit) || parseFloat(e.credit) || 0), 0);

  return {
    mukulCompanyId: mukulCompany.id,
    mukulCompanyName: mukulCompany.name,
    sourceCompanyName: sourceCo?.name || 'Unknown',
    sourceCoLedger,   // null if needs creation
    originalVoucher: voucher,
    mirroredVoucher: {
      type: voucher.type,
      date: voucher.date,
      narration: `[Auto-sync from ${sourceCo?.name}] ${voucher.narration || ''}`.trim(),
      entries: mirroredEntries,
      totalAmount
    }
  };
};


