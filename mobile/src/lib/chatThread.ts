// Pacer sohbetinin telefonda saklanması.
//
// Sunucu (chatapi) bir sohbetin hafızasını LangGraph checkpoint'lerinde tutar ve son
// mesajdan 7 gün sonra siler (backend: cleanup_chat_checkpoints). Telefon aynı
// thread_id'yi ve mesajları bundan biraz kısa süre saklar: ekranda görünen sohbeti
// Pacer da hatırlıyor olur. Süre dolunca ya da "Yeni sohbet" denince yeni thread açılır.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";

import type { ChatMessage } from "@/types/plans";

const STORAGE_KEY = "pacer-thread-v1";

/** Sunucunun 7 günlük penceresinin içinde kalmak için bir gün pay. */
const KEEP_MS = 6 * 24 * 60 * 60 * 1000;

export type StoredThread = {
  userId: string;
  threadId: string;
  /** ISO zaman damgası — son mesajın zamanı */
  updatedAt: string;
  messages: ChatMessage[];
};

export function newThreadId(): string {
  return `thread-${Crypto.randomUUID()}`;
}

/** Saklanan sohbet; başka kullanıcınınsa, süresi dolmuşsa ya da bozuksa null. */
export async function loadThread(userId: string): Promise<StoredThread | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredThread;
    if (stored.userId !== userId || !stored.threadId) return null;
    if (Date.now() - new Date(stored.updatedAt).getTime() > KEEP_MS) {
      await AsyncStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return {
      ...stored,
      messages: (stored.messages ?? []).map((m) => ({
        ...m,
        timestamp: new Date(m.timestamp),
        isStreaming: false,
        // Yarıda kalan bekleme satırı geri gelince dönmeye devam etmesin
        done: m.sender === "system_info" ? true : m.done,
      })),
    };
  } catch {
    return null;
  }
}

/** Uyarılar ve boş mesajlar saklanmaz; bir sonraki açılışta anlamları kalmaz. */
export async function saveThread(thread: StoredThread): Promise<void> {
  const messages = thread.messages.filter(
    (m) =>
      m.sender !== "notice" &&
      !(m.sender === "ai" && !(m.text ?? "").trim()) &&
      !(m.sender === "system_info" && !m.done),
  );
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...thread, messages }),
    );
  } catch {
    // Saklanamazsa sohbet yine de bu oturumda sürer.
  }
}

export async function clearThread(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // yok say
  }
}
