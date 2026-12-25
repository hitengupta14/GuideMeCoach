import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Constants from 'expo-constants';
import { useThemeStore } from '../../store/theme';
import { lightColors, darkColors } from '../../theme/colors';
import { apiClient } from '../../services/api';
import { useAuthStore } from '../../store/auth';
import ScreenHeader from '../../components/ScreenHeader';
import { usePassOffers } from '../../hooks/usePassOffers';
import NotSoldInApp from '../../components/NotSoldInApp';
import { CAN_BUY_IN_APP } from '../../lib/purchase';

type CheckoutRouteParams = {
  Checkout: {
    planId: 'premium' | 'premium-yearly';
  };
};

const INCLUDED = [
  '2 AI workout plans a month',
  '25 messages a month with the AI coach',
  '4 AI progress reviews a month',
  '3 AI plan changes a month',
  'Everything in Free',
];

/** On iPhone nothing is sold, so this screen is replaced (PAY-11). */
export default function CheckoutScreen() {
  return CAN_BUY_IN_APP ? <CheckoutScreenContent /> : <NotSoldInApp title="Checkout" />;
}

function CheckoutScreenContent() {
  const { theme } = useThemeStore();
  const colors = theme === 'dark' ? darkColors : lightColors;
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<CheckoutRouteParams, 'Checkout'>>();
  const { user } = useAuthStore();

  const planId = route.params?.planId === 'premium-yearly' ? 'premium-yearly' : 'premium';
  const offersQuery = usePassOffers();
  const plan = offersQuery.data?.plans.find((p) => p.type === planId);

  const [isProcessing, setIsProcessing] = useState(false);
  const checkoutLogoUrl = process.env.EXPO_PUBLIC_RAZORPAY_LOGO_URL;
  const isExpoGo = (Constants as any)?.appOwnership === 'expo';

  useEffect(() => {
    if (!user) {
      Alert.alert('Authentication Required', 'Please log in to continue', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    }
  }, [user, navigation]);

  const handlePayment = async () => {
    if (isProcessing) return;

    if (isExpoGo) {
      Alert.alert(
        'Development Build Required',
        'Razorpay payments require a development build and are not supported in Expo Go.'
      );
      return;
    }

    setIsProcessing(true);

    try {
      // Step 1: Create Razorpay order on backend
      const orderResponse: any = await apiClient.request('/v1/subscription/create', {
        method: 'POST',
        body: JSON.stringify({ planType: planId }),
      });

      if (!orderResponse?.data) {
        throw new Error('Failed to create order');
      }

      const { orderId, amount, currency, keyId } = orderResponse.data;

      // Step 2: Open Razorpay checkout
      const options = {
        description: plan?.name ?? 'GuideMeCoach Premium',
        ...(checkoutLogoUrl ? { image: checkoutLogoUrl } : {}),
        currency: currency,
        key: keyId,
        amount: amount.toString(),
        name: 'GuideMeCoach',
        order_id: orderId,
        prefill: {
          email: user?.email || '',
          contact: user?.phone || '',
          name: user?.name || '',
        },
        theme: { color: '#FFB224' }, // brand marigold
      };

      // Lazy-load to avoid crashing Expo Go due to missing native module
      const RazorpayCheckout = require('react-native-razorpay');
      const data = await RazorpayCheckout.open(options);

      // Step 3: Verify payment on backend
      await handlePaymentSuccess(data);
    } catch (error: any) {
      setIsProcessing(false);

      // Check if user cancelled
      if (error.code === 'PAYMENT_CANCELLED' || error.code === 2) {
        Alert.alert('Payment Cancelled', 'You cancelled the payment process');
        return;
      }

      // Handle other errors
      console.error('Payment error:', error);
      Alert.alert(
        'Payment Failed',
        error.description || error.message || 'Something went wrong. Please try again.'
      );
    }
  };

  const handlePaymentSuccess = async (paymentData: any) => {
    try {
      // Verify payment signature on backend
      const verifyResponse: any = await apiClient.request(
        '/v1/subscription/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            razorpay_order_id: paymentData.razorpay_order_id,
            razorpay_payment_id: paymentData.razorpay_payment_id,
            razorpay_signature: paymentData.razorpay_signature,
          }),
        }
      );

      setIsProcessing(false);

      if (verifyResponse?.success) {
        const message =
          verifyResponse?.message ||
          'Payment verified. Subscription activation is processing. Please refresh in a few seconds.';

        Alert.alert('Payment Verified', message, [
          {
            text: 'Continue',
            onPress: () => {
              navigation.reset({ index: 0, routes: [{ name: 'MoreMenu' }] });
            },
          },
        ]);
      } else {
        throw new Error('Payment verification failed');
      }
    } catch (error: any) {
      setIsProcessing(false);
      console.error('Verification error:', error);
      Alert.alert(
        'Verification Failed',
        'Payment was successful but verification failed. Please contact support.'
      );
    }
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      padding: 20,
    },
    section: {
      marginBottom: 24,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 12,
    },
    planCard: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 20,
      borderWidth: 2,
      borderColor: '#667eea',
    },
    planHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
    },
    planName: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.text,
    },
    savingsBadge: {
      backgroundColor: '#10b981',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
    },
    savingsText: {
      color: '#fff',
      fontSize: 12,
      fontWeight: '600',
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      marginBottom: 16,
    },
    price: {
      fontSize: 36,
      fontWeight: '700',
      color: colors.text,
    },
    period: {
      fontSize: 16,
      color: colors.textSecondary,
      marginLeft: 4,
    },
    featuresList: {
      marginTop: 12,
    },
    featureItem: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 12,
    },
    featureText: {
      fontSize: 14,
      color: colors.textSecondary,
      marginLeft: 12,
      flex: 1,
    },
    regionSelector: {
      backgroundColor: colors.card,
      borderRadius: 12,
      padding: 4,
      flexDirection: 'row',
    },
    regionButton: {
      flex: 1,
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderRadius: 8,
      alignItems: 'center',
    },
    regionButtonActive: {
      backgroundColor: '#667eea',
    },
    regionButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    regionButtonTextActive: {
      color: '#fff',
    },
    disclaimer: {
      fontSize: 12,
      color: colors.textSecondary,
      fontStyle: 'italic',
      marginTop: 8,
    },
    trustBadges: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      backgroundColor: colors.card,
      borderRadius: 12,
      padding: 16,
    },
    trustBadge: {
      alignItems: 'center',
      flex: 1,
    },
    trustBadgeText: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 8,
      textAlign: 'center',
    },
    paymentButton: {
      backgroundColor: '#667eea',
      borderRadius: 12,
      paddingVertical: 18,
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'center',
      marginTop: 24,
    },
    paymentButtonDisabled: {
      opacity: 0.6,
    },
    paymentButtonText: {
      color: '#fff',
      fontSize: 18,
      fontWeight: '700',
      marginLeft: 8,
    },
    secureText: {
      fontSize: 12,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 16,
    },
    faqSection: {
      marginTop: 24,
    },
    faqItem: {
      marginBottom: 16,
    },
    faqQuestion: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 6,
    },
    faqAnswer: {
      fontSize: 14,
      color: colors.textSecondary,
      lineHeight: 20,
    },
  });

  if (!plan) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Checkout" onBackPress={() => navigation.goBack()} />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          {offersQuery.isLoading ? (
            <ActivityIndicator color={colors.primary} accessibilityLabel="Loading price" />
          ) : (
            <>
              <Text style={{ color: colors.text, textAlign: 'center', marginBottom: 16 }}>
                The price could not be loaded. Check your connection and try again.
              </Text>
              <TouchableOpacity onPress={() => offersQuery.refetch()} accessibilityRole="button">
                <Text style={{ color: colors.primary, fontWeight: '700' }}>Try again</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Checkout" onBackPress={() => navigation.goBack()} />

      <ScrollView style={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Plan Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your Selection</Text>
          <View style={styles.planCard}>
            <View style={styles.planHeader}>
              <Text style={styles.planName}>{plan.name}</Text>
            </View>

            <View style={styles.priceRow}>
              <Text style={styles.price}>{plan.price}</Text>
              <Text style={styles.period}>for one {plan.period}</Text>
            </View>
            {plan.saving ? <Text style={styles.disclaimer}>{plan.saving}</Text> : null}
            <Text style={styles.disclaimer}>{offersQuery.data?.reason}</Text>

            <View style={styles.featuresList}>
              {INCLUDED.map((feature, index) => (
                <View key={index} style={styles.featureItem}>
                  <MaterialCommunityIcons
                    name="check-circle"
                    size={20}
                    color="#10b981"
                  />
                  <Text style={styles.featureText}>{feature}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Trust Badges */}
        <View style={styles.section}>
          <View style={styles.trustBadges}>
            <View style={styles.trustBadge}>
              <MaterialCommunityIcons
                name="shield-check"
                size={32}
                color="#10b981"
              />
              <Text style={styles.trustBadgeText}>Secure Payment</Text>
            </View>
            <View style={styles.trustBadge}>
              <MaterialCommunityIcons
                name="calendar-clock"
                size={32}
                color="#10b981"
              />
              <Text style={styles.trustBadgeText}>One Payment</Text>
            </View>
            <View style={styles.trustBadge}>
              <MaterialCommunityIcons name="close-circle" size={32} color="#10b981" />
              <Text style={styles.trustBadgeText}>No Auto-Renewal</Text>
            </View>
          </View>
        </View>

        {/* Payment Button */}
        <TouchableOpacity
          style={[
            styles.paymentButton,
            isProcessing && styles.paymentButtonDisabled,
          ]}
          onPress={handlePayment}
          disabled={isProcessing}
        >
          {isProcessing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <MaterialCommunityIcons name="lock" size={24} color="#fff" />
              <Text style={styles.paymentButtonText}>Pay {plan.price}</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.secureText}>
          Payment by Razorpay. We never see or store your card details.
        </Text>

        {/* FAQ */}
        <View style={styles.faqSection}>
          <Text style={styles.sectionTitle}>Frequently Asked Questions</Text>

          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>When will I be charged?</Text>
            <Text style={styles.faqAnswer}>
              You pay the full price now, once. We never charge you again automatically.
            </Text>
          </View>

          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>Can I get a refund?</Text>
            <Text style={styles.faqAnswer}>{offersQuery.data?.refundPolicy}</Text>
          </View>

          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>When does Premium end?</Text>
            <Text style={styles.faqAnswer}>
              After one month or one year, depending on the pass. We email you before it ends.
              A pass bought while Premium is active starts when the current one ends.
            </Text>
          </View>

          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>Who handles the payment?</Text>
            <Text style={styles.faqAnswer}>
              Razorpay. Your card or UPI details go to Razorpay, not to us.
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
