// Ücretsiz sohbet hakkı: bir kerelik token hakkı (aylık değil). Sınır sunucuda;
// istemci kalan hakkı sunucunun remaining_tokens alanından okur.

/** Bunun altında kalan hak "sona yaklaştın" sayılır (sohbet ve Profil aynı eşik). */
export const QUOTA_WARNING_TOKENS = 10000;

/** Kalan hakkın oranı (0–1). Premium ya da bilinmiyorsa null. */
export function allowanceRatio(user: {
  is_premium: boolean;
  remaining_tokens: number | null;
  total_tokens_used: number;
}): number | null {
  if (user.is_premium || user.remaining_tokens == null) return null;
  const limit = user.remaining_tokens + (user.total_tokens_used || 0);
  if (limit <= 0) return 0;
  return Math.max(0, Math.min(1, user.remaining_tokens / limit));
}
