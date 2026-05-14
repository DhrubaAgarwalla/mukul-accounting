// ================================================================
// DB-SUPABASE.JS — Cloud Sync Layer for CashBook Pro
// 
// HYBRID APPROACH: localStorage stays as the fast sync layer
// (so app.js needs ZERO changes), and this module syncs
// writes to Supabase in the background.
//
//   On load   -> pull from Supabase -> populate localStorage
//   On write  -> write localStorage first (instant) -> queue Supabase sync
//   On login  -> Supabase Auth (email/password)
// ================================================================

(function () {
  'use strict';

  // ---- STATE ----
  let _sb = null;
  let _userId = null;
  let _syncQueue = [];
  let _syncTimer = null;
  let _isSyncing = false;

  // ================================================================
  // SUPABASE AUTH
  // ================================================================
  const SupabaseAuth = {
    async init(url, key) {
      if (!window.supabase) { console.warn('Supabase SDK not loaded'); return null; }
      _sb = window.supabase.createClient(url, key);

      // Restore existing session
      const { data: { session } } = await _sb.auth.getSession();
      if (session) {
        _userId = session.user.id;
        SupabaseSync._updateStatus('Connected');
        return session;
      }
      return null;
    },

    async signUp(email, password) {
      if (!_sb) throw new Error('Supabase not initialized');
      const { data, error } = await _sb.auth.signUp({ email, password });
      if (error) throw error;
      _userId = data.user ? data.user.id : null;
      return data;
    },

    async signIn(email, password) {
      if (!_sb) throw new Error('Supabase not initialized');
      const { data, error } = await _sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      _userId = data.user.id;
      SupabaseSync._updateStatus('Connected');
      return data;
    },

    async signOut() {
      if (_sb) await _sb.auth.signOut();
      _userId = null;
      SupabaseSync._updateStatus('Offline');
    },

    async sendPasswordReset(email) {
      if (!_sb) throw new Error('Supabase not initialized');
      const { error } = await _sb.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname
      });
      if (error) throw error;
    },

    isConnected() { return !!_userId; },
    getUserId() { return _userId; },
    getClient() { return _sb; }
  };

  // ================================================================
  // SUPABASE SYNC — Pull/Push engine
  // ================================================================
  const SupabaseSync = {

    // Pull ALL company data from Supabase into localStorage
    async pullAll() {
      if (!_sb || !_userId) return false;
      try {
        this._updateStatus('Loading...');

        // 1. Pull companies
        const { data: companies, error: coErr } = await _sb
          .from('companies').select('*').eq('user_id', _userId);
        if (coErr) throw coErr;
        if (!companies || companies.length === 0) {
          this._updateStatus('No cloud data');
          return false;
        }

        const cList = companies.map(function(c) {
          return { id: c.id, name: c.name, type: c.type, color: c.color, created: (c.created_at || '').split('T')[0] };
        });
        localStorage.setItem('__companies__', JSON.stringify(cList));

        // 2. For each company pull settings, ledgers, vouchers, stock
        for (var ci = 0; ci < companies.length; ci++) {
          var cid = companies[ci].id;

          // Settings
          var settRes = await _sb.from('company_settings').select('data').eq('company_id', cid).single();
          if (settRes.data && settRes.data.data) {
            localStorage.setItem('c_' + cid + '_settings', JSON.stringify(settRes.data.data));
          }

          // Ledgers
          var ledRes = await _sb.from('ledgers').select('*').eq('company_id', cid);
          if (ledRes.data) {
            var mapped = ledRes.data.map(function(l) {
              return { id: l.id, cid: cid, name: l.name, groupId: l.group_id, openBal: l.open_bal, type: l.type, isSystem: l.is_system };
            });
            localStorage.setItem('c_' + cid + '_ledgers', JSON.stringify(mapped));
          }

          // Vouchers (paginated)
          var allVouchers = [];
          var page = 0;
          while (true) {
            var vRes = await _sb.from('vouchers').select('*').eq('company_id', cid)
              .order('date').range(page * 1000, (page + 1) * 1000 - 1);
            if (!vRes.data || vRes.data.length === 0) break;
            for (var vi = 0; vi < vRes.data.length; vi++) {
              var v = vRes.data[vi];
              allVouchers.push({ id: v.id, cid: cid, voucherNo: v.voucher_no, type: v.type, date: v.date,
                narration: v.narration, totalAmount: v.total_amount, entries: v.entries || [],
                stockEntries: v.stock_entries || [], gstSummary: v.gst_summary });
            }
            if (vRes.data.length < 1000) break;
            page++;
          }
          localStorage.setItem('c_' + cid + '_vouchers', JSON.stringify(allVouchers));

          // Stock Items
          var stRes = await _sb.from('stock_items').select('*').eq('company_id', cid);
          if (stRes.data) {
            var stMapped = stRes.data.map(function(s) {
              return { id: s.id, cid: cid, name: s.name, hsn: s.hsn, unit: s.unit, gstRate: s.gst_rate, openQty: s.open_qty, openRate: s.open_rate };
            });
            localStorage.setItem('c_' + cid + '_stock', JSON.stringify(stMapped));
          }

          // E-Way Bills
          var ewRes = await _sb.from('eway_bills').select('data').eq('company_id', cid);
          if (ewRes.data) {
            localStorage.setItem('c_' + cid + '_ewaybills', JSON.stringify(ewRes.data.map(function(e) { return e.data; })));
          }
        }

        this._updateStatus('Synced');
        return true;
      } catch (e) {
        console.error('SupabaseSync.pullAll:', e);
        this._updateStatus('Sync error');
        return false;
      }
    },

    // ---- Push helpers ----
    async pushCompanies(companies) {
      if (!_sb || !_userId) return;
      for (var i = 0; i < companies.length; i++) {
        var co = companies[i];
        await _sb.from('companies').upsert({ id: co.id, user_id: _userId, name: co.name, type: co.type || 'Individual', color: co.color || '#4f46e5' });
      }
    },

    async pushSettings(cid, data) {
      if (!_sb || !_userId) return;
      await _sb.from('company_settings').upsert({ company_id: cid, user_id: _userId, data: data });
    },

    async pushLedgers(cid, ledgers) {
      if (!_sb || !_userId || !ledgers || ledgers.length === 0) return;
      var rows = ledgers.map(function(l) {
        return { id: l.id, company_id: cid, user_id: _userId, name: l.name, group_id: l.groupId || 'g_curr',
          open_bal: parseFloat(l.openBal) || 0, type: l.type || 'Dr', is_system: !!l.isSystem };
      });
      await _sb.from('ledgers').upsert(rows);
    },

    async pushSingleVoucher(cid, v) {
      if (!_sb || !_userId) return;
      await _sb.from('vouchers').upsert({
        id: v.id, company_id: cid, user_id: _userId, voucher_no: v.voucherNo || null,
        type: v.type, date: v.date, narration: v.narration || null,
        total_amount: parseFloat(v.totalAmount) || 0, entries: v.entries || [],
        stock_entries: v.stockEntries || [], gst_summary: v.gstSummary || null,
        updated_at: new Date().toISOString()
      });
    },

    async deleteSingleVoucher(cid, vid) {
      if (!_sb || !_userId) return;
      await _sb.from('vouchers').delete().eq('id', vid);
    },

    async pushSingleLedger(cid, l) {
      if (!_sb || !_userId) return;
      await _sb.from('ledgers').upsert({
        id: l.id, company_id: cid, user_id: _userId, name: l.name,
        group_id: l.groupId || 'g_curr', open_bal: parseFloat(l.openBal) || 0,
        type: l.type || 'Dr', is_system: !!l.isSystem
      });
    },

    async deleteSingleLedger(cid, lid) {
      if (!_sb || !_userId) return;
      await _sb.from('ledgers').delete().eq('id', lid);
    },

    async pushStockItems(cid, items) {
      if (!_sb || !_userId || !items || items.length === 0) return;
      var rows = items.map(function(s) {
        return { id: s.id, company_id: cid, user_id: _userId, name: s.name,
          hsn: s.hsn || null, unit: s.unit || 'pcs', gst_rate: parseFloat(s.gstRate) || 0,
          open_qty: parseFloat(s.openQty) || 0, open_rate: parseFloat(s.openRate) || 0 };
      });
      await _sb.from('stock_items').upsert(rows);
    },

    async deleteSingleStock(cid, sid) {
      if (!_sb || !_userId) return;
      await _sb.from('stock_items').delete().eq('id', sid);
    },

    async deleteCompanyData(cid) {
      if (!_sb || !_userId) return;
      await _sb.from('companies').delete().eq('id', cid).eq('user_id', _userId);
    },

    // Queue a background sync
    schedule(fn) {
      _syncQueue.push(fn);
      if (!_syncTimer) {
        _syncTimer = setTimeout(function() { SupabaseSync._flush(); }, 1500);
      }
    },

    async _flush() {
      _syncTimer = null;
      if (_isSyncing || _syncQueue.length === 0) return;
      _isSyncing = true;
      this._updateStatus('Saving...');
      try {
        while (_syncQueue.length > 0) {
          var fn = _syncQueue.shift();
          await fn();
        }
        var now = new Date();
        this._updateStatus('Saved ' + now.getHours().toString().padStart(2,'0') + ':' + now.getMinutes().toString().padStart(2,'0'));
      } catch (e) {
        console.warn('SupabaseSync flush error:', e);
        this._updateStatus('Save failed');
      } finally {
        _isSyncing = false;
      }
    },

    _updateStatus(msg) {
      var el = document.getElementById('cloudStatus');
      if (el) el.textContent = msg;
    }
  };

  // ================================================================
  // PATCH THE EXISTING DB OBJECT
  // Intercept writes so every localStorage change also syncs to cloud
  // ================================================================
  function patchDB() {
    if (typeof DB === 'undefined') {
      setTimeout(patchDB, 100);
      return;
    }

    var _orig = {
      setCompanies: DB.setCompanies.bind(DB),
      setSettings:  DB.setSettings.bind(DB),
      setLedgers:   DB.setLedgers.bind(DB),
      setVouchers:  DB.setVouchers.bind(DB),
      addVoucher:   DB.addVoucher.bind(DB),
      updateVoucher:DB.updateVoucher.bind(DB),
      deleteVoucher:DB.deleteVoucher.bind(DB),
      addLedger:    DB.addLedger.bind(DB),
      updateLedger: DB.updateLedger.bind(DB),
      deleteLedger: DB.deleteLedger.bind(DB),
      setStockItems:DB.setStockItems.bind(DB),
      addStockItem: DB.addStockItem.bind(DB),
      updateStockItem:DB.updateStockItem.bind(DB),
      deleteStockItem:DB.deleteStockItem.bind(DB)
    };

    DB.setCompanies = function(c) { _orig.setCompanies(c); SupabaseSync.schedule(function() { return SupabaseSync.pushCompanies(c); }); };
    DB.setSettings = function(cid, d) { _orig.setSettings(cid, d); SupabaseSync.schedule(function() { return SupabaseSync.pushSettings(cid, d); }); };
    DB.setLedgers = function(cid, l) { _orig.setLedgers(cid, l); SupabaseSync.schedule(function() { return SupabaseSync.pushLedgers(cid, l); }); };
    DB.addLedger = function(cid, l) { var r = _orig.addLedger(cid, l); SupabaseSync.schedule(function() { return SupabaseSync.pushSingleLedger(cid, l); }); return r; };
    DB.updateLedger = function(cid, l) { _orig.updateLedger(cid, l); SupabaseSync.schedule(function() { return SupabaseSync.pushSingleLedger(cid, l); }); };
    DB.deleteLedger = function(cid, lid) { _orig.deleteLedger(cid, lid); SupabaseSync.schedule(function() { return SupabaseSync.deleteSingleLedger(cid, lid); }); };
    DB.addVoucher = function(cid, v) { var r = _orig.addVoucher(cid, v); SupabaseSync.schedule(function() { return SupabaseSync.pushSingleVoucher(cid, v); }); return r; };
    DB.updateVoucher = function(cid, v) { _orig.updateVoucher(cid, v); SupabaseSync.schedule(function() { return SupabaseSync.pushSingleVoucher(cid, v); }); };
    DB.deleteVoucher = function(cid, vid) { _orig.deleteVoucher(cid, vid); SupabaseSync.schedule(function() { return SupabaseSync.deleteSingleVoucher(cid, vid); }); };
    DB.setStockItems = function(cid, s) { _orig.setStockItems(cid, s); SupabaseSync.schedule(function() { return SupabaseSync.pushStockItems(cid, s); }); };
    DB.addStockItem = function(cid, s) { var r = _orig.addStockItem(cid, s); SupabaseSync.schedule(function() { return SupabaseSync.pushStockItems(cid, [s]); }); return r; };
    DB.updateStockItem = function(cid, s) { _orig.updateStockItem(cid, s); SupabaseSync.schedule(function() { return SupabaseSync.pushStockItems(cid, [s]); }); };
    DB.deleteStockItem = function(cid, sid) { _orig.deleteStockItem(cid, sid); SupabaseSync.schedule(function() { return SupabaseSync.deleteSingleStock(cid, sid); }); };

    // Also patch setVouchers (batch) but only for non-individual calls
    DB.setVouchers = function(cid, vouchers) { _orig.setVouchers(cid, vouchers); };

    console.log('[CashBook] DB patched with Supabase sync');
  }

  // Expose globally
  window.SupabaseAuth = SupabaseAuth;
  window.SupabaseSync = SupabaseSync;

  // Auto-patch after scripts load
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() { setTimeout(patchDB, 200); });
  } else {
    setTimeout(patchDB, 200);
  }

})();
