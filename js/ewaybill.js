// ============================================================
// E-WAY BILL MODULE (Enhanced)
// Uses APP.cid (modern system), links to sales invoices,
// JSON export for GST portal bulk upload
// ============================================================

function showAddEwayBill(editId = null) {
  const cid = APP.cid;
  const existing = editId ? DB.getEwayBills(cid).find(b=>b.id===editId) : null;
  const s = DB.getSettings(cid);
  const co = DB.getCompany(cid);

  // Populate state dropdowns
  ['ewbFromState','ewbToState'].forEach(id=>{
    const el=document.getElementById(id);
    if(el) el.innerHTML=`<option value="">-- Select --</option>`+STATES.map(st=>`<option value="${st.name}">${st.name}</option>`).join('');
  });

  // Populate HSN dropdown
  const hsnEl=document.getElementById('ewbHSN');
  if(hsnEl) hsnEl.innerHTML=HSN_COMMON.map(h=>`<option value="${h.code}">${h.code} — ${h.desc}</option>`).join('');

  // Populate GST rate dropdown
  const gstEl=document.getElementById('ewbGSTRate');
  if(gstEl) gstEl.innerHTML=GST_RATES.map(r=>`<option value="${r}">${r}%</option>`).join('');

  // Populate sales invoice link dropdown
  const invSelect=document.getElementById('ewbLinkInvoice');
  if(invSelect) {
    const salesVouchers=DB.getVouchers(cid).filter(v=>v.type==='SALES');
    invSelect.innerHTML=`<option value="">-- Select Invoice (optional) --</option>`+
      salesVouchers.sort((a,b)=>b.date.localeCompare(a.date)).map(v=>
        `<option value="${v.id}">${v.voucherNo} — ${v.partyName||'Walk-in'} — ${fmtMoney(v.totalAmount||0)} (${fmtDate(v.date)})</option>`
      ).join('');
  }

  // Set values
  const setVal = (id, val) => { const e=document.getElementById(id); if(e) e.value=val||''; };
  setVal('ewbDate', existing?.date || todayStr());
  setVal('ewbNo', existing?.ewbNo||'');
  setVal('ewbSupplyType', existing?.supplyType||'Outward');
  setVal('ewbTransType', existing?.transType||'Regular');
  setVal('ewbFromGSTIN', existing?.fromGSTIN||s.gstin||'');
  setVal('ewbFromName',  existing?.fromName||co?.name||'');
  setVal('ewbFromAddr',  existing?.fromAddr||s.address||'');
  setVal('ewbFromPin',   existing?.fromPin||'');
  setVal('ewbFromState', existing?.fromState||s.state||'');
  setVal('ewbToGSTIN',   existing?.toGSTIN||'');
  setVal('ewbToName',    existing?.toName||'');
  setVal('ewbToAddr',    existing?.toAddr||'');
  setVal('ewbToPin',     existing?.toPin||'');
  setVal('ewbToState',   existing?.toState||'');
  setVal('ewbItemDesc',  existing?.itemDesc||'Gold Jewellery');
  setVal('ewbHSN',       existing?.hsn||'7113');
  setVal('ewbQty',       existing?.qty||'');
  setVal('ewbUnit',      existing?.unit||'gm');
  setVal('ewbValue',     existing?.totalValue||'');
  setVal('ewbGSTRate',   existing?.gstRate||3);
  setVal('ewbTransName', existing?.transName||'');
  setVal('ewbTransID',   existing?.transID||'');
  setVal('ewbVehicleNo', existing?.vehicleNo||'');
  setVal('ewbTransMode', existing?.transportMode||'Road');
  setVal('ewbDistance',   existing?.distance||'');
  setVal('ewbInvoiceNo', existing?.invoiceNo||'');
  setVal('ewbRemarks',   existing?.remarks||'');
  if(existing?.linkedInvoiceId) setVal('ewbLinkInvoice', existing.linkedInvoiceId);

  document.getElementById('ewbModalTitle').textContent = editId ? 'Edit E-Way Bill' : 'New E-Way Bill';
  document.getElementById('saveEwbBtn').onclick = () => saveEwayBill(editId);
  openModal('ewayBillModal');
}

// Auto-fill from selected sales invoice
function ewbFillFromInvoice(invoiceId) {
  if(!invoiceId) return;
  const cid=APP.cid;
  const v=DB.getVoucher(cid, invoiceId);
  if(!v) return;
  const s=DB.getSettings(cid);
  const co=DB.getCompany(cid);

  // Fill from company
  document.getElementById('ewbFromGSTIN').value=s.gstin||'';
  document.getElementById('ewbFromName').value=co?.name||'';
  document.getElementById('ewbFromAddr').value=s.address||'';
  document.getElementById('ewbFromState').value=s.state||'';

  // Fill to from party
  if(v.partyLedgerId) {
    const party=DB.getLedger(cid, v.partyLedgerId);
    document.getElementById('ewbToName').value=party?.name||v.partyName||'';
  } else {
    document.getElementById('ewbToName').value=v.partyName||'Walk-in';
  }

  // Fill goods details
  if(v.items && v.items.length>0) {
    const firstItem=v.items[0];
    document.getElementById('ewbItemDesc').value=v.items.map(i=>i.name||'').join(', ');
    document.getElementById('ewbHSN').value=firstItem.hsn||'7113';
    document.getElementById('ewbQty').value=v.items.reduce((s,i)=>s+(parseFloat(i.qty)||0),0);
    document.getElementById('ewbGSTRate').value=firstItem.gstRate||0;
  }

  document.getElementById('ewbValue').value=v.totalAmount||0;
  document.getElementById('ewbInvoiceNo').value=v.voucherNo||'';
}

function saveEwayBill(editId = null) {
  const getVal = id => document.getElementById(id)?.value?.trim()||'';
  const date = getVal('ewbDate');
  if (!date) { showToast('Select date','error'); return; }

  const bill = {
    id: editId || uid(),
    date,
    ewbNo:         getVal('ewbNo'),
    supplyType:    getVal('ewbSupplyType'),
    transType:     getVal('ewbTransType'),
    fromGSTIN:     getVal('ewbFromGSTIN'),
    fromName:      getVal('ewbFromName'),
    fromAddr:      getVal('ewbFromAddr'),
    fromPin:       getVal('ewbFromPin'),
    fromState:     getVal('ewbFromState'),
    toGSTIN:       getVal('ewbToGSTIN'),
    toName:        getVal('ewbToName'),
    toAddr:        getVal('ewbToAddr'),
    toPin:         getVal('ewbToPin'),
    toState:       getVal('ewbToState'),
    itemDesc:      getVal('ewbItemDesc'),
    hsn:           getVal('ewbHSN'),
    qty:           getVal('ewbQty'),
    unit:          getVal('ewbUnit'),
    totalValue:    parseFloat(getVal('ewbValue'))||0,
    gstRate:       parseFloat(getVal('ewbGSTRate'))||3,
    transName:     getVal('ewbTransName'),
    transID:       getVal('ewbTransID'),
    vehicleNo:     getVal('ewbVehicleNo'),
    transportMode: getVal('ewbTransMode'),
    distance:      getVal('ewbDistance'),
    invoiceNo:     getVal('ewbInvoiceNo'),
    remarks:       getVal('ewbRemarks'),
    linkedInvoiceId: document.getElementById('ewbLinkInvoice')?.value||'',
  };

  const cid = APP.cid;
  let bills = DB.getEwayBills(cid);
  if (editId) { const idx=bills.findIndex(b=>b.id===editId); if(idx>=0) bills[idx]=bill; }
  else bills.push(bill);
  DB.setEwayBills(cid, bills);
  closeModal('ewayBillModal');
  showToast('E-Way Bill saved!','success');
  renderEwayPage();
}

function deleteEwayBill(id) {
  confirmAction('Delete this e-way bill?', () => {
    const cid = APP.cid;
    DB.setEwayBills(cid, DB.getEwayBills(cid).filter(b=>b.id!==id));
    renderEwayPage();
    showToast('E-Way Bill deleted');
  });
}

function printEwayBill(id) {
  const cid = APP.cid;
  const b   = DB.getEwayBills(cid).find(x=>x.id===id);
  const co  = DB.getCompany(cid);
  const s   = DB.getSettings(cid);
  if (!b) return;

  const taxable   = b.totalValue / (1 + b.gstRate/100);
  const gstAmt    = b.totalValue - taxable;
  const cgstSgst  = b.fromState === b.toState; // Intra-state

  const html = `
  <div style="border:2px solid #000;">
    <div style="background:#e0e7ff;padding:8px 12px;text-align:center;font-size:16px;font-weight:700;border-bottom:1px solid #000;">
      E-WAY BILL (For Transport of Goods)
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #000;">
      <div style="padding:8px 12px;border-right:1px solid #000;">
        <div><b>E-Way Bill No:</b> ${b.ewbNo || '_______________'}</div>
        <div><b>Date:</b> ${fmtDate(b.date)}</div>
        <div><b>Valid Upto:</b> ${getEwbValidity(b.date, b.distance)}</div>
      </div>
      <div style="padding:8px 12px;">
        <div><b>Supply Type:</b> ${b.supplyType}</div>
        <div><b>Transaction Type:</b> ${b.transType}</div>
        ${b.invoiceNo?`<div><b>Invoice No:</b> ${b.invoiceNo}</div>`:''}
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #000;">
      <div style="padding:8px 12px;border-right:1px solid #000;">
        <div style="font-weight:700;color:#1e40af;margin-bottom:4px;">FROM (Consignor/Supplier)</div>
        <div><b>${b.fromName}</b></div>
        ${b.fromGSTIN?`<div>GSTIN: ${b.fromGSTIN}</div>`:''}
        <div>${b.fromAddr}</div>
        ${b.fromPin?`<div>PIN: ${b.fromPin}</div>`:''}
        <div>State: ${b.fromState}</div>
      </div>
      <div style="padding:8px 12px;">
        <div style="font-weight:700;color:#dc2626;margin-bottom:4px;">TO (Consignee/Recipient)</div>
        <div><b>${b.toName}</b></div>
        ${b.toGSTIN?`<div>GSTIN: ${b.toGSTIN}</div>`:''}
        <div>${b.toAddr}</div>
        ${b.toPin?`<div>PIN: ${b.toPin}</div>`:''}
        <div>State: ${b.toState}</div>
      </div>
    </div>
    <div style="padding:8px 12px;border-bottom:1px solid #000;">
      <div style="font-weight:700;margin-bottom:6px;">GOODS DETAILS</div>
      <table>
        <thead><tr><th>Description</th><th>HSN Code</th><th>Quantity</th><th>Unit</th><th class="tr">Taxable Value</th><th class="tr">Tax Rate</th><th class="tr">Total Value</th></tr></thead>
        <tbody>
          <tr>
            <td>${b.itemDesc}</td><td>${b.hsn}</td><td>${b.qty}</td><td>${b.unit}</td>
            <td class="tr">₹${taxable.toFixed(2)}</td>
            <td class="tr">${b.gstRate}% ${cgstSgst?`(CGST ${b.gstRate/2}%+SGST ${b.gstRate/2}%)`:'(IGST)'}</td>
            <td class="tr">₹${(+b.totalValue).toFixed(2)}</td>
          </tr>
        </tbody>
      </table>
      <div style="text-align:right;margin-top:8px;">
        <b>Total Invoice Value: ₹${(+b.totalValue).toFixed(2)}</b>
        &nbsp;&nbsp; GST: ₹${gstAmt.toFixed(2)}
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #000;">
      <div style="padding:8px 12px;border-right:1px solid #000;">
        <div style="font-weight:700;margin-bottom:4px;">TRANSPORT DETAILS</div>
        <div><b>Mode:</b> ${b.transportMode}</div>
        <div><b>Vehicle No:</b> ${b.vehicleNo||'—'}</div>
        <div><b>Distance:</b> ${b.distance||'—'} km</div>
      </div>
      <div style="padding:8px 12px;">
        <div style="font-weight:700;margin-bottom:4px;">TRANSPORTER DETAILS</div>
        <div><b>Name:</b> ${b.transName||'—'}</div>
        <div><b>Transporter ID:</b> ${b.transID||'—'}</div>
      </div>
    </div>
    ${b.remarks?`<div style="padding:8px 12px;border-bottom:1px solid #000;"><b>Remarks:</b> ${b.remarks}</div>`:''}
    <div style="padding:8px 12px;font-size:10px;color:#666;text-align:center;">
      This is a printed copy. The actual E-Way Bill must be generated on the government GST portal (ewaybillgst.gov.in)
    </div>
  </div>`;
  printWindow(html, `E-Way Bill — ${b.ewbNo||'New'}`);
}

function getEwbValidity(dateStr, distance) {
  const d = new Date(dateStr);
  const km = parseInt(distance) || 0;
  const days = Math.max(1, Math.ceil(km / 200));
  d.setDate(d.getDate() + days);
  return fmtDate(d.toISOString().split('T')[0]);
}

// ---- JSON EXPORT for GST Portal ----
function exportEwayJSON() {
  const cid=APP.cid;
  const bills=DB.getEwayBills(cid);
  if(bills.length===0) { showToast('No e-way bills to export','error'); return; }
  const co=DB.getCompany(cid);
  const s=DB.getSettings(cid);

  // GSTN-compatible JSON format
  const ewbData = {
    version: "1.0.1221",
    billLists: bills.map(b=>{
      const stateCode=(code)=> STATES.find(st=>st.name===code)?.code||'';
      return {
        userGstin: s.gstin||'',
        supplyType: b.supplyType==='Outward'?'O':'I',
        subSupplyType: 1,
        docType: 'INV',
        docNo: b.invoiceNo||'',
        docDate: b.date ? new Date(b.date).toLocaleDateString('en-IN',{day:'2-digit',month:'2-digit',year:'numeric'}) : '',
        fromGstin: b.fromGSTIN||'',
        fromTrdName: b.fromName||'',
        fromAddr1: b.fromAddr||'',
        fromPlace: b.fromAddr||'',
        fromPincode: parseInt(b.fromPin)||0,
        fromStateCode: parseInt(stateCode(b.fromState))||0,
        toGstin: b.toGSTIN||'',
        toTrdName: b.toName||'',
        toAddr1: b.toAddr||'',
        toPlace: b.toAddr||'',
        toPincode: parseInt(b.toPin)||0,
        toStateCode: parseInt(stateCode(b.toState))||0,
        totalValue: b.totalValue||0,
        cgstValue: b.fromState===b.toState ? roundTo(b.totalValue*b.gstRate/100/2/(1+b.gstRate/100)) : 0,
        sgstValue: b.fromState===b.toState ? roundTo(b.totalValue*b.gstRate/100/2/(1+b.gstRate/100)) : 0,
        igstValue: b.fromState!==b.toState ? roundTo(b.totalValue*b.gstRate/100/(1+b.gstRate/100)) : 0,
        cessValue: 0,
        transMode: b.transportMode==='Road'?1:b.transportMode==='Rail'?2:b.transportMode==='Air'?3:4,
        transDistance: parseInt(b.distance)||0,
        transporterName: b.transName||'',
        transporterId: b.transID||'',
        transDocNo: '',
        transDocDate: '',
        vehicleNo: b.vehicleNo||'',
        vehicleType: 'R',
        itemList: [{
          productName: b.itemDesc||'',
          productDesc: b.itemDesc||'',
          hsnCode: parseInt(b.hsn)||0,
          quantity: parseFloat(b.qty)||0,
          qtyUnit: b.unit||'OTH',
          taxableAmount: roundTo(b.totalValue/(1+b.gstRate/100)),
          cgstRate: b.fromState===b.toState ? b.gstRate/2 : 0,
          sgstRate: b.fromState===b.toState ? b.gstRate/2 : 0,
          igstRate: b.fromState!==b.toState ? b.gstRate : 0,
          cessRate: 0,
        }]
      };
    })
  };

  const json=JSON.stringify(ewbData, null, 2);
  dload(`eway_bills_${co?.name||'export'}_${todayStr()}.json`, 'application/json', json);
  showToast('E-Way Bill JSON exported!','success');
}
