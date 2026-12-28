// Keeps a copy of the data in a file on this computer, using the browser's file access (Chrome and Edge).
// read() and write are never guessed: a file that isn't ours is left untouched.
function dataFile({ get, set, say, changed }) {
  const supported = !!window.showSaveFilePicker;
  const types = [{ description: 'Expense data', accept: { 'application/json': ['.json'] } }];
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
    const target = handle, text = JSON.stringify(get(), null, 1);
    queue = queue.then(async () => {
      const out = await target.createWritable();
      await out.write(text); await out.close();
    }).catch(e => say(`Could not save to ${target.name}: ${e.message}`));
  }

  async function read(file) {
    const text = await (await file.getFile()).text();
    if (!text.trim()) return null;
    const data = JSON.parse(text);
    if (!Array.isArray(data.txns) || !Array.isArray(data.categories)) throw new Error('this is not an expense data file');
    return data;
  }

  // chosen: the user just picked the file. Otherwise the newer of file and browser wins.
  async function connect(file, chosen) {
    const data = await read(file);
    if (data && chosen && get().txns.length && !confirm(`Use the data in ${file.name}? It replaces what is in this browser.`)) return;
    handle = file; ready = true;
    await remembered(file).catch(() => {});
    if (data && (chosen || (data.savedAt || 0) >= (get().savedAt || 0))) set(data); else write();
    changed();
  }

  const attempt = action => async () => {
    try { await action(); }
    catch (e) { if (e.name !== 'AbortError') say('Data file: ' + e.message); }
  };

  return {
    supported, write,
    status: () => ready ? `Saving to ${handle.name}` : handle ? `${handle.name} is not connected` : 'Saved in this browser only',
    actions() {
      if (!supported) return [];
      const list = [];
      if (handle && !ready) list.push(['Reconnect data file', attempt(async () => {
        if (await handle.requestPermission({ mode: 'readwrite' }) === 'granted') await connect(handle, false);
      })]);
      if (!ready) list.push(
        ['Create data file', attempt(async () => {
          const file = await showSaveFilePicker({ suggestedName: 'expenses.json', types });
          const old = await read(file);
          if (old && old.txns.length) throw new Error('that file already has data. Use "Open existing data file".');
          handle = file; ready = true; await remembered(file).catch(() => {}); write(); changed();
        })],
        ['Open existing data file', attempt(async () => {
          const [file] = await showOpenFilePicker({ types });
          if (await file.requestPermission({ mode: 'readwrite' }) === 'granted') await connect(file, true);
        })]);
      return list;
    },
    start: attempt(async () => {
      if (!supported) return;
      handle = await remembered().catch(() => null) || null;
      if (handle && await handle.queryPermission({ mode: 'readwrite' }) === 'granted') await connect(handle, false);
      else changed();
    }),
  };
}
