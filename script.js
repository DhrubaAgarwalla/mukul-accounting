const fs = require('fs');
const path = 'e:/cash accountng/cashbook_data.json';
const data = JSON.parse(fs.readFileSync(path, 'utf8'));
let found = false;
for (const c of data.businesses) {
    if (c.name.toLowerCase().includes('mukul')) {
        found = true;
        break;
    }
}
if (!found) {
    const cid = 'c_mukul_master';
    data.businesses.push({
        id: cid,
        name: 'Mukul Master Company',
        type: 'Non-GST',
        gstIn: '',
        owner: 'Mukul',
        address: 'HQ',
        phone: '',
        fyStart: '2025-04-01'
    });
    // Add default ledgers
    data.ledgers.push({ id: 'l_'+cid+'_cash', businessId: cid, name: 'Cash', group: 'Cash-in-hand', isSystem: true });
    data.ledgers.push({ id: 'l_'+cid+'_bank', businessId: cid, name: 'Bank Account', group: 'Bank Accounts', isSystem: true });
    
    fs.writeFileSync(path, JSON.stringify(data, null, 2));
    console.log('Created Mukul Master Company');
} else {
    console.log('Mukul company already exists');
}
