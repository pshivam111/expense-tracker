(function () {
  const { DEFAULT_CATEGORIES, NOT_EXPENSE, NOT_COUNTED, readStatement, textRows, ruleKey, looksLikeTransfer, markTransfers, markInvestments, refundCandidate, purchasesFor, applyPatterns, yearly, shift, cycleOf, monthOf, spent, summarise } = Core;
  const KEY = 'expense-tracker-v1';
  const fresh = () => ({ categories: [...DEFAULT_CATEGORIES], txns: [], rules: {}, patterns: [], months: {} });
  let state = fresh();
  try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) {}
  let tab = 'import', history = [];

  const openOnes = () => state.txns.filter(t => !locked(t));
  const stamp = () => JSON.stringify([state.categories, state.rules, state.patterns, state.months, state.txns]);
  // Add months and entries that the file has and this browser lacks.
  function absorb({ months, txns }) {
    state.months = { ...months, ...state.months };
    const ids = new Set(state.txns.map(t => t.id));
    state.txns.push(...(txns || []).filter(t => !ids.has(t.id)));
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  const $ = id => document.getElementById(id);
  const view = $('view');
  const rupees = n => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const say = text => { $('msg').textContent = text; };
  function save() {
    const now = stamp();
    if (now !== saved) { saved = now; state.changedAt = Date.now(); file.write(); }
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { say('Could not save in this browser. Download a backup from Categories.'); }
  }
  let saved = stamp();
  // Tag SIPs already here. Not a change you made, so it must not make this copy look newer than the file.
  function tidy() {
    state.categories = state.categories.filter(c => !NOT_COUNTED.includes(c));
    markInvestments(openOnes());
    if (stamp() === saved) return;
    saved = stamp(); file.write();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  const file = dataFile({
    absorb,
    get: () => state,
    // Only classifications come from the file; the transactions in this browser stay.
    set: ({ categories, rules, patterns, months, txns, changedAt }) => {
      Object.assign(state, { categories, rules, changedAt, setupDone: true, patterns: patterns || state.patterns, months: { ...state.months, ...months } }); history = [];
      // The file's version of an open entry carries your latest sorting.
      const fromFile = new Map((txns || []).map(t => [t.id, t]));
      state.txns = state.txns.map(t => !locked(t) && fromFile.get(t.id) || t);
      absorb({ txns });
      for (const t of state.txns) {
        if (locked(t)) continue;
        if (t.category && !NOT_COUNTED.includes(t.category) && !categories.includes(t.category)) delete t.category;
        if (!t.category && t.debit && rules[ruleKey(t.description)]) t.category = rules[ruleKey(t.description)];
      }
      saved = stamp();
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    },
    say,
    changed: () => { tidy(); render(); },
  });
  function el(tag, props = {}, ...kids) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids.filter(k => k !== null && k !== false));
    return e;
  }
  const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });
  const month = () => $('month').value;
  const monthTxns = () => state.txns.filter(t => monthOf(t) === month());
  const locked = t => !!state.months[monthOf(t)];
  const pendingTxns = () => state.months[month()] ? [] : monthTxns().filter(t => !t.category && (t.debit > 0 || refundCandidate(t, state.txns))).sort((a, b) => a.date.localeCompare(b.date));
  const addCategory = name => { if (name && !NOT_COUNTED.includes(name) && !state.categories.includes(name)) state.categories.push(name); };

  function progress(left) {
    const total = monthTxns().filter(t => t.debit > 0 || refundCandidate(t, state.txns)).length;
    return el('div', { className: 'progress' },
      el('progress', { max: total, value: total - left }),
      el('span', { className: 'muted', textContent: `${total - left} of ${total} sorted` }));
  }

  function newCategory() {
    const name = el('input', { placeholder: 'New category' });
    const form = el('form', { className: 'row' }, name, el('button', { textContent: '+ Add category' }));
    form.onsubmit = e => { e.preventDefault(); addCategory(name.value.trim()); save(); render(); };
    return form;
  }

  async function importFiles(files) {
    const notes = [], rejected = [];
    let late = 0;
    for (const file of files) {
      try {
        // raw: keep text as written, otherwise 04/09/2025 is read month-first.
        const text = /\.(txt|csv)$/i.test(file.name) ? textRows(await file.text()) : null;
        const book = text ? null : XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true });
        const sheets = text ? [text] : book.SheetNames.map(n => XLSX.utils.sheet_to_json(book.Sheets[n], { header: 1, raw: true, defval: '' }));
        let recognised = false;
        for (const rows of sheets) {
          const res = readStatement(rows);
          if (!res) continue;
          recognised = true;
          if (res.problem) { rejected.push(`${file.name} (${res.format.name}): ${res.problem}.`); continue; }
          const ids = new Set(state.txns.map(t => t.id));
          let added = 0;
          for (const t of res.txns) {
            if (ids.has(t.id)) {
              const old = state.txns.find(x => x.id === t.id);
              if (t.month && !locked(old) && !locked(t)) old.month = t.month;
              continue;
            }
            if (locked(t)) { late++; continue; }
            state.txns.push(t); added++;
          }
          notes.push(`${file.name}: ${res.format.name}. ${added} added, ${res.txns.length - added} already there. Totals match the statement.`);
        }
        if (!recognised) rejected.push(`${file.name}: it does not match any supported format.`);
      } catch (e) {
        rejected.push(`${file.name}: it could not be opened (${e.message}). If it has a password, save a copy without one.`);
      }
    }
    if (late) notes.push(`${late} entries were left out because their month is already approved.`);
    const sips = markInvestments(openOnes());
    if (sips) notes.push(`${sips} SIPs tagged as Investment, not counted as expenses.`);
    const marked = markTransfers(openOnes());
    const byRule = applyPatterns(openOnes(), state.patterns);
    if (byRule) notes.push(`${byRule} sorted by your rules.`);
    let learned = 0;
    for (const t of openOnes()) if (!t.category && t.debit && state.rules[ruleKey(t.description)]) { t.category = state.rules[ruleKey(t.description)]; learned++; }
    if (learned) notes.push(`${learned} sorted the way you sorted them before.`);
    if (marked) notes.push(`${marked} transfers to yourself and card bill payments marked "${NOT_EXPENSE}".`);
    const latest = state.txns.map(monthOf).sort().pop();
    if (latest && !monthTxns().length) $('month').value = latest;
    save(); render();
    const refused = rejected.length ? `Not imported, because the file does not meet the matching criteria:\n${rejected.join('\n')}` : '';
    say([...notes, refused].join(' '));
    if (refused) alert(`${refused}\n\nSupported: ${FORMATS.map(f => f.name).join(', ')}.`);
  }

  // First run: confirm the categories before anything else.
  function setup() {
    const list = el('div', { className: 'cats' });
    const choice = (name, checked) => list.append(el('label', {}, el('input', { type: 'checkbox', value: name, checked }), ' ' + name));
    state.categories.forEach(c => choice(c, true));
    const name = el('input', { placeholder: 'Another category' });
    const add = el('form', { className: 'row' }, name, el('button', { textContent: '+ Add' }));
    add.onsubmit = e => {
      e.preventDefault();
      const n = name.value.trim();
      if (n && !NOT_COUNTED.includes(n) && ![...list.querySelectorAll('input')].some(i => i.value === n)) choice(n, true);
      name.value = '';
    };
    view.append(el('h2', { textContent: 'Which categories do you want?' }),
      el('p', { textContent: 'Here are some suggestions. Untick the ones you do not need and add your own. You can change these later.' }),
      list, add, button('Save categories', () => {
        const chosen = [...list.querySelectorAll('input:checked')].map(i => i.value);
        if (!chosen.length) { say('Pick at least one category.'); return; }
        state.txns.forEach(t => { if (!locked(t) && t.category && !NOT_COUNTED.includes(t.category) && !chosen.includes(t.category)) delete t.category; });
        for (const k in state.rules) if (!NOT_COUNTED.includes(state.rules[k]) && !chosen.includes(state.rules[k])) delete state.rules[k];
        state.patterns = state.patterns.filter(p => NOT_COUNTED.includes(p.category) || chosen.includes(p.category));
        state.categories = chosen; state.setupDone = true; save(); render();
      }, 'primary'));
  }

  const views = {
    import() {
      const file = el('input', { type: 'file', multiple: true, accept: '.csv,.xls,.xlsx,.txt' });
      file.onchange = () => importFiles([...file.files]);
      view.append(el('p', { textContent: 'Pick your statement files. The app works out which bank each one is from.' }),
        el('div', { className: 'row' }, file),
        el('p', { className: 'muted', textContent: `Recognised so far: ${FORMATS.map(f => f.name).join(', ')}. Your data stays on this computer.` }));
    },
    sort() {
      const list = pendingTxns(), t = list[0];
      const undo = history.length ? button('Undo last', () => {
        const h = history.pop();
        h.ids.forEach(id => { const x = state.txns.find(y => y.id === id); delete x.category; delete x.share; });
        if (h.rule === undefined) delete state.rules[h.key]; else state.rules[h.key] = h.rule;
        save(); render();
      }) : null;
      const key = t && ruleKey(t.description);
      if (state.months[month()]) { view.append(el('p', { textContent: 'This month is approved and locked.' })); return; }
      if (!t) { view.append(el('p', { textContent: monthTxns().length ? 'Everything in this month is sorted.' : 'No entries for this month.' }), undo || ''); return; }
      if (t.credit) {
        const from = purchasesFor(t, state.txns);
        const bought = from.find(o => o.category && !NOT_COUNTED.includes(o.category));
        const choose = category => {
          history.push({ ids: [t.id], key, rule: state.rules[key] });
          t.category = category; save(); render();
        };
        view.append(
          progress(list.length),
          el('div', { className: 'card' },
            el('div', { className: 'amount money-back', textContent: '+ ' + rupees(t.credit) }),
            el('div', { textContent: t.description || '(no description)' }),
            el('div', { className: 'muted', textContent: `${t.date} · ${t.source}` }),
            ...from.map(o => el('div', { textContent: `May be from: ${rupees(o.debit)} on ${o.date} (${o.category || 'not sorted yet'}). You would have paid ${rupees(o.debit - t.credit)} in the end.` })),
            el('p', { className: 'warn', textContent: 'Money back. If you cancelled a purchase, pick its category and it is subtracted there.' })),
          el('div', { className: 'cats' }, ...state.categories.map(c => button(c, () => choose(c), bought && bought.category === c ? 'suggested' : ''))),
          newCategory(),
          el('div', { className: 'row' }, button('Do not subtract (cashback or other)', () => choose(NOT_EXPENSE))),
          undo || '');
        return;
      }
      const share = el('input', { type: 'number', min: 0, step: '0.01', value: t.debit });
      const similar = el('input', { type: 'checkbox', checked: true });
      function assign(category) {
        const same = similar.checked && key ? list.filter(x => x !== t && ruleKey(x.description) === key) : [];
        history.push({ ids: [t, ...same].map(x => x.id), key, rule: state.rules[key] });
        [t, ...same].forEach(x => { x.category = category; });
        const mine = Number(share.value);
        if (share.value !== '' && mine !== t.debit) t.share = mine;
        if (similar.checked && key) state.rules[key] = category;
        save(); render();
      }
      const transfer = looksLikeTransfer(t.description);
      view.append(
        progress(list.length),
        el('div', { className: 'card' },
          el('div', { className: 'amount', textContent: rupees(t.debit) }),
          el('div', { textContent: t.description || '(no description)' }),
          el('div', { className: 'muted', textContent: `${t.date} · ${t.source}` }),
          transfer && el('p', { className: 'warn', textContent: `Looks like a card bill or a transfer to yourself. If you also import where the money was spent, choose "${NOT_EXPENSE}".` })),
        el('div', { className: 'cats' }, ...[...state.categories, ...NOT_COUNTED].map(c =>
          button(c, () => assign(c), transfer && c === NOT_EXPENSE ? 'suggested' : ''))),
        newCategory(),
        el('div', { className: 'row' }, el('label', {}, 'My share ₹ ', share), el('label', {}, similar, ' Same for similar entries')),
        undo || '');
    },
    summary() {
      const approved = state.months[month()];
      const s = approved ? { ...approved, pending: 0 } : summarise(state.txns, month());
      const rows = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]);
      const max = rows.length ? Math.max(rows[0][1], 1) : 1;
      view.append(el('div', { className: 'amount', textContent: rupees(s.totalExpense) }),
        el('p', { className: 'muted', textContent: `Total expense. Total debit ${rupees(s.totalDebit)}, difference ${rupees(s.totalDebit - s.totalExpense)}.${s.refunded ? ` Refunds subtracted: ${rupees(s.refunded)}.` : ''}` }),
        s.invested ? el('p', { textContent: `Invested: ${rupees(s.invested)}, not counted as expense.` }) : '',
        s.pending ? el('p', { className: 'warn', textContent: `${s.pending} entries are not sorted yet.` }) : '',
        el('table', {}, ...rows.map(([c, v]) => {
          const bar = el('div', { className: 'bar' }); bar.style.width = Math.max(v / max * 100, 0) + '%';
          return el('tr', {}, el('td', {}, c, bar), el('td', { className: 'num', textContent: rupees(v) }));
        })));
      if (approved) view.append(el('p', { textContent: `Approved on ${approved.approvedOn}. This month is locked.` }),
        button('Reopen month', () => {
          if (!confirm('Reopen this month? Its saved totals are removed until you approve it again. You need its statements added here.')) return;
          delete state.months[month()]; markInvestments(openOnes()); save(); render();
        }));
      else if (monthTxns().length) view.append(el('div', { className: 'row' }, button('Approve month', () => {
        if (today() <= `${month()}-20`) { say('This month is not over yet. Approve it from the 21st.'); return; }
        if (s.pending) { say('Sort every entry before approving the month.'); return; }
        if (!confirm(`Approve ${month()}? It will be locked.`)) return;
        const { pending, ...figures } = s;
        state.months[month()] = { ...figures, approvedOn: new Date().toISOString().slice(0, 10) };
        history = []; save(); render();
      }, 'primary')));
    },
    year() {
      const years = [...new Set(Object.keys(state.months).map(k => k.slice(0, 4)))].sort().reverse();
      if (!years.length) { view.append(el('p', { textContent: 'Approve a month and it will appear here.' })); return; }
      const pick = el('select', {}, ...years.map(y => el('option', { textContent: y })));
      pick.value = years.includes(month().slice(0, 4)) ? month().slice(0, 4) : years[0];
      const box = el('div', { className: 'wide' });
      const draw = () => {
        const y = yearly(state.months, pick.value);
        const sum = list => list.reduce((a, b) => a + b, 0);
        const line = (name, values, tag = 'td') => el('tr', {}, el(tag, { textContent: name }),
          ...[...values, sum(values)].map(v => el(tag, { className: 'num', textContent: rupees(v) })));
        const names = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });
        box.replaceChildren(el('table', {},
          el('tr', {}, el('th', { textContent: 'Category' }), ...y.keys.map(k => el('th', { className: 'num', textContent: names.format(new Date(k + '-01')) })), el('th', { className: 'num', textContent: 'Total' })),
          ...Object.entries(y.byCategory).sort((a, b) => sum(b[1]) - sum(a[1])).map(([c, v]) => line(c, v)),
          line('All', y.totals, 'th'), sum(y.invested) ? line('Invested (not counted)', y.invested) : ''));
      };
      pick.onchange = draw; draw();
      view.append(el('label', {}, 'Year ', pick), box);
    },
    all() {
      const list = monthTxns().filter(t => t.debit > 0 || refundCandidate(t, state.txns)).sort((a, b) => a.date.localeCompare(b.date));
      view.append(el('table', {}, ...list.map(t => {
        const select = el('select', {}, ...['', ...state.categories, ...NOT_COUNTED].map(c => el('option', { value: c, textContent: c || 'Not sorted' })));
        select.value = t.category || '';
        select.disabled = locked(t);
        select.onchange = () => { if (select.value) t.category = select.value; else delete t.category; save(); render(); };
        return el('tr', {},
          el('td', {}, el('div', { textContent: t.description }), el('div', { className: 'muted', textContent: `${t.date} · ${t.source}` }), select),
          el('td', { className: 'num' }, t.credit ? '+ ' + rupees(t.credit) : rupees(spent(t)), !locked(t) && button('✕', () => {
            if (confirm('Delete this entry?')) { state.txns = state.txns.filter(x => x !== t); save(); render(); }
          })));
      })));
    },
    rules() {
      const text = el('input', { placeholder: 'Name begins with…', required: true });
      const pick = el('select', {}, ...[...state.categories, ...NOT_COUNTED].map(c => el('option', { textContent: c })));
      const form = el('form', { className: 'row' }, text, el('span', { textContent: 'goes to' }), pick, el('button', { textContent: 'Add rule', className: 'primary' }));
      form.onsubmit = e => {
        e.preventDefault();
        const value = text.value.trim();
        if (!value) return;
        state.patterns = [...state.patterns.filter(p => p.text.toLowerCase() !== value.toLowerCase()), { text: value, category: pick.value }];
        const sorted = applyPatterns(openOnes(), state.patterns);
        history = []; save(); render(); say(`Rule added. ${sorted} unsorted entries matched.`);
      };
      view.append(el('p', { textContent: 'Entries whose name begins with your text are sorted for you. "UPI" at the start is ignored. Change any of them under All entries.' }), form,
        el('table', {}, ...state.patterns.map(p => el('tr', {}, el('td', { textContent: p.text }), el('td', { textContent: p.category }),
          el('td', { className: 'num' }, button('Remove', () => { state.patterns = state.patterns.filter(x => x !== p); save(); render(); }))))));
    },
    cats() {
      const name = el('input', { placeholder: 'New category' });
      const add = el('form', { className: 'row' }, name, el('button', { textContent: 'Add', className: 'primary' }));
      add.onsubmit = e => { e.preventDefault(); addCategory(name.value.trim()); save(); render(); };
      const move = (from, to) => {
        state.patterns = state.patterns.map(p => p.category === from ? { ...p, category: to } : p).filter(p => p.category);
        state.txns.forEach(t => { if (!locked(t) && t.category === from) { if (to) t.category = to; else delete t.category; } });
        for (const k in state.rules) if (state.rules[k] === from) { if (to) state.rules[k] = to; else delete state.rules[k]; }
      };
      const restore = el('input', { type: 'file', accept: '.json' });
      restore.onchange = async () => {
        try {
          const data = JSON.parse(await restore.files[0].text());
          if (!Array.isArray(data.txns) || !Array.isArray(data.categories)) throw new Error('not a backup file');
          if (confirm('Replace everything here with the backup?')) { state = { ...fresh(), ...data }; history = []; save(); render(); }
        } catch (e) { say('Could not restore: ' + e.message); }
      };
      view.append(add, el('table', {}, ...state.categories.map(c => el('tr', {}, el('td', { textContent: c }), el('td', { className: 'num' },
        button('Rename', e => {
          const row = e.target.closest('tr');
          const box = el('input', { value: c });
          const done = () => {
            const next = box.value.trim();
            if (next && next !== c && !NOT_COUNTED.includes(next) && !state.categories.includes(next)) {
              state.categories[state.categories.indexOf(c)] = next; move(c, next); save();
            }
            render();
          };
          box.onkeydown = k => { if (k.key === 'Enter') done(); };
          row.replaceChildren(el('td', {}, box), el('td', { className: 'num' }, button('Save', done, 'primary')));
          box.focus();
        }),
        button('Remove', () => {
          if (!confirm(`Remove "${c}"? Its entries go back to the sort stack.`)) return;
          state.categories = state.categories.filter(x => x !== c); move(c, ''); history = []; save(); render();
        }))))),
        el('h3', { textContent: 'Backup' }),
        el('div', { className: 'row' }, button('Download backup', () => {
          const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' })), download: 'expense-backup.json' });
          a.click(); URL.revokeObjectURL(a.href);
        }), el('label', {}, 'Restore ', restore)));
    },
  };

  function render() {
    say('');
    const day = m => new Date(m).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    $('period').textContent = month() ? `${day(shift(month(), -1) + '-21')} to ${day(month() + '-20')}` : '';
    view.replaceChildren();
    $('storage').replaceChildren(el('span', { className: 'muted', textContent: file.status() }),
      ...file.actions().map(([text, run]) => button(text, run)));
    $('tabs').hidden = !state.setupDone;
    if (!state.setupDone) { setup(); return; }
    views[tab]();
    $('pending').textContent = pendingTxns().length ? `(${pendingTxns().length})` : '';
    document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab));
  }
  document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => { tab = b.dataset.tab; render(); }; });
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  $('month').value = shift(cycleOf(today()), -1);
  $('month').onchange = () => { history = []; render(); };
  render();
  file.start();
})();
