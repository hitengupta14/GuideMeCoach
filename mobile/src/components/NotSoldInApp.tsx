import React from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useThemeStore } from '../store/theme';
import ScreenHeader from './ScreenHeader';
import { EmptyView } from './State';
import { NOT_SOLD_IN_APP } from '../lib/purchase';

/**
 * Shown instead of Pricing and Checkout on iPhone, for example after a shared link (PAY-11).
 * It names no price and links nowhere; Premium status and receipts stay under Subscription.
 */
export default function NotSoldInApp({ title }: { title: string }) {
  const { colors } = useThemeStore();
  const navigation = useNavigation<any>();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={title} onBackPress={() => navigation.goBack()} />
      <EmptyView title={NOT_SOLD_IN_APP} subtitle="Your Premium status and receipts are under More, then Subscription." />
    </View>
  );
}
