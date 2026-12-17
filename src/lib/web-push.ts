import { sendNotification, setVapidDetails } from "web-push";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { AnnouncementPriority } from "@/lib/types";

export interface PushBroadcastInput {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  priority?: AnnouncementPriority;
  isOfficial?: boolean;
}

export interface PushBroadcastStats {
  configured: boolean;
  sent: number;
  failed: number;
  pruned: number;
}

interface StoredSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

const BATCH_SIZE = 25;

export async function broadcastAnnouncementPush(
  input: PushBroadcastInput
): Promise<PushBroadcastStats> {
  if (typeof window !== "undefined") {
    throw new Error("broadcastAnnouncementPush() est réservé au serveur.");
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:admin@ia-fsmeknes.ma";

  if (!publicKey || !privateKey) {
    return { configured: false, sent: 0, failed: 0, pruned: 0 };
  }

  setVapidDetails(subject, publicKey, privateKey);

  const adminClient = getSupabaseAdmin();
  const { data: rows, error } = await adminClient
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth");

  if (error || !rows || rows.length === 0) {
    return { configured: true, sent: 0, failed: 0, pruned: 0 };
  }

  const subscriptions = rows as StoredSubscriptionRow[];
  const formattedTitle =
    input.isOfficial && input.priority === "urgent"
      ? `[AVIS OFFICIEL • URGENT] ${input.title}`
      : input.isOfficial
        ? `[AVIS OFFICIEL] ${input.title}`
        : input.priority === "urgent"
          ? `[URGENT] ${input.title}`
          : input.title;

  const payload = JSON.stringify({
    title: formattedTitle,
    body: input.body.slice(0, 220),
    url: input.url || "/",
    icon: "/icons/icon-192x192.png?v=2",
    badge: "/icons/icon-192x192.png?v=2",
    tag: input.tag || "ia-fsmeknes-announcement",
  });

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];

  for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
    const chunk = subscriptions.slice(i, i + BATCH_SIZE);
    const settled = await Promise.allSettled(
      chunk.map((sub) =>
        sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        )
      )
    );

    settled.forEach((result, idx) => {
      const sub = chunk[idx];
      if (!sub) return;
      if (result.status === "fulfilled") {
        sent++;
      } else {
        failed++;
        const err = result.reason as { statusCode?: number } | undefined;
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredIds.push(sub.id);
        }
      }
    });
  }

  if (expiredIds.length > 0) {
    await adminClient
      .from("push_subscriptions")
      .delete()
      .in("id", expiredIds);
  }

  return {
    configured: true,
    sent,
    failed,
    pruned: expiredIds.length,
  };
}
