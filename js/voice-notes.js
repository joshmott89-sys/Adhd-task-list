// Voice notes are written to the phone before anything else happens to them, and removed only once
// they have become tasks or the person deletes them.
// A note: { id, blob, type, tries, empty }. Notes saved by earlier versions have no tries or empty.

const MAX_TRIES = 2;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('focusfive_voice', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('pending', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pending', mode);
    const req = work(tx.objectStore('pending'));
    tx.oncomplete = () => { db.close(); resolve(req && req.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export const saveNote = note => run('readwrite', s => s.put(note));
export const deleteNote = id => run('readwrite', s => s.delete(id));
export async function allNotes() {
  try { return (await run('readonly', s => s.getAll())) || []; } catch (e) { return []; }
}

// A stuck note could not be understood. It waits for the person and never holds up the others.
export const isStuck = note => Boolean(note.empty) || (note.tries || 0) >= MAX_TRIES;
