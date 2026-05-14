// ================================================================
// PDF.JS — PDF Generation Engine using jsPDF
// CashBook Pro — Client-side PDF export for all reports
// ================================================================

// Load jsPDF from CDN dynamically
(function loadJsPDF() {
  if (window.jspdf) return;
  const script = document.createElement('script');
  script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  script.onload = () => {
    // Load autoTable plugin
    const at = document.createElement('script');
    at.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js';
    document.head.appendChild(at);
  };
  document.head.appendChild(script);
})();

const PDFEngine = {

  // ---- HELPERS ----
  _getDoc(orientation = 'portrait') {
    if (!window.jspdf) {
      showToast('PDF library loading... try again in a moment', 'error');
      return null;
    }
    const doc = new window.jspdf.jsPDF({ orientation, unit: 'mm', format: 'a4' });
    doc.setFont('helvetica');
    return doc;
  },

  _addHeader(doc, title, subtitle = '') {
    const cid = APP.cid;
    const co = DB.getCompany(cid);
    const s = DB.getSettings(cid);
    const pageW = doc.internal.pageSize.getWidth();

    // Company name
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(co?.name || 'Company', 14, 16);

    // GSTIN / Address
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    let y = 22;
    if (s.gst && s.gstin) { doc.text(`GSTIN: ${s.gstin}`, 14, y); y += 4; }
    if (s.address) { doc.text(s.address, 14, y); y += 4; }
    if (s.phone) { doc.text(`Phone: ${s.phone}`, 14, y); y += 4; }

    // Report title (right)
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(title, pageW - 14, 16, { align: 'right' });
    if (subtitle) {
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.text(subtitle, pageW - 14, 22, { align: 'right' });
    }

    // Divider
    doc.setDrawColor(0);
    doc.setLineWidth(0.5);
    doc.line(14, y + 2, pageW - 14, y + 2);

    // Print date
    doc.setFontSize(7);
    doc.setTextColor(120);
    doc.text(`Printed: ${new Date().toLocaleString('en-IN')}`, pageW - 14, y + 6, { align: 'right' });
    doc.setTextColor(0);

    return y + 10;
  },

  _addPageNumbers(doc) {
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`Page ${i} of ${pages}`, doc.internal.pageSize.getWidth() / 2, doc.internal.pageSize.getHeight() - 8, { align: 'center' });
      doc.setTextColor(0);
    }
  },

  _save(doc, filename) {
    this._addPageNumbers(doc);
    doc.save(filename);
    showToast('PDF downloaded!', 'success');
  },

  // ================================================================
  // SALES INVOICE PDF
  // ================================================================
  salesInvoice(voucherId) {
    const cid = APP.cid;
    const v = DB.getVoucher(cid, voucherId);
    if (!v) { showToast('Voucher not found', 'error'); return; }
    const doc = this._getDoc();
    if (!doc) return;
    const co = DB.getCompany(cid);
    const s = DB.getSettings(cid);
    const pageW = doc.internal.pageSize.getWidth();
    const items = v.items || [];

    // Header
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text(co?.name || '', pageW / 2, 18, { align: 'center' });
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    let hy = 24;
    if (s.address) { doc.text(s.address, pageW / 2, hy, { align: 'center' }); hy += 4; }
    if (s.gst && s.gstin) { doc.text(`GSTIN: ${s.gstin}`, pageW / 2, hy, { align: 'center' }); hy += 4; }
    if (s.phone) { doc.text(`Phone: ${s.phone}  ${s.email ? '| Email: ' + s.email : ''}`, pageW / 2, hy, { align: 'center' }); hy += 4; }

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('TAX INVOICE', pageW / 2, hy + 4, { align: 'center' });
    hy += 10;

    // Invoice details
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Invoice No: ${v.voucherNo || ''}`, 14, hy);
    doc.text(`Date: ${fmtDate(v.date)}`, pageW - 14, hy, { align: 'right' });
    hy += 5;
    doc.text(`Customer: ${v.partyName || 'Walk-in'}`, 14, hy);
    if (v.refNo) { doc.text(`Ref: ${v.refNo}`, pageW - 14, hy, { align: 'right' }); }
    hy += 8;

    // Items table
    doc.autoTable({
      startY: hy,
      head: [['#', 'Description', 'HSN', 'Qty', 'Rate', 'GST%', 'Amount']],
      body: items.map((it, i) => [
        i + 1, it.name || 'Item', it.hsn || '', fmtNum(it.qty || 0, 3),
        fmtMoney(it.rate || 0), `${it.gstRate || 0}%`, fmtMoney(it.amount || 0)
      ]),
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], fontSize: 8, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 0: { cellWidth: 10 }, 3: { halign: 'right' }, 4: { halign: 'right' }, 6: { halign: 'right' } },
      margin: { left: 14, right: 14 }
    });

    let fy = doc.lastAutoTable.finalY + 6;

    // Totals
    const totalsX = pageW - 14;
    doc.setFontSize(9);
    doc.text(`Taxable Amount:`, totalsX - 50, fy);
    doc.text(fmtMoney(v.taxableAmount || 0), totalsX, fy, { align: 'right' });
    fy += 5;
    if (v.cgst) { doc.text(`CGST:`, totalsX - 50, fy); doc.text(fmtMoney(v.cgst), totalsX, fy, { align: 'right' }); fy += 5; }
    if (v.sgst) { doc.text(`SGST:`, totalsX - 50, fy); doc.text(fmtMoney(v.sgst), totalsX, fy, { align: 'right' }); fy += 5; }
    if (v.igst) { doc.text(`IGST:`, totalsX - 50, fy); doc.text(fmtMoney(v.igst), totalsX, fy, { align: 'right' }); fy += 5; }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.line(totalsX - 55, fy - 1, totalsX, fy - 1);
    doc.text(`Total:`, totalsX - 50, fy + 4);
    doc.text(fmtMoney(v.totalAmount || 0), totalsX, fy + 4, { align: 'right' });
    fy += 12;

    // Amount in words
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Amount in Words: ${amountInWords(v.totalAmount || 0)}`, 14, fy);
    fy += 8;

    // Bank details
    if (s.bankName) {
      doc.text(`Bank: ${s.bankName}  |  A/C: ${s.bankAcc || ''}  |  IFSC: ${s.bankIFSC || ''}`, 14, fy);
      fy += 8;
    }

    // Signature
    doc.setFontSize(8);
    doc.text(`For ${co?.name}`, pageW - 14, fy + 10, { align: 'right' });
    doc.text('Authorised Signatory', pageW - 14, fy + 20, { align: 'right' });

    this._save(doc, `Invoice_${v.voucherNo || 'sale'}_${todayStr()}.pdf`);
  },

  // ================================================================
  // PURCHASE BILL PDF
  // ================================================================
  purchaseBill(voucherId) {
    const cid = APP.cid;
    const v = DB.getVoucher(cid, voucherId);
    if (!v) return;
    const doc = this._getDoc();
    if (!doc) return;
    const co = DB.getCompany(cid);
    const items = v.items || [];

    let y = this._addHeader(doc, 'PURCHASE BILL', `Bill No: ${v.billNo || v.voucherNo} | Date: ${fmtDate(v.date)}`);
    doc.setFontSize(9);
    doc.text(`Supplier: ${v.partyName || '—'}`, 14, y);
    y += 8;

    doc.autoTable({
      startY: y,
      head: [['#', 'Description', 'HSN', 'Qty', 'Rate', 'GST%', 'Amount']],
      body: items.map((it, i) => [i + 1, it.name || '', it.hsn || '', fmtNum(it.qty, 3), fmtMoney(it.rate), `${it.gstRate}%`, fmtMoney(it.amount)]),
      theme: 'grid',
      headStyles: { fillColor: [217, 119, 6], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 14, right: 14 }
    });

    let fy = doc.lastAutoTable.finalY + 8;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Taxable: ${fmtMoney(v.taxableAmount || 0)}  |  GST: ${fmtMoney(v.gstAmount || 0)}  |  Total: ${fmtMoney(v.totalAmount || 0)}`, 14, fy);

    this._save(doc, `PurchaseBill_${v.billNo || v.voucherNo || 'pur'}_${todayStr()}.pdf`);
  },

  // ================================================================
  // LEDGER REPORT PDF
  // ================================================================
  ledgerReport(ledgerId, fromDate, toDate) {
    const cid = APP.cid;
    const ledger = DB.getLedger(cid, ledgerId);
    if (!ledger) return;
    const doc = this._getDoc();
    if (!doc) return;

    const { openingBal, periodDebit, periodCredit, closingBal } = DB.getLedgerBalanceRange(cid, ledgerId, fromDate, toDate);
    const txns = DB.getLedgerTransactions(cid, ledgerId, fromDate, toDate);
    const g = GROUPS.find(x => x.id === ledger.groupId);

    let y = this._addHeader(doc, 'LEDGER STATEMENT', `${fmtDate(fromDate)} to ${fmtDate(toDate)}`);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`${ledger.name}  |  Group: ${g?.name || ''}  |  Opening: ${fmtMoney(Math.abs(openingBal))} ${openingBal >= 0 ? 'Dr' : 'Cr'}`, 14, y);
    y += 8;

    let running = openingBal;
    const rows = txns.map(t => {
      running += t.debit - t.credit;
      return [fmtDate(t.date), t.voucherNo || '', t.particulars || t.narration || '', t.debit > 0 ? fmtMoney(t.debit) : '', t.credit > 0 ? fmtMoney(t.credit) : '', `${fmtMoney(Math.abs(running))} ${running >= 0 ? 'Dr' : 'Cr'}`];
    });

    doc.autoTable({
      startY: y,
      head: [['Date', 'Voucher No', 'Particulars', 'Debit', 'Credit', 'Balance']],
      body: [
        ['', '', 'Opening Balance', openingBal >= 0 ? fmtNum(openingBal) : '', openingBal < 0 ? fmtNum(Math.abs(openingBal)) : '', `${fmtNum(Math.abs(openingBal))} ${openingBal >= 0 ? 'Dr' : 'Cr'}`],
        ...rows,
        ['', '', 'CLOSING', fmtNum(periodDebit), fmtNum(periodCredit), `${fmtNum(Math.abs(closingBal))} ${closingBal >= 0 ? 'Dr' : 'Cr'}`]
      ],
      theme: 'grid',
      headStyles: { fillColor: [79, 70, 229], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } },
      margin: { left: 14, right: 14 }
    });

    this._save(doc, `Ledger_${ledger.name}_${todayStr()}.pdf`);
  },

  // ================================================================
  // CASHBOOK PDF
  // ================================================================
  cashbookReport(fromDate, toDate) {
    const cid = APP.cid;
    const doc = this._getDoc();
    if (!doc) return;
    const cashLid = cid + '_cash';
    const { openingBal, periodDebit, periodCredit, closingBal } = DB.getLedgerBalanceRange(cid, cashLid, fromDate, toDate);
    const txns = DB.getLedgerTransactions(cid, cashLid, fromDate, toDate);

    let y = this._addHeader(doc, 'CASH BOOK', `${fmtDate(fromDate)} to ${fmtDate(toDate)}`);
    let running = openingBal;
    const rows = txns.map(t => {
      running += t.debit - t.credit;
      return [fmtDate(t.date), t.voucherNo || '', t.particulars || t.narration || '', t.debit > 0 ? fmtMoney(t.debit) : '', t.credit > 0 ? fmtMoney(t.credit) : '', `${fmtMoney(Math.abs(running))} ${running >= 0 ? 'Dr' : 'Cr'}`];
    });

    doc.autoTable({
      startY: y,
      head: [['Date', 'Voucher No', 'Narration', 'Receipts', 'Payments', 'Balance']],
      body: [
        ['', '', 'Opening Balance', openingBal >= 0 ? fmtMoney(openingBal) : '', openingBal < 0 ? fmtMoney(Math.abs(openingBal)) : '', `${fmtMoney(Math.abs(openingBal))} ${openingBal >= 0 ? 'Dr' : 'Cr'}`],
        ...rows,
        ['', '', 'CLOSING BALANCE', fmtMoney(periodDebit), fmtMoney(periodCredit), `${fmtMoney(Math.abs(closingBal))} ${closingBal >= 0 ? 'Dr' : 'Cr'}`]
      ],
      theme: 'grid',
      headStyles: { fillColor: [5, 150, 105], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } },
      margin: { left: 14, right: 14 }
    });

    this._save(doc, `CashBook_${todayStr()}.pdf`);
  },

  // ================================================================
  // TRIAL BALANCE PDF
  // ================================================================
  trialBalance() {
    const cid = APP.cid;
    const doc = this._getDoc();
    if (!doc) return;
    const ledgers = DB.getLedgers(cid);
    const rows = [];
    let totalDr = 0, totalCr = 0;
    ledgers.forEach(l => {
      const bal = DB.getLedgerBalanceRange(cid, l.id, '1970-01-01', APP.reportPeriod.to);
      if (bal.closingBal === 0) return;
      const dr = bal.closingBal >= 0 ? bal.closingBal : 0;
      const cr = bal.closingBal < 0 ? Math.abs(bal.closingBal) : 0;
      totalDr += dr; totalCr += cr;
      rows.push({ name: l.name, groupId: l.groupId, debit: dr, credit: cr });
    });
    const balanced = Math.abs(totalDr - totalCr) < 0.01;

    let y = this._addHeader(doc, 'TRIAL BALANCE', `As of ${fmtDate(APP.reportPeriod.to)}`);

    doc.autoTable({
      startY: y,
      head: [['Ledger Name', 'Group', 'Debit (₹)', 'Credit (₹)']],
      body: [
        ...rows.sort((a, b) => a.name.localeCompare(b.name)).map(r => {
          const g = GROUPS.find(x => x.id === r.groupId);
          return [r.name, g?.name || '', r.debit > 0 ? fmtNum(r.debit) : '', r.credit > 0 ? fmtNum(r.credit) : ''];
        }),
        [{ content: 'TOTAL', colSpan: 2, styles: { fontStyle: 'bold', fillColor: [232, 244, 232] } },
          { content: fmtNum(totalDr), styles: { fontStyle: 'bold', halign: 'right', fillColor: [232, 244, 232] } },
          { content: fmtNum(totalCr), styles: { fontStyle: 'bold', halign: 'right', fillColor: [232, 244, 232] } }]
      ],
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } },
      margin: { left: 14, right: 14 }
    });

    let fy = doc.lastAutoTable.finalY + 6;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(balanced ? 0 : 200, balanced ? 128 : 0, 0);
    doc.text(balanced ? '✓ Trial Balance is Balanced' : `⚠ Difference: ${fmtMoney(Math.abs(totalDr - totalCr))}`, 14, fy);
    doc.setTextColor(0);

    this._save(doc, `TrialBalance_${todayStr()}.pdf`);
  },

  // ================================================================
  // PROFIT & LOSS PDF
  // ================================================================
  profitLoss() {
    const cid = APP.cid;
    const doc = this._getDoc();
    if (!doc) return;
    const ledgers = DB.getLedgers(cid);

    let totalIncome = 0, totalExpense = 0;
    const incomeRows = [], expenseRows = [];
    ledgers.forEach(l => {
      const g = GROUPS.find(x => x.id === l.groupId);
      if (!g) return;
      const bal = DB.getLedgerBalanceRange(cid, l.id, APP.reportPeriod.from, APP.reportPeriod.to);
      if (bal.periodicBal === 0) return;
      if (g.nature === 'Income') {
        const amt = -bal.periodicBal;
        if (amt !== 0) { totalIncome += amt; incomeRows.push([l.name, fmtNum(amt)]); }
      }
      if (g.nature === 'Expense') {
        const amt = bal.periodicBal;
        if (amt !== 0) { totalExpense += amt; expenseRows.push([l.name, fmtNum(amt)]); }
      }
    });
    const netProfit = totalIncome - totalExpense;

    // Inventory Valuation
    const stockItems = DB.getStockItems(cid);
    let opStockVal = 0, clStockVal = 0;
    stockItems.forEach(si => {
      opStockVal += (parseFloat(si.openQty) || 0) * (parseFloat(si.openRate) || 0);
      clStockVal += DB.getStockBalance(cid, si.id).value;
    });

    if (opStockVal > 0) { expenseRows.unshift(['Opening Stock', fmtNum(opStockVal)]); totalExpense += opStockVal; }
    if (clStockVal > 0) { incomeRows.unshift(['Closing Stock', fmtNum(clStockVal)]); totalIncome += clStockVal; }

    const netProfitFinal = totalIncome - totalExpense;

    let y = this._addHeader(doc, 'PROFIT & LOSS', `${fmtDate(APP.reportPeriod.from)} to ${fmtDate(APP.reportPeriod.to)}`);

    // Expenses table
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Expenses', 14, y); y += 4;
    if (expenseRows.length) {
      doc.autoTable({ startY: y, head: [['Expense', 'Amount (₹)']], body: expenseRows, theme: 'grid', headStyles: { fillColor: [220, 38, 38], fontSize: 8 }, bodyStyles: { fontSize: 8 }, columnStyles: { 1: { halign: 'right' } }, margin: { left: 14, right: 105 } });
      y = doc.lastAutoTable.finalY + 6;
    } else { y += 6; }

    // Income table
    doc.setFont('helvetica', 'bold');
    doc.text('Income', 14, y); y += 4;
    if (incomeRows.length) {
      doc.autoTable({ startY: y, head: [['Income', 'Amount (₹)']], body: incomeRows, theme: 'grid', headStyles: { fillColor: [5, 150, 105], fontSize: 8 }, bodyStyles: { fontSize: 8 }, columnStyles: { 1: { halign: 'right' } }, margin: { left: 14, right: 105 } });
      y = doc.lastAutoTable.finalY + 8;
    } else { y += 6; }

    // Net result
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(netProfitFinal >= 0 ? 0 : 200, netProfitFinal >= 0 ? 128 : 0, 0);
    doc.text(`${netProfitFinal >= 0 ? 'Net Profit' : 'Net Loss'}: ${fmtMoney(Math.abs(netProfitFinal))}`, 14, y);
    doc.setTextColor(0);

    this._save(doc, `ProfitLoss_${todayStr()}.pdf`);
  },

  // ================================================================
  // BALANCE SHEET PDF
  // ================================================================
  balanceSheet() {
    const cid = APP.cid;
    const doc = this._getDoc();
    if (!doc) return;
    const ledgers = DB.getLedgers(cid);
    const assets = [], liabilities = [];
    let totalA = 0, totalL = 0;
    let totalIncome = 0, totalExpense = 0;
    let retainedEarnings = 0;

    ledgers.forEach(l => {
      const g = GROUPS.find(x => x.id === l.groupId);
      if (!g) return;
      const bal = DB.getLedgerBalanceRange(cid, l.id, APP.reportPeriod.from, APP.reportPeriod.to);
      if (bal.closingBal === 0 && bal.periodicBal === 0) return;
      if (g.nature === 'Asset') { assets.push([l.name, fmtNum(bal.closingBal)]); totalA += bal.closingBal; }
      if (g.nature === 'Liability') { liabilities.push([l.name, fmtNum(-bal.closingBal)]); totalL += -bal.closingBal; }
      if (g.nature === 'Income') { totalIncome += -bal.periodicBal; retainedEarnings += -bal.openingBal; }
      if (g.nature === 'Expense') { totalExpense += bal.periodicBal; retainedEarnings += bal.openingBal; }
    });

    // Inventory Valuation in BS
    let clStockVal = 0;
    DB.getStockItems(cid).forEach(si => { clStockVal += DB.getStockBalance(cid, si.id).value; });
    if (clStockVal > 0) {
      assets.push(['Closing Stock (Inventory)', fmtNum(clStockVal)]);
      totalA += clStockVal;
      totalIncome += clStockVal;
    }
    let opStockVal = 0;
    DB.getStockItems(cid).forEach(si => { opStockVal += (parseFloat(si.openQty) || 0) * (parseFloat(si.openRate) || 0); });
    totalExpense += opStockVal;

    const netProfit = totalIncome - totalExpense;
    
    if (Math.abs(retainedEarnings) >= 0.01) {
      if (retainedEarnings > 0) {
        liabilities.push(['Retained Earnings (Prior)', fmtNum(retainedEarnings)]);
        totalL += retainedEarnings;
      } else {
        assets.push(['Retained Earnings (Prior Loss)', fmtNum(Math.abs(retainedEarnings))]);
        totalA += Math.abs(retainedEarnings);
      }
    }
    
    if (Math.abs(netProfit) >= 0.01) {
      if (netProfit > 0) {
        liabilities.push(['Net Profit (Current)', fmtNum(netProfit)]);
        totalL += netProfit;
      } else {
        assets.push(['Net Loss (Current)', fmtNum(Math.abs(netProfit))]);
        totalA += Math.abs(netProfit);
      }
    }

    let y = this._addHeader(doc, 'BALANCE SHEET', `As of ${fmtDate(APP.reportPeriod.to)}`);
    const midX = doc.internal.pageSize.getWidth() / 2;

    // Liabilities
    doc.setFontSize(10); doc.setFont('helvetica', 'bold');
    doc.text('Liabilities', 14, y);
    doc.text('Assets', midX + 4, y);
    y += 4;

    if (liabilities.length) {
      doc.autoTable({ startY: y, head: [['Liability', 'Amount']], body: [...liabilities, [{ content: 'TOTAL', styles: { fontStyle: 'bold' } }, { content: fmtNum(totalL), styles: { fontStyle: 'bold', halign: 'right' } }]], theme: 'grid', headStyles: { fillColor: [124, 58, 237], fontSize: 8 }, bodyStyles: { fontSize: 8 }, columnStyles: { 1: { halign: 'right' } }, margin: { left: 14, right: midX + 2 } });
    }
    if (assets.length) {
      doc.autoTable({ startY: y, head: [['Asset', 'Amount']], body: [...assets, [{ content: 'TOTAL', styles: { fontStyle: 'bold' } }, { content: fmtNum(totalA), styles: { fontStyle: 'bold', halign: 'right' } }]], theme: 'grid', headStyles: { fillColor: [37, 99, 235], fontSize: 8 }, bodyStyles: { fontSize: 8 }, columnStyles: { 1: { halign: 'right' } }, margin: { left: midX + 4, right: 14 } });
    }

    this._save(doc, `BalanceSheet_${todayStr()}.pdf`);
  },

  // ================================================================
  // STOCK SUMMARY PDF
  // ================================================================
  stockSummary() {
    const cid = APP.cid;
    const doc = this._getDoc('landscape');
    if (!doc) return;
    const items = DB.getStockItems(cid);
    let totalValue = 0;

    let y = this._addHeader(doc, 'STOCK SUMMARY', fmtDate(todayStr()));

    const rows = items.map(item => {
      const bal = DB.getStockBalance(cid, item.id);
      totalValue += bal.value;
      return [item.name, item.hsn || '—', `${item.gstRate || 0}%`, fmtNum(item.openQty || 0, 3), fmtNum(bal.qty, 3), item.unit || 'pcs', fmtMoney(bal.avgRate), fmtMoney(bal.value)];
    });

    doc.autoTable({
      startY: y,
      head: [['Item Name', 'HSN', 'GST%', 'Opening Qty', 'Closing Qty', 'Unit', 'Avg Rate', 'Value']],
      body: [...rows,
        [{ content: 'TOTAL STOCK VALUE', colSpan: 7, styles: { fontStyle: 'bold', fillColor: [232, 244, 232] } },
          { content: fmtMoney(totalValue), styles: { fontStyle: 'bold', halign: 'right', fillColor: [232, 244, 232] } }]
      ],
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
      margin: { left: 14, right: 14 }
    });

    this._save(doc, `StockSummary_${todayStr()}.pdf`);
  },

  // ================================================================
  // GST SUMMARY PDF
  // ================================================================
  gstSummary() {
    const cid = APP.cid;
    const doc = this._getDoc('landscape');
    if (!doc) return;
    const s = DB.getSettings(cid);
    const vouchers = DB.getVouchers(cid);
    const salesV = vouchers.filter(v => v.type === 'SALES');
    const purchV = vouchers.filter(v => v.type === 'PURCHASE');
    const totSalesTax = salesV.reduce((s, v) => s + (v.gstAmount || 0), 0);
    const totPurchTax = purchV.reduce((s, v) => s + (v.gstAmount || 0), 0);

    let y = this._addHeader(doc, 'GST SUMMARY', `GSTIN: ${s.gstin || 'N/A'}`);

    // Sales
    doc.setFontSize(10); doc.setFont('helvetica', 'bold');
    doc.text('Sales (Output GST)', 14, y); y += 4;
    doc.autoTable({
      startY: y,
      head: [['Invoice', 'Date', 'Customer', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST']],
      body: salesV.map(v => [v.voucherNo, fmtDate(v.date), v.partyName || '', fmtMoney(v.taxableAmount || 0), fmtMoney(v.cgst || 0), fmtMoney(v.sgst || 0), fmtMoney(v.igst || 0), fmtMoney(v.gstAmount || 0)]),
      theme: 'grid',
      headStyles: { fillColor: [220, 38, 38], fontSize: 7 },
      bodyStyles: { fontSize: 7 },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
      margin: { left: 14, right: 14 }
    });
    y = doc.lastAutoTable.finalY + 8;

    // Purchases
    doc.setFont('helvetica', 'bold');
    doc.text('Purchases (Input GST)', 14, y); y += 4;
    doc.autoTable({
      startY: y,
      head: [['Bill No', 'Date', 'Supplier', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST']],
      body: purchV.map(v => [v.billNo || v.voucherNo, fmtDate(v.date), v.partyName || '', fmtMoney(v.taxableAmount || 0), fmtMoney(v.cgst || 0), fmtMoney(v.sgst || 0), fmtMoney(v.igst || 0), fmtMoney(v.gstAmount || 0)]),
      theme: 'grid',
      headStyles: { fillColor: [5, 150, 105], fontSize: 7 },
      bodyStyles: { fontSize: 7 },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
      margin: { left: 14, right: 14 }
    });

    const netGST = totSalesTax - totPurchTax;
    let fy = doc.lastAutoTable.finalY + 8;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(`Output GST: ${fmtMoney(totSalesTax)}  |  Input GST: ${fmtMoney(totPurchTax)}  |  Net ${netGST >= 0 ? 'Payable' : 'Refundable'}: ${fmtMoney(Math.abs(netGST))}`, 14, fy);

    this._save(doc, `GSTSummary_${todayStr()}.pdf`);
  },

  // ================================================================
  // E-WAY BILL PDF
  // ================================================================
  ewayBill(billId) {
    const cid = APP.cid;
    const b = DB.getEwayBills(cid).find(x => x.id === billId);
    if (!b) return;
    const doc = this._getDoc();
    if (!doc) return;
    const co = DB.getCompany(cid);
    const pageW = doc.internal.pageSize.getWidth();

    // Title
    doc.setFillColor(224, 231, 255);
    doc.rect(14, 10, pageW - 28, 12, 'F');
    doc.setFontSize(14); doc.setFont('helvetica', 'bold');
    doc.text('E-WAY BILL', pageW / 2, 18, { align: 'center' });

    let y = 28;
    doc.setFontSize(9); doc.setFont('helvetica', 'normal');
    doc.text(`EWB No: ${b.ewbNo || '(Pending)'}`, 14, y);
    doc.text(`Date: ${fmtDate(b.date)}`, pageW / 2, y);
    doc.text(`Valid: ${getEwbValidity(b.date, b.distance)}`, pageW - 14, y, { align: 'right' });
    y += 5;
    doc.text(`Supply: ${b.supplyType}  |  Transaction: ${b.transType}`, 14, y);
    if (b.invoiceNo) doc.text(`Invoice: ${b.invoiceNo}`, pageW - 14, y, { align: 'right' });
    y += 8;

    // From / To
    doc.setFont('helvetica', 'bold');
    doc.text('FROM (Consignor)', 14, y);
    doc.text('TO (Consignee)', pageW / 2 + 4, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    const fromLines = [`${b.fromName}`, b.fromGSTIN ? `GSTIN: ${b.fromGSTIN}` : '', b.fromAddr, b.fromState ? `State: ${b.fromState}` : '', b.fromPin ? `PIN: ${b.fromPin}` : ''].filter(Boolean);
    const toLines = [`${b.toName}`, b.toGSTIN ? `GSTIN: ${b.toGSTIN}` : '', b.toAddr, b.toState ? `State: ${b.toState}` : '', b.toPin ? `PIN: ${b.toPin}` : ''].filter(Boolean);
    const maxLines = Math.max(fromLines.length, toLines.length);
    for (let i = 0; i < maxLines; i++) {
      if (fromLines[i]) doc.text(fromLines[i], 14, y);
      if (toLines[i]) doc.text(toLines[i], pageW / 2 + 4, y);
      y += 4;
    }
    y += 4;

    // Goods
    const taxable = b.totalValue / (1 + b.gstRate / 100);
    doc.autoTable({
      startY: y,
      head: [['Description', 'HSN', 'Qty', 'Unit', 'Taxable', 'GST Rate', 'Total']],
      body: [[b.itemDesc, b.hsn, b.qty, b.unit, `₹${taxable.toFixed(2)}`, `${b.gstRate}%`, `₹${(+b.totalValue).toFixed(2)}`]],
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 14, right: 14 }
    });
    y = doc.lastAutoTable.finalY + 6;

    // Transport
    doc.setFont('helvetica', 'bold');
    doc.text('Transport Details', 14, y); y += 5;
    doc.setFont('helvetica', 'normal');
    doc.text(`Mode: ${b.transportMode}  |  Vehicle: ${b.vehicleNo || '—'}  |  Distance: ${b.distance || '—'} km`, 14, y); y += 5;
    doc.text(`Transporter: ${b.transName || '—'}  |  ID: ${b.transID || '—'}`, 14, y); y += 5;
    if (b.remarks) { doc.text(`Remarks: ${b.remarks}`, 14, y); y += 5; }

    y += 6;
    doc.setFontSize(7); doc.setTextColor(120);
    doc.text('This is a printed copy. Actual E-Way Bill must be generated on ewaybillgst.gov.in', pageW / 2, y, { align: 'center' });

    this._save(doc, `EWayBill_${b.ewbNo || 'new'}_${todayStr()}.pdf`);
  }
};
