// One entry per statement layout the app recognises. Add a bank by adding an entry.
(function (root) {
  const cells = row => (row || []).map(c => String(c ?? '').trim());

  const FORMATS = [{
    id: 'SBI',
    name: 'SBI account statement',
    header: ['date', 'details', 'ref no/cheque no', 'debit', 'credit', 'balance'],
    marker: /state bank of india|SBIN0/i,
    // "WDL TFR UPI/DR/<ref>/<payee>/<bank>/<upi id>/<note> <code> AT <branch>", wrapped at a fixed width.
    clean(details) {
      const text = details.replace(/\r?\n ?/g, '').replace(/\s+/g, ' ').trim()
        .replace(/^(WDL|DEP) TFR /, '').replace(/ \d{10,} AT \d+ .*$/, '');
      const upi = text.match(/^UPI\/(?:DR|CR)\/\d+\/([^/]*)\/[^/]*\/[^/]*(?:\/(.*))?$/);
      if (!upi) return text;
      const note = (upi[2] || '').trim();
      return 'UPI ' + upi[1].trim() + (note && !/^(NO R|UPI|Pay$)/i.test(note) ? ' - ' + note : '');
    },
    // The statement prints its own totals, so the import can be checked against them.
    totals(rows) {
      const i = rows.findIndex(r => cells(r).some(c => /^Total Debits/i.test(c)));
      if (i < 0 || !rows[i + 1]) return null;
      const at = re => rows[i + 1][cells(rows[i]).findIndex(c => re.test(c))];
      return { debit: at(/^Total Debits/i), credit: at(/^Total Credits/i) };
    },
  }];

  if (typeof module !== 'undefined') module.exports = FORMATS; else root.FORMATS = FORMATS;
})(this);
