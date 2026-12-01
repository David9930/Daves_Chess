'use client';
import { useState } from 'react';

export default function SettingsClient({ email, notifyEmail, username }: { email: string; notifyEmail: boolean; username: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (data: Record<string, unknown>, form?: HTMLFormElement) => {
    const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const j = await r.json();
    setMsg(r.ok ? { ok: true, text: 'Saved' } : { ok: false, text: j.error });
    if (r.ok) form?.reset();
  };
  return (
    <div className="card narrow">
      <h1>Settings</h1>
      <p className="muted">Signed in as <strong>{username}</strong></p>
      <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); save({ email: f.get('email'), notifyEmail: f.get('notify') === 'on' }); }}>
        <label>Email</label>
        <input name="email" type="email" defaultValue={email} />
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text)' }}>
          <input name="notify" type="checkbox" defaultChecked={notifyEmail} style={{ width: 'auto' }} /> Email me when my opponent moves
        </label>
        <button className="primary full">Save</button>
      </form>
      <h2>Change password</h2>
      <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); save({ currentPassword: f.get('cur'), newPassword: f.get('new') }, e.currentTarget); }}>
        <label>Current password</label>
        <input name="cur" type="password" autoComplete="current-password" required />
        <label>New password (8+ chars)</label>
        <input name="new" type="password" autoComplete="new-password" required />
        <button className="full">Change password</button>
      </form>
      {msg && <div className={msg.ok ? 'ok' : 'error'} style={{ marginTop: 12 }}>{msg.text}</div>}
    </div>
  );
}
