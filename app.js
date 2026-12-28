(function () {
  const { DEFAULT_CATEGORIES, NOT_EXPENSE, NOT_COUNTED, readStatement, textRows, ruleKey, looksLikeTransfer, markTransfers, markInvestments, refundCandidate, purchasesFor, autoLabel, categoryOf, yearly, shift, cycleOf, monthOf, spent, summarise } = Core;
  const KEY = 'expense-tracker-v1';
  const SMALL = 'Small payments';
  // labels: what an entry is, and the category each label goes to. learned: the label you gave a payee.
  // rules: a category you gave a payee directly. An entry's own category, if set, beats its label's.
  const fresh = () => ({ categories: [...DEFAULT_CATEGORIES], labels: JSON.parse(JSON.stringify(DEFAULT_LABELS)), learned: {}, rules: {}, txns: [], months: {} });
  let state = fresh();
  try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) {}
  let tab = 'import', history = [];
  const picked = new Set();

  const openOnes = () => state.txns.filter(t => !locked(t));
  const stamp = () => JSON.stringify({ ...state, changedAt: 0 });
  // Add months and entries that the file has and this browser lacks.
  function absorb({ months, txns }) {
    state.months = { ...months, ...state.months };
    const ids = new Set(state.txns.map(t => t.id));
    state.txns.push(...(txns || []).filter(t => !ids.has(t.id)));
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  const $ = id => document.getElementById(id);
  const view = $('view');
  const rupees = n => (n < 0 ? '-₹' : '₹') + Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const say = text => { $('msg').textContent = text; };
  function save() {
    const now = stamp();
    if (now !== saved) { saved = now; state.changedAt = Date.now(); file.write(); }
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { say('Could not save in this browser. Download a backup from Categories.'); }
  }
  let saved = stamp();
  const known = c => state.categories.includes(c) || NOT_COUNTED.includes(c);
  function checkLabels() { state.labels.forEach(l => { if (!known(l.category)) l.category = ''; }); }
  // Label entries already here. Not a change you made, so it must not make this copy look newer than the file.
  function tidy() {
    state.categories = state.categories.filter(c => !NOT_COUNTED.includes(c));
    // Rules made on the old Rules tab become labels.
    for (const p of state.patterns || []) {
      state.labels = state.labels.filter(l => l.name !== p.text);
      state.labels.unshift({ name: p.text, words: [p.text], category: p.category });
    }
    delete state.patterns;
    checkLabels();
    markInvestments(openOnes());
    autoLabel(openOnes(), state);
    if (stamp() === saved) return;
    saved = stamp(); file.write();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  const file = dataFile({
    absorb,
    get: () => state,
    set: data => {
      // The file's version of an open entry carries your latest work.
      const fromFile = new Map((data.txns || []).map(t => [t.id, t]));
      const txns = state.txns.map(t => !locked(t) && fromFile.get(t.id) || t);
      state = { ...state, ...data, txns, months: { ...state.months, ...data.months }, setupDone: true };
      history = [];
      absorb({ txns: data.txns });
      saved = stamp();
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
  const pendingTxns = () => state.months[month()] ? [] : monthTxns().filter(t => !t.category && !t.label && listed(t)).sort((a, b) => (b.debit || b.credit) - (a.debit || a.credit));
  const listed = t => t.debit > 0 || refundCandidate(t, state.txns);
  // An approved month keeps its entries and labels, but follows the current label groups. Its saved totals are used
  // if the entries are no longer all here.
  function figures(m) {
    const kept = state.months[m], now = summarise(state.txns, m, state.labels);
    if (!kept) return now;
    return !now.pending && Math.abs(now.totalDebit - kept.totalDebit) < 0.01 ? { ...kept, ...now } : { ...kept, pending: 0, ungrouped: [] };
  }
  const addCategory = name => { if (name && !NOT_COUNTED.includes(name) && !state.categories.includes(name)) state.categories.push(name); };

  function progress(left) {
    const total = monthTxns().filter(listed).length;
    return el('div', { className: 'progress' },
      el('progress', { max: total, value: total - left }),
      el('span', { className: 'muted', textContent: `${total - left} of ${total} labelled` }));
  }

  // Everything an undo has to put back.
  function remember() {
    history.push(JSON.stringify({ learned: state.learned, rules: state.rules, marks: openOnes().map(t => [t.id, t.label, t.category]) }));
    if (history.length > 20) history.shift();
  }
  function undoLast() {
    const h = JSON.parse(history.pop()), marks = new Map(h.marks.map(([id, ...m]) => [id, m]));
    state.learned = h.learned; state.rules = h.rules;
    for (const t of openOnes()) if (marks.has(t.id)) mark(t, ...marks.get(t.id));
    save(); render();
  }
  function mark(t, label, category) {
    delete t.label; delete t.category;
    if (label) t.label = label;
    if (category) t.category = category;
  }

  // Give entries a label, or one of the built-in "not counted" categories.
  function apply(entries, { label, category }, learn) {
    remember();
    for (const t of entries) {
      mark(t, label, category);
      const key = ruleKey(t.description);
      if (!learn || !t.debit || !key) continue;
      delete state.learned[key]; delete state.rules[key];
      if (label) state.learned[key] = label; else state.rules[key] = category;
    }
    if (learn) autoLabel(openOnes(), state);
    picked.clear(); save(); render();
  }
  function addLabel(name, words = []) {
    if (!name || state.labels.some(l => l.name.toLowerCase() === name.toLowerCase())) return false;
    state.labels.push({ name, words, category: '' });
    return true;
  }

  // The amount that counts, with a way to enter your part of a shared bill.
  function amountCell(t) {
    const cell = el('td', { className: 'num' });
    if (t.credit) { cell.append(el('span', { className: 'money-back', textContent: '+ ' + rupees(t.credit) })); return cell; }
    cell.append(el('div', { textContent: rupees(spent(t)) }));
    if (t.share !== undefined) cell.append(el('div', { className: 'muted', textContent: 'of ' + rupees(t.debit) }));
    if (!locked(t)) cell.append(button('Split', () => {
      const box = el('input', { type: 'number', min: 0, max: t.debit, step: '0.01', value: spent(t), className: 'short', ariaLabel: 'My share' });
      const done = () => {
        const mine = Number(box.value);
        if (box.value === '' || mine < 0 || mine >= t.debit) delete t.share; else t.share = mine;
        save(); render();
      };
      box.onkeydown = e => { if (e.key === 'Enter') done(); };
      cell.replaceChildren(el('div', { className: 'muted', textContent: 'My share' }), box, button('Save', done, 'primary'));
      box.focus();
    }, 'quiet'));
    return cell;
  }
  // Type to narrow a table without redrawing it.
  function finder(rows) {
    const box = el('input', { type: 'search', placeholder: 'Find…' });
    box.oninput = () => { const q = box.value.trim().toLowerCase(); rows.forEach(r => { r.hidden = !r.textContent.toLowerCase().includes(q); }); };
    return box;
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
    const labelled = autoLabel(openOnes(), state);
    if (labelled) notes.push(`${labelled} labelled for you.`);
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
        state.categories = chosen; state.setupDone = true; checkLabels(); save(); render();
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
      if (state.months[month()]) { view.append(el('p', { textContent: 'This month is approved and locked.' })); return; }
      const list = pendingTxns(), undo = history.length ? button('Undo last', undoLast) : '';
      if (!list.length) {
        view.append(el('p', { textContent: monthTxns().length ? 'Everything in this month is labelled.' : 'No entries for this month.' }),
          el('div', { className: 'row' }, monthTxns().length ? button('Next: group the labels', () => { tab = 'group'; render(); }, 'primary') : '', undo));
        return;
      }
      const chosen = () => list.filter(t => picked.has(t.id));
      const learn = el('input', { type: 'checkbox', checked: true });
      const count = el('strong');
      const act = what => () => {
        if (!chosen().length) { say('Tick some entries first, then pick a label.'); return; }
        apply(chosen(), what, learn.checked);
      };
      const name = el('input', { placeholder: 'New label' });
      const add = el('form', { className: 'row' }, name, el('button', { textContent: '+ Add label' }), el('label', {}, learn, ' Remember for these names'));
      add.onsubmit = e => {
        e.preventDefault();
        const n = name.value.trim();
        if (!addLabel(n)) { say(n ? 'There is already a label with that name.' : 'Type a name for the label.'); return; }
        if (chosen().length) apply(chosen(), { label: n }, learn.checked); else { save(); render(); }
      };
      const rows = list.map(t => {
        const tick = el('input', { type: 'checkbox', checked: picked.has(t.id), ariaLabel: t.description });
        const from = t.credit ? purchasesFor(t, state.txns) : [];
        const same = from.find(o => o.label);
        const info = el('td', {}, el('div', { textContent: t.description }), el('div', { className: 'muted', textContent: `${t.date} · ${t.source}` }),
          t.credit > 0 && el('div', { className: 'warn', textContent: 'Money back. For a cancelled purchase, use the same label as the purchase and it is subtracted. For cashback, use "Not an expense".' }),
          ...from.map(o => el('div', { className: 'muted', textContent: `May be from ${rupees(o.debit)} on ${o.date}, so you paid ${rupees(o.debit - t.credit)} in the end.` })),
          same ? button(`Subtract from ${same.label}`, () => apply([t], { label: same.label }, false)) : false,
          looksLikeTransfer(t.description) && el('div', { className: 'warn', textContent: 'Looks like a card bill or a transfer to yourself. If you also add that statement, use "Not an expense".' }));
        const row = el('tr', {}, el('td', { className: 'tick' }, tick), info, amountCell(t));
        const set = on => { tick.checked = on; if (on) picked.add(t.id); else picked.delete(t.id); show(); };
        tick.onchange = () => set(tick.checked);
        info.onclick = e => { if (e.target.tagName !== 'BUTTON') set(!tick.checked); };
        row.pick = set;
        return row;
      });
      function show() {
        const c = chosen();
        count.textContent = c.length ? `${c.length} ticked, ${rupees(c.reduce((a, t) => a + (t.debit || -t.credit), 0))}` : 'Tick entries, then pick a label';
      }
      const limit = el('input', { type: 'number', min: 1, value: 100, className: 'short', ariaLabel: 'Limit for small payments' });
      const small = () => list.filter(t => t.debit && t.debit <= Number(limit.value));
      const sweep = button('', () => { if (small().length) { addLabel(SMALL); apply(small(), { label: SMALL }, false); } });
      const showSweep = () => { const c = small(); sweep.textContent = `Label ${c.length} as "${SMALL}" (${rupees(c.reduce((a, t) => a + t.debit, 0))})`; sweep.disabled = !c.length; };
      limit.oninput = showSweep;
      show(); showSweep();
      view.append(progress(list.length),
        el('div', { className: 'panel' }, count,
          el('div', { className: 'chips' }, ...state.labels.map(l => button(l.name, act({ label: l.name }))),
            ...NOT_COUNTED.map(c => button(c, act({ category: c }), 'quiet'))), add),
        el('div', { className: 'row' }, finder(rows),
          button('Tick all shown', () => rows.forEach(r => { if (!r.hidden) r.pick(true); })),
          button('Clear', () => rows.forEach(r => r.pick(false))), undo),
        el('table', {}, ...rows),
        el('div', { className: 'row' }, el('span', { textContent: 'Everything left up to ₹' }), limit, sweep));
    },
    group() {
      const use = {};
      for (const t of monthTxns()) if (t.label && listed(t)) {
        const u = use[t.label] = use[t.label] || { count: 0, amount: 0 };
        u.count++; u.amount += t.debit ? spent(t) : -t.credit;
      }
      const card = l => {
        const u = use[l.name];
        const name = el('input', { value: l.name, ariaLabel: 'Label name' });
        name.onchange = () => {
          const next = name.value.trim();
          if (next && !state.labels.some(x => x !== l && x.name.toLowerCase() === next.toLowerCase())) {
            state.txns.forEach(t => { if (t.label === l.name) t.label = next; });
            for (const k in state.learned) if (state.learned[k] === l.name) state.learned[k] = next;
            l.name = next; history = []; save();
          }
          render();
        };
        const pick = el('select', { ariaLabel: 'Category for ' + l.name }, ...['', ...state.categories, ...NOT_COUNTED].map(c => el('option', { value: c, textContent: c || 'Choose a category…' })));
        pick.value = l.category;
        pick.onchange = () => { l.category = pick.value; save(); render(); };
        const words = el('input', { value: l.words.join(', '), placeholder: 'Words that mean this label, separated by commas', className: 'grow', ariaLabel: 'Words for ' + l.name });
        words.onchange = () => {
          l.words = words.value.split(',').map(w => w.trim()).filter(Boolean);
          const n = autoLabel(openOnes(), state);
          save(); render(); say(`Words saved. ${n} more entries labelled.`);
        };
        return el('div', { className: 'panel' + (u && !l.category ? ' todo' : '') },
          el('div', { className: 'row' }, name, el('span', { textContent: 'goes to' }), pick, el('span', { className: 'num push', textContent: u ? `${u.count} · ${rupees(u.amount)}` : '' })),
          el('div', { className: 'row' }, words, button('Remove', () => {
            if (!confirm(`Remove "${l.name}"? Its entries in open months need a new label.`)) return;
            state.labels = state.labels.filter(x => x !== l);
            for (const t of openOnes()) if (t.label === l.name) delete t.label;
            history = []; save(); render();
          }, 'quiet')));
      };
      const used = state.labels.filter(l => use[l.name]).sort((a, b) => !!a.category - !!b.category || use[b.name].amount - use[a.name].amount);
      const name = el('input', { placeholder: 'New label' }), words = el('input', { placeholder: 'Words, separated by commas', className: 'grow' });
      const add = el('form', { className: 'row' }, name, words, el('button', { textContent: '+ Add label' }));
      add.onsubmit = e => {
        e.preventDefault();
        if (!addLabel(name.value.trim(), words.value.split(',').map(w => w.trim()).filter(Boolean))) { say('Type a new label name.'); return; }
        const n = autoLabel(openOnes(), state);
        save(); render(); say(`Label added. ${n} entries labelled.`);
      };
      view.append(el('p', { textContent: 'Choose which category each label goes to. Changing one updates every month, including approved ones.' }),
        ...used.map(card), add,
        el('details', {}, el('summary', { textContent: 'Labels not used this month' }), ...state.labels.filter(l => !use[l.name]).map(card)));
    },
    summary() {
      const approved = state.months[month()];
      const s = figures(month());
      const rows = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]);
      const max = rows.length ? Math.max(rows[0][1], 1) : 1;
      view.append(el('div', { className: 'amount', textContent: rupees(s.totalExpense) }),
        el('p', { className: 'muted', textContent: `Total expense. Total debit ${rupees(s.totalDebit)}, difference ${rupees(s.totalDebit - s.totalExpense)}.${s.refunded ? ` Refunds subtracted: ${rupees(s.refunded)}.` : ''}` }),
        s.invested ? el('p', { textContent: `Invested: ${rupees(s.invested)}, not counted as expense.` }) : '',
        s.pending ? el('p', { className: 'warn', textContent: s.ungrouped.length ? `${s.pending} entries are not in a category yet. Labels without one: ${s.ungrouped.join(', ')}.` : `${s.pending} entries are not labelled yet.` }) : '',
        el('table', {}, ...rows.map(([c, v]) => {
          const bar = el('div', { className: 'bar' }); bar.style.width = Math.max(v / max * 100, 0) + '%';
          const parts = Object.entries((s.byLabel || {})[c] || {}).sort((a, b) => b[1] - a[1]);
          return el('tr', {}, el('td', {}, c, bar, el('div', { className: 'muted', textContent: parts.map(([l, n]) => `${l} ${rupees(n)}`).join(', ') })), el('td', { className: 'num', textContent: rupees(v) }));
        })));
      if (approved) view.append(el('p', { textContent: `Approved on ${approved.approvedOn}. This month is locked.` }),
        button('Reopen month', () => {
          if (!confirm('Reopen this month? Its saved totals are removed until you approve it again. You need its statements added here.')) return;
          delete state.months[month()]; markInvestments(openOnes()); autoLabel(openOnes(), state); save(); render();
        }));
      else if (monthTxns().length) view.append(el('div', { className: 'row' }, button('Approve month', () => {
        if (today() <= `${month()}-20`) { say('This month is not over yet. Approve it from the 21st.'); return; }
        if (s.pending) { say(s.ungrouped.length ? `Choose a category for: ${s.ungrouped.join(', ')}.` : 'Label every entry before approving the month.'); return; }
        if (!confirm(`Approve ${month()}? It will be locked.`)) return;
        const { pending, ungrouped, ...totals } = s;
        state.months[month()] = { ...totals, approvedOn: new Date().toISOString().slice(0, 10) };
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
        const y = yearly(Object.fromEntries(Object.keys(state.months).map(k => [k, figures(k)])), pick.value);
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
      const list = monthTxns().filter(listed).sort((a, b) => a.date.localeCompare(b.date));
      const rows = list.map(t => {
        const choose = (values, value, first, set) => {
          const s = el('select', { disabled: locked(t) }, ...['', ...values].map(v => el('option', { value: v, textContent: v || first })));
          s.value = value || '';
          s.onchange = () => { if (s.value) set(s.value); else set(); save(); render(); };
          return s;
        };
        const byLabel = categoryOf({ label: t.label }, state.labels);
        return el('tr', {},
          el('td', {}, el('div', { textContent: t.description }), el('div', { className: 'muted', textContent: `${t.date} · ${t.source}` }),
            el('div', { className: 'row' },
              choose(state.labels.map(l => l.name), t.label, 'No label', v => { if (v) t.label = v; else delete t.label; }),
              choose([...state.categories, ...NOT_COUNTED], t.category, byLabel ? `${byLabel} (from label)` : 'No category', v => { if (v) t.category = v; else delete t.category; }))),
          amountCell(t),
          el('td', { className: 'num' }, !locked(t) && button('✕', () => {
            if (confirm('Delete this entry?')) { state.txns = state.txns.filter(x => x !== t); save(); render(); }
          }, 'quiet')));
      });
      view.append(el('p', { className: 'muted', textContent: 'Each entry follows its label. Pick a category here to make one entry an exception.' }), finder(rows), el('table', {}, ...rows));
    },
    cats() {
      const name = el('input', { placeholder: 'New category' });
      const add = el('form', { className: 'row' }, name, el('button', { textContent: 'Add', className: 'primary' }));
      add.onsubmit = e => { e.preventDefault(); addCategory(name.value.trim()); save(); render(); };
      // Renaming applies everywhere, approved months too. Removing leaves approved months as they are.
      const move = (from, to) => {
        state.labels.forEach(l => { if (l.category === from) l.category = to; });
        state.txns.forEach(t => { if (t.category === from && (to || !locked(t))) { if (to) t.category = to; else delete t.category; } });
        for (const k in state.rules) if (state.rules[k] === from) { if (to) state.rules[k] = to; else delete state.rules[k]; }
        if (to) for (const m of Object.values(state.months)) for (const part of [m.byCategory, m.byLabel || {}]) if (from in part) { part[to] = part[from]; delete part[from]; }
        history = [];
      };
      const restore = el('input', { type: 'file', accept: '.json' });
      restore.onchange = async () => {
        try {
          const data = JSON.parse(await restore.files[0].text());
          if (!Array.isArray(data.txns) || !Array.isArray(data.categories)) throw new Error('not a backup file');
          if (confirm('Replace everything here with the backup?')) { state = { ...fresh(), ...data }; history = []; tidy(); save(); render(); }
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
          if (!confirm(`Remove "${c}"? Its labels and entries need a new category.`)) return;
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
    const left = pendingTxns().length, groups = state.months[month()] ? 0 : figures(month()).ungrouped.length;
    $('pending').textContent = left ? `(${left})` : '';
    $('groups').textContent = groups ? `(${groups})` : '';
    document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab));
  }
  document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => { tab = b.dataset.tab; render(); }; });
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  $('month').value = shift(cycleOf(today()), -1);
  $('month').onchange = () => { history = []; picked.clear(); render(); };
  render();
  file.start();
})();
