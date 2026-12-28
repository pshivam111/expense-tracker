// Keeps your categories, payee rules, approved monthly totals and the entries of months not yet approved
// in a file on this computer, using the browser's file access (Chrome and Edge).
// read() and write are never guessed: a file that isn't ours is left untouched.
function dataFile({ get, set, absorb, open: openEntries, say, changed }) {
  const desktop = window.desktop;
  const supported = !!desktop || !!window.showSaveFilePicker;
  const fixed = desktop && {
    name: 'data/classifications.json',
    getFile: async () => ({ text: async () => desktop.read() }),
    createWritable: async () => { let text; return { write: async t => { text = t; }, close: async () => desktop.write(text) }; },
  };
  const types = [{ description: 'Classifications', accept: { 'application/json': ['.json'] } }];
  let handle = null, ready = false, queue = Promise.resolve();

  // The browser remembers which file you chose between visits.
  const remembered = mode => new Promise((resolve, reject) => {
    const open = indexedDB.open('expense-tracker', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const store = open.result.transaction('files', mode ? 'readwrite' : 'readonly').objectStore('files');
      const req = mode ? store.put(mode, 'data') : store.get('data');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    };
  });

  function write() {
    if (!ready) return;
    const { categories, rules, months, changedAt } = get();
    const target = handle, text = JSON.stringify({ categories, rules, months, pending: openEntries(), changedAt }, null, 1);
    queue = queue.then(async () => {
      const out = await target.createWritable();
      await out.write(text); await out.close();
    }).catch(e => say(`Could not save to ${target.name}: ${e.message}`));
  }

  async function read(file) {
    const text = await (await file.getFile()).text();
    if (!text.trim()) return null;
    const data = JSON.parse(text);
    if (!Array.isArray(data.categories) || !data.rules) throw new Error('this is not a classifications file');
    return data;
  }

  // chosen: the user just picked the file. Otherwise the newer of file and browser wins.
  async function connect(file, chosen) {
    const data = await read(file);
    if (data && chosen && get().setupDone && !confirm(`Use the categories in ${file.name}? They replace the ones in this browser.`)) return;
    handle = file; ready = true;
    if (!desktop) await remembered(file).catch(() => {});
    // Whichever side wins, nothing that only the other side holds is dropped.
    if (data && (chosen || !get().setupDone || (data.changedAt || 0) >= (get().changedAt || 0))) set(data);
    else if (data) absorb(data);
    write();
    changed();
  }

  const attempt = action => async () => {
    try { await action(); }
    catch (e) { if (e.name !== 'AbortError') say('Classifications file: ' + e.message); }
  };

  return {
    supported, write,
    status: () => ready ? `Classifications saved to ${handle.name}` : handle ? `${handle.name} is not connected` : 'Classifications are in this browser only',
    actions() {
      if (!supported || desktop) return [];
      const list = [];
      if (handle && !ready) list.push(['Reconnect file', attempt(async () => {
        if (await handle.requestPermission({ mode: 'readwrite' }) === 'granted') await connect(handle, false);
      })]);
      if (!ready) list.push(
        ['Create classifications file', attempt(async () => {
          const file = await showSaveFilePicker({ suggestedName: 'classifications.json', types });
          const old = await read(file);
          if (old) throw new Error('that file already has classifications. Use "Open existing file".');
          handle = file; ready = true; await remembered(file).catch(() => {}); write(); changed();
        })],
        ['Open existing file', attempt(async () => {
          const [file] = await showOpenFilePicker({ types });
          if (await file.requestPermission({ mode: 'readwrite' }) === 'granted') await connect(file, true);
        })]);
      return list;
    },
    start: attempt(async () => {
      if (!supported) return;
      if (desktop) return connect(fixed, false);
      handle = await remembered().catch(() => null) || null;
      if (handle && await handle.queryPermission({ mode: 'readwrite' }) === 'granted') await connect(handle, false);
      else changed();
    }),
  };
}
