'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { SESSION_QUERY_KEY } from './use-auth';

/**
 * Tabs of the same site can talk to each other through a BroadcastChannel.
 * When one tab signs in or out, it tells the others, and they check the session again,
 * so an old tab never keeps showing "Profile" and "Sign out" after you signed out.
 */
type AuthMessage = 'signed-in' | 'signed-out';
const CHANNEL_NAME = 'auth';

/** Tell the OTHER tabs (a tab never receives its own message). */
export function announceAuthChange(message: AuthMessage) {
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.postMessage(message);
  channel.close();
}

/** Listens for the other tabs. Rendered once, in AppProviders. Shows nothing. */
export function AuthSync() {
  const queryClient = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<AuthMessage>) => {
      if (event.data === 'signed-out') {
        queryClient.removeQueries(); // forget this user's data (profile…)
      }
      queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY }); // ask "who am I?" again
      router.refresh(); // re-run the page guard (proxy.ts) for the page we're on
    };
    return () => channel.close();
  }, [queryClient, router]);

  return null;
}
