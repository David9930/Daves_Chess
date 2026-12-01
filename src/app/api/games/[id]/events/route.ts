import { currentUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { addPresence, ensureListener, publish, removePresence, subscribe } from '@/lib/realtime';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) return new Response('Unauthorized', { status: 401 });
  const id = (await params).id;
  const g = await one('SELECT white_id, black_id FROM games WHERE id=$1', [id]);
  if (!g) return new Response('Not found', { status: 404 });
  const player = g.white_id === u.id || g.black_id === u.id;
  if (!player && !u.is_admin) return new Response('Forbidden', { status: 403 });
  await ensureListener();

  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (data: unknown) => {
        try { controller.enqueue(enc.encode(`data: ${JSON.stringify(data)}\n\n`)); } catch {}
      };
      send({ type: 'hello' });
      const unsub = subscribe(id, send);
      const ping = setInterval(() => { try { controller.enqueue(enc.encode(': ping\n\n')); } catch {} }, 20000);
      if (player) { addPresence(id, u.id); void publish(id, 'presence'); }
      let done = false;
      cleanup = () => {
        if (done) return;
        done = true;
        clearInterval(ping);
        unsub();
        if (player) { removePresence(id, u.id); void publish(id, 'presence').catch(() => {}); }
        try { controller.close(); } catch {}
      };
      req.signal.addEventListener('abort', cleanup);
    },
    cancel() { cleanup(); },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
