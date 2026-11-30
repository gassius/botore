import React from 'react';
import { View, Pressable, Text, StyleSheet } from 'react-native';
import { garageTag } from './tokens';

export type TabItem = {
  id: string;
  label: string;
  /** Dashed / non-interactive — empty catalogue slot until parts arrive. */
  disabled?: boolean;
};

export type TabBarProps = {
  tabs: TabItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  /**
   * Customise: 44 pt content-width tabs, 14 pt labels (1amjtrf0x3f).
   * Default keeps full touchMin height for other screens.
   */
  compact?: boolean;
  testID?: string;
};

/** Tab selection uses mustard fill + selected a11y state — not colour alone. */
export function TabBar({
  tabs,
  selectedId,
  onSelect,
  compact = false,
  testID,
}: TabBarProps): React.ReactElement {
  return (
    <View
      style={[styles.row, compact ? styles.rowCompact : null]}
      accessibilityRole="tablist"
      testID={testID}
    >
      {tabs.map((tab) => {
        const disabled = tab.disabled === true;
        const selected = !disabled && tab.id === selectedId;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled }}
            accessibilityLabel={`${tab.label}${selected ? ', selected' : ''}${
              disabled ? ', unavailable' : ''
            }`}
            disabled={disabled}
            onPress={() => {
              if (!disabled) onSelect(tab.id);
            }}
            style={[
              styles.tab,
              compact ? styles.tabCompact : styles.tabDefault,
              selected ? styles.tabSelected : styles.tabIdle,
              disabled ? styles.tabDisabled : null,
            ]}
            testID={testID ? `${testID}-${tab.id}` : undefined}
          >
            <Text
              style={[
                compact ? styles.labelCompact : styles.label,
                selected ? styles.labelSelected : null,
                disabled ? styles.labelDisabled : null,
              ]}
              numberOfLines={1}
              allowFontScaling
              maxFontSizeMultiplier={1.2}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 4,
    flexWrap: 'nowrap',
  },
  rowCompact: {
    // Distribute leftover space between tabs without shrinking labels.
    justifyContent: 'space-between',
    width: '100%',
  },
  tab: {
    borderWidth: 2.5,
    borderColor: garageTag.graphite,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabDefault: {
    flex: 1,
    minHeight: garageTag.touchMin,
    paddingHorizontal: 2,
  },
  tabCompact: {
    // Content-width — never flexShrink (B1: WEAPON must not ellipsize).
    flexGrow: 0,
    flexShrink: 0,
    height: garageTag.touchFloor,
    minHeight: garageTag.touchFloor,
    paddingHorizontal: 3,
  },
  tabSelected: {
    backgroundColor: garageTag.mustard,
  },
  tabIdle: {
    backgroundColor: garageTag.cream,
  },
  tabDisabled: {
    borderStyle: 'dashed',
    borderColor: garageTag.steel,
    backgroundColor: garageTag.cream,
  },
  label: {
    fontWeight: '800',
    fontSize: garageTag.type.tab,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: garageTag.labelInk,
  },
  labelCompact: {
    fontWeight: '800',
    fontSize: garageTag.type.tab,
    letterSpacing: 0,
    textTransform: 'uppercase',
    color: garageTag.graphite,
  },
  labelSelected: {
    color: garageTag.graphite,
  },
  labelDisabled: {
    color: garageTag.labelInk,
  },
});
