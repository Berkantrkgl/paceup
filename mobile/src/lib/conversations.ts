// Pacer'la önceki sohbetler (sunucudaki kopya, v1.1). Yazan chatapi; uygulama okur ve siler.

import { API_URL } from "@/constants/Config";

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

export async function fetchConversations(
  token: string,
): Promise<ConversationSummary[]> {
  const data = await (await request("/chat/conversations/", token)).json();
  return Array.isArray(data) ? data : (data.results ?? []);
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
