/**
 * UX-3 one-shot Retune prompt (exact copy).
 */
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton, SecondaryButton } from '../garage-tag';
import { garageTag } from '../garage-tag/tokens';

export type RetunePromptProps = {
  readonly visible: boolean;
  readonly onKeepBalanced: () => void;
  readonly onRetune: () => void;
  /** Visible when Keep Balanced / dismiss RPC fails. */
  readonly errorMessage?: string | null;
  readonly testID?: string;
};

export function RetunePrompt({
  visible,
  onKeepBalanced,
  onRetune,
  errorMessage = null,
  testID = 'retune-prompt',
}: RetunePromptProps): React.ReactElement {
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onKeepBalanced}>
      <View style={styles.dim} testID={testID}>
        <View style={styles.card} testID={`${testID}-card`}>
          <Text style={styles.title} allowFontScaling accessibilityRole="header">
            Retune your bot
          </Text>
          <Text style={styles.body} allowFontScaling>
            You have 6 free points to reassign.
          </Text>
          <Text style={styles.body} allowFontScaling>
            Free, no fights used.
          </Text>
          {errorMessage ? (
            <Text style={styles.error} allowFontScaling testID={`${testID}-error`}>
              {errorMessage}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <SecondaryButton
              label="Keep Balanced"
              onPress={onKeepBalanced}
              style={styles.secondary}
              testID={`${testID}-keep`}
            />
            <PrimaryButton
              label="Retune"
              onPress={onRetune}
              style={styles.primary}
              testID={`${testID}-retune`}
            />
          </View>
          {/* Dim tap = Keep Balanced (skip). */}
          <Pressable
            style={StyleSheet.absoluteFill}
            pointerEvents="box-none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: {
    flex: 1,
    backgroundColor: 'rgba(48,45,39,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    maxWidth: 358,
    minHeight: 260,
    borderWidth: 3,
    borderColor: garageTag.graphite,
    borderRadius: 10,
    backgroundColor: garageTag.cream,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 20,
    gap: 10,
  },
  title: {
    fontWeight: '800',
    fontSize: 20,
    color: garageTag.graphite,
    textAlign: 'center',
  },
  body: {
    fontWeight: '600',
    fontSize: 13,
    color: garageTag.graphite,
    textAlign: 'center',
  },
  error: {
    fontWeight: '700',
    fontSize: 12,
    color: '#8C372C',
    textAlign: 'center',
    marginTop: 4,
  },
  actions: {
    marginTop: 16,
    gap: 10,
  },
  secondary: {
    minHeight: 48,
  },
  primary: {
    minHeight: 48,
  },
});
