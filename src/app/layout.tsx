import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';
import { currentUser } from '@/lib/auth';
import LogoutButton from '@/components/LogoutButton';

export const metadata: Metadata = { title: "Dave's Chess", description: 'Private online chess' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#16130f' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser().catch(() => null);
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">♞ Dave&apos;s Chess</Link>
          {user && (
            <nav>
              <Link href="/">Games</Link>
              <Link href="/games/new">New game</Link>
              {user.is_admin && <Link href="/invites">Invites</Link>}
              <Link href="/settings">{user.username}</Link>
              <LogoutButton />
            </nav>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
