import { useEffect, useState } from 'react';
import { loadSettings, putFile, textB64, tokenProblem } from '../lib/sync';

// Screenshots go to inbox/<batch>/ in the repo. Claude reads them, updates the build, then clears the batch.

const MAX_EDGE = 2400; // keeps small tooltip text readable while a PS5 4K capture drops to ~500 KB
async function toJpegB64(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.86));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const stamp = () => {
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

export function ShotsSheet({ buildId, onClose, onSent }: { buildId: string; onClose: () => void; onSent: () => void }) {
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [note, setNote] = useState('');
  const [state, setState] = useState<{ k: 'idle' } | { k: 'sending'; n: number } | { k: 'error'; msg: string }>({ k: 'idle' });
  const s = loadSettings();
  const blocked = !s.token ? 'Add your sync token first (tap the status word at the top right).' : tokenProblem(s.token);

  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.url)), [files]);

  const add = (list: FileList | null) => {
    if (!list) return;
    setFiles((cur) => [...cur, ...[...list].filter((f) => f.type.startsWith('image/')).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  };

  const send = async () => {
    const batch = stamp();
    try {
      for (let i = 0; i < files.length; i++) {
        setState({ k: 'sending', n: i + 1 });
        const b64 = await toJpegB64(files[i].file);
        await putFile(s, `inbox/${batch}/${String(i + 1).padStart(2, '0')}.jpg`, b64, `app: screenshot ${i + 1}/${files.length}`);
      }
      const text = `# Screenshots ${batch}\n\nBuild: ${buildId}\n\n${note.trim() || '(no note)'}\n\nSent from: ${navigator.userAgent.includes('Mobile') ? 'phone' : 'PC'}\n`;
      await putFile(s, `inbox/${batch}/note.md`, textB64(text), `app: ${files.length} screenshots for Claude`);
      onSent();
    } catch (e) {
      setState({ k: 'error', msg: e instanceof Error ? e.message : String(e) });
    }
  };

  const busy = state.k === 'sending';
  return (
    <div className="sheet-bg" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="sheet" role="dialog" aria-label="Send screenshots">
        <div className="tip-head">
          <div className="tip-name">Send screenshots</div>
          <div className="tip-kind">Claude updates your build from them</div>
          <button className="tip-x" onClick={onClose} disabled={busy} aria-label="Close">×</button>
        </div>
        <div className="sheet-body">
          <p>Character, skills, passive tree, gear: whatever changed. Photos of the TV work if the text is sharp.</p>
          {blocked && <p style={{ color: 'var(--life)' }}>{blocked}</p>}
          <div className="pick">
            <label className="act">
              <input type="file" accept="image/*" multiple onChange={(e) => { add(e.target.files); e.target.value = ''; }} disabled={busy} />
              {files.length ? 'Add more' : 'Choose screenshots'}
            </label>
            {files.length > 0 && <span className="muted">{files.length} picked</span>}
          </div>
          {files.length > 0 && (
            <div className="shots">
              {files.map((f, i) => (
                <figure key={f.url}>
                  <img src={f.url} alt={`Screenshot ${i + 1}`} />
                  {!busy && <button onClick={() => setFiles(files.filter((x) => x !== f))} aria-label="Remove">×</button>}
                </figure>
              ))}
            </div>
          )}
          <div className="field">
            <label>Note for Claude</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Level 12 now, took Raw Destruction" disabled={busy} />
          </div>
          {state.k === 'error' && <p style={{ color: 'var(--life)' }}>{state.msg}</p>}
          <div className="sheet-acts">
            <button className="act quiet" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="act" onClick={send} disabled={!!blocked || !files.length || busy}>
              {busy ? `Sending ${state.n} of ${files.length}` : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
