// Pure logic: parsing statements and summarising. No DOM here, so it can be tested with node.
(function (root) {
  const FORMATS = typeof module !== 'undefined' ? require('./formats.js') : root.FORMATS;
  const DEFAULT_CATEGORIES = ['Danger', 'Leisure', 'Social Life', 'Office Food', 'Uber/OLA', 'Petrol',
    'UPI Lite', 'Bills', 'Family Expenses', 'Necessity', 'Self Investment', 'Unaccounted'];
  const NOT_EXPENSE = 'Not an expense';
  const INVESTMENT = 'Investment';
  // Built-in choices that never add to the expense total.
  const NOT_COUNTED = [NOT_EXPENSE, INVESTMENT];
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  function iso(y, m, d) {
    if (y < 100) y += 2000;
    const t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return t.toISOString().slice(0, 10);
  }
  // Indian statements are day-first.
  function parseDate(v) {
    if (typeof v === 'number') {
      if (v < 30000 || v > 80000) return null;
      return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10);
    }
    const s = String(v ?? '').trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/ .]([A-Za-z]{3,9})[-\/ .,]+(\d{2,4})/))) {
      const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
      return mo ? iso(+m[3], mo, +m[1]) : null;
    }
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) return iso(+m[3], +m[2], +m[1]);
    return null;
  }
  function parseAmount(v) {
    if (typeof v === 'number') return v;
    const s = String(v ?? '').replace(/₹|rs\.?|inr|,|\s/gi, '').replace(/(cr|dr)\.?$/i, '');
    return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : 0;
  }

  function findColumns(row) {
    const h = row.map(c => String(c ?? '').trim().toLowerCase());
    const find = (...res) => { for (const re of res) { const i = h.findIndex(x => re.test(x)); if (i >= 0) return i; } return -1; };
    const c = {
      date: find(/^(txn|tran|transaction) ?date/, /^date/, /date/),
      desc: find(/narration|description|particulars/, /details|remarks|merchant|payee/),
      debit: find(/^debit|withdrawal/),
      credit: find(/^credit|deposit/),
      amount: find(/^amount/, /amount \(/),
      type: find(/^(type|dr ?\/ ?cr|cr ?\/ ?dr|debit\/credit)/),
      category: find(/^(account|category)$/),
      share: find(/justified amount|my share/),
      ref: find(/ref|chq|cheque/),
      balance: find(/balance/),
    };
    return c.date >= 0 && c.desc >= 0 && (c.debit >= 0 || c.amount >= 0) ? c : null;
  }

  // rows: array of arrays from a sheet. isCard: a single positive amount means money spent.
  function parseRows(rows, source) {
    let cols = null, start = 0;
    for (let i = 0; i < Math.min(rows.length, 60) && !cols; i++) { cols = findColumns(rows[i] || []); start = i + 1; }
    if (!cols) return { error: 'No header row found. It needs a date, a description and a debit or amount column.', txns: [] };
    const txns = [], seen = {};
    for (const r of rows.slice(start)) {
      const date = parseDate(r[cols.date]);
      if (!date) continue;
      let debit = 0, credit = 0;
      if (cols.debit >= 0) {
        debit = Math.abs(parseAmount(r[cols.debit]));
        credit = cols.credit >= 0 ? Math.abs(parseAmount(r[cols.credit])) : 0;
      } else {
        const a = parseAmount(r[cols.amount]);
        const mark = String(r[cols.amount]) + ' ' + (cols.type >= 0 ? r[cols.type] : '');
        if (/\bcr(edit)?\b|\d\s*cr\.?\s/i.test(mark) || a < 0) credit = Math.abs(a); else debit = a;
      }
      if (!debit && !credit) continue;
      const description = String(r[cols.desc] ?? '').trim();
      const base = [source, date, description, debit, credit,
        cols.ref >= 0 ? r[cols.ref] : '', cols.balance >= 0 ? r[cols.balance] : ''].join('|');
      seen[base] = (seen[base] || 0) + 1;
      const t = { id: base + '|' + seen[base], source, date, description, debit, credit };
      if (cols.category >= 0 && String(r[cols.category] ?? '').trim()) t.category = String(r[cols.category]).trim().replace(/^liesure$/i, 'Leisure');
      if (cols.share >= 0 && String(r[cols.share] ?? '').trim() !== '') t.share = parseAmount(r[cols.share]);
      txns.push(t);
    }
    return { txns };
  }

  function detectFormat(rows) {
    const top = rows.slice(0, 60).map(r => (r || []).map(c => String(c ?? '').trim()));
    return FORMATS.find(f => top.some(r => f.header.every((h, i) => (r[i] || '').toLowerCase() === h)) &&
      top.some(r => r.some(c => f.marker.test(c)))) || null;
  }

  // Recognise the statement, read it, and check the result against its printed totals.
  function readStatement(rows) {
    const format = detectFormat(rows);
    if (!format) return null;
    const { txns, error } = parseRows(rows, format.source ? format.source(rows) : format.id);
    const month = format.month && format.month(rows);
    for (const t of txns) {
      t.description = format.clean(t.description, rows);
      if (month) t.month = month;
    }
    const printed = format.totals(rows);
    const sum = key => txns.reduce((a, t) => a + t[key], 0);
    const matches = printed && ['debit', 'credit'].every(k => Math.abs(sum(k) - parseAmount(printed[k])) < 0.01);
    // A file is imported only if every check passes, so a changed layout can't slip in half read.
    const problem = !txns.length ? 'no transactions could be read from it'
      : format.month && !month ? 'its statement date is missing'
      : !printed ? "the statement's totals section is missing"
      : !matches ? 'the transactions read do not add up to the totals printed in it' : null;
    return { format, txns, problem };
  }

  // For banks whose download is plain text rather than a sheet.
  function textRows(text) {
    for (const f of FORMATS) { const rows = f.fromText && f.fromText(text); if (rows) return rows; }
    return null;
  }

  // Same payee gives the same key even though reference numbers differ.
  const letters = s => s.replace(/\d+/g, '').replace(/[^a-z@]+/g, ' ').trim();
  // If dropping the reference number leaves nothing (one long code), use the letters before its first digit.
  const ruleKey = d => {
    const s = String(d).toLowerCase();
    return letters(s.replace(/\S*\d{4,}\S*?(?=[-\/ ]|$)/g, '')) || letters(s.split(/\d/)[0]);
  };

  const looksLikeTransfer = d => /own account|credit ?card|cc ?(bill|payment)|cred ?club|billdesk.*card|payment received|autopay.*card/i.test(d);

  // Money moved between your own accounts, and payments of a card whose statement is here, are not expenses.
  function markTransfers(txns) {
    const cards = new Set(txns.map(t => (t.source.match(/card (\d{4})$/) || [])[1]).filter(Boolean));
    let marked = 0;
    for (const t of txns) {
      if (t.category || !t.debit) continue;
      const bill = t.description.match(/^Credit card bill payment (\d{4})$/);
      if (t.description.startsWith('Transfer to own account') || (bill && cards.has(bill[1]))) { t.category = NOT_EXPENSE; marked++; }
    }
    return marked;
  }

  // SIPs through HDFC InvestNow are investments. Each is tagged once, so a later change by hand stays.
  function markInvestments(txns) {
    let marked = 0;
    for (const t of txns) {
      if (t.sip || !t.debit || !/^INVESTNOW/i.test(t.description)) continue;
      t.sip = true; t.category = INVESTMENT; marked++;
    }
    return marked;
  }

  // Money coming in that may be a cancelled purchase: anything on a card except the bill payment,
  // and bank credits that say so or come from someone you also paid. You confirm each one.
  const payee = d => ruleKey(String(d).split(' - ')[0]);
  function refundCandidate(t, all) {
    if (!t.credit || t.debit || /own account|credit card (bill )?payment|payment received/i.test(t.description)) return false;
    if (/ card( |$)/.test(t.source) || /refu|revers|cancel/i.test(t.description)) return true;
    return all.some(o => o.debit && o.source === t.source && payee(o.description) === payee(t.description));
  }

  // Earlier payments to the same payee that are big enough to be what was refunded, closest amount first.
  const purchasesFor = (r, all) => all.filter(o => o.source === r.source && o.debit >= r.credit && o.date <= r.date &&
    payee(o.description) === payee(r.description)).sort((a, b) => a.debit - b.debit).slice(0, 3);

  // Add up approved months for one year: a row per category, a column per month.
  function yearly(months, year) {
    const keys = Object.keys(months).filter(k => k.startsWith(year + '-')).sort();
    const byCategory = {};
    keys.forEach((k, i) => {
      for (const [c, v] of Object.entries(months[k].byCategory)) (byCategory[c] = byCategory[c] || keys.map(() => 0))[i] = v;
    });
    return { keys, byCategory, totals: keys.map(k => months[k].totalExpense), invested: keys.map(k => months[k].invested || 0) };
  }

  // Your own rules: a name beginning with this text goes to that category. The longest match wins.
  const nameOf = d => String(d).replace(/^UPI[- ]+/i, '').trim().toLowerCase();
  function applyPatterns(txns, patterns) {
    const ordered = [...patterns].sort((a, b) => b.text.length - a.text.length);
    let sorted = 0;
    for (const t of txns) {
      if (t.category || !t.debit) continue;
      const hit = ordered.find(p => nameOf(t.description).startsWith(nameOf(p.text)));
      if (hit) { t.category = hit.category; sorted++; }
    }
    return sorted;
  }

  const spent = t => t.share ?? t.debit;

  const shift = (month, by) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); };
  // A month runs from the 21st to the 20th, like the card cycle: 21 Nov to 20 Dec is December.
  const cycleOf = date => +date.slice(8, 10) > 20 ? shift(date.slice(0, 7), 1) : date.slice(0, 7);
  // Card entries count in their statement's month, everything else by date.
  const monthOf = t => t.month || cycleOf(t.date);

  function summarise(txns, month) {
    const month_ = txns.filter(t => monthOf(t) === month);
    const inMonth = month_.filter(t => t.debit > 0);
    const byCategory = {};
    let totalDebit = 0, totalExpense = 0, invested = 0, pending = 0;
    for (const t of inMonth) {
      totalDebit += t.debit;
      if (!t.category) { pending++; continue; }
      if (t.category === INVESTMENT) invested += spent(t);
      if (NOT_COUNTED.includes(t.category)) continue;
      byCategory[t.category] = (byCategory[t.category] || 0) + spent(t);
      totalExpense += spent(t);
    }
    let refunded = 0;
    for (const t of month_) {
      if (!refundCandidate(t, txns)) continue;
      if (!t.category) { pending++; continue; }
      if (t.category === INVESTMENT) invested -= t.credit;
      if (NOT_COUNTED.includes(t.category)) continue;
      byCategory[t.category] = (byCategory[t.category] || 0) - t.credit;
      totalExpense -= t.credit;
      refunded += t.credit;
    }
    return { byCategory, totalDebit, totalExpense, invested, refunded, pending };
  }

  const api = { DEFAULT_CATEGORIES, NOT_EXPENSE, INVESTMENT, NOT_COUNTED, parseDate, parseAmount, parseRows, detectFormat, readStatement, textRows, ruleKey, looksLikeTransfer, markTransfers, markInvestments, refundCandidate, purchasesFor, applyPatterns, yearly, shift, cycleOf, monthOf, spent, summarise };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
