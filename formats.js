// One entry per statement layout the app recognises. Add a bank by adding an entry.
(function (root) {
  const cells = row => (row || []).map(c => String(c ?? '').trim());

  const HDFC_HEADER = ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'];

  // HDFC's text download is a fixed-width table. The dashed line under the header gives the column positions.
  function hdfcText(text) {
    if (!/HDFC BANK/i.test(text) || !/Chq\.\/Ref\.No\./.test(text)) return null;
    const lines = text.split(/\r?\n/);
    const holder = lines.map(l => l.match(/^(?:MR|MRS|MS|MISS)\.? +(.+?)(?: {3,}|$)/)).find(Boolean);
    const rows = [['HDFC BANK', holder ? holder[1] : ''], HDFC_HEADER];
    let starts = null, inTable = false, last = null;
    lines.forEach((line, i) => {
      if (/^-{6,} +-{10,}/.test(line)) {
        starts = [...line.matchAll(/-+/g)].map(m => m.index);
        inTable = !/^Date/.test(lines[i + 1] || '');
        return;
      }
      if (/^\*{6,}|HDFC BANK/i.test(line)) inTable = false;
      if (!inTable || !line.trim()) return;
      const cell = starts.map((s, n) => line.slice(s, starts[n + 1]).trim());
      if (/^\d\d\/\d\d\/\d\d/.test(cell[0])) rows.push(last = cell);
      else if (last && !cell[0] && cell.slice(2).every(c => !c)) last[1] += cell[1];
    });
    const s = lines.findIndex(l => /Opening Balance +Debits +Credits/i.test(l));
    const figures = s < 0 ? null : lines.slice(s + 1).find(l => l.trim());
    if (figures) rows.push(['Summary'].concat(figures.trim().split(/ +/)));
    return rows;
  }

  const CARD_HEADER = ['Date', 'Description', 'Amount', 'Type', 'Ref'];

  // HDFC's card download is named .csv but separates its fields with ~|~ and does not quote amounts.
  function hdfcCardText(text) {
    if (!/HDFC Bank Cards/i.test(text) || !text.includes('~|~')) return null;
    const lines = text.split(/\r?\n/).map(l => l.replace(/[,\s]+$/, '').split('~|~').map(c => c.trim()));
    const card = text.match(/Card No:[\dX ]*(\d{4})/i);
    const stated = text.match(/Statement Date~\|~(\d\d)\/(\d\d)\/(\d{4})/i);
    const rows = [['HDFC Bank Cards', card ? card[1] : '', stated ? stated[3] + '-' + stated[2] : ''], CARD_HEADER];
    let columns = null;
    lines.forEach((cell, i) => {
      if (cell.includes('DATE') && cell.includes('AMT')) columns = ['DATE', 'Description', 'AMT', 'Debit /Credit'].map(n => cell.indexOf(n));
      else if (columns && /^\d\d\/\d\d\/\d{4}/.test(cell[columns[0]] || '')) rows.push([...columns.map(c => cell[c]), cell[columns[0]]]);
      // Account summary: opening balance - credits + purchases + charges = total due.
      if (/^Opening Bal$/i.test(cell[0]) && cell.includes('Purchases / Debits')) {
        const figures = lines[i + 1];
        rows.push(['Summary', figures[cell.indexOf('Purchases / Debits')], figures[cell.indexOf('Payment / Credit')], figures[cell.indexOf('Finance Charges')]]);
      }
    });
    return rows;
  }

  const squash = s => String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();
  // Banks cut long names short ("TEST USE" for TEST USER), so accept the start of the holder's name if it has two words.
  const isHolder = (payee, holder) => {
    const p = squash(payee);
    return p.includes(' ') && squash(holder).startsWith(p);
  };
  const OWN = 'Transfer to own account';

  const FORMATS = [{
    id: 'SBI',
    name: 'SBI account statement',
    header: ['date', 'details', 'ref no/cheque no', 'debit', 'credit', 'balance'],
    marker: /state bank of india|SBIN0/i,
    // "WDL TFR UPI/DR/<ref>/<payee>/<bank>/<upi id>/<note> <code> AT <branch>", wrapped at a fixed width.
    clean(details, rows) {
      const text = details.replace(/\r?\n ?/g, '').replace(/\s+/g, ' ').trim()
        .replace(/^(WDL|DEP) TFR /, '').replace(/ \d{10,} AT \d+ .*$/, '');
      const upi = text.match(/^UPI\/(?:DR|CR)\/\d+\/([^/]*)\/[^/]*\/[^/]*(?:\/(.*))?$/);
      if (!upi) return text;
      const note = (upi[2] || '').trim();
      const holder = (rows.slice(0, 5).map(r => String((r || [])[0] || '').match(/^(?:Mr|Mrs|Ms|Miss)\.? +([^\r\n]+)/i)).find(Boolean) || [])[1];
      return (isHolder(upi[1], holder) ? OWN : 'UPI ' + upi[1].trim()) + (note && !/^(NO R|UPI|Pay$)/i.test(note) ? ' - ' + note : '');
    },
    // The statement prints its own totals, so the import can be checked against them.
    totals(rows) {
      const i = rows.findIndex(r => cells(r).some(c => /^Total Debits/i.test(c)));
      if (i < 0 || !rows[i + 1]) return null;
      const at = re => rows[i + 1][cells(rows[i]).findIndex(c => re.test(c))];
      return { debit: at(/^Total Debits/i), credit: at(/^Total Credits/i) };
    },
  }, {
    id: 'HDFC',
    name: 'HDFC account statement',
    header: HDFC_HEADER.map(h => h.toLowerCase()),
    marker: /HDFC BANK/i,
    fromText: hdfcText,
    clean(narration, rows) {
      const text = narration.replace(/\s+/g, ' ').trim();
      if (/^IB BILLPAY DR-/i.test(text)) return 'Credit card bill payment ' + text.slice(-4);
      const upi = text.match(/^UPI-(.*?)-[^-]*@[^-]*-[A-Z]{4}0[A-Z0-9]+-\d+-(.*)$/i);
      if (!upi) return text;
      const payee = upi[1].trim(), note = /^(NO REMA|PAY$|UPI)/i.test(upi[2]) ? '' : upi[2].trim();
      const holder = (rows[0] || [])[1];
      const who = isHolder(payee, holder) ? OWN : 'UPI ' + payee;
      return who + (note ? ' - ' + note : '');
    },
    totals(rows) {
      const r = rows.find(x => x && x[0] === 'Summary');
      return r ? { debit: r[2], credit: r[3] } : null;
    },
  }, {
    id: 'HDFC card',
    name: 'HDFC credit card statement',
    header: CARD_HEADER.map(h => h.toLowerCase()),
    marker: /HDFC Bank Cards/i,
    fromText: hdfcCardText,
    // The last four digits keep two cards apart.
    source: rows => ('HDFC card ' + rows[0][1]).trim(),
    // Card purchases count in the month the statement is dated, so none arrive after that month is closed.
    month: rows => rows[0][2] || null,
    clean: d => d.replace(/\s*\(Ref#[^)]*\)/i, '').replace(/\s+/g, ' ').trim(),
    totals(rows) {
      const r = rows.find(x => x && x[0] === 'Summary');
      return r ? { debit: r[1], credit: r[2] } : null;
    },
  }];

  if (typeof module !== 'undefined') module.exports = FORMATS; else root.FORMATS = FORMATS;
})(this);
