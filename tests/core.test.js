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
console.log('all tests passed');
