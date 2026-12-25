import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, RefreshControl, Platform, Linking } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as FileSystem from 'expo-file-system';
import ScreenHeader from '../../components/ScreenHeader';
import { useThemeStore } from '../../store/theme';
import { apiClient } from '../../services/api';
import { EmptyView, ErrorView, LoadingView } from '../../components/State';
import { borderRadius, shadows, spacing, typography } from '../../theme/spacing';
import { config } from '../../config/api';
import { CAN_BUY_IN_APP, NOT_SOLD_IN_APP } from '../../lib/purchase';

type AccessInfo = {
  hasAccess?: boolean;
  isPremium?: boolean;
  planType?: 'premium' | 'premium-yearly' | 'none' | string;
  subscriptionEndsAt?: string | null;
  daysRemaining?: number;
  isExpired?: boolean;
  message?: string;
  pendingPlanType?: string | null;
  pendingPlanStartsAt?: string | null;
  cancelAtPeriodEnd?: boolean;
  cancelledAt?: string | null;
  willRenew?: boolean;
};

function formatPlan(planType: unknown): string {
  const p = String(planType || 'none');
  if (p === 'premium-yearly') return 'Premium Yearly';
  if (p === 'premium') return 'Premium Monthly';
  return 'Free';
}

const ACTION_LABELS: Record<string, string> = {
  purchased: 'Bought',
  renewed: 'Extended',
  refunded: 'Refunded',
  dispute_lost: 'Reversed after a dispute',
  admin_granted: 'Given by support',
  cancelled: 'Ended by support',
};

function actionLabel(action: unknown): string {
  const a = String(action || '');
  return ACTION_LABELS[a] ?? (a ? a.replace(/_/g, ' ') : 'Change');
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  succeeded: 'Paid',
  partially_refunded: 'Partly refunded',
  refunded: 'Refunded',
  disputed: 'Under dispute',
  dispute_lost: 'Reversed',
  failed: 'Failed, not charged',
};

function paymentStatusLabel(status: unknown): string {
  return PAYMENT_STATUS_LABELS[String(status || '')] ?? String(status || 'Paid');
}

function toDate(input: unknown): Date | null {
  if (!input) return null;
  if (input instanceof Date) return input;
  const d = new Date(String(input));
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDate(input: unknown): string {
  const d = toDate(input);
  if (!d) return '—';
  try {
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return d.toISOString();
  }
}

function formatMoney(amountCents: unknown, currency: unknown): string {
  const amount = typeof amountCents === 'number' ? amountCents : Number(amountCents);
  const curr = typeof currency === 'string' ? currency : 'INR';
  if (!Number.isFinite(amount)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: curr,
      maximumFractionDigits: 2,
      minimumFractionDigits: Number.isInteger(amount / 100) ? 0 : 2,
    }).format(amount / 100);
  } catch {
    return `${curr} ${(amount / 100).toFixed(curr === 'INR' ? 0 : 2)}`;
  }
}

export default function SubscriptionManagementScreen({ navigation }: any) {
  const { colors } = useThemeStore();

  const statusQuery = useQuery({
    queryKey: ['subscription-status'],
    queryFn: () => apiClient.getSubscriptionStatus(),
  });

  const historyQuery = useQuery({
    queryKey: ['subscription-history'],
    queryFn: () => apiClient.getSubscriptionHistory(25),
  });

  const paymentsQuery = useQuery({
    queryKey: ['subscription-payments'],
    queryFn: () => apiClient.getSubscriptionPayments(25),
  });

  const access: AccessInfo = (statusQuery.data as any) || {};
  const history: any[] = (historyQuery.data as any)?.history || [];
  const payments: any[] = (paymentsQuery.data as any)?.payments || [];

  const refetchAll = async () => {
    await Promise.all([statusQuery.refetch(), historyQuery.refetch(), paymentsQuery.refetch()]);
  };

  const isPremium = Boolean(access?.isPremium);
  const planLabel = formatPlan(access?.planType);
  const endsAtLabel = access?.subscriptionEndsAt ? formatDate(access.subscriptionEndsAt) : '—';

  const pendingLabel = useMemo(() => {
    if (!access?.pendingPlanType) return null;
    const when = access?.pendingPlanStartsAt ? formatDate(access.pendingPlanStartsAt) : '—';
    return `${formatPlan(access.pendingPlanType)} starting ${when}`;
  }, [access?.pendingPlanType, access?.pendingPlanStartsAt]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Premium" subtitle="Your pass and payments." onBackPress={() => navigation.goBack()} />

      {statusQuery.isLoading ? (
        <LoadingView message="Loading Premium…" />
      ) : statusQuery.error ? (
        <ErrorView message="Your Premium details did not load. Pull down to try again." />
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={Boolean(statusQuery.isFetching || historyQuery.isFetching)}
              onRefresh={refetchAll}
              tintColor={colors.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconCircle, { backgroundColor: `${colors.warning}18` }]}>
                <MaterialCommunityIcons name="crown" size={22} color={colors.warning} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.label1, { color: colors.text }]} numberOfLines={1}>
                  {planLabel}
                </Text>
                <Text style={[typography.body3, { color: colors.textSecondary }]} numberOfLines={2}>
                  {access?.message || (isPremium ? 'Premium active' : 'Free plan')}
                </Text>
              </View>
            </View>

            <View style={styles.metaRow}>
              <View style={[styles.metaChip, { backgroundColor: `${colors.primary}14` }]}>
                <MaterialCommunityIcons name="calendar" size={14} color={colors.primary} />
                <Text style={[typography.caption1, { color: colors.text, fontWeight: '700' }]}>Ends: {endsAtLabel}</Text>
              </View>
              {pendingLabel ? (
                <View style={[styles.metaChip, { backgroundColor: `${colors.warning}18` }]}>
                  <MaterialCommunityIcons name="clock-outline" size={14} color={colors.warning} />
                  <Text style={[typography.caption1, { color: colors.text, fontWeight: '700' }]} numberOfLines={1}>
                    {pendingLabel}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {CAN_BUY_IN_APP ? (
          <View style={styles.ctaRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => navigation.navigate('Pricing')}
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            >
              <MaterialCommunityIcons name="tag-outline" size={18} color={colors.textInverse} />
              <Text style={[typography.label1, { color: colors.textInverse }]}>
                {isPremium ? 'Extend Premium' : 'Get Premium'}
              </Text>
            </TouchableOpacity>

          </View>
          ) : !isPremium ? (
            // PAY-11: status only on iPhone.
            <Text style={[typography.body2, { color: colors.textSecondary, marginTop: spacing.md }]}>{NOT_SOLD_IN_APP}</Text>
          ) : null}

          {isPremium ? (
            <Text style={[typography.body2, { color: colors.textSecondary, marginTop: spacing.md }]}>
              This was a one-time payment. You won’t be charged again, and Premium ends on its own.
            </Text>
          ) : null}

          <Text style={[typography.heading3, { color: colors.text, marginTop: spacing.lg, marginBottom: spacing.md }]}>
            Billing history
          </Text>

          {historyQuery.isLoading ? (
            <LoadingView message="Loading history…" />
          ) : historyQuery.error ? (
            <ErrorView message="Failed to load billing history." />
          ) : history.length === 0 ? (
            <EmptyView title="No billing history yet" subtitle="Passes you buy appear here." />
          ) : (
            history.slice(0, 25).map((row: any) => (
              <View
                key={String(row?.id)}
                style={[styles.historyRow, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={[styles.historyIcon, { backgroundColor: `${colors.primary}14` }]}>
                  <MaterialCommunityIcons name="receipt-text-outline" size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.label1, { color: colors.text }]} numberOfLines={1}>
                    {(row?.planName || planLabel) as string}
                  </Text>
                  <Text style={[typography.body3, { color: colors.textSecondary }]} numberOfLines={2}>
                    {actionLabel(row?.action)} • {formatDate(row?.createdAt)}
                  </Text>
                </View>
                <Text style={[typography.label2, { color: colors.text }]}>
                  {formatMoney(row?.amount, row?.currency)}
                </Text>
              </View>
            ))
          )}

          <Text style={[typography.heading3, { color: colors.text, marginTop: spacing.lg, marginBottom: spacing.md }]}>Receipts</Text>

          {paymentsQuery.isLoading ? (
            <LoadingView message="Loading receipts…" />
          ) : paymentsQuery.error ? (
            <ErrorView message="Receipts did not load. Pull down to try again." />
          ) : payments.length === 0 ? (
            <EmptyView title="No receipts yet" subtitle="A receipt appears after each payment." />
          ) : (
            payments.slice(0, 25).map((row: any) => (
              <View
                key={String(row?.id)}
                style={[styles.historyRow, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={[styles.historyIcon, { backgroundColor: `${colors.primary}14` }]}>
                  <MaterialCommunityIcons name="file-document-outline" size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.label1, { color: colors.text }]} numberOfLines={1}>
                    {formatMoney(row?.amountMinor, row?.currency)}
                  </Text>
                  <Text style={[typography.body3, { color: colors.textSecondary }]} numberOfLines={2}>
                    {paymentStatusLabel(row?.status)} • {formatDate(row?.createdAt)}
                  </Text>
                </View>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={async () => {
                    const paymentId = String(row?.id || '');
                    if (!paymentId) {
                      Alert.alert('Receipt not available', 'Try again later.');
                      return;
                    }

                    try {
                      const url = `${apiClient.baseURL}/v1/subscription/invoices/${encodeURIComponent(paymentId)}`;
                      const fileUri = `${FileSystem.documentDirectory}guidemecoach-receipt-${paymentId}.pdf`;
                      const { uri } = await FileSystem.downloadAsync(url, fileUri, {
                        headers: {
                          ...(config.headers as any),
                        },
                      });

                      if (Platform.OS === 'android') {
                        const contentUri = await FileSystem.getContentUriAsync(uri);
                        await Linking.openURL(contentUri);
                      } else {
                        await Linking.openURL(uri);
                      }
                    } catch {
                      Alert.alert('Receipt did not open', 'Check your connection and try again.');
                    }
                  }}
                  style={[styles.invoiceBtn, { backgroundColor: `${colors.primary}14` }]}
                >
                  <MaterialCommunityIcons name="open-in-new" size={16} color={colors.primary} />
                  <Text style={[typography.caption1, { color: colors.primary }]}>View</Text>
                </TouchableOpacity>
              </View>
            ))
          )}

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => navigation.navigate('Privacy')}
            style={[styles.linkRow, { borderColor: colors.border }]}
          >
            <Text style={[typography.body3, { color: colors.textSecondary }]}>
              By subscribing you agree to our Terms and Privacy.
            </Text>
            <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing['4xl'],
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    ...shadows.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    paddingBottom: spacing.md,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
  },
  ctaRow: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  primaryBtn: {
    height: 52,
    borderRadius: borderRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    ...shadows.md,
  },
  secondaryBtn: {
    height: 52,
    borderRadius: borderRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    borderWidth: 1,
    ...shadows.md,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    marginBottom: spacing.md,
    ...shadows.md,
  },
  historyIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  invoiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
  },
  linkRow: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});

