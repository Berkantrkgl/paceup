// Pacer'la önceki sohbetler (sunucudaki kopya, v1.1). Yazan chatapi; uygulama okur ve siler.

import { API_URL } from "@/constants/Config";
import type { ChatMessage } from "@/types/plans";

export type ConversationSummary = {
  id: string;
  thread_id: string;
  title: string;
  language: string;
  program_id: string | null;
  created_at: string;
  last_message_at: string;
  message_count: number;
};

export type ConversationMessage = {
  id: number;
  role: "user" | "coach" | "answer";
  text: string;
  created_at: string;
};

export type ConversationDetail = ConversationSummary & {
  messages: ConversationMessage[];
};

async function request(path: string, token: string, init?: RequestInit) {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(String(res.status));
  return res;
}

/** Bir sayfa sohbet (en yeni önce, 30'arlı). */
export async function fetchConversations(
  token: string,
  page = 1,
): Promise<{ items: ConversationSummary[]; hasMore: boolean }> {
  const data = await (
    await request(`/chat/conversations/?page=${page}`, token)
  ).json();
  if (Array.isArray(data)) return { items: data, hasMore: false };
  return { items: data.results ?? [], hasMore: !!data.next };
}

export type ChatGroupKey = "today" | "yesterday" | "week" | "month" | string;

/** Kenar çubuğu grupları: Bugün, Dün, Son 7 gün, Son 30 gün, sonra ay ay. */
export function groupConversations(
  items: ConversationSummary[],
  monthLabel: (d: Date) => string,
): { key: ChatGroupKey; label?: string; items: ConversationSummary[] }[] {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const day = 24 * 60 * 60 * 1000;
  const groups: {
    key: ChatGroupKey;
    label?: string;
    items: ConversationSummary[];
  }[] = [];
  for (const c of items) {
    const d = new Date(c.last_message_at);
    const diff =
      startOfToday.getTime() -
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    let key: ChatGroupKey;
    let label: string | undefined;
    if (diff <= 0) key = "today";
    else if (diff <= day) key = "yesterday";
    else if (diff <= 7 * day) key = "week";
    else if (diff <= 30 * day) key = "month";
    else {
      key = `${d.getFullYear()}-${d.getMonth()}`;
      label = monthLabel(d);
    }
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(c);
    else groups.push({ key, label, items: [c] });
  }
  return groups;
}

export async function fetchConversation(
  token: string,
  id: string,
): Promise<ConversationDetail> {
  return (await request(`/chat/conversations/${id}/`, token)).json();
}

export async function deleteConversation(token: string, id: string) {
  await request(`/chat/conversations/${id}/`, token, { method: "DELETE" });
}

/** Sunucudaki sohbeti uygulamanın sohbet satırlarına çevirir (devam etmek için). */
export function toChatMessages(c: ConversationDetail): ChatMessage[] {
  const out: ChatMessage[] = c.messages.map((m) => ({
    id: `h-${m.id}`,
    sender: m.role === "coach" ? "ai" : "user",
    text: m.text,
    timestamp: new Date(m.created_at),
  }));
  if (c.program_id) {
    out.push({
      id: `h-plan-${c.program_id}`,
      sender: "plan",
      planId: c.program_id,
      timestamp: new Date(c.last_message_at),
    });
  }
  return out;
}
