import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import InvitesClient from '@/components/InvitesClient';

export const dynamic = 'force-dynamic';

export default async function Invites() {
  const u = await requireUser();
  if (!u.is_admin) redirect('/');
  return <InvitesClient emailEnabled={!!process.env.RESEND_API_KEY} />;
}
