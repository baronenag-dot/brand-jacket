// Writes the finished video straight into the phone's private app storage, piece by piece,
// for browsers (older iPhone Safari) that can't do it from the page itself. Keeps the video out of memory.
let h = null;
onmessage = async e => {
  const m = e.data;
  try {
    if (m.t === 'open') {
      const dir = await navigator.storage.getDirectory();
      const fh = await dir.getFileHandle(m.name, { create: true });
      h = await fh.createSyncAccessHandle();
      await h.truncate(0);
    } else if (m.t === 'w') {
      h.write(new Uint8Array(m.buf), { at: m.pos });
    } else if (m.t === 'close') {
      await h.flush(); await h.close(); h = null;
    }
    postMessage({ id: m.id, ok: true });
  } catch (err) {
    postMessage({ id: m.id, ok: false, err: String((err && err.message) || err) });
  }
};
