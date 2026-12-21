// Planlama: Pacer'la tek sohbet. Planlar sohbetin ürünü; kurulduğu yerde kart olarak
// durur, eskileri sohbetin başındaki "Geçmiş planlar" yığınında.

import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  useRouter,
} from "expo-router";
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SymbolView } from "expo-symbols";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
} from "react-native-reanimated";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import {
  NoticeRow,
  PACER_INDENT,
  PacerGreeting,
  PacerLine,
  TypingRow,
  UserBubble,
  WorkingRow,
} from "@/components/chat/ChatRows";
import { Composer } from "@/components/chat/Composer";
import { usePacerChat } from "@/components/chat/usePacerChat";
import { AvailabilityTool } from "@/components/chat/tools/AvailabilityTool";
import { PlanConfirmationTool } from "@/components/chat/tools/PlanConfirmationTool";
import { ProgramSetupTool } from "@/components/chat/tools/ProgramSetupTool";
import { RunnerProfileTool } from "@/components/chat/tools/RunnerProfileTool";
import { PlanCard } from "@/components/plans/PlanCard";
import { PacerSidebar } from "@/components/plans/PacerSidebar";
import {
  deleteConversation,
  fetchConversation,
  fetchConversations,
  toChatMessages,
  type ConversationSummary,
} from "@/lib/conversations";
import { PlansTour } from "@/components/tour/PlansTour";
import { ActionMenu, type MenuSpec } from "@/components/ui/ActionMenu";
import { AppText } from "@/components/ui/AppText";
import { Chip } from "@/components/ui/Chip";
import { ScreenLoader } from "@/components/ui/ScreenLoader";
import { API_URL } from "@/constants/Config";
import { intlLocale } from "@/i18n";
import { QUOTA_WARNING_TOKENS } from "@/lib/allowance";
import { toDateKey, type Program } from "@/lib/workouts";
import { useTheme } from "@/theme/ThemeContext";
import { motion, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import type { ChatMessage } from "@/types/plans";
import { AuthContext } from "@/utils/authContext";

/** Ücretsiz hakkın bu kadarı kalınca girişin üstünde sessiz bir satır belirir. */
const EASE = Easing.bezier(...motion.easing);
/** Yeni satır kompozerden yükselerek gelir; Reduce Motion açıksa Reanimated atlar. */
const ENTER = FadeInDown.duration(motion.duration.base + 50).easing(EASE);
/** Aynı satır biçim değiştirince (yazıyor → metin, form → yanıt) yerinde belirir. */
const SWAP = FadeIn.duration(motion.duration.base);
/**
 * Satırların yeri değişince (yeni mesaj, akan metnin yeni satırı) kayarak gider:
 * sıçrama yok. Akış sırasında her tikte yeniden başlar; kısa tutulur.
 */
const GLIDE = LinearTransition.duration(motion.duration.fast + 30).easing(EASE);

/**
 * Satırın canlandırma anahtarı: içeriği biçim değiştirince (yazıyor → metin,
 * form → yanıt balonu) satır yeniden girer.
 */
function animKeyOf(item: Item): string {
  if (item.kind !== "msg") return item.key;
  const m = item.msg;
  if (m.sender === "ai" && (m.text ?? "").trim()) return `${item.key}:text`;
  if (m.sender === "tool_widget" && m.toolData?.submitted)
    return `${item.key}:answer`;
  return item.key;
}

/** Hiçbir şey çizmeyecek mesaj listeye girmez (FlatList boşluğu yine de bırakırdı). */
function shows(m: ChatMessage): boolean {
  if (m.sender === "ai") return !!(m.text ?? "").trim() || !!m.isStreaming;
  if (m.sender === "system_info") return !m.done;
  if (m.sender === "notice") return !!m.notice;
  return true;
}

type Item =
  | { key: string; kind: "header" }
  | { key: string; kind: "divider"; label: string }
  | { key: string; kind: "lead"; text: string }
  | { key: string; kind: "plan"; program: Program; inThread: boolean }
  | { key: string; kind: "greeting" }
  | { key: string; kind: "loadError" }
  | { key: string; kind: "msg"; msg: ChatMessage; continued?: boolean };

/** Pacer'ın konuştuğu satırlar: arka arkaya gelenler tek blok gibi çizilir. */
function isPacerItem(item: Item): boolean {
  if (item.kind === "greeting") return true;
  if (item.kind !== "msg") return false;
  const s = item.msg.sender;
  return s === "ai" || s === "system_info" || s === "notice";
}

export default function PlansScreen() {
  const { t } = useTranslation();
  const { user, getValidToken } = useContext(AuthContext);
  const { colors, theme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const reducedMotion = useReducedMotion();
  // ?prefill=… girişi doldurur; ?history=1 kenar çubuğunu (Geçmiş) açar
  // ?focus=1 mesaj kutusuna odaklanır (klavye açılır)
  // ?resume=<sohbet id> Geçmiş'teki bir sohbeti açık sohbet yapar (kaldığı yerden devam)
  const { prefill, history, focus, resume } = useLocalSearchParams<{
    prefill?: string;
    history?: string;
    focus?: string;
    resume?: string;
  }>();

  const [programs, setPrograms] = useState<Program[]>([]);
  const [load, setLoad] = useState<"loading" | "ready" | "error">("loading");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menu, setMenu] = useState<MenuSpec | null>(null);
  /** Menü kenar çubuğundan açıldıysa onun modalının içinde çizilir */
  const [menuInSidebar, setMenuInSidebar] = useState(false);
  // Güncel durum ref'ten: kenar çubuğundan bekletilen eylem, çubuk kapandıktan sonra çalışır
  const sidebarOpenRef = useRef(false);
  sidebarOpenRef.current = sidebarOpen;
  const openMenu = (m: MenuSpec) => {
    setMenuInSidebar(sidebarOpenRef.current);
    setMenu(m);
  };
  const [draft, setDraft] = useState("");
  const [freshPlanId, setFreshPlanId] = useState<string | null>(null);

  const programsRef = useRef<Program[]>([]);
  const listRef = useRef<FlatList<Item>>(null);
  const inputRef = useRef<TextInput>(null);
  const composerRef = useRef<View>(null);
  const sidebarButtonRef = useRef<View>(null);
  /** Açılışta zaten var olan satırlar canlandırılmaz (saklanan sohbet geri gelirken). */
  const initialKeys = useRef<Set<string> | null>(null);
  // Mesaj kutusu klavyeyi her karede izler (parmakla sürükleyip kapatırken de):
  // alt pay klavye yüksekliği ya da sekme çubuğu, hangisi büyükse.
  const { height: keyboardHeight } = useReanimatedKeyboardAnimation();
  const tabInset = insets.bottom;
  const keyboardPad = useAnimatedStyle(() => ({
    paddingBottom: Math.max(-keyboardHeight.value, tabInset),
  }));

  const todayKey = toDateKey(new Date());

  // ─── Planlar ─────────────────────────────────────────────
  const fetchPrograms = useCallback(async (): Promise<Program[] | null> => {
    try {
      const token = await getValidToken();
      if (!token) throw new Error("token");
      const res = await fetch(`${API_URL}/programs/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const list: Program[] = Array.isArray(data) ? data : (data.results ?? []);
      programsRef.current = list;
      setPrograms(list);
      setLoad("ready");
      return list;
    } catch {
      // Planlar daha önce geldiyse eldekiler kalır
      setLoad((l) => (l === "ready" ? l : "error"));
      return null;
    }
  }, [getValidToken]);

  // ─── Önceki sohbetler (sunucudaki geçmiş) ───────────────
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [chatsPage, setChatsPage] = useState(1);
  const [hasMoreChats, setHasMoreChats] = useState(false);
  const [loadingMoreChats, setLoadingMoreChats] = useState(false);
  /** İlk sayfa (yeniden): odakta, yeni sohbette, devam edince */
  const fetchChats = useCallback(async () => {
    try {
      const token = await getValidToken();
      if (!token) return;
      const { items, hasMore } = await fetchConversations(token, 1);
      setConversations(items);
      setChatsPage(1);
      setHasMoreChats(hasMore);
    } catch {
      // Geçmiş gelmezse kenar çubuğu yalnızca planları gösterir
    }
  }, [getValidToken]);
  /** Kenar çubuğunun sonuna yaklaşınca sonraki sayfa */
  const loadMoreChats = useCallback(async () => {
    if (!hasMoreChats || loadingMoreChats) return;
    setLoadingMoreChats(true);
    try {
      const token = await getValidToken();
      if (!token) return;
      const next = chatsPage + 1;
      const { items, hasMore } = await fetchConversations(token, next);
      setConversations((list) => {
        const seen = new Set(list.map((c) => c.id));
        return [...list, ...items.filter((c) => !seen.has(c.id))];
      });
      setChatsPage(next);
      setHasMoreChats(hasMore);
    } catch {
      // bir sonraki kaydırmada yeniden dener
    } finally {
      setLoadingMoreChats(false);
    }
  }, [getValidToken, hasMoreChats, loadingMoreChats, chatsPage]);

  useFocusEffect(
    useCallback(() => {
      fetchPrograms();
      fetchChats();
    }, [fetchPrograms, fetchChats]),
  );

  /** Pacer plan aracını çalıştırdı: planları yenile, yeni kurulanı bul. */
  const onPlanMaybeCreated = useCallback(async () => {
    const before = new Set(programsRef.current.map((p) => p.id));
    const list = await fetchPrograms();
    const created = list?.find((p) => !before.has(p.id));
    if (!created) return null;
    setFreshPlanId(created.id);
    return created.id;
  }, [fetchPrograms]);

  const chat = usePacerChat({
    userId: user?.id ? String(user.id) : null,
    onPlanMaybeCreated,
  });

  // Ana Sayfa ve Takvim'deki hazır sorular yeni bir sohbette girişi doldurur; gönderen yine
  // kullanıcıdır. Açık sohbet varsa sormadan kapanır: zaten Geçmiş'te (kenar çubuğu).
  useEffect(() => {
    if (!prefill || !chat.loaded) return;
    const text = prefill;
    router.setParams({ prefill: undefined });
    (async () => {
      if (chat.messages.length > 0) {
        await chat.startNew();
        setFreshPlanId(null);
        setTimeout(fetchChats, 800);
      }
      setDraft(text);
    })();
    // yalnızca bağlantı gelince (ve sohbet yüklenince)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill, chat.loaded]);

  useEffect(() => {
    if (focus !== "1" || load !== "ready" || !chat.loaded) return;
    router.setParams({ focus: undefined });
    inputRef.current?.focus();
  }, [focus, load, chat.loaded, router]);

  useEffect(() => {
    if (history !== "1" || load !== "ready" || !chat.loaded) return;
    router.setParams({ history: undefined });
    setSidebarOpen(true);
    // yalnızca bağlantı gelince çalışsın
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, load, chat.loaded]);

  // ─── Eylemler ────────────────────────────────────────────
  const openPremium = () =>
    router.push({
      pathname: "/(protected)/premium",
      params: { reason: "token_limit" },
    });

  const scrollToNewest = () =>
    listRef.current?.scrollToOffset({ offset: 0, animated: true });

  const send = (text: string) => {
    scrollToNewest();
    chat.send(text);
  };

  const sendDraft = () => {
    if (!draft.trim()) return;
    send(draft);
    setDraft("");
  };

  const startNewChat = () => {
    Alert.alert(t("plans.newChatConfirmTitle"), t("plans.newChatConfirmBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("plans.newChatConfirm"),
        onPress: () => {
          chat.startNew();
          setDraft("");
          setFreshPlanId(null);
          // Biten sohbet sunucuda geçmişe yazıldı: listeye gelsin
          setTimeout(fetchChats, 800);
        },
      },
    ]);
  };

  const edgeSwipe = Gesture.Pan()
    .activeOffsetX(12)
    .failOffsetY([-12, 12])
    .onEnd((e) => {
      if (e.translationX > 40 || e.velocityX > 400)
        runOnJS(setSidebarOpen)(true);
    });

  /** Geçmişteki bir sohbeti açık sohbet yapar: kaldığı yerden devam edilir. */
  const resumeChat = async (id: string) => {
    try {
      const token = await getValidToken();
      if (!token) return;
      const detail = await fetchConversation(token, id);
      if (detail.thread_id !== chat.threadId) {
        chat.resume(detail.thread_id, toChatMessages(detail));
        setDraft("");
        setFreshPlanId(null);
        scrollToNewest();
        // Bırakılan sohbet kenar çubuğuna, devam edilen listeden çıkar
        setTimeout(fetchChats, 800);
      }
    } catch {
      Alert.alert(t("plans.chatLoadError"));
    }
  };

  useEffect(() => {
    if (!resume || !chat.loaded) return;
    router.setParams({ resume: undefined });
    resumeChat(resume);
    // yalnızca bağlantı gelince
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume, chat.loaded]);

  /** Kenar çubuğundan bir eylem: önce çubuk kapanır; eylem, modal tamamen kalktığında
   *  (onClosed) çalışır. Kapanırken sayfa açılınca saydam modal üstte kalıp geri tuşunu
   *  yutuyordu. */
  const pendingFromSidebar = useRef<(() => void) | null>(null);
  const fromSidebar = (fn: () => void) => {
    pendingFromSidebar.current = fn;
    setSidebarOpen(false);
  };
  const onSidebarClosed = () => {
    const fn = pendingFromSidebar.current;
    pendingFromSidebar.current = null;
    fn?.();
  };

  /** Kenar çubuğundan açılan sayfadan geri gelince çubuk yeniden açılır (kaldığı yer). */
  const reopenSidebar = useRef(false);
  /** Kenar çubuğundan bir sayfa açılır; geri dönüşte çubuk açık gelsin. */
  const pageFromSidebar = (fn: () => void) =>
    fromSidebar(() => {
      reopenSidebar.current = true;
      fn();
    });
  // Geri dönüş animasyonu bitince açılır: geçiş sürerken sunulan modal geri tuşunu kilitleyebilir
  useEffect(
    () =>
      navigation.addListener(
        "transitionEnd" as never,
        (e: { data?: { closing?: boolean } }) => {
          if (e.data?.closing || !reopenSidebar.current) return;
          reopenSidebar.current = false;
          setSidebarOpen(true);
        },
      ),
    [navigation],
  );

  const openDetails = (p: Program) =>
    router.push({
      pathname: "/(protected)/(tabs)/plans/plan_details",
      params: {
        planId: p.id,
        // Aktif planın kendisi açılıyorsa "şu anki plan arşive kalkar" uyarısı gerekmez
        activeTitle: active && active.id !== p.id ? active.title : "",
      },
    });

  const openPlan = (p: Program) => {
    if (p.status !== "active") {
      openDetails(p);
      return;
    }
    // Aktif plan: Takvim'de mi (günler ve ay), detayda mı (özet ve haftalar) görülsün, sorulur.
    // Takvim'e gidilir ya da vazgeçilirse sayfa açılmadı: çubuk geri dönüşü beklemez.
    const leave = () => {
      const back = reopenSidebar.current;
      reopenSidebar.current = false;
      return back;
    };
    openMenu({
      title: p.title,
      actions: [
        {
          label: t("plans.showInCalendar"),
          onPress: () => {
            leave();
            router.navigate("/(protected)/(tabs)/calendar");
          },
        },
        { label: t("plans.showDetails"), onPress: () => openDetails(p) },
      ],
      onCancel: () => {
        if (leave()) setSidebarOpen(true);
      },
    });
  };

  const planRequest = async (
    p: Program,
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    body?: object,
  ) => {
    try {
      const token = await getValidToken();
      if (!token) throw new Error("token");
      const res = await fetch(`${API_URL}/programs/${p.id}/${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { "Content-Type": "application/json" } : null),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) throw new Error(String(res.status));
      await fetchPrograms();
    } catch {
      Alert.alert(t("plans.actionError"));
    }
  };

  // Eski sohbete dokununca doğrudan açılır (ara "Sohbete devam et" sayfası yok).
  // conversation.tsx eski bağlantılar için duruyor.
  const openChat = (c: ConversationSummary) => resumeChat(c.id);

  const chatOptions = (c: ConversationSummary) => {
    const confirmDelete = () =>
      Alert.alert(t("plans.chatDeleteTitle"), t("plans.chatDeleteBody"), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("plans.chatDelete"),
          style: "destructive",
          onPress: async () => {
            try {
              const token = await getValidToken();
              if (!token) return;
              await deleteConversation(token, c.id);
              setConversations((list) => list.filter((x) => x.id !== c.id));
            } catch {
              Alert.alert(t("plans.chatLoadError"));
            }
          },
        },
      ]);
    openMenu({
      title: c.title || t("plans.chatUntitled"),
      actions: [
        {
          label: t("plans.chatDelete"),
          destructive: true,
          onPress: confirmDelete,
        },
      ],
    });
  };

  const planOptions = (p: Program) => {
    const active = p.status === "active";
    const toggle = () =>
      active
        ? // Aktif plan gidince Ana Sayfa ve Takvim boşalır: önce sorulur
          Alert.alert(
            t("plans.archiveConfirm", { title: p.title }),
            t("plans.archiveConfirmBody"),
            [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("plans.archive"),
                onPress: () =>
                  planRequest(p, "PATCH", "", { status: "inactive" }),
              },
            ],
          )
        : Alert.alert(
            t("plans.activate"),
            t("plans.activateConfirm", { title: p.title }),
            [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("plans.activate"),
                onPress: () => planRequest(p, "POST", "activate/"),
              },
            ],
          );
    const remove = () =>
      Alert.alert(
        t("plans.delete"),
        t("plans.deleteConfirm", { title: p.title }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("plans.delete"),
            style: "destructive",
            onPress: () => planRequest(p, "DELETE", ""),
          },
        ],
      );
    openMenu({
      title: p.title,
      actions: [
        {
          label: active ? t("plans.archive") : t("plans.activate"),
          onPress: toggle,
        },
        { label: t("plans.delete"), destructive: true, onPress: remove },
      ],
    });
  };

  const actionMenu = <ActionMenu menu={menu} onClose={() => setMenu(null)} />;

  // ─── Sohbetin satırları ──────────────────────────────────
  const byId = useMemo(
    () => new Map(programs.map((p) => [p.id, p])),
    [programs],
  );
  const active = programs.find((p) => p.status === "active") ?? null;

  const pastChats = useMemo(
    () => conversations.filter((c) => c.thread_id !== chat.threadId),
    [conversations, chat.threadId],
  );

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [{ key: "header", kind: "header" }];
    if (load === "error") out.push({ key: "loadError", kind: "loadError" });

    const threadPlanIds = new Set(
      chat.messages.filter((m) => m.sender === "plan").map((m) => m.planId),
    );
    // Aktif plan bu sohbette kurulmadıysa (eski ya da süresi dolmuş sohbet) başta durur
    if (active && !threadPlanIds.has(active.id)) {
      // Kart, kurulduğu günün ayıracının altında, Pacer'ın satırına asılı durur:
      // ekranın başında bir pano kutusu değil, önceki sohbetin çıktısı
      if (active.created_at) {
        out.push({
          key: "activeDivider",
          kind: "divider",
          label: new Intl.DateTimeFormat(intlLocale(), {
            day: "numeric",
            month: "long",
          }).format(new Date(active.created_at)),
        });
      }
      out.push({
        key: "activeLead",
        kind: "lead",
        text: t("plans.activeLead"),
      });
      out.push({
        key: `plan-${active.id}`,
        kind: "plan",
        program: active,
        inThread: true,
      });
    }

    if (chat.loaded && load !== "loading") {
      out.push({ key: "greeting", kind: "greeting" });
    }
    for (const msg of chat.messages) {
      if (msg.sender === "plan") {
        const program = msg.planId ? byId.get(msg.planId) : undefined;
        // Silinmiş plan sohbette iz bırakmaz
        if (program)
          out.push({ key: msg.id, kind: "plan", program, inThread: true });
      } else if (shows(msg)) {
        out.push({ key: msg.id, kind: "msg", msg });
      }
    }
    // Önceki satır da Pacer'ınsa bu satır onun devamı: disk yok, aralık dar
    for (let i = 1; i < out.length; i++) {
      const item = out[i];
      if (item.kind === "msg" && isPacerItem(item) && isPacerItem(out[i - 1])) {
        out[i] = { ...item, continued: true };
      }
    }
    return out;
  }, [load, active, chat.loaded, chat.messages, byId, t]);

  // Ters liste: en yeni satır en altta ve listenin başı. Kısa sohbet yine üstten
  // başlar (contentContainer flexGrow + flex-end, ters çevrilmiş eksende).
  const reversed = useMemo(() => [...items].reverse(), [items]);
  if (initialKeys.current === null && chat.loaded && load !== "loading") {
    initialKeys.current = new Set(items.map(animKeyOf));
  }

  // ─── Çizim ───────────────────────────────────────────────
  const firstName = user?.first_name?.trim() || "";
  const hasMessages = chat.messages.length > 0;
  const greetingChips = hasMessages
    ? undefined
    : [
        programs.length
          ? {
              label: t("plans.chipNewGoal"),
              onPress: () => send(t("plans.promptNewGoal")),
            }
          : {
              label: t("plans.chipNewPlan"),
              onPress: () => send(t("plans.promptNewPlan")),
            },
        { label: t("plans.chipAsk"), onPress: () => inputRef.current?.focus() },
      ];

  const renderTool = (msg: ChatMessage) => {
    if (!msg.toolData) return null;
    const { name, id, submitted, input } = msg.toolData;
    if (submitted) {
      return (
        <UserBubble text={msg.toolData.answer ?? t("questions.answered")} />
      );
    }
    const onSubmit = (data: object, summary: string) => {
      scrollToNewest();
      chat.submitTool(id, data, summary);
    };
    switch (name.toLowerCase()) {
      case "request_runner_profile":
        return (
          <RunnerProfileTool
            onSubmit={onSubmit}
            initialData={{
              weight: user?.weight ? String(user.weight) : "70",
              height: user?.height ? String(user.height) : "175",
              gender: (user as any)?.gender || "male",
              pace: (user as any)?.current_pace
                ? Math.floor((user as any).current_pace / 60) +
                  ":" +
                  ((user as any).current_pace % 60).toString().padStart(2, "0")
                : "06:00",
            }}
          />
        );
      case "request_program_setup":
        return <ProgramSetupTool onSubmit={onSubmit} />;
      case "request_availability_preferences":
        return <AvailabilityTool onSubmit={onSubmit} />;
      case "request_plan_confirmation":
        return (
          <PlanConfirmationTool onSubmit={onSubmit} message={input?.message} />
        );
      case "request_change_confirmation":
        return (
          <PlanConfirmationTool
            onSubmit={onSubmit}
            message={input?.message}
            variant="change"
          />
        );
      default:
        return null;
    }
  };

  const renderItem = ({ item }: { item: Item }) => {
    switch (item.kind) {
      case "header":
        return (
          <View style={styles.header}>
            <AppText
              variant="largeTitle"
              accessibilityRole="header"
              style={styles.title}
            >
              {t("plans.title")}
            </AppText>
          </View>
        );
      case "loadError":
        return (
          <View style={styles.loadError}>
            <AppText variant="subhead" color={colors.text.secondary}>
              {t("home.loadError")}
            </AppText>
            <Chip label={t("common.retry")} onPress={() => fetchPrograms()} />
          </View>
        );
      case "divider":
        return (
          <AppText
            variant="footnote"
            color={colors.text.secondary}
            style={styles.divider}
          >
            {item.label}
          </AppText>
        );
      case "plan":
        return (
          <View
            ref={undefined}
            collapsable={false}
            style={item.inThread ? styles.indented : null}
          >
            <PlanCard
              program={item.program}
              todayKey={todayKey}
              onOpen={() => openPlan(item.program)}
              onMore={() => planOptions(item.program)}
              fresh={item.program.id === freshPlanId}
            />
          </View>
        );
      case "lead":
        return <PacerGreeting text={item.text} />;
      case "greeting":
        return (
          <PacerGreeting
            text={
              programs.length
                ? t("plans.greetingWithPlan", { name: firstName })
                : t("plans.greetingNoPlan", { name: firstName })
            }
            chips={greetingChips}
          />
        );
      case "msg": {
        const m = item.msg;
        if (m.sender === "user") return <UserBubble text={m.text ?? ""} />;
        if (m.sender === "ai") {
          if ((m.text ?? "").trim())
            return <PacerLine text={m.text!} continued={item.continued} />;
          return m.isStreaming ? (
            <TypingRow continued={item.continued} />
          ) : null;
        }
        if (m.sender === "system_info")
          return m.done ? null : (
            <WorkingRow
              continued={item.continued}
              change={m.tool === "apply_plan_changes"}
            />
          );
        if (m.sender === "notice" && m.notice) {
          return (
            <NoticeRow
              continued={item.continued}
              kind={m.notice}
              onRetry={chat.retry}
              onPremium={openPremium}
            />
          );
        }
        // Form kullanıcının yanıt alanı: tam genişlik; yanıtlanınca sağda balon
        if (m.sender === "tool_widget") return renderTool(m);
        return null;
      }
    }
  };

  const renderRow = ({ item }: { item: Item }) => {
    const key = animKeyOf(item);
    const animate = !initialKeys.current?.has(key);
    const swapped = key !== item.key;
    return (
      <Animated.View
        key={key}
        entering={animate ? (swapped ? SWAP : ENTER) : undefined}
      >
        {renderItem({ item })}
      </Animated.View>
    );
  };

  const composerMode = chat.activeToolId
    ? "tool"
    : chat.isTyping
      ? "waiting"
      : "ready";
  const quotaLow =
    chat.canUseChat &&
    !user?.is_premium &&
    chat.remainingTokens !== null &&
    chat.remainingTokens < QUOTA_WARNING_TOKENS;

  return (
    <View style={styles.screen}>
      <Animated.View style={[styles.screen, keyboardPad]}>
        {!chat.loaded || load === "loading" ? (
          <ScreenLoader />
        ) : (
          <Animated.FlatList
            ref={listRef}
            inverted
            itemLayoutAnimation={reducedMotion ? undefined : GLIDE}
            data={reversed}
            keyExtractor={(i) => i.key}
            renderItem={renderRow}
            // Ters eksende: paddingBottom görünen üst (durum çubuğu), paddingTop görünen alt
            contentContainerStyle={[
              styles.content,
              { paddingBottom: insets.top + theme.layout.minTouch },
            ]}
            // Yukarıda okurken yeni içerik gelirse yer kaymaz; en alttaysan takip eder
            maintainVisibleContentPosition={{
              minIndexForVisible: 0,
              autoscrollToTopThreshold: theme.space.xxxl,
            }}
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
          />
        )}

        <Composer
          ref={composerRef}
          inputRef={inputRef}
          value={draft}
          onChange={setDraft}
          onSend={sendDraft}
          onFocus={scrollToNewest}
          mode={composerMode}
          quotaLow={quotaLow}
          blocked={!chat.canUseChat}
          onPremium={openPremium}
        />
      </Animated.View>

      {/* Sabit üst çubuk (opak: kayan sohbet saatin altında görünmez): kenar çubuğu düğmesi */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top,
            height: insets.top + theme.layout.minTouch,
          },
        ]}
      >
        <Pressable
          ref={sidebarButtonRef}
          onPress={() => setSidebarOpen(true)}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={t("plans.sidebarOpen")}
          style={({ pressed }) => [
            styles.sidebarButton,
            pressed && styles.sidebarButtonPressed,
          ]}
        >
          <SymbolView
            name="sidebar.left"
            size={18}
            weight="semibold"
            tintColor={colors.text.primary}
          />
        </Pressable>
        <View style={styles.topBarSpacer} />
        {/* Yeni sohbet: sohbette mesaj yokken pasif (temizlenecek bir şey yok) */}
        <Pressable
          onPress={startNewChat}
          disabled={!hasMessages}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={t("plans.newChat")}
          accessibilityState={{ disabled: !hasMessages }}
          style={({ pressed }) => [
            styles.sidebarButton,
            pressed && styles.sidebarButtonPressed,
          ]}
        >
          <SymbolView
            name="plus"
            size={18}
            weight="semibold"
            tintColor={hasMessages ? colors.text.primary : colors.text.disabled}
          />
        </Pressable>
      </View>

      {/* Sol kenardan sağa kaydırınca kenar çubuğu açılır */}
      <GestureDetector gesture={edgeSwipe}>
        <View
          style={[styles.edge, { top: insets.top + theme.layout.minTouch }]}
        />
      </GestureDetector>

      <PacerSidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onClosed={onSidebarClosed}
        programs={programs}
        conversations={pastChats}
        onNewChat={() =>
          fromSidebar(() => (hasMessages ? startNewChat() : undefined))
        }
        onOpenPlan={(p) => pageFromSidebar(() => openPlan(p))}
        onPlanMore={planOptions}
        onOpenChat={(c) => fromSidebar(() => openChat(c))}
        onChatMore={chatOptions}
        hasMoreChats={hasMoreChats}
        loadingMoreChats={loadingMoreChats}
        onLoadMoreChats={loadMoreChats}
        overlay={menuInSidebar ? actionMenu : null}
      />

      {menuInSidebar ? null : actionMenu}

      <PlansTour
        highlightRefs={{ chatbot: composerRef, planList: sidebarButtonRef }}
      />
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.colors.background },
    content: {
      flexGrow: 1,
      // Ters listede flex-end görünen üst demek: kısa sohbet başlıktan başlar
      justifyContent: "flex-end",
      paddingHorizontal: t.layout.screenPadding,
      paddingTop: t.space.xl,
      gap: t.space.lg,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: t.space.md,
    },
    title: { flexShrink: 1 },
    divider: {
      fontWeight: "600",
      textAlign: "center",
      marginBottom: -t.space.sm,
    },
    indented: { paddingLeft: PACER_INDENT },
    loadError: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: t.space.md,
    },
    topBar: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: t.layout.screenPadding,
      backgroundColor: t.colors.background,
    },
    sidebarButton: {
      width: t.layout.roundControl,
      height: t.layout.roundControl,
      borderRadius: t.layout.roundControl / 2,
      backgroundColor: t.colors.surfaceVariant,
      alignItems: "center",
      justifyContent: "center",
    },
    sidebarButtonPressed: { backgroundColor: t.colors.borderStrong },
    topBarSpacer: { flex: 1 },
    edge: {
      position: "absolute",
      left: 0,
      bottom: 0,
      width: t.layout.screenPadding,
    },
    statusBackdrop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      backgroundColor: t.colors.background,
    },
  });
