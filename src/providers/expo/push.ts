import { optionalEnv } from '../env';
import type { PushProvider } from '../types';

/** Expo Push API. Works the same on Supabase or AWS hosting. */
export const expoPush: PushProvider = {
  async send(messages) {
    let sent = 0;
    let failed = 0;
    const invalidTokens: string[] = [];
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
      const token = optionalEnv('EXPO_ACCESS_TOKEN');
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify(chunk.map((m) => ({ to: m.to, title: m.title, body: m.body, data: m.data, sound: 'default' }))),
      });
      if (!res.ok) {
        failed += chunk.length;
        continue;
      }
      const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      (json.data ?? []).forEach((t, idx) => {
        if (t.status === 'ok') sent++;
        else {
          failed++;
          if (t.details?.error === 'DeviceNotRegistered') invalidTokens.push(chunk[idx].to);
        }
      });
    }
    return { sent, failed, invalidTokens };
  },
};
