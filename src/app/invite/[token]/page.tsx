import { one } from '@/lib/db';
import AuthForm from '@/components/AuthForm';

export const dynamic = 'force-dynamic';

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await one(
    `SELECT i.email, u.username AS inviter FROM invites i JOIN users u ON u.id=i.created_by
     WHERE i.token=$1 AND i.used_by IS NULL AND NOT i.revoked AND i.expires_at > now()`, [token]);
  if (!inv) {
    return <div className="card narrow"><h1>Invite unavailable</h1><p className="muted">This link is invalid, already used or expired. Ask for a new one.</p></div>;
  }
  return (
    <div className="card narrow">
      <h1>Join Dave&apos;s Chess</h1>
      <p className="muted">{inv.inviter} invited you to play. Pick a username and password.</p>
      <AuthForm endpoint="/api/auth/register" submit="Create account" extra={{ token }} fields={[
        { name: 'username', label: 'Username', autoComplete: 'username' },
        { name: 'email', label: 'Email (move notifications)', type: 'email', autoComplete: 'email' },
        { name: 'password', label: 'Password (8+ chars)', type: 'password', autoComplete: 'new-password' },
      ]} />
    </div>
  );
}
