import { redirect } from 'next/navigation';
import { one } from '@/lib/db';
import AuthForm from '@/components/AuthForm';

export const dynamic = 'force-dynamic';

export default async function Setup() {
  if (await one('SELECT 1 FROM users LIMIT 1')) redirect('/login');
  const fields = [
    ...(process.env.ADMIN_SETUP_TOKEN ? [{ name: 'setupToken', label: 'Setup token (ADMIN_SETUP_TOKEN)', type: 'password' }] : []),
    { name: 'username', label: 'Admin username', autoComplete: 'username' },
    { name: 'email', label: 'Email (for notifications)', type: 'email', autoComplete: 'email', required: false },
    { name: 'password', label: 'Password (8+ chars)', type: 'password', autoComplete: 'new-password' },
  ];
  return (
    <div className="card narrow">
      <h1>First-run setup</h1>
      <p className="muted">Create the admin account. Only the admin can send invites.</p>
      <AuthForm endpoint="/api/auth/setup" submit="Create admin" fields={fields} redirect="/invites" />
    </div>
  );
}
