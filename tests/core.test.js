const assert = require('assert');
const C = require('../core.js');
// All data here is made up.
assert.equal(C.parseDate('04/09/25'), '2025-09-04');
assert.equal(C.parseDate('30-Jun-2025'), '2025-06-30');
assert.equal(C.parseDate(45838), '2025-06-30');
assert.equal(C.parseDate('31/02/2025'), null);
assert.equal(C.parseAmount('1,30,788.04'), 130788.04);

const hdfc = C.parseRows([['Some Bank'], ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
  ['****', '****'], ['04/09/25', 'UPI-CAFE-1234567', '1', '04/09/25', '150.00', '', '850'], ['05/09/25', 'Salary', '2', '05/09/25', '', '1,000.00', '1850']], 'HDFC');
assert.deepEqual(hdfc.txns.map(t => [t.debit, t.credit]), [[150, 0], [0, 1000]]);

const card = C.parseRows([['Date', 'Transaction Details', 'Amount'], ['01/09/2025', 'Fuel', '500.00'], ['02/09/2025', 'Payment received', '500.00 Cr']], 'Credit card');
assert.deepEqual(card.txns.map(t => [t.debit, t.credit]), [[500, 0], [0, 500]]);

const sheet = C.parseRows([['Txn Date', 'Description', 'Account', 'Debit', 'Credit', 'Justified Amount'], ['28-Jun-2025', 'Dinner', 'Liesure', 500, '', 200]], 'SBI');
assert.equal(sheet.txns[0].category, 'Leisure');
const s = C.summarise(sheet.txns, '2025-06');
assert.deepEqual([s.totalDebit, s.totalExpense], [500, 200]);

assert.equal(C.ruleKey('UPI-CAFE-1234567'), C.ruleKey('UPI-CAFE-7654321'));
const a = { source: 'SBI', date: '2025-09-04', debit: 150 }, b = { source: 'UPI', date: '2025-09-04', debit: 150 };
assert.equal(C.possibleDuplicate(a, [a, b]), b);
assert.ok(C.parseRows([['nothing']], 'SBI').error);
const F = require('../formats.js');
const rows = [['Mr. TEST USER', 'State Bank of India'], ['Date', 'Details', 'Ref No/Cheque No', 'Debit', 'Credit', 'Balance'],
  ['03/11/2026', ' WDL TFR   UPI/DR/111111111111/TEST CAF/BARB/abc\r\n 123/Lunch   0000000000000 AT 00000 SOMEWHERE', '', '253.00', '', '747.00'],
  ['04/11/2026', ' DEP TFR   UPI/CR/222222222222/A FRIEND/HDFC/x@y/NO R   0000000000000 AT 00000 SOMEWHERE', '', '', '100.00', '847.00'],
  ['', '', '', '', '', ''], ['Brought Forward', 'Dr Count', 'Cr Count', 'Total Debits (Rs)', 'Total Credits (Rs)', 'Closing Balance'],
  ['1,000.00CR', '1', '1', '253.00', '100.00', '847.00CR']];
const st = C.readStatement(rows);
assert.equal(st.format.id, 'SBI');
assert.deepEqual(st.txns.map(t => [t.date, t.description, t.debit, t.credit]),
  [['2026-11-03', 'UPI TEST CAF - Lunch', 253, 0], ['2026-11-04', 'UPI A FRIEND', 0, 100]]);
assert.equal(st.matches, true);
assert.equal(C.readStatement([['Date', 'Narration', 'Withdrawal Amt.']]), null);
assert.equal(F.length, 1);
console.log('all tests passed');
