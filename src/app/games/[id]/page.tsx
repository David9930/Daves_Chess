import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { getGameState } from '@/lib/games';
import GameClient from '@/components/GameClient';

export const dynamic = 'force-dynamic';

export default async function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const state = await getGameState((await params).id, user);
  if (!state) notFound();
  return <GameClient initial={state} />;
}
