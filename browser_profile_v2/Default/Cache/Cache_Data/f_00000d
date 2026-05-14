// ================================================================
// BANKIMPORT.JS — Bank Statement Import (CSV / Excel / PDF)
// ================================================================

const BankImport = {
  _rows: [],       // parsed rows [{date,desc,debit,credit}]
  _colMap: {},     // column mapping chosen by user

  // Open the import modal
  open() {
    if (!APP.cid) { showToast('Select a company first', 'error'); return; }
    document.getElementById('bankImportModal').style.display = 'flex';
    document.getElementById('biStep1').style.display = 'block';
    document.getElementById('biStep2').style.display = 'none';
    document.getElementById('biStep3').style.display = 'none';
    document.getElementById('biFileInput').value = '';
    document.getElementById('biStatus').textContent = '';
    this._rows = [];

    // Populate Bank Ledgers
    const ledgers = DB.getLedgers(APP.cid);
    const bankLedgers = ledgers.filter(l => {
      const g = GROUPS.find(x => x.id === l.groupId);
      return g?.nature === 'Asset' || l.groupId === 'g_bank';
    });
    document.getElementById('biBankLedger').innerHTML = bankLedgers.map(l => `<option value="${l.id}">${l.name}</option>`).join('');
  },

  close() {
    document.getElementById('bankImportModal').style.display = 'none';
  },

  // ── STEP 1: File picked ──────────────────────────────────────────
  async onFile(input) {
    const file = input.files[0];
    if (!file) return;
    const status = document.getElementById('biStatus');
    status.textContent = '⏳ Reading file...';
    try {
      const ext = file.name.split('.').pop().toLowerCase();
      if (ext === 'csv') {
        await this._readCSV(file);
      } else if (ext === 'xlsx' || ext === 'xls') {
        await this._readExcel(file);
      } else if (ext === 'pdf') {
        await this._readPDF(file);
      } else {
        status.textContent = '❌ Unsupported format. Use CSV, Excel or PDF.';
        return;
      }
      if (this._rows.length === 0) { status.textContent = '❌ No data found in file.'; return; }
      status.textContent = `✅ ${this._rows.length} rows detected.`;
      this._showStep2();
    } catch(e) {
      status.textContent = '❌ Error: ' + e.message;
      console.error(e);
    }
  },

  // ── CSV Parser ───────────────────────────────────────────────────
  async _readCSV(file) {
    const text = await file.text();
    const lines = text.split('\n').map(l => l.trim()).filter(l => l);
    const headers = lines[0].split(',').map(h => h.replace(/"/g,'').trim());
    this._rawHeaders = headers;
    this._rawData = lines.slice(1).map(line => {
      const cols = line.match(/(".*?"|[^,]+)/g) || [];
      const row = {};
      headers.forEach((h, i) => row[h] = (cols[i] || '').replace(/"/g,'').trim());
      return row;
    }).filter(r => Object.values(r).some(v => v));
    this._rows = this._rawData;
  },

  // ── Excel Parser (uses SheetJS from CDN) ────────────────────────
  async _readExcel(file) {
    if (typeof XLSX === 'undefined') {
      await this._loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    }
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json(ws, { defval: '' });
    if (!data.length) throw new Error('Empty sheet');
    this._rawHeaders = Object.keys(data[0]);
    this._rawData = data;
    this._rows = data;
  },

  // ── PDF Parser (uses PDF.js from CDN) ───────────────────────────
  async _readPDF(file) {
    if (typeof pdfjsLib === 'undefined') {
      await this._loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    let allLines = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      // Group items by Y position to reconstruct rows
      const byY = {};
      content.items.forEach(item => {
        const y = Math.round(item.transform[5]);
        if (!byY[y]) byY[y] = [];
        byY[y].push(item.str);
      });
      Object.keys(byY).sort((a,b) => b-a).forEach(y => {
        allLines.push(byY[y].join(' ').trim());
      });
    }
    // Auto-detect rows: lines with a date pattern
    const dateRx = /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/;
    const moneyRx = /[\d,]+\.\d{2}/g;
    const rows = [];
    allLines.forEach(line => {
      if (!dateRx.test(line)) return;
      const dateMatch = line.match(dateRx);
      const moneys = line.match(moneyRx) || [];
      const amounts = moneys.map(m => parseFloat(m.replace(/,/g,'')));
      let debit = 0, credit = 0;
      // Heuristic: if line contains Dr/debit keyword → debit; else credit
      const lower = line.toLowerCase();
      if (lower.includes('dr') || lower.includes('debit') || lower.includes('withdrawal') || lower.includes('paid')) {
        debit = amounts[0] || 0;
      } else {
        credit = amounts[0] || 0;
      }
      if (!amounts.length) return;
      // Description: text minus date and amounts
      let desc = line.replace(dateRx,'').replace(moneyRx,'').replace(/\b(dr|cr|db|debit|credit)\b/gi,'').replace(/\s+/g,' ').trim();
      rows.push({ date: dateMatch[0], description: desc, debit, credit });
    });
    this._rawHeaders = ['date','description','debit','credit'];
    this._rawData = rows;
    this._rows = rows;
  },

  _loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  },

  // ── STEP 2: Column mapping ───────────────────────────────────────
  _showStep2() {
    document.getElementById('biStep1').style.display = 'none';
    document.getElementById('biStep2').style.display = 'block';

    const headers = this._rawHeaders || Object.keys(this._rows[0] || {});
    const opts = `<option value="">-- Select --</option>` + headers.map(h => `<option value="${h}">${h}</option>`).join('');

    // Auto-detect common column names
    const autoMatch = (keywords) => headers.find(h => keywords.some(k => h.toLowerCase().includes(k))) || '';

    document.getElementById('biColDate').innerHTML  = opts;
    document.getElementById('biColDesc').innerHTML  = opts;
    document.getElementById('biColDebit').innerHTML = opts;
    document.getElementById('biColCredit').innerHTML= opts;
    document.getElementById('biColAmt').innerHTML   = opts;

    document.getElementById('biColDate').value   = autoMatch(['date','dt','txn date','value date','trans date']);
    document.getElementById('biColDesc').value   = autoMatch(['desc','narration','particular','details','remarks','reference']);
    document.getElementById('biColDebit').value  = autoMatch(['debit','withdrawal','dr','paid out','debit amount']);
    document.getElementById('biColCredit').value = autoMatch(['credit','deposit','cr','received','credit amount']);
    document.getElementById('biColAmt').value    = autoMatch(['amount','amt']);

    // Preview table (first 5 rows)
    const preview = this._rows.slice(0,5);
    const cols = Object.keys(preview[0] || {});
    let tbl = `<table style="width:100%;font-size:11px;border-collapse:collapse">
      <tr>${cols.map(c=>`<th style="border:1px solid #333;padding:3px;background:#1e293b">${c}</th>`).join('')}</tr>
      ${preview.map(r=>`<tr>${cols.map(c=>`<td style="border:1px solid #333;padding:3px">${r[c]||''}</td>`).join('')}</tr>`).join('')}
    </table>`;
    document.getElementById('biPreview').innerHTML = tbl;
  },

  // ── STEP 3: Map & Preview vouchers ──────────────────────────────
  buildPreview() {
    const colDate   = document.getElementById('biColDate').value;
    const colDesc   = document.getElementById('biColDesc').value;
    const colDebit  = document.getElementById('biColDebit').value;
    const colCredit = document.getElementById('biColCredit').value;
    const colAmt    = document.getElementById('biColAmt').value;

    if (!colDate || !colDesc) { showToast('Please map Date and Description columns', 'error'); return; }

    const bankLedgerId = document.getElementById('biBankLedger').value;
    if (!bankLedgerId) { showToast('Select the Bank Account ledger', 'error'); return; }

    this._colMap = { colDate, colDesc, colDebit, colCredit, colAmt, bankLedgerId };

    const parseAmt = (v) => {
      if (!v && v !== 0) return 0;
      return parseFloat(String(v).replace(/[^0-9.\-]/g,'')) || 0;
    };

    const parseDate = (v) => {
      if (!v) return todayStr();
      if (v instanceof Date) return v.toISOString().slice(0,10);
      // DD/MM/YYYY or DD-MM-YYYY
      const m = String(v).match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
      if (m) {
        const yr = m[3].length===2 ? '20'+m[3] : m[3];
        return `${yr}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
      }
      return todayStr();
    };

    this._vouchers = this._rows.map(row => {
      let debit  = colDebit  ? parseAmt(row[colDebit])  : 0;
      let credit = colCredit ? parseAmt(row[colCredit]) : 0;
      if (!debit && !credit && colAmt) {
        const amt = parseAmt(row[colAmt]);
        if (amt > 0) credit = amt;
        else if (amt < 0) debit = -amt;
      }
      return {
        date: parseDate(row[colDate]),
        description: String(row[colDesc] || '').trim(),
        debit,
        credit,
        bankLedgerId,
        type: credit > 0 ? 'RECEIPT' : 'PAYMENT',
        amount: credit || debit,
        skip: false
      };
    }).filter(v => v.amount > 0 && v.description);

    document.getElementById('biStep2').style.display = 'none';
    document.getElementById('biStep3').style.display = 'block';

    // Ledger select for counterpart
    const ledgers = DB.getLedgers(APP.cid);
    const ledgerOpts = `<option value="">-- Select Ledger --</option>` +
      ledgers.map(l => `<option value="${l.id}">${l.name}</option>`).join('');

    let html = `
      <div style="background:#0f172a; padding:12px; border-radius:8px; margin-bottom:12px; border:1px solid #1e293b;">
        <div id="biAIProgress" style="display:none; margin-bottom:12px;">
          <div style="height:4px; background:#1e293b; border-radius:2px; overflow:hidden;">
            <div id="biAIProgressBar" style="width:0%; height:100%; background:var(--primary); transition:width 0.3s;"></div>
          </div>
          <div id="biAIStatusText" style="font-size:11px; color:#64748b; margin-top:4px;">AI is analyzing transactions...</div>
        </div>
        <div style="display:flex; gap:10px;">
          <button id="biAIButton" class="action-btn" onclick="BankImport.aiMatchAllLedgers()" style="flex:1; background:var(--primary); color:white; border:none; padding:8px 16px;">✨ AI Auto-Match</button>
          <button class="action-btn" onclick="BankImport.sendToAIChat()" style="flex:1; background:#334155; color:white; border:none; padding:8px 16px;">🤖 Deep Analysis with AI Chat</button>
        </div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <div style="display:flex; gap:8px;">
          <button class="act-btn" onclick="BankImport.selectAll(true)">Check All</button>
          <button class="act-btn" onclick="BankImport.selectAll(false)">Uncheck All</button>
        </div>
        <input type="text" id="biFilter" placeholder="Filter descriptions..." oninput="BankImport.filterList(this.value)" style="font-size:11px; padding:4px 8px; background:#0f172a; border:1px solid #334155; color:white; border-radius:4px; width:200px;">
      </div>
      <div style="max-height:340px;overflow-y:auto">
      <table id="biTable" style="width:100%;font-size:12px;border-collapse:collapse">
        <tr style="background:#1e293b;position:sticky;top:0">
          <th style="padding:5px;border:1px solid #334155">✓</th>
          <th style="padding:5px;border:1px solid #334155">Date</th>
          <th style="padding:5px;border:1px solid #334155">Description</th>
          <th style="padding:5px;border:1px solid #334155">Type</th>
          <th style="padding:5px;border:1px solid #334155">Amount</th>
          <th style="padding:5px;border:1px solid #334155">Counterpart Ledger</th>
        </tr>`;
    this._vouchers.forEach((v, i) => {
      html += `<tr>
        <td style="padding:4px;border:1px solid #334155;text-align:center"><input type="checkbox" id="biChk_${i}" checked onchange="BankImport.updateSummary()"></td>
        <td style="padding:4px;border:1px solid #334155">${v.date}</td>
        <td style="padding:4px;border:1px solid #334155">${v.description.slice(0,40)}</td>
        <td style="padding:4px;border:1px solid #334155;color:${v.type==='RECEIPT'?'#34d399':'#f87171'}">${v.type}</td>
        <td style="padding:4px;border:1px solid #334155;text-align:right">₹${v.amount.toLocaleString('en-IN',{minimumFractionDigits:2})}</td>
        <td style="padding:4px;border:1px solid #334155"><select id="biLedger_${i}" style="width:100%;font-size:11px;background:#1e293b;color:#e2e8f0;border:1px solid #334155">${ledgerOpts}</select></td>
      </tr>`;
    });
    html += '</table></div>';
    html += `<div id="biSummary" style="margin-top:12px; font-weight:600; text-align:right; color:#94a3b8; font-size:12px;"></div>`;
    document.getElementById('biVoucherList').innerHTML = html;
    this.updateSummary();
  },

  // ── STEP 3: Import ───────────────────────────────────────────────
  importAll() {
    const cid = APP.cid;
    let imported = 0, skipped = 0;
    DB.commit(cid);

    this._vouchers.forEach((v, i) => {
      const chk = document.getElementById(`biChk_${i}`);
      if (!chk || !chk.checked) { skipped++; return; }
      const counterLedgerId = document.getElementById(`biLedger_${i}`)?.value;
      if (!counterLedgerId) { skipped++; return; }

      // Build double-entry
      let entries;
      if (v.type === 'RECEIPT') {
        // Money came IN: Dr Bank, Cr Counterpart
        entries = [
          { ledgerId: v.bankLedgerId, debit: v.amount, credit: 0, particulars: v.description },
          { ledgerId: counterLedgerId, debit: 0, credit: v.amount, particulars: v.description }
        ];
      } else {
        // Money went OUT: Cr Bank, Dr Counterpart
        entries = [
          { ledgerId: counterLedgerId, debit: v.amount, credit: 0, particulars: v.description },
          { ledgerId: v.bankLedgerId, debit: 0, credit: v.amount, particulars: v.description }
        ];
      }

      const vNo = DB.nextVoucherNo(cid, v.type === 'RECEIPT' ? 'rec' : 'pay');
      DB.addVoucher(cid, {
        id: uid(), type: v.type, date: v.date,
        voucherNo: vNo, narration: v.description,
        entries, totalAmount: v.amount,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        source: 'bank_import'
      });
      imported++;
    });

    ServerStorage.saveAll();
    if (typeof GDrive !== 'undefined' && GDrive._connected) GDrive.upload();

    this.close();
    renderCurrentPage();
    showToast(`✅ Imported ${imported} transactions! (${skipped} skipped)`, 'success');
  },

  // ── AI AUTO-MATCH: Single call for all ledgers ───────────────────
  async aiMatchAllLedgers() {
    const btn = document.getElementById('biAIButton');
    const progress = document.getElementById('biAIProgress');
    const bar = document.getElementById('biAIProgressBar');
    const status = document.getElementById('biAIStatusText');

    if (!AI.enabled) {
      showToast('AI not configured. Add API key in Settings.', 'error');
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '⏳ AI Thinking...';
    progress.style.display = 'block';
    bar.style.width = '20%';
    status.textContent = 'Sending all entries to AI...';

    const ledgers = DB.getLedgers(APP.cid);
    const ledgerContext = ledgers.map(l => `${l.id}: ${l.name}`).join('\n');
    const total = this._vouchers.length;
    const allEntries = this._vouchers.map((v, i) =>
      `${i}|${v.date}|${v.type}|${v.amount}|${v.description}`
    ).join('\n');

    const prompt = `You are an accounting categorization engine. Match each bank transaction to the best ledger.

LEDGERS (id: name):
${ledgerContext}

TRANSACTIONS (index|date|type|amount|description):
${allEntries}

Return ONLY a valid JSON array, no explanation:
[{"index": 0, "ledgerId": "id"}, ...]`;

    try {
      bar.style.width = '60%';
      // Use a direct API call without adding to chat history
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${AI.model}:generateContent?key=${AI.key}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 8192 }
        })
      });

      if (!res.ok) throw new Error('API error ' + res.status);
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

      bar.style.width = '90%';
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) throw new Error('AI returned no valid JSON');

      const suggestions = JSON.parse(jsonMatch[0]);
      let matched = 0;
      suggestions.forEach(s => {
        const select = document.getElementById(`biLedger_${s.index}`);
        if (select && s.ledgerId) {
          select.value = s.ledgerId;
          select.style.border = '1px solid #34d399';
          select.style.background = 'rgba(52, 211, 153, 0.08)';
          matched++;
        }
      });

      bar.style.width = '100%';
      status.textContent = `✅ AI matched ${matched} of ${total} entries.`;
      showToast(`AI matched ${matched} entries!`, 'success');
    } catch (e) {
      status.textContent = '❌ AI failed: ' + e.message;
      showToast('AI matching failed: ' + e.message, 'error');
      console.error(e);
    }

    btn.disabled = false;
    btn.innerHTML = '✨ Re-Match';
  },

  async sendToAIChat() {
    if (!AI.enabled) {
      showToast('AI not configured. Add API key in Settings.', 'error');
      return;
    }

    this.close();

    // Open AI panel
    const panel = document.getElementById('aiPanel');
    if (panel && !panel.classList.contains('open')) toggleAIPanel();

    const count = this._vouchers.length;
    const ledgers = DB.getLedgers(APP.cid);
    const ledgerList = ledgers.map(l => `  - ${l.name} (id: ${l.id})`).join('\n');

    // Build full transaction list
    const txList = this._vouchers.map((v, i) =>
      `${i + 1}. Date: ${v.date} | ${v.type} | ₹${v.amount.toLocaleString('en-IN')} | Desc: ${v.description}`
    ).join('\n');

    const totalReceipts = this._vouchers.filter(v => v.type === 'RECEIPT').reduce((s, v) => s + v.amount, 0);
    const totalPayments = this._vouchers.filter(v => v.type === 'PAYMENT').reduce((s, v) => s + v.amount, 0);

    const prompt = `I have uploaded a bank statement with ${count} transactions.

SUMMARY:
- Total Credits/Receipts: ₹${totalReceipts.toLocaleString('en-IN')}
- Total Debits/Payments:  ₹${totalPayments.toLocaleString('en-IN')}
- Net: ₹${(totalReceipts - totalPayments).toLocaleString('en-IN')}

AVAILABLE LEDGERS IN MY BOOKS:
${ledgerList}

ALL TRANSACTIONS:
${txList}

Please:
1. Provide a brief financial summary of this statement.
2. Map each transaction to the best matching ledger from my list above.
3. For any transactions you are unsure about (e.g. vague UPI references), flag them and ask me.
4. Once I confirm, generate a bulk_create_vouchers action for all confirmed entries.

Start with the summary and your ledger mappings now.`;

    // Show user message in chat
    appendAIMsg('user', `📄 Bank statement uploaded — ${count} transactions (Receipts: ₹${totalReceipts.toLocaleString('en-IN')}, Payments: ₹${totalPayments.toLocaleString('en-IN')}). Please analyze and map to ledgers.`);

    // Show typing indicator
    const typingId = appendTyping();
    const sendBtn = document.getElementById('aiSendBtn');
    if (sendBtn) sendBtn.disabled = true;

    const response = await AI.ask(prompt);

    removeTyping(typingId);
    if (sendBtn) sendBtn.disabled = false;

    // Route through full pipeline so action cards appear
    await processAIResponse(response, true);
  },

  selectAll(bool) {
    const chks = document.querySelectorAll('#biTable input[type="checkbox"]');
    chks.forEach(c => c.checked = bool);
    this.updateSummary();
  },

  filterList(query) {
    const q = query.toLowerCase();
    const rows = document.querySelectorAll('#biTable tr:not(:first-child)');
    rows.forEach(row => {
      const text = row.cells[2].textContent.toLowerCase();
      row.style.display = text.includes(q) ? '' : 'none';
    });
  },

  updateSummary() {
    const rows = document.querySelectorAll('#biTable tr:not(:first-child)');
    let count = 0, total = 0;
    rows.forEach((row, i) => {
      const chk = document.getElementById(`biChk_${i}`);
      if (chk && chk.checked) {
        count++;
        total += this._vouchers[i].amount;
      }
    });
    const sumEl = document.getElementById('biSummary');
    if (sumEl) sumEl.innerHTML = `Selected: ${count} vouchers | Total Amount: ₹${total.toLocaleString('en-IN', {minimumFractionDigits:2})}`;
  }
};
