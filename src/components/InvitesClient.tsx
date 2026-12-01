'use client';
import { useCallback, useEffect, useState } from 'react';

type Invite = { id: number; url: string; email: string | null; note: string | null; expires_at: string; used_at: string | null; used_by: string | null; revoked: boolean };

export default function InvitesClient({ emailEnabled }: { emailEnabled: boolean }) {
  const [list, setList] = useState<Invite[]>([]);
  const [created, setCreated] = useState<{ url: string; emailed: boolean; email: string } | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const load = useCallback(async () => setList(await (await fetch('/api/invites')).json()), []);
  useEffect(() => { load(); }, [load]);

  const smsBody = (url: string) => `Join me for a game of chess: ${url}`;

  return (
    <>
      <h1>Invites</h1>
      <div className="card" style={{ maxWidth: 560 }}>
        <form onSubmit={async (e) => {
          e.preventDefault(); setError(''); setCopied(false);
          const fd = new FormData(e.currentTarget);
          const email = String(fd.get('email') || '');
          const r = await fetch('/api/invites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, note: fd.get('note') }) });
          const j = await r.json();
          if (!r.ok) { setError(j.error); return; }
          setCreated({ url: j.url, emailed: j.emailed, email });
          (e.target as HTMLFormElement).reset();
          load();
        }}>
          <label>Email (optional, sends the invite{emailEnabled ? '' : ' — Resend not configured, will log to server console'})</label>
          <input name="email" type="email" placeholder="friend@example.com" />
          <label>Note (optional, only you see it)</label>
          <input name="note" placeholder="e.g. Uncle Bob" />
          {error && <div className="error">{error}</div>}
          <button className="primary full">Create invite link</button>
        </form>
        {created && (
          <div style={{ marginTop: 18 }}>
            {created.email && <p className={created.emailed ? 'ok' : 'error'}>{created.emailed ? `Invite emailed to ${created.email}.` : 'Email failed; share the link below instead.'}</p>}
            <div className="invite-url">{created.url}</div>
            <div className="row" style={{ marginTop: 10 }}>
              <button onClick={async () => { await navigator.clipboard.writeText(created.url); setCopied(true); }}>{copied ? 'Copied' : 'Copy link'}</button>
              <a className="btn" href={`sms:?&body=${encodeURIComponent(smsBody(created.url))}`}>Send by text</a>
              <a className="btn" href={`mailto:?subject=${encodeURIComponent('Chess game invite')}&body=${encodeURIComponent(smsBody(created.url))}`}>Open in mail app</a>
            </div>
          </div>
        )}
      </div>
      <h2>All invites</h2>
      <table className="data">
        <thead><tr><th>For</th><th>Status</th><th>Link</th><th /></tr></thead>
        <tbody>
          {list.map((i) => {
            const expired = new Date(i.expires_at) < new Date();
            const status = i.used_by ? `Joined as ${i.used_by}` : i.revoked ? 'Revoked' : expired ? 'Expired' : `Open until ${new Date(i.expires_at).toLocaleDateString()}`;
            const open = !i.used_by && !i.revoked && !expired;
            return (
              <tr key={i.id}>
                <td>{i.note || i.email || '—'}{i.note && i.email && <div className="muted">{i.email}</div>}</td>
                <td>{status}</td>
                <td>{open && <button onClick={() => navigator.clipboard.writeText(i.url)}>Copy</button>}</td>
                <td>{open && <button className="danger" onClick={async () => { await fetch(`/api/invites/${i.id}`, { method: 'DELETE' }); load(); }}>Revoke</button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
