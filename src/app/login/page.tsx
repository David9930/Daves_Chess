import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { one } from '@/lib/db';
import AuthForm from '@/components/AuthForm';

export const dynamic = 'force-dynamic';

export default async function Login() {
  if (await currentUser()) redirect('/');
  if (!(await one('SELECT 1 FROM users LIMIT 1'))) redirect('/setup');
  return (
    <div className="card narrow">
      <h1>Sign in</h1>
      <AuthForm endpoint="/api/auth/login" submit="Sign in" fields={[
        { name: 'username', label: 'Username', autoComplete: 'username' },
        { name: 'password', label: 'Password', type: 'password', autoComplete: 'current-password' },
      ]} />
      <p className="muted" style={{ fontSize: '.85rem', marginTop: 16 }}>Invite only. Ask the host for an invite link.</p>
    </div>
  );
}
