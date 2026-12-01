'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function LiveRefresh({ intervalMs }: { intervalMs: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, intervalMs);
    const v = () => { if (document.visibilityState === 'visible') router.refresh(); };
    document.addEventListener('visibilitychange', v);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); };
  }, [router, intervalMs]);
  return null;
}
