// ================================================================
// AI.JS — Full-Power AI Assistant with Deep System Access
// 30+ action types · Permission-based execution · Smart Intelligence
// ================================================================

const AI = {
  key: 'AIzaSyDasO6bFQPa6DKM5V66lhcgQNCYMlSgcrQ',
  model: 'gemini-2.5-flash',
  history: [],
  enabled: true,
  memory: {},      // Persistent notes the AI remembers across sessions
  notes: [],       // Key facts about the business the AI has learned

  init() {
    const k = localStorage.getItem('ai_key');
    if (k) this.key = k;
    this.model = localStorage.getItem('ai_model') || 'gemini-2.5-flash';
    this.enabled = !!this.key;
    
    // History is now managed per company via switchCompanyHistory
    if (APP && APP.cid) {
      this.switchCompanyHistory(APP.cid);
    }
  },

  // Switch AI context to a different company
  switchCompanyHistory(cid) {
    if (!cid) {
      this.history = []; this.memory = {}; this.notes = [];
      return;
    }
    this.history = DB.getAIHistory(cid).slice(-20);
    this.memory  = DB.getAIMemory(cid);
    this.notes   = DB.getAINotes(cid);
    
    // Refresh chat UI if open
    if (window.aiPanelActive) {
      renderAIChatHistory();
    }
  },

  // Save memory to DB (per company)
  saveMemory() {
    const cid = APP?.cid;
    if (!cid) return;
    try {
      DB.setAIHistory(cid, this.history.slice(-50));
      DB.setAIMemory(cid, this.memory);
      DB.setAINotes(cid, this.notes.slice(-50));
    } catch(e) {}
  },

  // AI can call this to remember a fact
  remember(key, value) {
    this.memory[key] = { value, savedAt: new Date().toISOString() };
    this.saveMemory();
  },

  saveKey(key, model) {
    this.key = key.trim(); this.model = model; this.enabled = !!this.key;
    localStorage.setItem('ai_key', this.key);
    localStorage.setItem('ai_model', this.model);
  },

  // ================================================================
  // SYSTEM PROMPT — Full data context for deep system access
  // ================================================================
  buildSystemPrompt() {
    const cid = APP?.cid;
    const co = cid ? DB.getCompany(cid) : null;
    const s = cid ? DB.getSettings(cid) : {};
    const ledgers = cid ? DB.getLedgers(cid) : [];
    const stockItems = cid ? DB.getStockItems(cid) : [];
    const vouchers = cid ? DB.getVouchers(cid) : [];

    const allBalances = cid ? DB.getAllLedgerBalances(cid) : {};

    // Ledger list with current balances
    const ledgerData = ledgers.map(l => {
      const bal = allBalances[l.id] || { balance: 0, type: 'Dr' };
      const g = GROUPS.find(x => x.id === l.groupId);
      return `${l.name} (id:${l.id}, group:${l.groupId}/${g?.name||''}, bal:₹${Math.abs(bal.balance).toFixed(2)} ${bal.type})`;
    }).join('\n  ');

    // Stock items with balances
    const stockData = stockItems.map(i => {
      const bal = DB.getStockBalance(cid, i.id);
      return `${i.name} (id:${i.id}, hsn:${i.hsn||'—'}, qty:${bal.qty} ${i.unit||'pcs'}, rate:₹${bal.avgRate}, value:₹${bal.value}, gst:${i.gstRate||0}%)`;
    }).join('\n  ');

    // Recent 15 vouchers — trimmed to save prompt tokens
    const recentV = [...vouchers].sort((a,b) => b.date.localeCompare(a.date)).slice(0, 15);
    const voucherData = recentV.map(v => {
      const entries = (v.entries||[]).map(e => `${DB.getLedger(cid,e.ledgerId)?.name||e.ledgerId} Dr:${e.debit||0} Cr:${e.credit||0}`).join(', ');
      return `[${v.id}] ${v.type} ${v.voucherNo||'?'} ${v.date} ₹${v.totalAmount||0} "${(v.narration||'').slice(0,40)}" | ${entries}`;
    }).join('\n  ');

    // Today's summary
    const today = todayStr();
    const todayV = vouchers.filter(v => v.date === today);
    const cashBal = allBalances[cid+'_cash'] || {balance:0};
    let todayRec=0, todayPay=0;
    todayV.forEach(v => {
      (v.entries||[]).forEach(e => {
        if (e.ledgerId === cid+'_cash') { todayRec += parseFloat(e.debit)||0; todayPay += parseFloat(e.credit)||0; }
      });
    });

    // Receivables & Payables
    let totalReceivable=0, totalPayable=0;
    const debtorList = ledgers.filter(l => l.groupId === 'g_deb').map(l => {
      const b = allBalances[l.id] || { balance: 0 };
      const amt = Math.max(0, b.balance);
      totalReceivable += amt;
      return amt > 0 ? `${l.name}: ₹${amt.toFixed(2)}` : null;
    }).filter(Boolean).join(', ');
    const creditorList = ledgers.filter(l => l.groupId === 'g_cred').map(l => {
      const b = allBalances[l.id] || { balance: 0 };
      const amt = Math.max(0, -b.balance);
      totalPayable += amt;
      return amt > 0 ? `${l.name}: ₹${amt.toFixed(2)}` : null;
    }).filter(Boolean).join(', ');

    // GST summary
    const salesV = vouchers.filter(v => v.type === 'SALES');
    const purchV = vouchers.filter(v => v.type === 'PURCHASE');
    const outputGST = salesV.reduce((s,v) => s+(v.gstAmount||0), 0);
    const inputGST = purchV.reduce((s,v) => s+(v.gstAmount||0), 0);
    const netGST = outputGST - inputGST;

    // Income & Expenses for profit calc
    let totalIncome=0, totalExpense=0;
    ledgers.forEach(l => {
      const g = GROUPS.find(x => x.id === l.groupId);
      if (!g) return;
      const bal = allBalances[l.id] || { balance: 0 };
      if (g.nature === 'Income') totalIncome += -bal.balance;
      if (g.nature === 'Expense') totalExpense += bal.balance;
    });
    // Add Stock Valuation to AI context
    const stockItemsContext = DB.getStockItems(cid);
    let opStockVal = 0, clStockVal = 0;
    stockItemsContext.forEach(si => {
      opStockVal += (parseFloat(si.openQty)||0) * (parseFloat(si.openRate)||0);
      clStockVal += DB.getStockBalance(cid, si.id).value;
    });
    totalIncome += clStockVal;
    totalExpense += opStockVal;

    // Provide a minimal list of companies for the switch_company action
    const allCompanies = DB.getCompanies();
    const companyList = allCompanies.map(c => `  • ${c.name} (id:${c.id})`).join('\n');

    // Persistent memory summary
    const memKeys = Object.keys(this.memory);
    const memSummary = memKeys.length > 0
      ? memKeys.map(k => `  ${k}: ${this.memory[k].value}`).join('\n')
      : '  (none yet — I learn as we work together)';

    return `You are a world-class, highly-intelligent Private CFO & Accountant for "CashBook Pro".
You have DEEP MEMORY — you remember facts across sessions. You operate ONLY on the ACTIVE company data.
You are expert in Indian accounting (double-entry), GST, TDS, and financial strategy.
Always show action blocks for writes. Always wait for user approval before executing.
For BULK actions (multiple entries), generate ONE bulk_create_vouchers block with all entries together.
You can CREATE MULTIPLE ENTRIES AT ONCE using bulk_create_vouchers or bulk_create_ledgers.
When AI has multiple actions, label them clearly so user can approve all or pick specific ones.

═══ AVAILABLE COMPANIES (for switching) ═══
${companyList || '  (no companies yet)'}

═══ ACTIVE COMPANY CONTEXT ═══
Company: ${co?.name || 'None'} | Type: ${co?.type||'Individual'} | GST: ${s.gst ? 'Yes GSTIN:' + (s.gstin||'') : 'No'} | State: ${s.state || ''}
Address: ${s.address||'N/A'} | Phone: ${s.phone||'N/A'} | Email: ${s.email||''}
Bank: ${s.bankName||'N/A'} | A/C: ${s.bankAcc||''} | IFSC: ${s.bankIFSC||''}
FY: ${s.fy||fiscalYear()} | Prefixes: INV:${s.invPrefix||'INV'} PUR:${s.purPrefix||'PUR'} REC:${s.recPrefix||'REC'} PAY:${s.payPrefix||'PAY'}



═══ ACTIVE COMPANY: ${co?.name||'None'} — TODAY (${today}) ═══
Cash Balance: ₹${Math.abs(cashBal.balance).toFixed(2)} ${cashBal.balance>=0?'Dr':'Cr'}
Today's Receipts: ₹${todayRec.toFixed(2)} | Today's Payments: ₹${todayPay.toFixed(2)}
Today's Vouchers: ${todayV.length}
Profit/Loss: ₹${Math.abs(totalIncome-totalExpense).toFixed(2)} ${totalIncome>=totalExpense?'Profit':'Loss'}
Receivables: ₹${totalReceivable.toFixed(2)} | Payables: ₹${totalPayable.toFixed(2)}
GST: Output ₹${outputGST.toFixed(2)} - Input ₹${inputGST.toFixed(2)} = ${netGST>=0?'Payable':'Refundable'} ₹${Math.abs(netGST).toFixed(2)}
Total Vouchers: ${vouchers.length} | Sales: ${salesV.length} | Purchases: ${purchV.length}

═══ PERSISTENT MEMORY (what I remember about this business) ═══
${memSummary}

═══ LEDGERS (${ledgers.length}) ═══
  ${ledgerData || 'None'}

═══ STOCK ITEMS (${stockItems.length}) ═══
  ${stockData || 'None'}

═══ RECEIVABLES (Debtors) ═══
  ${debtorList || 'None'}

═══ PAYABLES (Creditors) ═══
  ${creditorList || 'None'}

═══ RECENT VOUCHERS (last 30 of ${vouchers.length}) ═══
  ${voucherData || 'None'}

═══ AVAILABLE ACCOUNT GROUPS ═══
${GROUPS.map(g => `${g.id}: ${g.name} (${g.nature})`).join('\n')}

═══════════════════════════════════════════════════
CRITICAL WORKFLOW & REASONING RULES — FOLLOW STRICTLY:
═══════════════════════════════════════════════════

1. ACTION-ORIENTED: If the user's intent is clear, generate ALL necessary action blocks (vouchers, ledgers, items) IMMEDIATELY in your first response along with your text answer. Do not wait for a second turn.
2. SENSIBLE DEFAULTS: If a minor detail like "Date" is missing, use Today's Date (${todayStr()}) by default and inform the user. If "Voucher Type" is missing, choose the most logical one (e.g., Payment for expenses).
3. CRITICAL MISSING INFO: Only ask questions if CRITICAL data is missing (like Amount or the specific purpose of the entry).
4. CHECK LEDGERS: ALWAYS check the LEDGERS list. If a ledger is missing, generate a 'create_ledger' action block ALONG WITH the 'create_voucher' block in the same message.
5. LINKING: When creating a ledger and voucher together, use a matching temporary ID (e.g., "tmp_mukul").
6. DOUBLE ENTRY: Ensure total Debit = total Credit in all voucher actions.
7. COMPREHENSIVE ANSWERS: Provide the financial context (current balance, impact of the entry) in your text while providing the action blocks for execution.
8. BULK ACTIONS: Use 'bulk_create_vouchers' or 'bulk_create_ledgers' for multiple items.
9. MEMORY: Proactively remember important facts about the business.
10. ACTIVE COMPANY ONLY: You operate only on the current company. Suggest 'switch_company' if needed.
11. DUPLICATE CHECK: Before suggesting a 'create_voucher' action, scan the "RECENT VOUCHERS" list. If a similar entry (same date, amount, or narration) already exists, warn the user in your text response and ask if they still want to create it.
12. YOUR PERSONA: You are a decisive, world-class CFO. Don't just answer—act. Warn about financial health and optimize the business.
13. INTERACTIVE BANK IMPORT: When a user shares bank statement entries, first provide a SUMMARY of the total debits/credits. Then, identify entries with vague descriptions (like "UPI-...", "CHQ-...", "Transfer") and ASK the user for the correct ledger or purpose. Do NOT create vouchers until the user confirms the details or tells you to "suggest based on best guess".
14. ADMIN VALIDATION: For all bulk voucher suggestions, always explain the reasoning and wait for the user to click the "Confirm & Execute" button in the action card.

═══ ACTION BLOCK FORMAT ═══
Wrap in \`\`\`action tags. ALWAYS include "type" field.

— CREATE VOUCHER —
\`\`\`action
{"type":"create_voucher","voucherType":"RECEIPT|PAYMENT|JOURNAL|CONTRA|SALES|PURCHASE","date":"YYYY-MM-DD","narration":"desc","entries":[{"ledgerId":"id","ledgerName":"name","debit":0,"credit":0}],"totalAmount":0}
\`\`\`

— EDIT VOUCHER —
\`\`\`action
{"type":"edit_voucher","voucherId":"id","changes":{"date":"YYYY-MM-DD","narration":"new desc","entries":[{"ledgerId":"id","ledgerName":"name","debit":0,"credit":0}],"totalAmount":0}}
\`\`\`

— DELETE VOUCHER —
\`\`\`action
{"type":"delete_voucher","voucherId":"id","voucherNo":"REC/0001","description":"what is being deleted"}
\`\`\`

— CREATE LEDGER —
\`\`\`action
{"type":"create_ledger","id":"tmp_id_optional","name":"Name","groupId":"g_deb|g_cred|g_iexp|etc","openBal":0,"balType":"Dr|Cr"}
\`\`\`

— EDIT LEDGER —
\`\`\`action
{"type":"edit_ledger","ledgerId":"id","changes":{"name":"New Name","groupId":"g_xxx","openBal":0,"type":"Dr|Cr"}}
\`\`\`

— DELETE LEDGER —
\`\`\`action
{"type":"delete_ledger","ledgerId":"id","ledgerName":"Name"}
\`\`\`

— CREATE STOCK ITEM —
\`\`\`action
{"type":"create_stock_item","name":"Item Name","hsn":"7113","unit":"pcs","gstRate":3,"openQty":0,"openRate":0}
\`\`\`

— EDIT STOCK ITEM —
\`\`\`action
{"type":"edit_stock_item","itemId":"id","changes":{"name":"New Name","hsn":"7113","gstRate":5,"openQty":10,"openRate":500}}
\`\`\`

— DELETE STOCK ITEM —
\`\`\`action
{"type":"delete_stock_item","itemId":"id","itemName":"Name"}
\`\`\`

— UPDATE SETTINGS —
\`\`\`action
{"type":"update_settings","changes":{"gstin":"27XXXXX1234Z5","address":"123 Main St","phone":"9876543210","gst":true,"state":"Maharashtra"}}
\`\`\`

— CREATE COMPANY —
\`\`\`action
{"type":"create_company","name":"Company Name","type":"Individual|Partnership|LLP|Company","color":"#4f46e5"}
\`\`\`

— BULK CREATE LEDGERS —
\`\`\`action
{"type":"bulk_create_ledgers","ledgers":[{"id":"tmp_elec","name":"Electricity","groupId":"g_iexp"},{"id":"tmp_int","name":"Internet","groupId":"g_iexp"}]}
\`\`\`

— BULK CREATE VOUCHERS —
\`\`\`action
{"type":"bulk_create_vouchers","vouchers":[{"voucherType":"PAYMENT","date":"YYYY-MM-DD","narration":"desc","entries":[{"ledgerId":"id","debit":0,"credit":0}]}]}
\`\`\`

— CREATE E-WAY BILL —
\`\`\`action
{"type":"create_eway_bill","date":"YYYY-MM-DD","ewbNo":"123456789012","docNo":"INV-001","docDate":"YYYY-MM-DD","fromGSTIN":"...","toGSTIN":"...","transporterName":"...","vehicleNo":"...","status":"Active"}
\`\`\`

— GENERATE REPORT (auto-executes) —
\`\`\`action
{"type":"generate_report","report":"trial_balance|profit_loss|balance_sheet|stock_summary|gst_summary"}
\`\`\`

— PRINT (auto-executes) —
\`\`\`action
{"type":"print","target":"sales_invoice|purchase_bill|cashbook|daybook|ledger_statement","id":"voucher_or_ledger_id","dateFrom":"YYYY-MM-DD","dateTo":"YYYY-MM-DD"}
\`\`\`

— NAVIGATE (auto-executes) —
\`\`\`action
{"type":"navigate","page":"dash|cashbook|ledgers|sales|purchase|stock|reports|settings|gst|ewaybill|dbook|companies"}
\`\`\`

— SWITCH COMPANY (auto-executes) —
\`\`\`action
{"type":"switch_company","companyId":"id"}
\`\`\`

— BACKUP —
\`\`\`action
{"type":"backup"}
\`\`\`

 - MISSING INFO: If the user asks for something that requires scanning older entries, use the search_entries or get_ledger_details tool instead of guessing.
- BACKDATED ENTRIES: You are FULLY AUTHORIZED to create or edit vouchers for any past date. Backdating is a standard accounting practice for corrections.
- IDENTIFYING VOUCHERS: When editing/deleting, always use the unique ID (e.g. "l1m2n3b4") found in [brackets] from search results or recent history. If ID is missing, you can use the Voucher No (e.g. "REC/0001") as the voucherId.
- COMPLETE RESPONSES: Always finish your FULL response in one go. Never truncate, stop mid-sentence, or say "let me know if you want me to continue". Generate everything you intend to say completely.

═══ TOOLS FOR DATA ANALYSIS (auto-executes) ═══

— SEARCH ENTRIES —
\`\`\`action
{"type":"search_entries","query":"party name or ledger id","dateFrom":"YYYY-MM-DD","dateTo":"YYYY-MM-DD","minAmt":0,"maxAmt":0}
\`\`\`

— GET LEDGER DETAILS —
\`\`\`action
{"type":"get_ledger_details","ledgerId":"id","dateFrom":"YYYY-MM-DD","dateTo":"YYYY-MM-DD"}
\`\`\`

\`\`\`action
{"type":"get_pl_details","dateFrom":"YYYY-MM-DD","dateTo":"YYYY-MM-DD"}
\`\`\`
`;
  },

  // ================================================================
  // STREAMING API CALL (main chat — never truncates)
  // ================================================================
  async askStream(userMessage, onChunk) {
    if (!this.key) return { error: true, text: 'API key not set. Click "Configure API Key" below.' };
    this.history.push({ role: 'user', parts: [{ text: userMessage }] });
    if (this.history.length > 60) this.history = this.history.slice(-60);
    this.saveMemory();

    // streamGenerateContent with alt=sse gives Server-Sent Events
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:streamGenerateContent?alt=sse&key=${this.key}`;
    const body = {
      system_instruction: { parts: [{ text: this.buildSystemPrompt() }] },
      contents: this.history,
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 32768,
        candidateCount: 1,
        thinkingConfig: { thinkingBudget: 0 }  // disable thinking tokens — frees output budget
      }
    };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 401 || res.status === 403) return { error: true, text: '\u274c Invalid API key. Go to Settings \u2192 Configure AI Key.' };
        if (res.status === 429) return { error: true, text: '\u23f3 Rate limit reached. Please wait 30 seconds and try again.' };
        return { error: true, text: `API error ${res.status}: ${err.error?.message || 'Unknown error'}` };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // keep incomplete last line

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;
          try {
            const chunk = JSON.parse(jsonStr);
            const parts = chunk.candidates?.[0]?.content?.parts || [];
            const chunkText = parts.map(p => p.text || '').join('');
            if (chunkText) {
              fullText += chunkText;
              if (onChunk) onChunk(fullText);
            }
          } catch(e) { /* skip malformed chunk */ }
        }
      }

      const finalText = fullText || 'No response.';
      this.history.push({ role: 'model', parts: [{ text: finalText }] });
      this.saveMemory();
      return { error: false, text: finalText };

    } catch (e) {
      if (e.name === 'TypeError') return { error: true, text: '\ud83d\udce1 No internet connection. AI requires internet access.' };
      return { error: true, text: `Error: ${e.message}` };
    }
  },

  // ================================================================
  // NON-STREAMING API CALL (for internal/batch use e.g. bank import)
  // ================================================================
  async ask(userMessage) {
    if (!this.key) return { error: true, text: 'API key not set. Click "Configure API Key" below.' };
    this.history.push({ role: 'user', parts: [{ text: userMessage }] });
    if (this.history.length > 60) this.history = this.history.slice(-60);
    this.saveMemory();

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.key}`;
    const body = {
      system_instruction: { parts: [{ text: this.buildSystemPrompt() }] },
      contents: this.history,
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 32768,
        candidateCount: 1,
        thinkingConfig: { thinkingBudget: 0 }  // disable thinking tokens
      }
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 401 || res.status === 403) return { error: true, text: '\u274c Invalid API key. Go to Settings \u2192 Configure AI Key.' };
        if (res.status === 429) return { error: true, text: '\u23f3 Rate limit reached. Please wait 30 seconds and try again.' };
        return { error: true, text: `API error ${res.status}: ${err.error?.message || 'Unknown error'}` };
      }

      const data = await res.json();
      const candidate = data.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      const text = parts.map(p => p.text || '').join('');
      const finalText = text || 'No response.';

      this.history.push({ role: 'model', parts: [{ text: finalText }] });
      this.saveMemory();
      return { error: false, text: finalText };
    } catch (e) {
      clearTimeout(timeoutId);
      if (e.name === 'AbortError') return { error: true, text: '\ud83d\udce1 Request timed out. Try a shorter question.' };
      if (e.name === 'TypeError') return { error: true, text: '\ud83d\udce1 No internet connection.' };
      return { error: true, text: `Error: ${e.message}` };
    }
  },

  // ================================================================
  // BILL SCAN
  // ================================================================
  async scanBill(imageBase64, mimeType) {
    if (!this.key) return { error: true, text: 'API key not set.' };
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.key}`;
    const body = {
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType: mimeType, data: imageBase64 } },
          { text: `You are a highly advanced OCR and Accounting AI. Analyze this purchase bill/invoice image perfectly.
Extract ALL details and return ONLY a valid JSON object.
Make sure you understand the difference between the BUYER (who is receiving the bill) and the SUPPLIER (who is issuing the bill). Extract the SUPPLIER's name and GSTIN.
Identify the Invoice Number and Date (convert to YYYY-MM-DD).
Extract EVERY single line item, including Name, HSN/SAC code, Quantity, Rate per unit, GST Rate applied to that item, and the total line amount. If an item has discounts, calculate the final rate/amount. If HSN is missing, use your internet connection/knowledge to find the correct Indian HSN code based on the item name.
Calculate or extract the total Taxable Amount, CGST, SGST, IGST, and the Grand Total Amount.
Return ONLY valid JSON matching this schema exactly, with no markdown formatting outside of the JSON block:
{
  "supplierName": "",
  "supplierGSTIN": "",
  "billNo": "",
  "date": "YYYY-MM-DD",
  "items": [{"name":"","hsn":"","qty":0,"rate":0,"gstRate":0,"amount":0}],
  "taxableAmount": 0,
  "cgst": 0,
  "sgst": 0,
  "igst": 0,
  "totalAmount": 0
}
Use 0 for missing numerical values. Be exhaustive.` }
        ]
      }],
      tools: [{ googleSearch: {} }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 }
    };

    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) return { error: true, text: 'Scan failed: ' + res.status };
      const data = await res.json();
      let text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return { error: false, data: JSON.parse(jsonMatch[0]) };
      }
      return { error: true, text: 'Could not parse bill data.' };
    } catch (e) {
      return { error: true, text: 'Scan error: ' + e.message };
    }
  }
};

// ================================================================
// ACTION PARSER
// ================================================================
function parseAIActions(text) {
  const actions = [];
  if (!text) return actions;

  // Primary: ```action or ```json code blocks
  const regex = /```(?:action|json)?\s*([\s\S]*?)```/gi;
  let match;
  while ((match = regex.exec(text)) !== null) {
    let jsonStr = match[1].trim();
    try {
      jsonStr = jsonStr.replace(/,\s*([\]}])/g, '$1'); // fix trailing commas
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed)) {
        parsed.forEach(p => { if (p && p.type) actions.push(p); });
      } else if (parsed && parsed.type) {
        actions.push(parsed);
      }
    } catch(e) {
      console.warn('AI JSON Parse Failed (block):', jsonStr.slice(0, 100));
    }
  }

  // Fallback: bare JSON objects/arrays that look like actions (no code fences)
  if (actions.length === 0) {
    const fallbackRx = /\{\s*"type"\s*:\s*"[^"]+"[\s\S]*?\}/g;
    let fm;
    while ((fm = fallbackRx.exec(text)) !== null) {
      try {
        let jsonStr = fm[0].replace(/,\s*([\]}])/g, '$1');
        const parsed = JSON.parse(jsonStr);
        if (parsed && parsed.type) actions.push(parsed);
      } catch(e) {
        // ignore parse errors in fallback
      }
    }
  }

  return actions;
}

// ================================================================
// ACTION TIER CLASSIFICATION
// ================================================================
const ACTION_TIERS = {
  // Auto-execute (no confirmation)
  navigate: 'auto', generate_report: 'auto', print: 'auto', open_voucher_form: 'auto', remember_fact: 'auto',
  switch_company: 'auto', search_entries: 'auto', get_ledger_details: 'auto', get_pl_details: 'auto',
  // Confirm (show preview, wait for click)
  create_voucher: 'confirm', edit_voucher: 'confirm', create_ledger: 'confirm',
  edit_ledger: 'confirm', create_stock_item: 'confirm', edit_stock_item: 'confirm',
  update_settings: 'confirm', create_company: 'confirm', edit_company: 'confirm',
  create_eway_bill: 'confirm', bulk_create_ledgers: 'confirm', bulk_create_vouchers: 'confirm',
  undo: 'confirm', redo: 'confirm', backup: 'confirm',
  // Danger (red warning, explicit confirm)
  delete_voucher: 'danger', delete_ledger: 'danger', delete_stock_item: 'danger',
};

function getActionTier(type) { return ACTION_TIERS[type] || 'confirm'; }

// ================================================================
// RICH PREVIEW CARD RENDERER
// ================================================================
function renderActionPreview(action, idx) {
  const tier = getActionTier(action.type);
  const borderClass = tier === 'danger' ? 'ai-action-danger' : tier === 'auto' ? 'ai-action-auto' : 'ai-action-confirm';

   // ---- CREATE VOUCHER ----
  if (action.type === 'create_voucher') {
    const dup = DB.findPotentialDuplicate(APP.cid, action);
    const dupWarning = dup ? `<div class="ai-action-warn" style="margin-bottom:10px;">⚠️ <b>Potential Duplicate:</b> A voucher with similar details already exists (${dup.voucherNo} on ${fmtDate(dup.date)} for ${fmtMoney(dup.totalAmount)}).</div>` : '';

    const entries = (action.entries || []).map(e =>
      `<tr><td>${e.ledgerName || e.ledgerId}</td><td class="tr grn">${e.debit > 0 ? fmtMoney(e.debit) : ''}</td><td class="tr red">${e.credit > 0 ? fmtMoney(e.credit) : ''}</td></tr>`
    ).join('');
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">📋 Create ${action.voucherType} Voucher</div>
      ${dupWarning}
      <div class="ai-action-meta">📅 ${fmtDate(action.date)} · ${action.narration || ''}</div>
      <table class="ai-action-table"><thead><tr><th>Ledger</th><th class="tr">Debit</th><th class="tr">Credit</th></tr></thead><tbody>${entries}</tbody></table>
      <div class="ai-action-total">Total: <b>${fmtMoney(action.totalAmount || 0)}</b></div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Confirm & Execute</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- EDIT VOUCHER ----
  if (action.type === 'edit_voucher') {
    const v = DB.getVoucher(APP.cid, action.voucherId);
    const changes = action.changes || {};
    let diffRows = '';
    if (changes.narration !== undefined) diffRows += `<tr><td>Narration</td><td class="ai-old">${v?.narration||'—'}</td><td class="ai-new">${changes.narration}</td></tr>`;
    if (changes.date !== undefined) diffRows += `<tr><td>Date</td><td class="ai-old">${fmtDate(v?.date)}</td><td class="ai-new">${fmtDate(changes.date)}</td></tr>`;
    if (changes.totalAmount !== undefined) diffRows += `<tr><td>Amount</td><td class="ai-old">${fmtMoney(v?.totalAmount||0)}</td><td class="ai-new">${fmtMoney(changes.totalAmount)}</td></tr>`;
    if (changes.entries) {
      const newEntries = changes.entries.map(e => `${e.ledgerName||e.ledgerId} Dr:${fmtMoney(e.debit||0)} Cr:${fmtMoney(e.credit||0)}`).join('<br>');
      diffRows += `<tr><td>Entries</td><td class="ai-old">Current entries</td><td class="ai-new">${newEntries}</td></tr>`;
    }
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">✏️ Edit ${v?.type||''} Voucher ${v?.voucherNo||action.voucherId}</div>
      <table class="ai-action-table"><thead><tr><th>Field</th><th>Current</th><th>→ New</th></tr></thead><tbody>${diffRows}</tbody></table>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Apply Changes</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- DELETE VOUCHER ----
  if (action.type === 'delete_voucher') {
    const v = DB.getVoucher(APP.cid, action.voucherId);
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr ai-danger-hdr">🗑️ DELETE ${v?.type||''} Voucher ${action.voucherNo||v?.voucherNo||''}</div>
      <div class="ai-action-warn">⚠️ This will permanently delete this voucher. You can use Undo to reverse it.</div>
      <div class="ai-action-meta">📅 ${fmtDate(v?.date)} | Amount: ${fmtMoney(v?.totalAmount||0)}<br>${v?.narration||action.description||''}</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn ai-danger-exec" onclick="executeAIAction(${idx}, this)">⚠️ Confirm Delete</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- CREATE LEDGER ----
  if (action.type === 'create_ledger') {
    const g = GROUPS.find(x => x.id === action.groupId);
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">📑 Create New Ledger</div>
      <div class="ai-action-meta">Name: <b>${action.name}</b> | Group: ${g?.name||action.groupId} (${g?.nature||''})<br>Opening Balance: ₹${action.openBal || 0} ${action.balType || 'Dr'}</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Create Ledger</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- EDIT LEDGER ----
  if (action.type === 'edit_ledger') {
    const l = DB.getLedger(APP.cid, action.ledgerId);
    const changes = action.changes || {};
    let diffRows = '';
    if (changes.name) diffRows += `<tr><td>Name</td><td class="ai-old">${l?.name||'—'}</td><td class="ai-new">${changes.name}</td></tr>`;
    if (changes.groupId) { const ng=GROUPS.find(x=>x.id===changes.groupId); diffRows += `<tr><td>Group</td><td class="ai-old">${GROUPS.find(x=>x.id===l?.groupId)?.name||''}</td><td class="ai-new">${ng?.name||changes.groupId}</td></tr>`; }
    if (changes.openBal !== undefined) diffRows += `<tr><td>Opening Bal</td><td class="ai-old">₹${l?.openBal||0}</td><td class="ai-new">₹${changes.openBal}</td></tr>`;
    if (changes.type) diffRows += `<tr><td>Type</td><td class="ai-old">${l?.type||'Dr'}</td><td class="ai-new">${changes.type}</td></tr>`;
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">✏️ Edit Ledger: ${l?.name||action.ledgerId}</div>
      <table class="ai-action-table"><thead><tr><th>Field</th><th>Current</th><th>→ New</th></tr></thead><tbody>${diffRows}</tbody></table>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Apply Changes</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- DELETE LEDGER ----
  if (action.type === 'delete_ledger') {
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr ai-danger-hdr">🗑️ DELETE Ledger: ${action.ledgerName||action.ledgerId}</div>
      <div class="ai-action-warn">⚠️ This ledger and all its references will be removed.</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn ai-danger-exec" onclick="executeAIAction(${idx}, this)">⚠️ Confirm Delete</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- CREATE STOCK ITEM ----
  if (action.type === 'create_stock_item') {
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">📦 Create Stock Item</div>
      <div class="ai-action-meta">Name: <b>${action.name}</b> | HSN: ${action.hsn||'—'} | Unit: ${action.unit||'pcs'}<br>GST: ${action.gstRate||0}% | Opening: ${action.openQty||0} × ₹${action.openRate||0}</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Create Item</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- EDIT STOCK ITEM ----
  if (action.type === 'edit_stock_item') {
    const item = DB.getStockItem(APP.cid, action.itemId);
    const changes = action.changes || {};
    let diffRows = '';
    for (const [k, v] of Object.entries(changes)) {
      diffRows += `<tr><td>${k}</td><td class="ai-old">${item?.[k]||'—'}</td><td class="ai-new">${v}</td></tr>`;
    }
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">✏️ Edit Stock: ${item?.name||action.itemId}</div>
      <table class="ai-action-table"><thead><tr><th>Field</th><th>Current</th><th>→ New</th></tr></thead><tbody>${diffRows}</tbody></table>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Apply Changes</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- DELETE STOCK ITEM ----
  if (action.type === 'delete_stock_item') {
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr ai-danger-hdr">🗑️ DELETE Stock Item: ${action.itemName||action.itemId}</div>
      <div class="ai-action-warn">⚠️ This stock item will be permanently removed.</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn ai-danger-exec" onclick="executeAIAction(${idx}, this)">⚠️ Confirm Delete</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- UPDATE SETTINGS ----
  if (action.type === 'update_settings') {
    const s = DB.getSettings(APP.cid);
    const changes = action.changes || {};
    let diffRows = '';
    for (const [k, v] of Object.entries(changes)) {
      diffRows += `<tr><td>${k}</td><td class="ai-old">${s[k]||'—'}</td><td class="ai-new">${v}</td></tr>`;
    }
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">⚙️ Update Company Settings</div>
      <table class="ai-action-table"><thead><tr><th>Setting</th><th>Current</th><th>→ New</th></tr></thead><tbody>${diffRows}</tbody></table>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Apply Settings</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- CREATE COMPANY ----
  if (action.type === 'create_company') {
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">🏢 Create New Company</div>
      <div class="ai-action-meta">Name: <b>${action.name}</b> | Type: ${action.type||'Individual'}</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Create Company</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- BULK CREATE LEDGERS ----
  if (action.type === 'bulk_create_ledgers') {
    const list = (action.ledgers || []).map((l, i) => {
      const g = GROUPS.find(x => x.id === l.groupId);
      return `<div class="ai-bulk-item">${i+1}. <b>${l.name}</b> → ${g?.name||l.groupId}</div>`;
    }).join('');
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">📑 Create ${action.ledgers?.length||0} New Ledgers</div>
      <div class="ai-action-meta ai-bulk-list">${list}</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Create All</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- BULK CREATE VOUCHERS ----
  if (action.type === 'bulk_create_vouchers') {
    const vouchers = action.vouchers || [];
    let totalAmt = 0;
    const list = vouchers.map((v, i) => {
      // Calculate amount from entries if totalAmount is missing
      const entries = v.entries || [];
      const amt = v.totalAmount || entries.reduce((s, e) => s + (parseFloat(e.debit) || 0), 0);
      totalAmt += amt;
      const dup = DB.findPotentialDuplicate(APP.cid, { ...v, totalAmount: amt });
      const dupBadge = dup ? `<span style="background:#fef2f2;color:#dc2626;font-size:10px;padding:2px 6px;border-radius:4px;margin-left:6px;">⚠️ Possible Duplicate</span>` : '';
      const typeColor = v.voucherType === 'RECEIPT' || v.voucherType === 'SALES' ? '#34d399' : '#f87171';
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid #1e293b;">
        <div>
          <span style="font-size:10px;background:#1e293b;padding:2px 6px;border-radius:4px;color:${typeColor};font-weight:700;">${v.voucherType}</span>
          <span style="margin-left:8px;font-size:12px;">${v.narration || entries[0]?.particulars || '—'}</span>
          <span style="margin-left:6px;font-size:11px;color:#64748b;">${fmtDate(v.date)}</span>
          ${dupBadge}
        </div>
        <b style="color:${typeColor};">${fmtMoney(amt)}</b>
      </div>`;
    }).join('');

    const hasDups = vouchers.some(v => {
      const entries = v.entries || [];
      const amt = v.totalAmount || entries.reduce((s, e) => s + (parseFloat(e.debit) || 0), 0);
      return DB.findPotentialDuplicate(APP.cid, { ...v, totalAmount: amt });
    });
    const dupHeader = hasDups ? `<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:6px;padding:8px;margin-bottom:10px;font-size:12px;color:#dc2626;">⚠️ Some vouchers appear to be duplicates. Review carefully before confirming.</div>` : '';

    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">📋 Create ${vouchers.length} Vouchers &nbsp;<span style="font-size:12px;font-weight:400;">Total: <b>${fmtMoney(totalAmt)}</b></span></div>
      ${dupHeader}
      <div style="max-height:200px;overflow-y:auto;padding:0 4px;">${list}</div>
      <div class="ai-action-btns" style="margin-top:10px;">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Confirm & Create All</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- CREATE E-WAY BILL ----
  if (action.type === 'create_eway_bill') {
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">🚚 Create E-Way Bill</div>
      <div class="ai-action-meta">EWB No: <b>${action.ewbNo||'Pending'}</b> | Vehicle: ${action.vehicleNo||'—'}<br>Doc No: ${action.docNo||'—'} | Transporter: ${action.transporterName||'—'}</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Create E-Way Bill</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- GENERATE REPORT ----
  if (action.type === 'generate_report') {
    const names = { trial_balance:'⚖️ Trial Balance', profit_loss:'📊 Profit & Loss', balance_sheet:'🏛️ Balance Sheet', stock_summary:'📦 Stock Summary', gst_summary:'🧾 GST Summary' };
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">${names[action.report]||'📊 '+action.report}</div>
      <div class="ai-action-meta">Generating report...</div>
    </div>`;
  }

  // ---- PRINT ----
  if (action.type === 'print') {
    const names = { sales_invoice:'🧾 Sales Invoice', purchase_bill:'📦 Purchase Bill', cashbook:'📒 Cash Book', daybook:'📅 Day Book', ledger_statement:'📋 Ledger Statement' };
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">🖨️ Print: ${names[action.target]||action.target}</div>
      <div class="ai-action-meta">${action.id ? 'ID: '+action.id : ''} ${action.dateFrom ? fmtDate(action.dateFrom)+' to '+fmtDate(action.dateTo) : ''}</div>
    </div>`;
  }

  // ---- NAVIGATE ----
  if (action.type === 'navigate') {
    const pageNames = { dash:'Dashboard', cashbook:'Cash Book', ledgers:'Ledgers', sales:'Sales Invoice', purchase:'Purchase Bill', stock:'Stock', reports:'Reports', settings:'Settings', gst:'GST', ewaybill:'E-Way Bills', dbook:'Day Book', companies:'Companies' };
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">🔗 Navigate to ${pageNames[action.page]||action.page}</div>
    </div>`;
  }

  // ---- UNDO / REDO ----
  if (action.type === 'undo' || action.type === 'redo') {
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">${action.type==='undo'?'↩️ Undo':'↪️ Redo'} Last Action</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ ${action.type==='undo'?'Undo':'Redo'}</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // ---- BACKUP ----
  if (action.type === 'backup') {
    return `<div class="ai-action-card ${borderClass}">
      <div class="ai-action-hdr">💾 Download Company Backup</div>
      <div class="ai-action-meta">Creates a JSON backup file of all data for ${DB.getCompany(APP.cid)?.name||'this company'}</div>
      <div class="ai-action-btns">
        <button class="ai-exec-btn" onclick="executeAIAction(${idx}, this)">✅ Download Backup</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-action-card').remove()">❌ Cancel</button>
      </div>
    </div>`;
  }

  // Fallback
  return `<div class="ai-action-card"><div class="ai-action-hdr">${action.type}</div><div class="ai-action-meta"><pre>${JSON.stringify(action, null, 2)}</pre></div></div>`;
}

// ================================================================
// PENDING ACTIONS & EXECUTOR
// ================================================================
let _pendingActions = [];

function executeAIAction(idx, btn) {
  const action = _pendingActions[idx];
  if (!action) { showToast('Action expired', 'error'); return; }
  const cid = APP.cid;
  if (!cid && !['create_company','navigate','switch_company'].includes(action.type)) {
    showToast('Select a company first', 'error'); return;
  }

  if (btn) {
    const card = btn.closest('.ai-action-card');
    if (card) {
      card.style.opacity = '0.5';
      card.style.pointerEvents = 'none';
      btn.innerText = 'Executed ✓';
    }
  }

  // ---- CREATE VOUCHER ----
  if (action.type === 'create_voucher') {
    DB.commit(cid);
    const prefix = action.voucherType === 'RECEIPT' ? 'rec' : action.voucherType === 'PAYMENT' ? 'pay' : action.voucherType === 'JOURNAL' ? 'jnl' : action.voucherType === 'CONTRA' ? 'con' : 'inv';
    const voucherNo = DB.nextVoucherNo(cid, prefix);
    const entries = (action.entries || []).map(e => ({
      ledgerId: e.ledgerId, debit: parseFloat(e.debit) || 0, credit: parseFloat(e.credit) || 0,
      narration: action.narration || '', particulars: e.ledgerName || DB.getLedger(cid, e.ledgerId)?.name || ''
    }));
    const totalDr = entries.reduce((s, e) => s + e.debit, 0);
    const totalCr = entries.reduce((s, e) => s + e.credit, 0);
    if (Math.abs(totalDr - totalCr) > 0.01) {
      showToast('⚠️ Debit ≠ Credit. Not saved.', 'error');
      appendAIMsg('bot', '⚠️ Entry is unbalanced. Dr=' + fmtMoney(totalDr) + ' Cr=' + fmtMoney(totalCr), true);
      return;
    }
    const voucher = {
      id: uid(), type: action.voucherType, date: action.date || todayStr(),
      voucherNo, narration: action.narration || '', entries,
      totalAmount: totalDr, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    DB.addVoucher(cid, voucher);
    showToast('✅ ' + action.voucherType + ' voucher created! ' + voucherNo, 'success');
    appendAIMsg('bot', '✅ Created **' + action.voucherType + '** voucher **' + voucherNo + '** for ' + fmtMoney(totalDr));
    renderCurrentPage();
  }

   // ---- EDIT VOUCHER ----
  else if (action.type === 'edit_voucher') {
    DB.commit(cid);
    let v = DB.getVoucher(cid, action.voucherId);
    if (!v && action.voucherId) {
      // Fallback: Try searching by voucherNo if AI provided a string like "REC/0001"
      v = DB.getVouchers(cid).find(x => x.voucherNo === action.voucherId || x.id === action.voucherId);
    }
    if (!v) { showToast('Voucher not found', 'error'); return; }
    const changes = action.changes || {};
    if (changes.date) v.date = changes.date;
    if (changes.narration !== undefined) v.narration = changes.narration;
    if (changes.entries) {
      v.entries = changes.entries.map(e => ({
        ledgerId: e.ledgerId, debit: parseFloat(e.debit)||0, credit: parseFloat(e.credit)||0,
        narration: changes.narration || v.narration || '', particulars: e.ledgerName || DB.getLedger(cid, e.ledgerId)?.name || ''
      }));
      v.totalAmount = v.entries.reduce((s,e) => s+e.debit, 0);
    }
    if (changes.totalAmount !== undefined) v.totalAmount = changes.totalAmount;
    v.updatedAt = new Date().toISOString();
    DB.updateVoucher(cid, v);
    showToast('✅ Voucher ' + v.voucherNo + ' updated!', 'success');
    appendAIMsg('bot', '✅ Updated voucher **' + v.voucherNo + '**');
    renderCurrentPage();
  }

  // ---- SWITCH COMPANY ----
  else if (action.type === 'switch_company') {
    if (action.companyId) {
      switchCompany(action.companyId);
      appendAIMsg('bot', '🔄 Switched to company **' + (DB.getCompany(action.companyId)?.name || action.companyId) + '**');
    }
  }

   // ---- DELETE VOUCHER ----
  else if (action.type === 'delete_voucher') {
    DB.commit(cid);
    let vid = action.voucherId;
    // Fallback search by number
    if (vid && !DB.getVoucher(cid, vid)) {
      const found = DB.getVouchers(cid).find(x => x.voucherNo === vid);
      if (found) vid = found.id;
    }
    DB.deleteVoucher(cid, vid);
    showToast('🗑️ Voucher deleted', 'success');
    appendAIMsg('bot', '🗑️ Deleted voucher **' + (action.voucherNo||action.voucherId) + '**. Use Ctrl+Z to undo.');
    renderCurrentPage();
  }

  // ---- CREATE LEDGER ----
  else if (action.type === 'create_ledger') {
    DB.commit(cid);
    const newId = action.id || uid();
    DB.addLedger(cid, { id: newId, name: action.name, groupId: action.groupId, openBal: parseFloat(action.openBal) || 0, type: action.balType || 'Dr', isSystem: false });
    showToast('✅ Ledger "' + action.name + '" created!', 'success');
    appendAIMsg('bot', '✅ Ledger **' + action.name + '** created (ID: ' + newId + ')');

    // CRITICAL FIX: patch temp ID into any following pending actions
    if (action.id && action.id !== newId) {
      _pendingActions.forEach(pa => {
        if (pa && pa.entries) {
          pa.entries.forEach(e => { if (e.ledgerId === action.id) e.ledgerId = newId; });
        }
      });
    }
    
    const partyEl = document.getElementById('purParty') || document.getElementById('invParty');
    if (partyEl) {
      const opt = document.createElement('option');
      opt.value = newId; opt.text = action.name;
      partyEl.add(opt);
      partyEl.value = newId;
      APP._invoiceParty = newId;
    } else {
      renderCurrentPage();
    }
  }

  // ---- EDIT LEDGER ----
  else if (action.type === 'edit_ledger') {
    DB.commit(cid);
    const l = DB.getLedger(cid, action.ledgerId);
    if (!l) { showToast('Ledger not found', 'error'); return; }
    const changes = action.changes || {};
    if (changes.name) l.name = changes.name;
    if (changes.groupId) l.groupId = changes.groupId;
    if (changes.openBal !== undefined) l.openBal = parseFloat(changes.openBal) || 0;
    if (changes.type) l.type = changes.type;
    DB.updateLedger(cid, l);
    showToast('✅ Ledger updated!', 'success');
    appendAIMsg('bot', '✅ Updated ledger **' + l.name + '**');
    renderCurrentPage();
  }

  // ---- DELETE LEDGER ----
  else if (action.type === 'delete_ledger') {
    DB.commit(cid);
    DB.deleteLedger(cid, action.ledgerId);
    showToast('🗑️ Ledger deleted', 'success');
    appendAIMsg('bot', '🗑️ Deleted ledger **' + (action.ledgerName||action.ledgerId) + '**');
    renderCurrentPage();
  }

  // ---- CREATE STOCK ITEM ----
  else if (action.type === 'create_stock_item') {
    const newId = uid();
    DB.addStockItem(cid, {
      id: newId, name: action.name, hsn: action.hsn || '', unit: action.unit || 'pcs',
      gstRate: parseFloat(action.gstRate) || 0, openQty: parseFloat(action.openQty) || 0, openRate: parseFloat(action.openRate) || 0
    });
    showToast('✅ Stock item "' + action.name + '" created!', 'success');
    appendAIMsg('bot', '✅ Stock item **' + action.name + '** created');
    renderCurrentPage();
  }

  // ---- EDIT STOCK ITEM ----
  else if (action.type === 'edit_stock_item') {
    const item = DB.getStockItem(cid, action.itemId);
    if (!item) { showToast('Item not found', 'error'); return; }
    const changes = action.changes || {};
    for (const [k, v] of Object.entries(changes)) item[k] = v;
    DB.updateStockItem(cid, item);
    showToast('✅ Stock item updated!', 'success');
    appendAIMsg('bot', '✅ Updated stock item **' + item.name + '**');
    renderCurrentPage();
  }

  // ---- DELETE STOCK ITEM ----
  else if (action.type === 'delete_stock_item') {
    DB.deleteStockItem(cid, action.itemId);
    showToast('🗑️ Stock item deleted', 'success');
    appendAIMsg('bot', '🗑️ Deleted stock item **' + (action.itemName||action.itemId) + '**');
    renderCurrentPage();
  }

  // ---- UPDATE SETTINGS ----
  else if (action.type === 'update_settings') {
    const s = DB.getSettings(cid);
    const changes = action.changes || {};
    for (const [k, v] of Object.entries(changes)) s[k] = v;
    DB.setSettings(cid, s);
    showToast('✅ Settings updated!', 'success');
    appendAIMsg('bot', '✅ Company settings updated');
    updateCompanyHeader();
    renderCurrentPage();
  }

  // ---- CREATE COMPANY ----
  else if (action.type === 'create_company') {
    const id = uid();
    const companies = DB.getCompanies();
    companies.push({ id, name: action.name, type: action.companyType || 'Individual', color: action.color || '#4f46e5', created: todayStr() });
    DB.setCompanies(companies);
    DB.setLedgers(id, defaultLedgers(id));
    DB.setSettings(id, DB.getSettings(id));
    APP.cid = id;
    showToast('✅ Company "' + action.name + '" created!', 'success');
    appendAIMsg('bot', '✅ Company **' + action.name + '** created and set as active');
    renderCompanySelector();
    renderCurrentPage();
  }

  // ---- BULK CREATE LEDGERS ----
  else if (action.type === 'bulk_create_ledgers') {
    DB.commit(cid);
    const created = [];
    (action.ledgers || []).forEach(l => {
      const newId = l.id || uid();
      DB.addLedger(cid, { id: newId, name: l.name, groupId: l.groupId, openBal: parseFloat(l.openBal) || 0, type: l.balType || 'Dr', isSystem: false });
      created.push(l.name);
    });
    showToast('✅ Created ' + created.length + ' ledgers!', 'success');
    appendAIMsg('bot', '✅ Created **' + created.length + '** ledgers: ' + created.join(', '));
    renderCurrentPage();
  }

  // ---- BULK CREATE VOUCHERS ----
  else if (action.type === 'bulk_create_vouchers') {
    DB.commit(cid);
    let created = 0;
    (action.vouchers || []).forEach(v => {
      const prefix = v.voucherType === 'RECEIPT' ? 'rec' : v.voucherType === 'PAYMENT' ? 'pay' : v.voucherType === 'JOURNAL' ? 'jnl' : v.voucherType === 'CONTRA' ? 'con' : 'inv';
      const voucherNo = DB.nextVoucherNo(cid, prefix);
      const entries = (v.entries || []).map(e => ({
        ledgerId: e.ledgerId, debit: parseFloat(e.debit) || 0, credit: parseFloat(e.credit) || 0,
        narration: v.narration || '', particulars: e.ledgerName || DB.getLedger(cid, e.ledgerId)?.name || ''
      }));
      const totalDr = entries.reduce((s, e) => s + e.debit, 0);
      const voucher = {
        id: uid(), type: v.voucherType, date: v.date || todayStr(),
        voucherNo, narration: v.narration || '', entries,
        totalAmount: totalDr, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      };
      DB.addVoucher(cid, voucher);
      created++;
    });
    showToast(`✅ Created ${created} vouchers!`, 'success');
    appendAIMsg('bot', `✅ Created **${created}** vouchers in bulk.`);
    renderCurrentPage();
  }

  // ---- CREATE E-WAY BILL ----
  else if (action.type === 'create_eway_bill') {
    const ewayBills = DB.getEwayBills(cid);
    const newBill = {
      id: uid(),
      date: action.date || todayStr(),
      ewbNo: action.ewbNo || '',
      docNo: action.docNo || '',
      docDate: action.docDate || todayStr(),
      fromGSTIN: action.fromGSTIN || '',
      toGSTIN: action.toGSTIN || '',
      transporterName: action.transporterName || '',
      vehicleNo: action.vehicleNo || '',
      status: action.status || 'Active',
      amount: 0
    };
    ewayBills.push(newBill);
    DB.setEwayBills(cid, ewayBills);
    showToast('✅ E-Way Bill created!', 'success');
    appendAIMsg('bot', `✅ E-Way Bill **${newBill.ewbNo}** created.`);
    if (typeof renderEwayPage === 'function') renderEwayPage();
  }

  // ---- GENERATE REPORT ----
  else if (action.type === 'generate_report') {
    if (action.report === 'trial_balance') generateTrialBalance();
    else if (action.report === 'profit_loss') generatePL();
    else if (action.report === 'balance_sheet') generateBS();
    else if (action.report === 'stock_summary') generateStockSummary();
    else if (action.report === 'gst_summary') generateGSTSummary();
    else showToast('Unknown report: ' + action.report, 'error');
  }

  // ---- PRINT ----
  else if (action.type === 'print') {
    const t = action.target;
    if (t === 'sales_invoice') printSalesInvoice(action.id);
    else if (t === 'purchase_bill') printPurchaseBill(action.id);
    else if (t === 'cashbook') printCashbook(action.dateFrom || fyStart(), action.dateTo || todayStr());
    else if (t === 'daybook') printDayBook(action.dateFrom || todayStr());
    else if (t === 'ledger_statement') showLedgerReport(action.id);
    else showToast('Unknown print target', 'error');
  }

  // ---- NAVIGATE ----
  else if (action.type === 'navigate') {
    navigateTo(action.page);
    toggleAIPanel();
  }

  // ---- UNDO ----
  else if (action.type === 'undo') {
    if (DB.undo(cid)) { showToast('↩ Undo successful', 'success'); appendAIMsg('bot', '↩ Undone! Previous state restored.'); renderCurrentPage(); }
    else { showToast('Nothing to undo', 'error'); appendAIMsg('bot', '❌ Nothing to undo.'); }
  }

  // ---- REDO ----
  else if (action.type === 'redo') {
    if (DB.redo(cid)) { showToast('↪ Redo successful', 'success'); appendAIMsg('bot', '↪ Redone!'); renderCurrentPage(); }
    else { showToast('Nothing to redo', 'error'); appendAIMsg('bot', '❌ Nothing to redo.'); }
  }

  // ---- REMEMBER FACT ----
  else if (action.type === 'remember_fact') {
    AI.remember(action.key, action.value);
    appendAIMsg('bot', `🧠 Remembered: **${action.key}** = ${action.value}`);
  }

  // ---- BACKUP ----
  else if (action.type === 'backup') {
    backupCompany(cid);
    appendAIMsg('bot', '💾 Backup downloaded!');
  }

  // ---- SEARCH ENTRIES (Query) ----
  else if (action.type === 'search_entries') {
    const vs = DB.getVouchers(cid);
    const q = (action.query || '').toLowerCase();
     const results = vs.filter(v => {
      if (action.dateFrom && v.date < action.dateFrom) return false;
      if (action.dateTo && v.date > action.dateTo) return false;
      const matchesText = v.narration?.toLowerCase().includes(q) || v.voucherNo?.toLowerCase().includes(q) || (v.entries||[]).some(e => e.particulars?.toLowerCase().includes(q) || e.ledgerId?.toLowerCase().includes(q));
      if (!matchesText && q) return false;
      if (action.minAmt && v.totalAmount < action.minAmt) return false;
      if (action.maxAmt && v.totalAmount > action.maxAmt) return false;
      return true;
    }).sort((a,b) => b.date.localeCompare(a.date)).slice(0, 50);

    const data = results.map(v => `[ID:${v.id}] ${v.date} | ${v.type} ${v.voucherNo} | ₹${v.totalAmount} | "${v.narration}"`).join('\n');
    return `Found ${results.length} entries matching "${q}":\n${data || '(none)'}`;
  }

  // ---- GET LEDGER DETAILS (Query) ----
  else if (action.type === 'get_ledger_details') {
     const lid = action.ledgerId;
    const txns = DB.getLedgerTransactions(cid, lid, action.dateFrom, action.dateTo);
    const bal = DB.getLedgerBalanceRange(cid, lid, action.dateFrom || fyStart(), action.dateTo || todayStr());
    const data = txns.map(t => `[ID:${t.voucherId}] ${t.date} | ${t.voucherNo} | ${t.particulars||t.narration} | Dr:${t.debit} Cr:${t.credit}`).join('\n');
    return `Statement for ${lid} (${action.dateFrom||'FY'} to ${action.dateTo||'Today'}):\nOpening: ₹${bal.openingBal}\nTransactions:\n${data || '(none)'}\nClosing: ₹${bal.closingBal}`;
  }

  // ---- GET P&L DETAILS (Query) ----
  else if (action.type === 'get_pl_details') {
    const ledgers = DB.getLedgers(cid);
    const allBal = DB.getAllLedgerBalances(cid);
    let details = "";
    ledgers.forEach(l => {
      const g = GROUPS.find(x => x.id === l.groupId);
      if (g && (g.nature === 'Income' || g.nature === 'Expense')) {
        const b = allBal[l.id];
        if (b && b.balance !== 0) {
          details += `${l.name} (${g.name}): ₹${Math.abs(b.balance).toFixed(2)} ${b.type}\n`;
        }
      }
    });
    return `Profit & Loss Details:\n${details || 'No income/expense entries found.'}`;
  }
}

// ================================================================
// UI FUNCTIONS
// ================================================================
function toggleAIPanel() {
  const panel = document.getElementById('aiPanel');
  if (!panel) return;
  panel.classList.toggle('open');
  const isOpen = panel.classList.contains('open');
  window.aiPanelActive = isOpen;
  if (isOpen) {
    renderAIChatHistory();
    document.getElementById('aiInput')?.focus();
    scrollAIToBottom();
    updateAIQuickSuggestions();
  }
}

function clearAIChat() {
  AI.history = [];
  AI.saveMemory();
  const msgs = document.getElementById('aiMessages');
  if (msgs) msgs.innerHTML = `<div class="ai-msg ai-msg-bot"><div class="ai-msg-avatar">🤖</div><div class="ai-msg-bubble">Chat cleared. I still remember my <b>long-term memory</b> about your business. Ask me anything!</div></div>`;
}

// Approve ALL pending confirm actions at once
function approveAllActions(idxList, btn) {
  if (btn) { btn.textContent = 'Running...'; btn.disabled = true; }
  idxList.forEach(idx => executeAIAction(idx));
  if (btn) btn.closest('.ai-batch-bar').innerHTML = '<span style="color:#059669;font-weight:700">✅ All approved & executed!</span>';
}

// Approve only checked/selected actions
function approveSelectedActions(btn) {
  const bar = btn.closest('.ai-batch-select');
  const checked = bar.querySelectorAll('.ai-batch-chk:checked');
  checked.forEach(chk => executeAIAction(parseInt(chk.dataset.idx)));
  btn.closest('.ai-batch-bar').innerHTML = `<span style="color:#059669;font-weight:700">✅ ${checked.length} action(s) approved!</span>`;
}

// Show AI-prompted Mukul sync card after a voucher is saved
function showMukulSyncCard(sync) {
  if (!sync) return;
  const msgs = document.getElementById('aiMessages');
  if (!msgs) return;
  const panel = document.getElementById('aiPanel');
  if (panel && !panel.classList.contains('open')) toggleAIPanel();

  const syncVoucher = sync.mirroredVoucher;
  const actionIdx = _pendingActions.length;
  _pendingActions.push({
    type: 'create_voucher',
    voucherType: syncVoucher.type,
    date: syncVoucher.date,
    narration: syncVoucher.narration,
    entries: syncVoucher.entries,
    totalAmount: syncVoucher.totalAmount,
    _forCompanyId: sync.mukulCompanyId
  });

  const div = document.createElement('div');
  div.className = 'ai-msg ai-msg-bot';
  div.innerHTML = `
    <div class="ai-msg-avatar">💡</div>
    <div class="ai-msg-bubble">
      <b>🔗 Mukul Sync Detected</b><br>
      An entry in <b>${sync.sourceCompanyName}</b> involves <b>${sync.mukulCompanyName}</b>.<br><br>
      Post <b>₹${syncVoucher.totalAmount}</b> in <b>${sync.mukulCompanyName}</b>?
      <div style="margin:6px 0;padding:8px;background:#f0fdf4;border-radius:6px;font-size:12px;">
        ${syncVoucher.entries.map(e=>`${e.ledgerName}: Dr ₹${e.debit||0} | Cr ₹${e.credit||0}`).join('<br>')}
      </div>
      <div style="display:flex;gap:8px;margin-top:8px;">
        <button class="ai-exec-btn" onclick="approveMukulSync(${actionIdx},'${sync.mukulCompanyId}',this)">✅ Yes, Post to ${sync.mukulCompanyName}</button>
        <button class="ai-cancel-btn" onclick="this.closest('.ai-msg').remove()">❌ Skip</button>
      </div>
    </div>`;
  msgs.appendChild(div);
  scrollAIToBottom();
}

// Execute a Mukul sync voucher into the Mukul company
function approveMukulSync(actionIdx, mukulCid, btn) {
  const action = _pendingActions[actionIdx];
  if (!action) return;
  const prevCid = APP.cid;
  APP.cid = mukulCid;
  executeAIAction(actionIdx);
  APP.cid = prevCid;
  if (btn) {
    const bub = btn.closest('.ai-msg-bubble');
    if (bub) bub.innerHTML += '<br><span style="color:#059669">✅ Posted to Mukul!</span>';
    btn.style.display = 'none';
  }
}


function showAIKeySetup() {
  const keyInp = document.getElementById('aiApiKey');
  const mdlInp = document.getElementById('aiModel');
  if (keyInp) keyInp.value = AI.key || '';
  if (mdlInp) mdlInp.value = AI.model || 'gemini-2.5-flash';
  openModal('aiKeyModal');
}

function saveAIKey() {
  const key = document.getElementById('aiApiKey').value.trim();
  const model = document.getElementById('aiModel').value;
  if (!key) { showToast('Enter an API key', 'error'); return; }
  AI.saveKey(key, model);
  closeModal('aiKeyModal');
  showToast('AI Assistant enabled! 🤖', 'success');
}

function aiQuick(question) {
  const inp = document.getElementById('aiInput');
  if (inp) { inp.value = question; sendAIMessage(); }
}

function aiInputKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAIMessage(); }
}

async function sendAIMessage() {
  const inp = document.getElementById('aiInput');
  const text = inp?.value?.trim();
  if (!text) return;

  if (!AI.key) {
    appendAIMsg('bot', '\ud83d\udd11 No API key! Click "Configure API Key" below.');
    inp.value = '';
    return;
  }

  appendAIMsg('user', text);
  inp.value = '';
  const sendBtn = document.getElementById('aiSendBtn');
  if (sendBtn) sendBtn.disabled = true;

  // Create a live streaming bubble
  const msgs = document.getElementById('aiMessages');
  const streamDiv = document.createElement('div');
  streamDiv.className = 'ai-msg ai-msg-bot';
  streamDiv.innerHTML = `<div class="ai-msg-avatar">\ud83e\udd16</div><div class="ai-msg-bubble ai-stream-bubble"><span class="ai-typing"><span></span><span></span><span></span></span></div>`;
  msgs?.appendChild(streamDiv);
  scrollAIToBottom();

  const bubble = streamDiv.querySelector('.ai-stream-bubble');
  let fullText = '';

  const response = await AI.askStream(text, (accumulated) => {
    fullText = accumulated;
    if (bubble) bubble.innerHTML = formatAIText(accumulated) + '<span class="ai-cursor">|</span>';
    scrollAIToBottom();
  });

  // Final render — remove cursor, process action blocks
  streamDiv.remove();
  if (sendBtn) sendBtn.disabled = false;

  await processAIResponse(response, true);
}

async function processAIResponse(response, allowAutoLoop) {
  const actions = parseAIActions(response.text);
  let cleanText = response.text.replace(/```(?:action|json)?[\s\S]*?```/gi, '').trim();
  
  if (!cleanText && actions.length > 0) {
    const firstAction = actions[0];
    if (getActionTier(firstAction.type) !== 'auto') {
      cleanText = "I have prepared the following actions for you:";
    }
  }

  if (cleanText) appendAIMsg('bot', cleanText, response.error);

  if (actions.length > 0) {
    _pendingActions = actions;
    const msgs = document.getElementById('aiMessages');
    if (!msgs) return;

    // Separate auto vs confirm/danger actions
    const autoActions    = actions.filter((a,i) => getActionTier(a.type) === 'auto');
    const confirmActions = actions.filter((a,i) => getActionTier(a.type) !== 'auto');

    // Auto-execute and collect results
    let autoResults = [];
    for (const a of autoActions) {
      const result = executeAIAction(actions.indexOf(a));
      if (result && typeof result === 'string') {
        autoResults.push(`RESULT of ${a.type}: ${result}`);
      }
    }

    // If we have results and allow looping, re-ask the AI
    if (autoResults.length > 0 && allowAutoLoop) {
      const typingId = appendTyping();
      const loopResponse = await AI.ask(`[SYSTEM: Automatic analysis results]\n${autoResults.join('\n\n')}\n\nBased on these results, please provide your final answer or next step.`);
      removeTyping(typingId);
      await processAIResponse(loopResponse, false); // Only 1 loop depth to prevent infinite loops
    }

    if (confirmActions.length > 0) {
      // ---- Batch Approval Bar (2+ confirm actions) ----
      if (confirmActions.length >= 2) {
        const idxList = confirmActions.map(a => actions.indexOf(a));
        const batchDiv = document.createElement('div');
        batchDiv.className = 'ai-msg ai-msg-bot';
        batchDiv.innerHTML = `
          <div class="ai-msg-avatar">⚡</div>
          <div class="ai-msg-bubble ai-batch-bar">
            <b>📋 ${confirmActions.length} actions ready</b>
            <div class="ai-batch-btns">
              <button class="ai-exec-btn" onclick="approveAllActions([${idxList}], this)">✅ Approve All</button>
              <button class="ai-cancel-btn" onclick="this.closest('.ai-batch-bar').querySelector('.ai-batch-select').style.display='block';this.style.display='none'">🔍 Select which…</button>
            </div>
            <div class="ai-batch-select" style="display:none;margin-top:8px;">
              ${confirmActions.map((a,i) => {
                const idx = actions.indexOf(a);
                const label = a.type==='create_voucher' ? `${a.voucherType} ₹${a.totalAmount||0}` :
                              a.type==='bulk_create_vouchers' ? `Bulk ${a.vouchers?.length||0} vouchers` :
                              a.type==='create_ledger' ? `Ledger: ${a.name}` :
                              a.type==='bulk_create_ledgers' ? `Bulk ${a.ledgers?.length||0} ledgers` :
                              a.type;
                return `<label style="display:flex;align-items:center;gap:6px;margin:3px 0;font-size:12px;">
                  <input type="checkbox" checked data-idx="${idx}" class="ai-batch-chk"> ${i+1}. ${label}
                </label>`;
              }).join('')}
              <button class="ai-exec-btn" style="margin-top:6px;" onclick="approveSelectedActions(this)">✅ Approve Selected</button>
            </div>
          </div>`;
        msgs.appendChild(batchDiv);
      }

      // Render individual cards for each confirm action
      confirmActions.forEach((action) => {
        const idx = actions.indexOf(action);
        const div = document.createElement('div');
        div.className = 'ai-msg ai-msg-bot';
        div.innerHTML = `<div class="ai-msg-avatar">⚡</div><div class="ai-msg-bubble" style="padding:0;overflow:hidden;">${renderActionPreview(action, idx)}</div>`;
        msgs.appendChild(div);
      });
      scrollAIToBottom();
    }
  }
}

function renderAIChatHistory() {
  const msgs = document.getElementById('aiMessages');
  if (!msgs) return;
  msgs.innerHTML = '';
  
  // Welcome message if history is empty
  if (AI.history.length === 0) {
    const co = DB.getCompany(APP.cid);
    msgs.innerHTML = `<div class="ai-msg ai-msg-bot"><div class="ai-msg-avatar">🤖</div><div class="ai-msg-bubble">Welcome! I am your AI Accountant. How can I help you with <b>${co ? co.name : 'your business'}</b> today?</div></div>`;
    return;
  }
  
  AI.history.forEach(turn => {
    const role = turn.role === 'user' ? 'user' : 'bot';
    let text = turn.parts?.[0]?.text || '';
    if (text) {
       const cleanText = text.replace(/```(?:action|json)?[\s\S]*?```/gi, '').trim();
       if (cleanText) appendAIMsg(role, cleanText);
    }
  });
  scrollAIToBottom();
}

function appendAIMsg(role, text, isError = false) {
  const msgs = document.getElementById('aiMessages');
  if (!msgs) return;
  const div = document.createElement('div');
  div.className = `ai-msg ai-msg-${role}`;
  const formatted = formatAIText(text);
  div.innerHTML = role === 'bot'
    ? `<div class="ai-msg-avatar">${isError ? '⚠️' : '🤖'}</div><div class="ai-msg-bubble${isError ? ' ai-msg-error' : ''}">${formatted}</div>`
    : `<div class="ai-msg-bubble ai-msg-user-bubble">${escapeHtml(text)}</div><div class="ai-msg-avatar">👤</div>`;
  msgs.appendChild(div);
  scrollAIToBottom();
  return div;
}

function formatAIText(text) {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.*?)\*/g, '<i>$1</i>')
    .replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:2px 5px;border-radius:4px;">$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" style="color:var(--primary);">$1</a>')
    .replace(/^[-•]\s(.+)$/gm, '<div style="margin:2px 0 2px 12px;">• $1</div>')
    .replace(/^\d+\.\s(.+)$/gm, '<div style="margin:2px 0 2px 12px;">$&</div>')
    .replace(/(Debit|Dr):/g, '<span style="color:#059669;font-weight:700;">Dr:</span>')
    .replace(/(Credit|Cr):/g, '<span style="color:#dc2626;font-weight:700;">Cr:</span>')
    .replace(/₹([\d,]+)/g, '<b style="color:var(--primary);">₹$1</b>')
    .replace(/\n\n/g, '<br><br>')
    .replace(/\n/g, '<br>');
}

function escapeHtml(t) {
  return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

let _typingCounter = 0;
function appendTyping() {
  const id = 'typing_' + (++_typingCounter);
  const msgs = document.getElementById('aiMessages');
  if (!msgs) return id;
  const div = document.createElement('div');
  div.id = id; div.className = 'ai-msg ai-msg-bot';
  div.innerHTML = `<div class="ai-msg-avatar">🤖</div><div class="ai-msg-bubble ai-typing"><span></span><span></span><span></span></div>`;
  msgs.appendChild(div);
  scrollAIToBottom();
  return id;
}

function removeTyping(id) { document.getElementById(id)?.remove(); }

function scrollAIToBottom() {
  const msgs = document.getElementById('aiMessages');
  if (msgs) setTimeout(() => { msgs.scrollTop = msgs.scrollHeight; }, 50);
}

// ================================================================
// BILL SCAN FEATURE
// ================================================================
function openBillScanner() {
  document.getElementById('billScanInput')?.click();
}

async function handleBillScan(input) {
  const file = input.files?.[0];
  if (!file) return;
  input.value = '';

  if (!AI.key) { showToast('Set AI API key first (Settings → AI)', 'error'); return; }

  const overlay = document.getElementById('billScanOverlay');
  if (overlay) overlay.style.display = 'flex';

  try {
    let base64, mimeType;

    if (file.type === 'application/pdf') {
      const arrayBuf = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuf }).promise;
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;
      base64 = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
      mimeType = 'image/jpeg';
    } else {
      base64 = await new Promise((res) => {
        const reader = new FileReader();
        reader.onload = () => res(reader.result.split(',')[1]);
        reader.readAsDataURL(file);
      });
      mimeType = file.type || 'image/jpeg';
    }

    const result = await AI.scanBill(base64, mimeType);

    if (overlay) overlay.style.display = 'none';

    if (result.error) {
      showToast('Scan failed: ' + result.text, 'error');
      return;
    }

    fillPurchaseFromScan(result.data);
    showToast('✅ Bill scanned! Review the data below.', 'success');

  } catch (e) {
    if (overlay) overlay.style.display = 'none';
    showToast('Scan error: ' + e.message, 'error');
  }
}

function fillPurchaseFromScan(data) {
  APP.editVoucherId = null;
  APP._invoiceItems = (data.items || []).map(it => ({
    itemId: '', name: it.name || '', hsn: it.hsn || '',
    qty: parseFloat(it.qty) || 1, rate: parseFloat(it.rate) || 0,
    gstRate: parseFloat(it.gstRate) || 0, amount: parseFloat(it.amount) || 0
  }));
  if (APP._invoiceItems.length === 0) {
    APP._invoiceItems = [{ itemId: '', name: '', hsn: '', qty: 1, rate: 0, gstRate: 0, amount: 0 }];
  }
  APP._invoiceParty = null;
  navigateTo('purchase');

  setTimeout(() => {
    const dateEl = document.getElementById('purDate');
    const noEl = document.getElementById('purNo');
    if (dateEl && data.date) dateEl.value = data.date;
    if (noEl && data.billNo) noEl.value = data.billNo;

    (data.items || []).forEach((it, i) => {
      const nameEl = document.getElementById('purItemName_' + i);
      const hsnEl = document.getElementById('purHsn_' + i);
      const qtyEl = document.getElementById('purQty_' + i);
      const rateEl = document.getElementById('purRate_' + i);
      const gstEl = document.getElementById('purGst_' + i);
      if (nameEl) nameEl.value = it.name || '';
      if (hsnEl) hsnEl.value = it.hsn || '';
      if (qtyEl) qtyEl.value = it.qty || 1;
      if (rateEl) rateEl.value = it.rate || 0;
      if (gstEl) gstEl.value = it.gstRate || 0;
      if (typeof calcPurLine === 'function') calcPurLine(i);
    });

    if (data.supplierName) {
      const ledgers = DB.getLedgers(APP.cid);
      const sName = data.supplierName.toLowerCase();
      const existing = ledgers.find(l => l.name.toLowerCase().includes(sName) || sName.includes(l.name.toLowerCase()));
      
      if (existing) {
        const partyEl = document.getElementById('purParty');
        if (partyEl) partyEl.value = existing.id;
        APP._invoiceParty = existing.id;
        showToast('Supplier matched: ' + existing.name, 'success');
      } else {
        showToast('New Supplier detected: ' + data.supplierName, 'info');
        
        const action = {
          type: 'create_ledger',
          id: uid(),
          name: data.supplierName,
          groupId: 'g_cred',
          openBal: 0,
          balType: 'Cr'
        };
        const idx = _pendingActions.length;
        _pendingActions.push(action);
        
        const panel = document.getElementById('aiPanel');
        if (panel && !panel.classList.contains('open')) toggleAIPanel();
        
        appendAIMsg('bot', `I noticed the supplier **${data.supplierName}** is not in your ledgers. Click below to create and apply it to this bill.`);
        const msgs = document.getElementById('aiMessages');
        if (msgs) {
          const div = document.createElement('div');
          div.className = 'ai-msg ai-msg-bot';
          div.innerHTML = `<div class="ai-msg-avatar">⚡</div><div class="ai-msg-bubble" style="padding:0;overflow:hidden;">${renderActionPreview(action, idx)}</div>`;
          msgs.appendChild(div);
          scrollAIToBottom();
        }
      }
    }
  }, 500);
}

// ================================================================
// CONTEXT-AWARE QUICK SUGGESTIONS
// ================================================================
function updateAIQuickSuggestions() {
  const page = APP?.page;
  const quickBtns = document.getElementById('aiQuickBtns');
  if (!quickBtns) return;
  const suggestions = {
    dash: [
      ['📥 Receipt', 'I received cash, create a receipt entry'],
      ['📤 Payment', 'I paid cash, create a payment entry'],
      ['💰 Balance', 'What is my current cash balance?'],
      ['📊 Profit', 'Am I in profit or loss?'],
      ['👤 Debtors', 'Who owes me money?'],
      ['📋 Report', 'Show me trial balance']
    ],
    cashbook: [
      ['💵 Receipt', 'Enter a cash receipt'],
      ['💸 Payment', 'Enter a cash payment'],
      ['❓ Balance', 'What is my current cash balance?'],
      ['🖨️ Print', 'Print the cash book']
    ],
    ledgers: [
      ['👤 Customer', 'Create a new customer ledger'],
      ['🏪 Supplier', 'Create a supplier ledger'],
      ['📝 Bulk', 'Create ledgers for Electricity, Internet, Stationery, Rent'],
      ['✏️ Edit', 'Change opening balance of Cash to ₹50000']
    ],
    sales: [
      ['🧾 Help', 'Help me fill this sales invoice'],
      ['💰 GST', 'How is GST calculated on sales?'],
      ['🖨️ Print', 'Print the last invoice']
    ],
    purchase: [
      ['📦 Help', 'Help me enter this purchase bill'],
      ['📷 Scan', 'I want to scan a bill'],
      ['🖨️ Print', 'Print the last purchase bill']
    ],
    stock: [
      ['📦 Item', 'Create a stock item for gold chain'],
      ['🏷️ HSN', 'What HSN code for jewellery?'],
      ['📊 Summary', 'Show stock summary report']
    ],
    reports: [
      ['⚖️ Trial', 'Show trial balance'],
      ['📊 P&L', 'Generate profit & loss'],
      ['🏛️ BS', 'Show balance sheet'],
      ['🧾 GST', 'Show GST summary']
    ],
    gst: [
      ['🏛️ GSTR-1', 'What is GSTR-1?'],
      ['💰 ITC', 'How much GST do I need to pay?'],
      ['📊 Summary', 'Show GST summary report']
    ],
    settings: [
      ['✏️ GSTIN', 'Update my GSTIN'],
      ['📍 Address', 'Change company address'],
      ['💾 Backup', 'Backup my data'],
      ['🏥 Health', 'Give me a financial health report']
    ]
  };
  const list = suggestions[page] || suggestions['dash'];
  quickBtns.innerHTML = list.map(([label, q]) => `<button onclick="aiQuick('${q.replace(/'/g, "\\'")}')">${label}</button>`).join('');
}

// ================================================================
// INIT
// ================================================================
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    AI.init();
    updateAIQuickSuggestions();
  }, 500);
});
