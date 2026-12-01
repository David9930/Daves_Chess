import { requireUser } from '@/lib/auth';
import SettingsClient from '@/components/SettingsClient';

export const dynamic = 'force-dynamic';

export default async function Settings() {
  const u = await requireUser();
  return <SettingsClient email={u.email || ''} notifyEmail={u.notify_email} username={u.username} />;
}
