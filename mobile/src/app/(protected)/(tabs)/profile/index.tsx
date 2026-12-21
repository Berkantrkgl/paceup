// Profil: koşucunun kendisi (fotoğraf, ad, seri, üyelik), Pacer'la sohbet hakkı,
// Pacer'ın onu tanıdığı bilgiler ve uygulamanın ayarları. Satırlar düzenleme sayfası açar;
// tema ve dil yerinde seçilir; en sonda oturumu kapatma ve hesabı silme.

import Constants from "expo-constants";
import * as ImagePicker from "expo-image-picker";
import * as Localization from "expo-localization";
import { useFocusEffect, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import React, { useCallback, useContext, useRef, useState } from "react";
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import i18n from "i18next";

import { AllowanceCard } from "@/components/profile/AllowanceCard";
import {
  ProfileEditSheet,
  type EditField,
} from "@/components/profile/ProfileEditSheet";
import { PhotoViewer } from "@/components/profile/PhotoViewer";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { ProfileTour } from "@/components/tour/ProfileTour";
import { ActionMenu, type MenuSpec } from "@/components/ui/ActionMenu";
import { AppText } from "@/components/ui/AppText";
import {
  ActionRow,
  GroupLabel,
  GroupNote,
  InfoRow,
  RowGroup,
  SegmentRow,
  SwitchRow,
  TextRow,
  ValueRow,
} from "@/components/ui/List";
import { useDayNames } from "@/components/ui/WeekdayCells";
import { API_URL } from "@/constants/Config";
import {
  getLanguagePreference,
  intlLocale,
  setLanguagePreference,
  type Language,
} from "@/i18n";
import { allowanceRatio, QUOTA_WARNING_TOKENS } from "@/lib/allowance";
import { fromDateKey } from "@/lib/workouts";
import { useTheme, type ThemePreference } from "@/theme/ThemeContext";
import { opacity, type Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";
import { AuthContext } from "@/utils/authContext";

/** Ücretsiz üyelikte ayda erteleme hakkı (sunucudaki sınırla aynı). */
const FREE_RESCHEDULES = 2;

const THEMES: ThemePreference[] = ["system", "light", "dark"];
const LANGUAGES: Language[] = ["tr", "en"];

const SUBSCRIPTIONS_DEEP_LINK =
  "itms-apps://apps.apple.com/account/subscriptions";
const SUBSCRIPTIONS_WEB = "https://apps.apple.com/account/subscriptions";

type ToggleKey = "notification_workout_reminder" | "notification_achievements";

export default function ProfileScreen() {
  const { t } = useTranslation();
  const { user, logOut, refreshUserData, getValidToken } =
    useContext(AuthContext);
  const { theme, colors, preference, setPreference } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const dayNames = useDayNames();

  const premiumTourRef = useRef<View>(null);
  const identityTourRef = useRef<View>(null);

  const [editing, setEditing] = useState<EditField | null>(null);
  const [uploading, setUploading] = useState(false);
  const [photoMenu, setPhotoMenu] = useState<MenuSpec | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  // "Sistem" seçeneği yok: tercih yoksa cihazdan çözülen dil seçili görünür
  const [language, setLanguage] = useState<Language>(() => {
    const pref = getLanguagePreference();
    return pref === "system" ? (i18n.language === "en" ? "en" : "tr") : pref;
  });
  // Anahtarlar hemen döner; sunucu yanıt vermezse eski hâline geri alınır
  const [toggleOverrides, setToggleOverrides] = useState<
    Partial<Record<ToggleKey, boolean>>
  >({});

  // Premium ekranından dönünce üyelik görünsün diye her odakta tazele.
  // refreshUserData her render'da yeni referans aldığı için bağımlılıkta yok.
  useFocusEffect(
    useCallback(() => {
      refreshUserData();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  // ─── Sunucu ──────────────────────────────────────────────

  const patchMe = async (body: Record<string, unknown>): Promise<boolean> => {
    try {
      const token = await getValidToken();
      const res = await fetch(`${API_URL}/users/me/`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(String(res.status));
      await refreshUserData();
      return true;
    } catch {
      Alert.alert(t("profile.errorTitle"), t("profile.saveError"));
      return false;
    }
  };

  const saveField = async (body: Record<string, unknown>) => {
    // Hatırlatma saati cihazın saat dilimiyle birlikte gider: sunucu saati doğru yorumlar
    if ("preferred_reminder_time" in body) {
      const tz =
        Localization.getCalendars()?.[0]?.timeZone ??
        Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) body.timezone = tz;
    }
    const ok = await patchMe(body);
    if (ok) setEditing(null);
    return ok;
  };

  const toggleValue = (key: ToggleKey) => toggleOverrides[key] ?? !!user?.[key];

  const toggle = async (key: ToggleKey, value: boolean) => {
    setToggleOverrides((o) => ({ ...o, [key]: value }));
    await patchMe({ [key]: value });
    setToggleOverrides((o) => {
      const next = { ...o };
      delete next[key];
      return next;
    });
  };

  // ─── Fotoğraf ────────────────────────────────────────────

  /** Fotoğraf varsa görüntüle / değiştir sorulur; yoksa galeri doğrudan açılır. */
  const onPhoto = () => {
    const uri = user?.profile_image;
    if (!uri) {
      pickPhoto();
      return;
    }
    setPhotoMenu({
      actions: [
        { label: t("profile.photoView"), onPress: () => setViewing(uri) },
        { label: t("profile.photoChange"), onPress: pickPhoto },
      ],
    });
  };

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        t("profile.photoPermissionTitle"),
        t("profile.photoPermissionBody"),
        [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("profile.openSettings"), onPress: Linking.openSettings },
        ],
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });
    if (!result.canceled) uploadPhoto(result.assets[0].uri);
  };

  const uploadPhoto = async (uri: string) => {
    setUploading(true);
    try {
      const token = await getValidToken();
      const filename = uri.split("/").pop() || "profile.jpg";
      const ext = /\.(\w+)$/.exec(filename)?.[1];
      const form = new FormData();
      form.append("profile_image", {
        uri: uri.replace("file://", ""),
        name: filename,
        type: ext ? `image/${ext}` : "image/jpeg",
      } as any);
      const res = await fetch(`${API_URL}/users/me/`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        body: form,
      });
      if (!res.ok) throw new Error(String(res.status));
      await refreshUserData();
    } catch {
      Alert.alert(t("profile.errorTitle"), t("profile.photoError"));
    } finally {
      setUploading(false);
    }
  };

  // ─── Üyelik ──────────────────────────────────────────────

  const openPremium = () =>
    router.push({
      pathname: "/(protected)/premium",
      params: { reason: "general" },
    });

  // Apple kuralı: yenilenen abonelik yalnızca App Store'dan yönetilir / iptal edilir
  const openSubscriptions = async () => {
    try {
      const canOpen = await Linking.canOpenURL(SUBSCRIPTIONS_DEEP_LINK);
      await Linking.openURL(
        canOpen ? SUBSCRIPTIONS_DEEP_LINK : SUBSCRIPTIONS_WEB,
      );
    } catch {
      Alert.alert(t("profile.cantOpen"), t("profile.cantOpenBody"));
    }
  };

  const manageSubscription = () =>
    Alert.alert(t("profile.manageSubscription"), t("profile.manageBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("profile.goAppStore"), onPress: openSubscriptions },
    ]);

  // ─── Oturum ve hesap ─────────────────────────────────────

  const signOut = () =>
    Alert.alert(t("profile.signOutTitle"), t("profile.signOutBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("profile.signOut"), style: "destructive", onPress: logOut },
    ]);

  const performAccountDeletion = async () => {
    try {
      const token = await getValidToken();
      if (!token) {
        Alert.alert(t("profile.errorTitle"), t("profile.sessionError"));
        return;
      }
      const res = await fetch(`${API_URL}/users/destroy_account/`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        // Sunucuda silindi; logOut depolamayı, RevenueCat'i ve oturumu temizleyip girişe döner
        await logOut();
        return;
      }
      if (res.status === 409) {
        Alert.alert(t("profile.deleteSubTitle"), t("profile.deleteSubBody"), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("profile.goAppStore"), onPress: openSubscriptions },
        ]);
        return;
      }
      Alert.alert(t("profile.errorTitle"), t("profile.deleteError"));
    } catch {
      Alert.alert(t("profile.errorTitle"), t("profile.connectionError"));
    }
  };

  // Apple 5.1.1(v): hesap uygulama içinden silinebilmeli. Geri alınamaz: iki onay.
  const deleteAccount = () =>
    Alert.alert(t("profile.deleteTitle"), t("profile.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("profile.deleteContinue"),
        style: "destructive",
        onPress: () =>
          Alert.alert(
            t("profile.deleteFinalTitle"),
            t("profile.deleteFinalBody"),
            [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("profile.deleteConfirm"),
                style: "destructive",
                onPress: performAccountDeletion,
              },
            ],
          ),
      },
    ]);

  // ─── Görünen değerler ────────────────────────────────────

  const notSet = t("profile.notSet");
  const longDate = (d: Date) =>
    d.toLocaleDateString(intlLocale(), {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const genderText =
    user?.gender === "male" ||
    user?.gender === "female" ||
    user?.gender === "other"
      ? t(`profile.${user.gender}`)
      : notSet;
  const birthText = user?.date_of_birth
    ? longDate(fromDateKey(user.date_of_birth))
    : notSet;
  const paceText =
    user?.current_pace == null
      ? t("profile.paceUnknown")
      : t("questions.paceValue", {
          pace: `${Math.floor(user.current_pace / 60)}:${String(user.current_pace % 60).padStart(2, "0")}`,
        });
  const days = [...(user?.preferred_running_days ?? [])].sort((a, b) => a - b);
  const daysText = days.length
    ? days.map((d) => dayNames[d]?.short).join(", ")
    : notSet;
  const reminderText = (user?.preferred_reminder_time ?? "09:00").slice(0, 5);

  const premium = !!user?.is_premium;
  const membershipText = premium
    ? user?.premium_type === "yearly"
      ? t("profile.premiumYearly")
      : t("profile.premiumMonthly")
    : t("profile.planFree");
  const expires = user?.premium_expires_at
    ? longDate(new Date(user.premium_expires_at))
    : null;
  const willNotRenew = premium && user?.premium_will_renew === false;

  const ratio = user ? allowanceRatio(user) : null;
  const low =
    user?.remaining_tokens != null &&
    user.remaining_tokens < QUOTA_WARNING_TOKENS;

  const version = Constants.expoConfig?.version;
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ");

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + theme.space.lg,
            paddingBottom: insets.bottom + theme.space.xl,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <ProfileHeader
          name={name}
          email={user?.email}
          imageUri={user?.profile_image}
          streak={user?.current_streak ?? 0}
          premium={premium}
          uploading={uploading}
          onPickPhoto={onPhoto}
        />

        <View ref={premiumTourRef} collapsable={false}>
          <AllowanceCard
            ratio={premium ? null : ratio}
            low={low}
            onPremium={openPremium}
          />
        </View>

        <View ref={identityTourRef} collapsable={false}>
          <GroupLabel>{t("profile.identity")}</GroupLabel>
          <RowGroup tone="surface" symbols>
            {/* Yazılar satırın içinde düzenlenir; sayılar ve tarih seçiciyle */}
            <TextRow
              symbol="person"
              label={t("profile.firstName")}
              value={user?.first_name ?? ""}
              placeholder={notSet}
              onCommit={(v) => patchMe({ first_name: v })}
            />
            <TextRow
              symbol="person.text.rectangle"
              label={t("profile.lastName")}
              value={user?.last_name ?? ""}
              placeholder={notSet}
              onCommit={(v) => patchMe({ last_name: v })}
            />
            <ValueRow
              symbol="figure.stand"
              label={t("profile.gender")}
              value={genderText}
              onPress={() => setEditing("gender")}
            />
            <ValueRow
              symbol="birthday.cake"
              label={t("profile.birthDate")}
              value={birthText}
              onPress={() => setEditing("date_of_birth")}
            />
            <ValueRow
              symbol="ruler"
              label={t("profile.height")}
              value={
                user?.height
                  ? t("questions.cm", { value: user.height })
                  : notSet
              }
              onPress={() => setEditing("height")}
            />
            <ValueRow
              symbol="scalemass"
              label={t("profile.weight")}
              value={
                user?.weight
                  ? t("questions.kg", { value: user.weight })
                  : notSet
              }
              onPress={() => setEditing("weight")}
            />
          </RowGroup>
        </View>

        <View>
          <GroupLabel>{t("profile.appearance")}</GroupLabel>
          <RowGroup tone="surface" symbols>
            <SegmentRow
              symbol="circle.lefthalf.filled"
              label={t("profile.theme")}
              values={[
                t("profile.themeSystem"),
                t("profile.themeLight"),
                t("profile.themeDark"),
              ]}
              selectedIndex={Math.max(0, THEMES.indexOf(preference))}
              onChange={(i) => setPreference(THEMES[i])}
            />
            <SegmentRow
              symbol="globe"
              label={t("profile.language")}
              values={["Türkçe", "English"]}
              selectedIndex={Math.max(0, LANGUAGES.indexOf(language))}
              onChange={(i) => {
                setLanguage(LANGUAGES[i]);
                setLanguagePreference(LANGUAGES[i]);
              }}
            />
          </RowGroup>
        </View>

        <View>
          <GroupLabel>{t("profile.running")}</GroupLabel>
          <RowGroup tone="surface" symbols>
            <ValueRow
              symbol="speedometer"
              label={t("profile.pace")}
              value={paceText}
              onPress={() => setEditing("current_pace")}
            />
            <ValueRow
              symbol="figure.run"
              label={t("profile.longestRun")}
              value={
                user?.max_runned_distance
                  ? t("profile.km", { value: user.max_runned_distance })
                  : notSet
              }
              onPress={() => setEditing("max_runned_distance")}
            />
            <ValueRow
              symbol="calendar"
              label={t("profile.runningDays")}
              value={daysText}
              onPress={() => setEditing("preferred_running_days")}
            />
          </RowGroup>
        </View>

        <View>
          <GroupLabel>{t("profile.account")}</GroupLabel>
          <RowGroup tone="surface" symbols>
            <InfoRow
              symbol={premium ? "star.fill" : "star"}
              label={t("profile.membership")}
              value={membershipText}
            />
            {premium && expires ? (
              <InfoRow
                symbol="calendar.badge.clock"
                label={willNotRenew ? t("profile.ends") : t("profile.renews")}
                value={expires}
              />
            ) : null}
            <InfoRow
              symbol="arrow.uturn.forward"
              label={t("profile.reschedules")}
              value={
                premium
                  ? t("profile.unlimited")
                  : t("profile.reschedulesLeft", {
                      left: user?.remaining_reschedules ?? FREE_RESCHEDULES,
                      total: FREE_RESCHEDULES,
                    })
              }
            />
            {premium ? (
              <ValueRow
                symbol="creditcard"
                label={t("profile.manageSubscription")}
                value=""
                onPress={manageSubscription}
              />
            ) : null}
          </RowGroup>
          {willNotRenew ? (
            <GroupNote>{t("profile.willNotRenew")}</GroupNote>
          ) : null}
        </View>

        <View>
          <GroupLabel>{t("profile.notifications")}</GroupLabel>
          <RowGroup tone="surface" symbols>
            <ValueRow
              symbol="bell"
              label={t("profile.reminderTime")}
              value={reminderText}
              onPress={() => setEditing("preferred_reminder_time")}
            />
            <SwitchRow
              symbol="alarm"
              label={t("profile.workoutReminders")}
              value={toggleValue("notification_workout_reminder")}
              onValueChange={(v) => toggle("notification_workout_reminder", v)}
            />
            <SwitchRow
              symbol="rosette"
              label={t("profile.achievements")}
              value={toggleValue("notification_achievements")}
              onValueChange={(v) => toggle("notification_achievements", v)}
            />
          </RowGroup>
          <GroupNote>
            {user?.timezone
              ? t("profile.reminderNoteZone", { zone: user.timezone })
              : t("profile.reminderNote")}
          </GroupNote>
        </View>

        <RowGroup tone="surface" symbols>
          <ActionRow
            symbol="rectangle.portrait.and.arrow.right"
            label={t("profile.signOut")}
            onPress={signOut}
          />
        </RowGroup>

        <View style={styles.end}>
          <Pressable
            onPress={deleteAccount}
            accessibilityRole="button"
            style={({ pressed }) => [styles.delete, pressed && styles.dim]}
          >
            <SymbolView name="trash" size={14} tintColor={colors.danger} />
            <AppText variant="subhead" color={colors.danger}>
              {t("profile.deleteAccount")}
            </AppText>
          </Pressable>
          {version ? (
            <AppText
              variant="footnote"
              color={colors.text.secondary}
              style={styles.version}
            >
              {t("profile.version", { version })}
            </AppText>
          ) : null}
        </View>
      </ScrollView>

      {/* Durum çubuğunun arkası opak: kayan içerik saat ve pilin altında görünmez */}
      <View
        pointerEvents="none"
        style={[styles.statusBackdrop, { height: insets.top }]}
      />

      <ProfileEditSheet
        field={editing}
        user={user}
        onCancel={() => setEditing(null)}
        onSave={saveField}
      />

      <ActionMenu menu={photoMenu} onClose={() => setPhotoMenu(null)} />
      <PhotoViewer uri={viewing} onClose={() => setViewing(null)} />

      <ProfileTour
        highlightRefs={{ premium: premiumTourRef, identity: identityTourRef }}
      />
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.background },
    content: {
      paddingHorizontal: t.layout.screenPadding,
      rowGap: t.space.xl,
    },
    end: { alignItems: "center", gap: t.space.sm },
    delete: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: t.space.sm,
      minHeight: t.layout.minTouch,
      paddingHorizontal: t.space.lg,
    },
    dim: { opacity: opacity.muted },
    version: { fontVariant: ["tabular-nums"] },
    statusBackdrop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      backgroundColor: t.colors.background,
    },
  });
