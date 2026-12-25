// A classic script also works when the game is opened via file://.
function readSoundBank() {
  return new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = ver('sfx/standard.js');
    tag.onload = () => { tag.remove(); resolve(tag.bank); };
    tag.onerror = () => { tag.remove(); reject(Error('Missing sound bank')); };
    document.head.appendChild(tag);
  });
}
async function decodeSoundBank() {
  const entries = Object.entries(await readSoundBank());
  const bank = {};
  await Promise.all(entries.map(async ([key, [level, data, send]]) => {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const buffer = await AC.decodeAudioData(bytes.buffer);
    bank[key] = {buffer, level, send};
  }));
  combatBank = bank;
}
// Share the pending load and allow a retry when connectivity returns.
let bankLoad;
function loadCombatKit() {
  if (!AC || !optSound || combatBank) return;
  return bankLoad ??= decodeSoundBank().catch(error => {
    bankLoad = null;
    console.warn('Could not load sound effects', error);
  });
}
