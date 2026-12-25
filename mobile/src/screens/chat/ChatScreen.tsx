import React, { useEffect, useRef, useState } from 'react';
import { useThemeStore } from '../../store/theme';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useNavigation, useRoute } from '@react-navigation/native';
import { apiClient } from '../../services/api';
import { useAIQuota } from '../../hooks/useAIQuota';
import UpgradeModal from '../../components/UpgradeModal';
import ScreenHeader from '../../components/ScreenHeader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, borderRadius, shadows } from '../../theme/spacing';
import { useAuthStore } from '../../store/auth';

export default function ChatScreen() {
  const nav = useNavigation<any>();
  const route: any = useRoute();
  const { conversationId, title } = route.params || {};
  const [message, setMessage] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const { canAccessFeature, refetch: refetchQuota } = useAIQuota();
  const { colors } = useThemeStore();
  const token = useAuthStore((s) => s.token);
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['messages', conversationId, token],
    enabled: !!conversationId && !!token,
    queryFn: () => apiClient.listMessages(conversationId),
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      // Check quota before sending message
      if (!canAccessFeature('chat')) {
        setShowUpgradeModal(true);
        throw new Error('Upgrade required');
      }
      return apiClient.addMessage(conversationId, message);
    },
    onSuccess: async () => {
      setSendError(null);
      setMessage('');
      setIsTyping(false);
      await refetch();
      await refetchQuota();
    },
    onMutate: () => {
      setSendError(null);
      setIsTyping(true);
    },
    onError: (error: any) => {
      setIsTyping(false);
      if (error?.status === 403) {
        setShowUpgradeModal(true);
      } else if (error.message !== 'Upgrade required') {
        // Nothing was saved or charged; the typed message stays in the box to send again.
        setSendError(error?.message || 'The coach could not answer just now. Please try again.');
      }
    },
  });

  // Messages come 50 at a time; earlier ones are added above on request (PERF-02).
  const page: any = data;
  const latest: any[] = Array.isArray(page) ? page : Array.isArray(page?.items) ? page.items : [];
  const [earlier, setEarlier] = useState<{ items: any[]; cursor: string | null; hasMore: boolean } | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  useEffect(() => setEarlier(null), [conversationId]);
  const earlierCursor = earlier ? earlier.cursor : page?.nextCursor ?? null;
  const canLoadEarlier = earlier ? earlier.hasMore : Boolean(page?.hasMore);
  const loadEarlier = async () => {
    if (!earlierCursor) return;
    setLoadingEarlier(true);
    try {
      const older: any = await apiClient.listMessages(conversationId, earlierCursor);
      setEarlier((prev) => ({ items: [...(older?.items ?? []), ...(prev?.items ?? [])], cursor: older?.nextCursor ?? null, hasMore: Boolean(older?.hasMore) }));
    } finally {
      setLoadingEarlier(false);
    }
  };
  const seen = new Set(latest.map((m) => m.id));
  const messages: any[] = [...(earlier?.items ?? []).filter((m) => !seen.has(m.id)), ...latest];
  const lastId = latest[latest.length - 1]?.id;

  useEffect(() => {
    // Keep the latest message in view (not when earlier ones are added above).
    const id = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(id);
  }, [lastId, isTyping]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={title || 'Chat'}
        onBackPress={() => nav.goBack()}
        rightAction={
          <TouchableOpacity
            onPress={() => refetch()}
            activeOpacity={0.8}
            style={[styles.headerIconBtn, { backgroundColor: `${colors.primary}14` }]}
            accessibilityRole="button"
            accessibilityLabel="Refresh messages"
          >
            <MaterialCommunityIcons name="refresh" size={22} color={colors.primary} />
          </TouchableOpacity>
        }
      />

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          ref={(ref) => {
            scrollRef.current = ref;
          }}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing['3xl'] }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {canLoadEarlier && (
            <TouchableOpacity
              onPress={loadEarlier}
              disabled={loadingEarlier}
              accessibilityRole="button"
              style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, marginBottom: spacing.md }}
            >
              <Text style={{ color: colors.primary, fontWeight: '600' }}>{loadingEarlier ? 'Loading…' : 'Show earlier messages'}</Text>
            </TouchableOpacity>
          )}
          {messages.map((m) => (
            <View
              key={m.id}
              style={[
                styles.msgBubble,
                {
                  backgroundColor: m.role === 'user' ? `${colors.primary}20` : colors.card,
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.msgText, { color: colors.text }]}>{m.content}</Text>
            </View>
          ))}
          {isTyping && (
            <View
              style={[
                styles.msgBubble,
                { backgroundColor: colors.card, alignSelf: 'flex-start', borderColor: colors.border },
              ]}
            >
              <View style={styles.typingIndicator}>
                <View style={[styles.typingDot, { backgroundColor: colors.textTertiary }]} />
                <View style={[styles.typingDot, { backgroundColor: colors.textTertiary }]} />
                <View style={[styles.typingDot, { backgroundColor: colors.textTertiary }]} />
              </View>
            </View>
          )}
        </ScrollView>
      )}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {sendError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.sendError, { color: colors.error, backgroundColor: colors.card, borderTopColor: colors.border }]}
          >
            {sendError}
          </Text>
        ) : null}
        <View
          style={[
            styles.inputRow,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 0) + spacing.md,
            },
          ]}
        >
          <TextInput
            style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary }]}
            placeholder="Type a message"
            placeholderTextColor={colors.textTertiary}
            value={message}
            onChangeText={setMessage}
            maxLength={2000}
            accessibilityLabel="Your message for the coach"
          />
          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: message ? colors.primary : colors.disabled }]}
            onPress={() => sendMutation.mutate()}
            disabled={!message || sendMutation.isPending}
            activeOpacity={0.85}
          >
            {sendMutation.isPending ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <MaterialCommunityIcons name="send" size={20} color={colors.textInverse} />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Upgrade Modal */}
      <UpgradeModal
        visible={showUpgradeModal}
        feature="chat"
        onClose={() => setShowUpgradeModal(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sendError: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    fontSize: 14,
  },
  container: { flex: 1 },
  headerIconBtn: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingContainer: { padding: spacing['2xl'], alignItems: 'center' },
  msgBubble: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.sm,
    maxWidth: '82%',
    borderWidth: 1,
    ...shadows.sm,
  },
  msgText: { fontSize: 14 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    borderTopWidth: 1,
    gap: spacing.md,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.lg,
  },
  sendBtn: { paddingVertical: spacing.md, paddingHorizontal: spacing.md, borderRadius: borderRadius.lg },
  typingIndicator: { flexDirection: 'row', gap: 4 },
  typingDot: { width: 8, height: 8, borderRadius: 4 },
});
