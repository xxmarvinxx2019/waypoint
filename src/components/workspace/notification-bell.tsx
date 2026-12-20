"use client";

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Bell, Radio } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

const NOTIFICATIONS_UPDATED = 'waypoint:notifications-updated';

type Props = { active: boolean; businessId: string; userId: string };

export function NotificationBell({ active, businessId, userId }: Props) {
  const [count, setCount] = useState(0);
  const [connected, setConnected] = useState(false);

  const loadCount = useCallback(async () => {
    try {
      const response = await fetch('/api/workspace/notifications', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      setCount(Math.max(0, Number(data.unread) || 0));
    } catch {
      // Keep the last known count during temporary network failures.
    }
  }, []);

  useEffect(() => {
    let live = true;
    const supabase = createClient();
    const topic = `workspace-notifications:${businessId}:${userId}`;
    const channel = supabase.channel(topic, { config: { private: true } })
      .on('broadcast', { event: 'notification_created' }, () => {
        if (!live) return;
        void loadCount();
        window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED));
      })
      .subscribe((status) => {
        if (live) setConnected(status === 'SUBSCRIBED');
      });

    const onUpdated = () => { void loadCount(); };
    const onFocus = () => { void loadCount(); };
    const onVisibility = () => { if (document.visibilityState === 'visible') void loadCount(); };
    void loadCount();

    // Reconciliation fallback: the existing API evaluates time-based and
    // condition-based alerts. Realtime handles delivery as soon as a row is inserted.
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void loadCount(); }, 30000);
    window.addEventListener(NOTIFICATIONS_UPDATED, onUpdated);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      live = false;
      window.clearInterval(interval);
      window.removeEventListener(NOTIFICATIONS_UPDATED, onUpdated);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      setConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [businessId, userId, loadCount]);

  return (
    <Link
      href="/dashboard/notifications"
      aria-label={`Notifications${count ? `, ${count} unread` : ''}`}
      title={connected ? 'Notifications · Live' : 'Notifications · Connecting'}
      className={`relative flex h-10 w-10 items-center justify-center rounded-full border transition ${active ? 'border-[#b9ddc4] bg-[#edf7ef] text-[#087a4b]' : 'border-[#e5ebe6] bg-white text-[#64736b] hover:bg-[#f4f8f4] hover:text-[#087a4b]'}`}
    >
      <Bell size={19} />
      {count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#d94848] px-1 text-[9px] font-bold text-white">
          {count > 9 ? '9+' : count}
        </span>
      )}
      <span className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white ${connected ? 'bg-emerald-500' : 'bg-amber-400'}`} aria-label={connected ? 'Live connection active' : 'Connecting to live notifications'} />
    </Link>
  );
}
