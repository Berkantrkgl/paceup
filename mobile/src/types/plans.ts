// "plan": Pacer'ın sohbette kurduğu plan, kurulduğu yerde kart olarak durur.
// "notice": sohbet içi uyarı (kota, bağlantı, mesaj çok uzun) — saklanmaz.
// "system_info": plan üretilirken gösterilen bekleme satırı.
export type MessageType =
  "user" | "ai" | "tool_widget" | "system_info" | "plan" | "notice";

export type NoticeKind =
  "quota" | "tooLong" | "rateLimit" | "connection" | "server";

export interface ChatMessage {
  id: string;
  text?: string; // Normal mesajlar için
  sender: MessageType;
  timestamp: Date;
  isStreaming?: boolean;
  // Tool Widget için özel alanlar:
  toolData?: {
    id: string; // tool_call_id
    name: string; // request_runner_profile vb.
    submitted?: boolean; // Kullanıcı butona bastı mı?
    input?: Record<string, any>; // Tool'a gelen parametreler
    /** Kullanıcının yanıtının tek satırlık özeti; yanıt balonunda görünür */
    answer?: string;
  };
  /** sender "plan" ise kurulan programın id'si */
  planId?: string;
  /** sender "notice" ise uyarının türü */
  notice?: NoticeKind;
  /** system_info bitti mi (plan kuruldu ya da akış kesildi) */
  done?: boolean;
  /** system_info: çalışan araç (plan kurma ya da plan değiştirme) */
  tool?: string;
}
