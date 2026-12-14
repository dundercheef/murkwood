import { useMemo, useState } from 'react';
import type { Build } from '../lib/build';
import type { GameData } from '../lib/data';
import { toBuildFile, serializeBuildFile, buildFileName } from '../lib/buildfile';

// Puts the plan in the game's own Build Planner: download a .build file, upload it to the account.
// The upload route reaches consoles per recent guides; not yet confirmed on this player's PS5.

const SENT = 'poe2.buildfile.sent'; // the last downloaded file's text, hashed, per build id
const hash = (t: string) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return String(h); };

export function GameSheet({ data, build, onClose }: { data: GameData; build: Build; onClose: () => void }) {
  const { file, problems } = useMemo(() => toBuildFile(build, data.tree, data.gems.gems), [build, data]);
  const sent = JSON.parse(localStorage.getItem(SENT) ?? '{}')[build.id] as string | undefined;
  const [done, setDone] = useState(false);
  const text = file ? serializeBuildFile(file) : '';
  // only the plan's content counts: marking passives you've taken doesn't change the file
  const changed = !!sent && !!file && sent !== hash(text);

  const download = () => {
    if (!file) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url; a.download = buildFileName(file);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    localStorage.setItem(SENT, JSON.stringify({ ...JSON.parse(localStorage.getItem(SENT) ?? '{}'), [build.id]: hash(text) }));
    setDone(true);
  };

  return (
    <div className="sheet-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label="Put the plan in the game">
        <div className="tip-head">
          <div className="tip-name">Put the plan in the game</div>
          <div className="tip-kind">For the game's Build Planner</div>
          <button className="tip-x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="sheet-body">
          {!file ? (
            <>
              <p style={{ color: 'var(--life)' }}>Can't make the file without guessing:</p>
              <ul className="problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </>
          ) : (
            <>
              <p>The game highlights the next passive from this plan on your own tree, and lists its skills.</p>
              <ol className="steps">
                <li>
                  <button className="act" onClick={download}>Download the file</button>{' '}
                  <span className="muted">{file.passives.length} passives, {file.skills.length} skills{file.ascendancy ? '' : ', no ascendancy yet'}</span>
                </li>
                <li>
                  On <a href="https://pathofexile2.com/my-account/builds" target="_blank" rel="noreferrer">pathofexile2.com, My Account, Builds</a>,
                  signed in with the account {build.character?.platform && build.character.platform !== 'PC' ? `your ${build.character.platform} uses` : 'you play on'}: upload it.
                </li>
                <li>In game, open the Build Planner and pick <b>{file.name}</b>.</li>
              </ol>
              {done && <p className="muted">Saved as {buildFileName(file)} in your downloads.</p>}
              {changed && !done && <p style={{ color: 'var(--gold)' }}>The plan changed since you last downloaded it. Upload the new file to replace the old one.</p>}
              <p className="muted small">Guides say uploaded builds reach PC, PS5 and Xbox; that isn't confirmed for your account yet, so tell Claude if it doesn't show up. Upload again whenever the plan changes; your progress the game tracks by itself.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
