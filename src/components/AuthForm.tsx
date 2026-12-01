'use client';
import { useState } from 'react';

type Field = { name: string; label: string; type?: string; autoComplete?: string; required?: boolean };

export default function AuthForm({ endpoint, fields, submit, extra = {}, redirect = '/' }:
  { endpoint: string; fields: Field[]; submit: string; extra?: Record<string, string>; redirect?: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError('');
      const data = Object.fromEntries(new FormData(e.currentTarget).entries());
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, ...extra }) });
      if (r.ok) { location.href = redirect; return; }
      setError((await r.json().catch(() => ({}))).error || 'Something went wrong');
      setBusy(false);
    }}>
      {fields.map((f) => (
        <div key={f.name}>
          <label htmlFor={f.name}>{f.label}</label>
          <input id={f.name} name={f.name} type={f.type || 'text'} autoComplete={f.autoComplete} required={f.required !== false} />
        </div>
      ))}
      {error && <div className="error">{error}</div>}
      <button className="primary full" disabled={busy}>{busy ? '…' : submit}</button>
    </form>
  );
}
