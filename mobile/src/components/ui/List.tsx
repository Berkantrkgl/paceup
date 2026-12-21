// iOS gruplu listesinin ortak parçaları: grup, değer / tarih / seçim / anahtar /
// aksiyon satırları ve seçiciler için sayfa sayfası (page sheet).
// Pacer'ın soru kartları (QuestionKit) ve Profil aynı satırları kullanır.

import DateTimePicker from "@react-native-community/datetimepicker";
import SegmentedControl from "@react-native-segmented-control/segmented-control";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import React from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "@/components/ui/AppText";
import { intlLocale } from "@/i18n";
import { useTheme } from "@/theme/ThemeContext";
import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

type SymbolName = SymbolViewProps["name"];

/**
 * Erişilebilirlik yazı boylarında (AX1 ve üstü) etiket ve değer yan yana sığmaz:
 * iOS Ayarlar gibi değer etiketin altına iner, kelimeler bölünmez.
 */
const STACK_FONT_SCALE = 1.6;
export function useStacked() {
  return useWindowDimensions().fontScale >= STACK_FONT_SCALE;
}

/**
 * Grubun zemini: "surface" ekran zemininde duran liste (Profil),
 * "raised" bir kartın içindeki liste (Pacer'ın soru kartları).
 */
export type GroupTone = "surface" | "raised";

const ToneContext = React.createContext<{ tone: GroupTone; inset: number }>({
  tone: "raised",
  inset: 0,
});

/** Gruplu liste: satırlar arası soldan içeride başlayan ince çizgi. */
export function RowGroup({
  children,
  tone = "raised",
  symbols = false,
}: {
  children: React.ReactNode;
  tone?: GroupTone;
  /** Satırların solunda simge var: çizgi simgeden sonra başlar (iOS Ayarlar gibi). */
  symbols?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const { theme } = useTheme();
  const rows = React.Children.toArray(children).filter(Boolean);
  const inset = symbols
    ? theme.space.lg + SYMBOL_SLOT + theme.space.md
    : theme.space.lg;
  return (
    <ToneContext.Provider value={{ tone, inset }}>
      <View style={tone === "surface" ? styles.groupSurface : styles.group}>
        {rows.map((row, i) => (
          <View key={i}>
            {i > 0 ? (
              <View
                style={[
                  styles.separator,
                  tone === "surface" && styles.separatorSurface,
                  { left: inset },
                ]}
              />
            ) : null}
            {row}
          </View>
        ))}
      </View>
    </ToneContext.Provider>
  );
}

/** Grubun üstündeki küçük etiket ("Kişisel bilgiler"). */
export function GroupLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <AppText
      variant="footnote"
      color={colors.text.secondary}
      style={styles.groupLabel}
      accessibilityRole="header"
    >
      {children}
    </AppText>
  );
}

/** Grubun altındaki açıklama satırı. */
export function GroupNote({ children }: { children: string }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <AppText
      variant="footnote"
      color={colors.text.secondary}
      style={styles.groupNote}
    >
      {children}
    </AppText>
  );
}

const SYMBOL_SLOT = 24;

/**
 * Seçiciye günün öğlesi verilir: yerel gece yarısı, saat dilimi farkında yerel
 * tarafla JS arasında bir önceki güne kayabiliyor (1 Ocak → 31 Aralık).
 */
export function atNoon(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
}

function RowSymbol({ name }: { name?: SymbolName }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  if (!name) return null;
  return (
    <View style={styles.symbolSlot}>
      <SymbolView name={name} size={20} tintColor={colors.text.primary} />
    </View>
  );
}

function usePressedStyle() {
  const styles = useThemedStyles(makeStyles);
  const { tone } = React.useContext(ToneContext);
  return tone === "surface" ? styles.rowPressedSurface : styles.rowPressed;
}

/** Değer satırı: etiket, sağda değer ve ok; dokununca seçici açılır. */
export function ValueRow({
  label,
  value,
  onPress,
  symbol,
}: {
  label: string;
  value: string;
  onPress: () => void;
  symbol?: SymbolName;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const pressedStyle = usePressedStyle();
  const stacked = useStacked();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      style={({ pressed }) => [styles.row, pressed && pressedStyle]}
    >
      <RowSymbol name={symbol} />
      <View style={stacked ? styles.stack : styles.inline}>
        <AppText variant="body" style={!stacked && styles.rowLabel}>
          {label}
        </AppText>
        {value ? (
          <AppText
            variant="body"
            color={colors.text.secondary}
            style={[styles.value, !stacked && styles.valueInline]}
            numberOfLines={stacked ? undefined : 1}
          >
            {value}
          </AppText>
        ) : null}
      </View>
      <SymbolView
        name="chevron.right"
        size={14}
        weight="semibold"
        tintColor={colors.text.secondary}
      />
    </Pressable>
  );
}

/**
 * Yazı satırı: değer satırın içinde doğrudan yazılır (ad, soyad), antrenman düzenleme formuyla aynı.
 * Klavye kapanınca değişmişse kaydedilir; boş bırakılırsa ya da kayıt olmazsa eski değere döner.
 * Sayılar ve tarihler seçiciyle kalır (ValueRow).
 */
export function TextRow({
  label,
  value,
  placeholder,
  onCommit,
  symbol,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onCommit: (text: string) => Promise<boolean>;
  symbol?: SymbolName;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const stacked = useStacked();
  const [text, setText] = React.useState(value);
  React.useEffect(() => setText(value), [value]);

  const commit = async () => {
    const next = text.trim();
    if (!next || next === value) {
      setText(value);
      return;
    }
    if (!(await onCommit(next))) setText(value);
  };

  return (
    <View style={styles.row}>
      <RowSymbol name={symbol} />
      <View style={stacked ? styles.stack : styles.inline}>
        <AppText variant="body">{label}</AppText>
        <TextInput
          value={text}
          onChangeText={setText}
          onEndEditing={commit}
          placeholder={placeholder}
          placeholderTextColor={colors.text.secondary}
          returnKeyType="done"
          autoCorrect={false}
          autoCapitalize="words"
          accessibilityLabel={label}
          style={[styles.textInput, !stacked && styles.textInputInline]}
        />
      </View>
    </View>
  );
}

/** Yalnızca okunan satır: etiket ve değer, ok yok. */
export function InfoRow({
  label,
  value,
  symbol,
}: {
  label: string;
  value: string;
  symbol?: SymbolName;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const stacked = useStacked();
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${label}, ${value}`}
    >
      <RowSymbol name={symbol} />
      <View style={stacked ? styles.stack : styles.inline}>
        <AppText variant="body" style={!stacked && styles.rowLabel}>
          {label}
        </AppText>
        <AppText
          variant="body"
          color={colors.text.secondary}
          style={[styles.value, !stacked && styles.valueInline]}
        >
          {value}
        </AppText>
      </View>
    </View>
  );
}

/**
 * Tarih satırı: iOS'un kendi kompakt tarih seçicisi (dokununca sistem takvimi açılır).
 * Kendi sayfamızı açmayız; dönen tarih yerel gece yarısına çekilir.
 */
export function DateRow({
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
  symbol,
}: {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  symbol?: SymbolName;
}) {
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <RowSymbol name={symbol} />
      <AppText variant="body" style={styles.rowLabel}>
        {label}
      </AppText>
      <DateTimePicker
        value={atNoon(value)}
        mode="date"
        display="compact"
        onChange={(_, d) => {
          if (d) onChange(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
        }}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        themeVariant={isDark ? "dark" : "light"}
        accentColor={colors.accent}
        locale={intlLocale()}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** Tek seçim satırı (iOS listesi gibi): seçili olanın sağında onay işareti. */
export function ChoiceRow({
  label,
  detail,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const pressedStyle = usePressedStyle();
  const stacked = useStacked();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.row, pressed && pressedStyle]}
    >
      <View style={stacked ? styles.stack : styles.inline}>
        <AppText
          variant="body"
          style={[!stacked && styles.rowLabel, selected && styles.chosen]}
        >
          {label}
        </AppText>
        {detail ? (
          <AppText
            variant="subhead"
            color={colors.text.secondary}
            style={styles.value}
          >
            {detail}
          </AppText>
        ) : null}
      </View>
      <View style={styles.check}>
        {selected ? (
          <SymbolView
            name="checkmark"
            size={17}
            weight="bold"
            tintColor={colors.text.primary}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

/** Anahtar satırı: iOS'un kendi anahtarı, açıkken uygulamanın vurgusu. */
export function SwitchRow({
  label,
  value,
  onValueChange,
  symbol,
}: {
  label: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  symbol?: SymbolName;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <RowSymbol name={symbol} />
      <AppText variant="body" style={styles.rowLabel}>
        {label}
      </AppText>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: colors.accent }}
        accessibilityLabel={label}
      />
    </View>
  );
}

/**
 * Segment satırı: üstte simge ve etiket, altında iOS'un kendi segment denetimi
 * (Tema, Dil gibi birkaç seçenek arasında yerinde seçim; sayfa açılmaz).
 */
export function SegmentRow({
  label,
  values,
  selectedIndex,
  onChange,
  symbol,
}: {
  label: string;
  values: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  symbol?: SymbolName;
}) {
  const { isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.segmentRow}>
      <View style={styles.segmentHead}>
        <RowSymbol name={symbol} />
        <AppText variant="body" style={styles.rowLabel}>
          {label}
        </AppText>
      </View>
      <SegmentedControl
        values={values}
        selectedIndex={selectedIndex}
        onChange={(e) => onChange(e.nativeEvent.selectedSegmentIndex)}
        appearance={isDark ? "dark" : "light"}
        style={styles.segment}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** Aksiyon satırı: simge ve etiket, ok yok (Oturumu kapat gibi). */
export function ActionRow({
  label,
  onPress,
  symbol,
}: {
  label: string;
  onPress: () => void;
  symbol?: SymbolName;
}) {
  const styles = useThemedStyles(makeStyles);
  const pressedStyle = usePressedStyle();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && pressedStyle]}
    >
      <RowSymbol name={symbol} />
      <AppText variant="body" style={styles.rowLabel}>
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * Seçiciler için kap: üstte solda Vazgeç, ortada başlık, sağda Kaydet.
 * Varsayılan iOS sayfa sayfası (aşağı sürükleyince kapanır, Vazgeç sayılır);
 * `centered` tek değerlik düzenlemeler için ekranın ortasında bir kart açar
 * (dışına dokununca kapanır, klavye açılınca yukarı kayar).
 */
export function PickerSheet({
  visible,
  title,
  onCancel,
  onSave,
  saveDisabled,
  centered = false,
  keyboard = false,
  children,
}: {
  visible: boolean;
  title: string;
  onCancel: () => void;
  onSave: () => void;
  saveDisabled?: boolean;
  centered?: boolean;
  /**
   * İçinde klavye açan bir alan var: kart ekranın tam ortasında kalır, klavye gelince
   * yerinden oynamaz (küçük kart ortada klavyenin üstünde kalıyor).
   */
  keyboard?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  const bar = (
    <View style={centered ? styles.dialogBar : styles.sheetBar}>
      <Pressable onPress={onCancel} hitSlop={12} accessibilityRole="button">
        <AppText variant="body" color={colors.accent}>
          {t("questions.sheetCancel")}
        </AppText>
      </Pressable>
      <AppText
        variant="headline"
        accessibilityRole="header"
        style={styles.sheetTitle}
        numberOfLines={1}
      >
        {title}
      </AppText>
      <Pressable
        onPress={onSave}
        disabled={saveDisabled}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!saveDisabled }}
      >
        <AppText
          variant="headline"
          color={saveDisabled ? colors.text.disabled : colors.accent}
        >
          {t("questions.save")}
        </AppText>
      </Pressable>
    </View>
  );

  if (centered) {
    return (
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onCancel}
      >
        <KeyboardAvoidingView
          behavior="padding"
          enabled={!keyboard}
          style={styles.scrim}
        >
          {/* Kartın dışı: dokununca Vazgeç */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onCancel}
            accessible={false}
          />
          <View style={styles.dialog} accessibilityViewIsModal>
            {bar}
            <View style={styles.dialogBody}>{children}</View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="formSheet"
      onRequestClose={onCancel}
    >
      <View style={styles.sheet}>
        {bar}
        <ScrollView
          contentContainerStyle={styles.sheetBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ─── Stiller ────────────────────────────────────────────────

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    group: {
      backgroundColor: t.colors.surfaceVariant,
      borderRadius: t.radius.md,
      overflow: "hidden",
    },
    groupSurface: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      overflow: "hidden",
    },
    groupLabel: {
      fontWeight: "600",
      paddingHorizontal: t.space.lg,
      paddingBottom: t.space.sm,
    },
    groupNote: {
      paddingHorizontal: t.space.lg,
      paddingTop: t.space.sm,
    },
    // iOS listesindeki gibi soldan içeride başlayan ince çizgi
    separator: {
      position: "absolute",
      top: 0,
      right: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: t.colors.borderStrong,
      zIndex: 1,
    },
    separatorSurface: { backgroundColor: t.colors.border },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.sm,
      minHeight: t.layout.minTouch + t.space.xs,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.sm,
    },
    rowPressed: { backgroundColor: t.colors.borderStrong },
    rowPressedSurface: { backgroundColor: t.colors.surfaceVariant },
    rowLabel: { flex: 1 },
    symbolSlot: {
      width: SYMBOL_SLOT,
      alignItems: "center",
      marginRight: t.space.md - t.space.sm,
    },
    segmentRow: {
      paddingHorizontal: t.space.lg,
      paddingTop: t.space.md,
      paddingBottom: t.space.lg,
      gap: t.space.md,
    },
    segmentHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.sm,
    },
    segment: { minHeight: t.layout.roundControl },
    inline: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: t.space.sm,
    },
    stack: { flex: 1, gap: t.space.xxs },
    chosen: { fontWeight: "600" },
    value: { fontVariant: ["tabular-nums"] },
    valueInline: { flexShrink: 1, textAlign: "right" },
    textInput: {
      ...t.type.body,
      color: t.colors.text.primary,
      paddingVertical: t.space.xs,
    },
    textInputInline: { flex: 1, textAlign: "right" },
    check: { width: t.space.xl, alignItems: "flex-end" },
    sheet: { flex: 1, backgroundColor: t.colors.background },
    sheetBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: t.space.md,
      paddingHorizontal: t.layout.screenPadding,
      paddingVertical: t.space.lg,
    },
    scrim: {
      flex: 1,
      backgroundColor: t.colors.overlay,
      justifyContent: "center",
      paddingHorizontal: t.layout.screenPadding,
    },
    // Ortadaki kart: zeminden bir ton yukarıda, ince çizgi; gölge yok
    dialog: {
      width: "100%",
      maxWidth: 420,
      alignSelf: "center",
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.colors.borderStrong,
      overflow: "hidden",
    },
    dialogBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: t.space.md,
      paddingHorizontal: t.space.lg,
      paddingVertical: t.space.md,
      minHeight: t.layout.minTouch + t.space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.colors.border,
    },
    dialogBody: {
      padding: t.space.lg,
      gap: t.space.md,
    },
    sheetTitle: { flexShrink: 1, textAlign: "center" },
    sheetBody: {
      paddingHorizontal: t.layout.screenPadding,
      paddingBottom: t.space.xxl,
      gap: t.space.lg,
    },
  });
