/**
 * Release-locked wallet. No local balance, top-ups or deductions are presented as real funds.
 */
import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, Wallet } from 'lucide-react-native';
import { Colors, Typography, Spacing } from '../../src/constants/theme';

export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Pressable style={styles.back} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={24} color={Colors.textPrimary} />
        </Pressable>
        <Text style={styles.title}>HomeEase Wallet</Text>
        <View style={styles.back} />
      </View>
      <View style={styles.card}>
        <Wallet size={32} color={Colors.primary} />
        <Text style={styles.title}>Wallet unavailable</Text>
        <Text style={styles.description}>Online payments and wallet top-ups are not available yet. You can continue booking with cash on delivery.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.base, backgroundColor: '#FFFFFF' },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Typography.fontFamily.bold, fontSize: Typography.fontSize.lg, color: Colors.textPrimary },
  card: { margin: Spacing.base, padding: 24, backgroundColor: '#FFFFFF', borderRadius: 16, alignItems: 'center', gap: 12 },
  description: { textAlign: 'center', fontFamily: Typography.fontFamily.regular, color: Colors.textSecondary, lineHeight: 22 },
});
