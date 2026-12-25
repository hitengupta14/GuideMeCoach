import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import ScreenHeader from '../../components/ScreenHeader';
import { useThemeStore } from '../../store/theme';
import { spacing, typography } from '../../theme/spacing';

const LAST_UPDATED = '2026-12-25';

export default function PrivacyScreen({ navigation }: any) {
  const { colors } = useThemeStore();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Privacy Policy" subtitle={`Last updated: ${LAST_UPDATED}`} onBackPress={() => navigation.goBack()} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[typography.body2, { color: colors.text, lineHeight: 22 }]}>
          This Privacy Policy describes how GuideMeCoach collects, uses, and shares information. This is a starter template
          and should be reviewed by qualified legal counsel before production use.
        </Text>

        <Text style={[styles.h2, { color: colors.text }]}>1. Information We Collect</Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          Account: your email and name, and a password stored only as a one-way hash, or your Google sign-in.
        </Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          Fitness profile: age, height, weight, gender, experience, goals, equipment, time available, where you train and your time zone.
        </Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          Health information you choose to give: medical conditions, pain areas, pain and soreness notes and body measurements.
        </Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          Training records, messages you send the AI coach, and form-check videos you upload.
        </Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          Payments: which pass you bought, the amount, its status and Razorpay's reference numbers. Card and UPI details go to Razorpay; we never see or store them.
        </Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          Device and connection: a notification token if you allow notifications, the country of your connection and error reports.
        </Text>

        <Text style={[styles.h2, { color: colors.text }]}>2. How We Use Information</Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          To provide the service, personalize training guidance, give you the Premium you have, send the emails you asked for, prevent abuse and fix problems. We do not sell your information and do not use it for advertising.
        </Text>

        <Text style={[styles.h2, { color: colors.text }]}>3. Service Providers</Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          Supabase stores the database and Vercel runs the server. OpenAI generates AI plans, coach answers and progress reviews: when you use them, your request and the parts of your profile it needs are sent, including health information such as conditions and pain areas, so the advice can respect them.
        </Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          Razorpay takes payments, Resend sends email, and Sentry receives error reports with personal details removed first. Google, if you sign in with Google. Expo delivers notifications. A storage provider holds form-check videos.
        </Text>

        <Text style={[styles.h2, { color: colors.text }]}>4. Security</Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          We use reasonable security measures. No method of transmission or storage is 100% secure.
        </Text>

        <Text style={[styles.h2, { color: colors.text }]}>5. Your Choices</Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          You can delete your account in Settings. Deleting removes your profile, health information, training records, messages and uploads. Records of payments are kept for accounting, with your name and email removed. A copy of your data can be downloaded from Settings on the website. You can turn off news emails from the link in any of them.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing['4xl'],
  },
  h2: {
    ...typography.heading3,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  p: {
    ...typography.body3,
    lineHeight: 20,
  },
});

