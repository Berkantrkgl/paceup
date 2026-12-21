// Profil fotoğrafını büyük gösterir: karartılmış zeminde ekran genişliğinde kare fotoğraf.
// Herhangi bir yere dokununca kapanır.

import React from "react";
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { useTranslation } from "react-i18next";

import type { Theme } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

export function PhotoViewer({
  uri,
  onClose,
}: {
  uri: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const size = width - 2 * styles.scrim.paddingHorizontal;

  return (
    <Modal
      visible={!!uri}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t("profile.photoViewerClose")}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={[styles.image, { width: size, height: size }]}
            accessibilityLabel={t("profile.photo")}
          />
        ) : null}
      </Pressable>
    </Modal>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    scrim: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: t.layout.screenPadding,
      // Fotoğraf her iki temada da koyu zeminde durur
      backgroundColor: t.colors.overlay,
    },
    image: { borderRadius: t.radius.xl },
  });
