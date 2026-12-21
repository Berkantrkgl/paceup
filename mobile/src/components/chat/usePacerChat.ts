// Pacer sohbetinin motoru: mesajlar, SSE akışı, form yanıtları, hatalar ve saklama.
// Ekran yalnızca çizer; ağ ve durum burada.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import i18n from "i18next";
import EventSource from "react-native-sse";

import { API_URL, FASTAPI_URL } from "@/constants/Config";
import {
  clearThread,
  loadThread,
  newThreadId,
  saveThread,
} from "@/lib/chatThread";
import type { ChatMessage, NoticeKind } from "@/types/plans";
import { AuthContext } from "@/utils/authContext";

type StreamEvents =
  "token" | "ask_user" | "token_usage" | "tool_use_notification" | "status";

/**
 * Akan metin sabit bir ritimle açılır: Bedrock parça parça ve düzensiz gönderir;
 * her tikte birikmişin bir kısmı yazılır, birikme büyürse hızlanır (≈6 tikte yetişir).
 * Her token'da yeniden çizim yok.
 */
const REVEAL_TICK_MS = 33;
/** Birikme bu kadar tikte erir (≈330 ms gecikme): parça gelişleri düzleşir. */
const REVEAL_CATCH_UP = 10;
/** Taban hız ≈ 90 karakter/sn: kısa cevaplar da akarak gelir. */
const REVEAL_MIN_CHARS = 3;

/** Bir parçanın sonu emojinin ortasına (UTF-16 vekil çiftine) denk gelmesin. */
function takeChars(text: string, n: number): number {
  if (n >= text.length) return text.length;
  const code = text.charCodeAt(n - 1);
  return code >= 0xd800 && code <= 0xdbff ? n + 1 : n;
}

let idSeq = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now()}-${++idSeq}`;

function noticeFor(status: number | undefined): NoticeKind {
  if (status === 402) return "quota";
  if (status === 413) return "tooLong";
  if (status === 429) return "rateLimit";
  if (!status) return "connection";
  return "server";
}

type Options = {
  userId: string | null;
  /**
   * Plan üretme aracı çalıştıktan sonra çağrılır: ekran planları yeniden çeker ve
   * yeni kurulan planın id'sini döner (yoksa null).
   */
  onPlanMaybeCreated: () => Promise<string | null>;
};

export function usePacerChat({ userId, onPlanMaybeCreated }: Options) {
  const { getValidToken, user, refreshUserData } = useContext(AuthContext);

  const [loaded, setLoaded] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [canUseChat, setCanUseChat] = useState(true);
  const [remainingTokens, setRemainingTokens] = useState<number | null>(null);

  const sourceRef = useRef<EventSource<StreamEvents> | null>(null);
  const registeredRef = useRef<string | null>(null);
  const lastPayloadRef = useRef<any[] | null>(null);
  const onPlanRef = useRef(onPlanMaybeCreated);
  onPlanRef.current = onPlanMaybeCreated;

  // --- Kota: AuthContext kullanıcısından ---
  useEffect(() => {
    if (!user) return;
    setRemainingTokens(user.remaining_tokens ?? null);
    setCanUseChat(user.can_use_chat ?? true);
  }, [user]);

  // --- Açılışta saklanan sohbet ---
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    (async () => {
      const stored = await loadThread(userId);
      if (!alive) return;
      if (stored) {
        setThreadId(stored.threadId);
        setMessages(stored.messages);
        registeredRef.current = stored.threadId;
      } else {
        setThreadId(newThreadId());
        setMessages([]);
      }
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  // --- Saklama: akış bitince ---
  useEffect(() => {
    if (!loaded || !userId || !threadId || isTyping) return;
    if (messages.length === 0) {
      clearThread();
      return;
    }
    saveThread({
      userId,
      threadId,
      updatedAt: new Date().toISOString(),
      messages,
    });
  }, [loaded, userId, threadId, messages, isTyping]);

  // --- Ekran kapanınca akışı kapat ---
  useEffect(
    () => () => {
      sourceRef.current?.removeAllEventListeners();
      sourceRef.current?.close();
    },
    [],
  );

  // Thread'i backend'e bağla — hesap silinince checkpoint'ler bu id ile temizlenir.
  const registerThread = useCallback(
    async (id: string) => {
      if (registeredRef.current === id) return;
      registeredRef.current = id;
      const token = await getValidToken();
      if (!token) return;
      fetch(`${API_URL}/users/register_chat_session/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ thread_id: id }),
      }).catch(() => {
        // Best-effort — kayıt başarısızsa sohbet yine de çalışsın.
      });
    },
    [getValidToken],
  );

  const reportTokenUsage = useCallback(
    async (tokensUsed: number) => {
      if (tokensUsed <= 0) return;
      try {
        const token = await getValidToken();
        if (!token) return;
        const res = await fetch(`${API_URL}/users/update_token_usage/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ tokens_used: tokensUsed }),
        });
        if (!res.ok) return;
        const data = await res.json();
        setRemainingTokens(data.remaining_tokens ?? null);
        setCanUseChat(data.can_use_chat ?? true);
        await refreshUserData();
      } catch {
        // Kullanım bir sonraki /users/me ile düzelir.
      }
    },
    [getValidToken, refreshUserData],
  );

  const pushNotice = (kind: NoticeKind) =>
    setMessages((prev) => [
      ...prev.filter((m) => m.sender !== "notice"),
      {
        id: nextId("notice"),
        sender: "notice",
        notice: kind,
        timestamp: new Date(),
      },
    ]);

  // ============================================================
  // SSE akışı
  // ============================================================
  const stream = useCallback(
    async (payloadMessages: any[]) => {
      if (!threadId) return;
      if (!canUseChat) {
        pushNotice("quota");
        return;
      }
      const token = await getValidToken();
      if (!token) {
        pushNotice("server");
        return;
      }
      registerThread(threadId);
      lastPayloadRef.current = payloadMessages;

      // Uzun SSE oturumlarında access token düşerse graph-api Django'ya refresh ile bağlanır.
      const refreshToken = await AsyncStorage.getItem("auth-refresh-token");

      setIsTyping(true);
      let aiId = nextId("ai");
      let pending = "";
      let ticker: ReturnType<typeof setInterval> | null = null;
      let tokensUsed = 0;
      let planToolRan = false;
      let finished = false;

      setMessages((prev) => [
        ...prev.filter((m) => m.sender !== "notice"),
        {
          id: aiId,
          sender: "ai",
          text: "",
          timestamp: new Date(),
          isStreaming: true,
        },
      ]);

      /**
       * Metni akan Pacer satırına ekler. Plan üretiminden sonraki satır ilk kelimeyle
       * doğar ve bekleme satırını kapatır: ekranda hep tek bir tavşan döner.
       */
      const append = (chunk: string) => {
        const target = aiId;
        setMessages((prev) => {
          if (prev.some((m) => m.id === target)) {
            return prev.map((m) =>
              m.id === target ? { ...m, text: (m.text ?? "") + chunk } : m,
            );
          }
          return [
            ...prev.map((m) =>
              m.sender === "system_info" && !m.done ? { ...m, done: true } : m,
            ),
            {
              id: target,
              sender: "ai",
              text: chunk,
              timestamp: new Date(),
              isStreaming: true,
            },
          ];
        });
      };

      const reveal = () => {
        if (!pending) {
          if (ticker) clearInterval(ticker);
          ticker = null;
          return;
        }
        const n = takeChars(
          pending,
          Math.max(
            REVEAL_MIN_CHARS,
            Math.ceil(pending.length / REVEAL_CATCH_UP),
          ),
        );
        append(pending.slice(0, n));
        pending = pending.slice(n);
      };

      /** Bekleyen her şeyi hemen yaz (araç, form ya da akış sonu gelince). */
      const flush = () => {
        if (ticker) clearInterval(ticker);
        ticker = null;
        if (!pending) return;
        const chunk = pending;
        pending = "";
        append(chunk);
      };

      const es = new EventSource<StreamEvents>(`${FASTAPI_URL}/chat-stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          thread_id: threadId,
          messages: payloadMessages,
          refresh_token: refreshToken,
          // Pacer kullanıcının yazdığı dilde konuşur; yazı yokken uygulamanın dili
          language: i18n.language,
        }),
        pollingInterval: 0,
      });
      sourceRef.current = es;

      const finish = async (failure?: NoticeKind) => {
        if (finished) return;
        finished = true;
        flush();
        es.removeAllEventListeners();
        es.close();
        if (sourceRef.current === es) sourceRef.current = null;

        // Boş kalan Pacer satırını at, bekleme satırını kapat
        setMessages((prev) =>
          prev
            .filter(
              (m) =>
                !(m.sender === "ai" && m.isStreaming && !(m.text ?? "").trim()),
            )
            .map((m) =>
              m.isStreaming
                ? { ...m, isStreaming: false }
                : m.sender === "system_info" && !m.done
                  ? { ...m, done: true }
                  : m,
            ),
        );
        if (failure) {
          if (failure === "quota") setCanUseChat(false);
          pushNotice(failure);
        }
        setIsTyping(false);

        if (tokensUsed > 0) reportTokenUsage(tokensUsed);

        if (planToolRan) {
          const planId = await onPlanRef.current();
          if (planId) {
            setMessages((prev) =>
              prev.some((m) => m.sender === "plan" && m.planId === planId)
                ? prev
                : [
                    ...prev,
                    {
                      id: nextId("plan"),
                      sender: "plan",
                      planId,
                      timestamp: new Date(),
                    },
                  ],
            );
          }
        }
      };

      es.addEventListener("token", (event) => {
        if (!event.data) return;
        try {
          const data = JSON.parse(event.data);
          if (!data.content) return;
          pending += data.content;
          if (!ticker) ticker = setInterval(reveal, REVEAL_TICK_MS);
        } catch {
          // bozuk parça — atla
        }
      });

      es.addEventListener("token_usage", (event) => {
        if (!event.data) return;
        try {
          tokensUsed += JSON.parse(event.data).total_tokens || 0;
        } catch {
          // yok say
        }
      });

      // Plan üretme aracı çalışıyor: bekleme satırı, ardından yeni bir Pacer satırı
      es.addEventListener("tool_use_notification", (event) => {
        planToolRan = true;
        let tool: string | undefined;
        try {
          tool = event.data ? JSON.parse(event.data).name : undefined;
        } catch {
          // ad yoksa plan kurma sayılır
        }
        flush();
        const prevId = aiId;
        aiId = nextId("ai");
        setMessages((prev) => [
          ...prev
            .filter((m) => !(m.id === prevId && !(m.text ?? "").trim()))
            .map((m) => (m.id === prevId ? { ...m, isStreaming: false } : m)),
          // Pacer'ın sonraki satırı burada açılmaz: ilk kelimeyle doğar (append)
          {
            id: nextId("working"),
            sender: "system_info",
            tool,
            timestamp: new Date(),
          },
        ]);
      });

      // Pacer bir form istiyor
      es.addEventListener("ask_user", (event) => {
        if (!event.data) return;
        try {
          const tool = JSON.parse(event.data);
          if (!tool.name) return;
          flush();
          const prevId = aiId;
          setMessages((prev) => {
            const base = prev
              .filter((m) => !(m.id === prevId && !(m.text ?? "").trim()))
              .map((m) => (m.id === prevId ? { ...m, isStreaming: false } : m));
            if (base.some((m) => m.id === tool.id)) return base;
            return [
              ...base,
              {
                id: tool.id,
                sender: "tool_widget",
                text: "",
                timestamp: new Date(),
                toolData: {
                  id: tool.id,
                  name: tool.name,
                  input: tool.input,
                  submitted: false,
                },
              },
            ];
          });
          setIsTyping(false);
        } catch {
          // yok say
        }
      });

      es.addEventListener("status", () => finish());
      es.addEventListener("error", (event: any) => {
        // chatapi'nin kendi "error" olayı (sunucuda istisna): veri taşır
        if (event.data) {
          finish("server");
        } else if (event.type === "error") {
          // Akış başladıktan sonra 200 ile kopma: bağlantı
          const status = event.xhrStatus === 200 ? 0 : event.xhrStatus;
          finish(noticeFor(status));
        } else {
          finish("connection");
        }
      });
    },
    [threadId, canUseChat, getValidToken, registerThread, reportTokenUsage],
  );

  // ============================================================
  // Kullanıcı eylemleri
  // ============================================================
  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || isTyping) return;
      setMessages((prev) => [
        ...prev.filter((m) => m.sender !== "notice"),
        { id: nextId("user"), sender: "user", text, timestamp: new Date() },
      ]);
      stream([{ role: "user", content: [{ type: "text", text }] }]);
    },
    [isTyping, stream],
  );

  /**
   * Form yanıtı: form sohbetten kalkar, yerine kullanıcının yanıt balonu (summary)
   * gelir; summary mesajla saklanır, yeniden açılışta da görünür.
   */
  const submitTool = useCallback(
    (toolId: string, response: object, summary: string) => {
      const name = messages.find((m) => m.id === toolId)?.toolData?.name ?? "";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === toolId && m.toolData
            ? {
                ...m,
                toolData: { ...m.toolData, submitted: true, answer: summary },
              }
            : m,
        ),
      );
      stream([
        {
          role: "tool",
          tool_call_id: toolId,
          tool_name: name,
          content: JSON.stringify(response),
          // Sohbet geçmişinde görünen kısa hâli (yanıt balonundaki metin)
          display: summary,
        },
      ]);
    },
    [messages, stream],
  );

  /** Son gönderimi tekrar dener (bağlantı ya da sunucu hatasından sonra). */
  const retry = useCallback(() => {
    const payload = lastPayloadRef.current;
    if (payload) stream(payload);
  }, [stream]);

  const startNew = useCallback(async () => {
    sourceRef.current?.removeAllEventListeners();
    sourceRef.current?.close();
    sourceRef.current = null;
    setIsTyping(false);
    await clearThread();
    lastPayloadRef.current = null;
    setThreadId(newThreadId());
    setMessages([]);
  }, []);

  /** Geçmiş'teki bir sohbeti açık sohbet yapar (kaldığı yerden devam). Telefona kayıt
   *  mevcut kaydetme etkisiyle olur; açık sohbet zaten sunucuda Geçmiş'te. */
  const resume = useCallback((id: string, restored: ChatMessage[]) => {
    sourceRef.current?.removeAllEventListeners();
    sourceRef.current?.close();
    sourceRef.current = null;
    setIsTyping(false);
    lastPayloadRef.current = null;
    setThreadId(id);
    setMessages(restored);
  }, []);

  const activeToolId =
    messages.find((m) => m.sender === "tool_widget" && !m.toolData?.submitted)
      ?.id ?? null;

  return {
    loaded,
    threadId,
    messages,
    isTyping,
    activeToolId,
    canUseChat,
    remainingTokens,
    send,
    submitTool,
    retry,
    startNew,
    resume,
  };
}
