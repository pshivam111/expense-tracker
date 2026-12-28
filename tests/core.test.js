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
const s = C.summarise(sheet.txns, '2025-07');
assert.deepEqual(['2026-11-21', '2026-12-20', '2026-12-21'].map(C.cycleOf), ['2026-12', '2026-12', '2027-01']);
assert.deepEqual([s.totalDebit, s.totalExpense], [500, 200]);

assert.equal(C.ruleKey('UPI-CAFE-1234567'), C.ruleKey('UPI-CAFE-7654321'));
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
assert.equal(st.problem, null);
assert.match(C.readStatement(rows.slice(0, -2)).problem, /totals section is missing/);
assert.match(C.readStatement(rows.filter((r, i) => i !== 2)).problem, /do not add up/);
assert.match(C.readStatement(rows.slice(0, 2)).problem, /no transactions/);
assert.equal(C.readStatement([['Date', 'Narration', 'Withdrawal Amt.']]), null);
const line = (...c) => [8, 40, 16, 8, 18, 18, 18].map((w, i) => (c[i] || '').padEnd(w)).join('  ');
const dash = line(...[8, 40, 16, 8, 18, 18, 18].map(w => '-'.repeat(w)));
const txt = ['HDFC BANK Ltd.', 'MR      TEST USER', dash, line('Date', 'Narration', 'Chq./Ref.No.'), dash, '',
  line('02/12/26', 'UPI-TEST  USER-****ABCD@UPI-SBIN00005', '1', '02/12/26', '     4,000.00', '', '6,000.00'),
  line('', '17-111111111111-MONTHLY EXPENSES'),
  line('08/12/26', 'IB BILLPAY DR-HDFC97-000000XXXX1234', '2', '08/12/26', '     1,000.00', '', '5,000.00'),
  line('09/12/26', 'NEFT CR-SOMEONE', '3', '09/12/26', '', '      500.00', '5,500.00'),
  '', '********  ****', ' STATEMENT SUMMARY  :-', '  Opening Balance   Debits   Credits   Closing Bal', '  10,000.00   5,000.00   500.00   5,500.00'].join('\r\n');
const h = C.readStatement(C.textRows(txt));
assert.equal(h.format.id, 'HDFC');
assert.deepEqual(h.txns.map(t => [t.description, t.debit, t.credit]), [['Transfer to own account - MONTHLY EXPENSES', 4000, 0],
  ['Credit card bill payment 1234', 1000, 0], ['NEFT CR-SOMEONE', 0, 500]]);
assert.equal(h.problem, null);
assert.equal(C.textRows('some other file'), null);
const cardTxt = ['Name~|~TEST USER ,,,', 'Opening Bal~|~-~|~Payment / Credit~|~+~|~Purchases / Debits~|~+~|~Finance Charges~|~=~|~Total Dues ,,,',
  '100.00~|~-~|~100.00~|~+~|~1,250.00~|~+~|~0.00~|~=~|~1,250,,,', 'Card No: 0000 0000 XXXX 9999 ,,,', 'Statement Date~|~20/12/2026 ,,,',
  'Transaction type~|~Primary / Addon Customer Name~|~DATE~|~Description~|~AMT~|~Debit /Credit~|~REWARDS~|~,,,',
  'Domestic~|~TEST USER ~|~20/11/2026 09:28:35~|~TEST SHOP PUNE ~|~1,250.00~|~~|~+ 4~|~,,,',
  'Domestic~|~TEST USER ~|~21/11/2026 10:00:00~|~CREDIT CARD PAYMENT Net Banking (Ref# 0001)~|~100.00~|~Cr~|~~|~,,,', 'HDFC Bank Cards Division'].join('\r\n');
const k = C.readStatement(C.textRows(cardTxt));
assert.equal(k.format.id, 'HDFC card');
assert.deepEqual(k.txns.map(t => [t.source, t.description, t.debit, t.credit]),
  [['HDFC card 9999', 'TEST SHOP PUNE', 1250, 0], ['HDFC card 9999', 'CREDIT CARD PAYMENT Net Banking', 0, 100]]);
assert.equal(k.problem, null);
assert.deepEqual(k.txns.map(C.monthOf), ['2026-12', '2026-12']);
assert.match(C.readStatement(C.textRows(cardTxt.replace('Statement Date', 'Date'))).problem, /statement date/);
assert.equal(F.length, 3);
const own = C.readStatement([['Mr. TEST  USER\r\nx@example.com', 'State Bank of India'], rows[1],
  ['05/11/2026', ' WDL TFR   UPI/DR/333333333333/TEST U/HDFC/x@y/NO R   0000000000000 AT 00000 SOMEWHERE', '', '10.00', '', '1.00'],
  ['05/11/2026', ' WDL TFR   UPI/DR/444444444444/TEST SHOP/HDFC/x@y/NO R   0000000000000 AT 00000 SOMEWHERE', '', '20.00', '', '2.00']]).txns;
const all = [...own, ...h.txns, ...k.txns, { source: 'HDFC', description: 'Credit card bill payment 9999', debit: 5 }];
assert.equal(C.markTransfers(all), 3);
assert.deepEqual(all.filter(t => t.category === C.NOT_EXPENSE).map(t => t.description),
  ['Transfer to own account', 'Transfer to own account - MONTHLY EXPENSES', 'Credit card bill payment 9999']);
const money = [{ source: 'HDFC card 9999', date: '2026-12-01', description: 'RAIL', debit: 1000, credit: 0, category: 'Bills' },
  { source: 'HDFC card 9999', date: '2026-12-02', description: 'RAIL', debit: 0, credit: 900, category: 'Bills' },
  { source: 'HDFC card 9999', date: '2026-12-03', description: 'CREDIT CARD PAYMENT Net Banking', debit: 0, credit: 500 },
  { source: 'SBI', date: '2026-12-04', description: 'UPI A FRIEND', debit: 0, credit: 50 }];
assert.deepEqual(money.map(t => C.refundCandidate(t, money)), [false, true, false, false]);
const net = C.summarise(money, '2026-12');

assert.deepEqual([net.totalExpense, net.byCategory.Bills, net.refunded, net.pending], [100, 100, 900, 0]);
assert.deepEqual(C.purchasesFor(money[1], money), [money[0]]);
const y = C.yearly({ '2026-02': { byCategory: { Petrol: 5 }, totalExpense: 5 }, '2026-01': { byCategory: { Bills: 10 }, totalExpense: 10 }, '2025-01': { byCategory: {}, totalExpense: 0 } }, '2026');
assert.deepEqual(y, { keys: ['2026-01', '2026-02'], byCategory: { Bills: [10, 0], Petrol: [0, 5] }, totals: [10, 5], invested: [0, 0] });
const L = require('../labels.js');
const guess = d => C.labelFor(d, L);
assert.deepEqual(['UPI MSRTC', 'INDIAN RAILWAYS SERVIC ENEW DELHI', 'UPI Indian R', 'UPI SOMEONE - Uber', 'UPI AIRTEL - Metro', 'UPI AIRTEL', 'UPI-Some Restaura nt', 'UPI-Make My Trip'].map(guess),
  ['Bus', 'Train', 'Train', 'Cab', 'Metro', 'Phone and internet', 'Food', 'Travel booking']);
assert.deepEqual(['UPI A BUSINESS', 'UPI AUTOPAY', 'UPI KOLAR', 'UPI A PERSON'].map(guess), [null, null, null, null]);
const two = [{ id: 1, date: '2026-12-01', source: 'SBI', description: 'UPI MSRTC', debit: 100, credit: 0 },
  { id: 2, date: '2026-12-02', source: 'SBI', description: 'UPI A PERSON', debit: 50, credit: 0 },
  { id: 3, date: '2026-12-03', source: 'SBI', description: 'UPI B PERSON', debit: 30, credit: 0 },
  { id: 4, date: '2026-12-04', source: 'SBI', description: 'UPI MSRTC', debit: 0, credit: 40 }];
const labels = [{ name: 'Bus', words: ['msrtc'], category: '' }, { name: 'Food', words: [], category: 'Office Food' }];
assert.equal(C.autoLabel(two, { labels, learned: { 'upi a person': 'Food', 'upi b person': 'Gone' }, rules: {} }), 2);
assert.deepEqual(two.map(t => t.label), ['Bus', 'Food', undefined, undefined], 'refunds are not labelled automatically');
let sum = C.summarise(two, '2026-12', labels);
assert.deepEqual([sum.pending, sum.ungrouped, sum.byCategory], [3, ['Bus'], { 'Office Food': 50 }]);
labels[0].category = 'Travel'; two[3].label = 'Bus'; two[2].category = 'Bills';
sum = C.summarise(two, '2026-12', labels);
assert.deepEqual([sum.pending, sum.byCategory, sum.byLabel.Travel, sum.refunded], [0, { Travel: 60, 'Office Food': 50, Bills: 30 }, { Bus: 60 }, 40]);
two[0].category = 'Leisure';
assert.equal(C.categoryOf(two[0], labels), 'Leisure', 'an entry can be an exception to its label');
const sip = [{ description: 'INVESTNOWIP_X000000001_100000001', date: '2026-12-07', source: 'HDFC', debit: 5000, credit: 0, category: 'Self Investment' },
  { description: 'UPI TEST SHOP', date: '2026-12-07', source: 'HDFC', debit: 100, credit: 0, category: 'Bills' }];
assert.equal(C.markInvestments(sip), 1);
const inv = C.summarise(sip, '2026-12');
assert.deepEqual([inv.totalExpense, inv.invested, inv.byCategory], [100, 5000, { Bills: 100 }]);
sip[0].category = 'Self Investment';
assert.equal(C.markInvestments(sip), 0, 'a change by hand stays');
assert.equal(C.ruleKey('INVESTNOWIP_X000000001_1'), C.ruleKey('INVESTNOWIP_X000000002_2'));
assert.notEqual(C.ruleKey('INVESTNOWIP_X000000001_1'), '');
console.log('all tests passed');
