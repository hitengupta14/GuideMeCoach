import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useThemeStore } from '../../store/theme';
import ScreenHeader from '../../components/ScreenHeader';
import { lightColors, darkColors } from '../../theme/colors';
import { usePassOffers } from '../../hooks/usePassOffers';
import NotSoldInApp from '../../components/NotSoldInApp';
import { CAN_BUY_IN_APP } from '../../lib/purchase';

interface PricingPlan {
  id: 'free' | 'premium' | 'premium-yearly';
  name: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  highlighted: boolean;
  saving?: string | null;
}

const FREE_FEATURES = ['Browse the exercise library, with instructions', 'Log your workouts', 'Track your progress'];
const PREMIUM_FEATURES = [
  '2 AI workout plans a month',
  '25 messages a month with the AI coach',
  '4 AI progress reviews a month',
  '3 AI plan changes a month',
  'Everything in Free',
];

/** On iPhone nothing is sold, so this screen is replaced (PAY-11). */
export default function PricingScreen() {
  return CAN_BUY_IN_APP ? <PricingScreenContent /> : <NotSoldInApp title="Pricing" />;
}

function PricingScreenContent() {
  const { theme } = useThemeStore();
  const colors = theme === 'dark' ? darkColors : lightColors;
  const navigation = useNavigation<any>();
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const offersQuery = usePassOffers();
  const offers = offersQuery.data;

  const handleSelectPlan = (plan: PricingPlan) => {
    if (plan.id === 'free') {
      Alert.alert('Current Plan', 'You are already on the Free plan');
      return;
    }

    // Navigate to checkout
    navigation.navigate('Checkout', { planId: plan.id });
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      padding: 20,
    },
    header: {
      marginBottom: 32,
      alignItems: 'center',
    },
    title: {
      fontSize: 32,
      fontWeight: 'bold',
      color: colors.text,
      textAlign: 'center',
      marginBottom: 12,
    },
    subtitle: {
      fontSize: 16,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: 24,
    },
	    billingToggle: {
	      flexDirection: 'row',
	      backgroundColor: colors.card,
	      borderRadius: 12,
	      padding: 4,
	      alignSelf: 'center',
	      marginBottom: 12,
	    },
	    regionToggle: {
	      flexDirection: 'row',
	      backgroundColor: colors.card,
	      borderRadius: 12,
	      padding: 4,
	      alignSelf: 'center',
	      marginBottom: 6,
	    },
	    toggleButton: {
	      paddingHorizontal: 24,
	      paddingVertical: 12,
	      borderRadius: 8,
	      minWidth: 100,
      alignItems: 'center',
    },
    toggleButtonActive: {
      backgroundColor: colors.primary,
    },
    toggleButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textSecondary,
    },
	    toggleButtonTextActive: {
	      color: '#FFFFFF',
	    },
	    regionDisclaimer: {
	      fontSize: 12,
	      color: colors.textSecondary,
	      textAlign: 'center',
	      fontStyle: 'italic',
	      marginBottom: 18,
	      paddingHorizontal: 16,
	    },
    savingsBadge: {
      backgroundColor: '#D1FAE5',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      alignSelf: 'center',
      marginBottom: 24,
    },
    savingsBadgeText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#065F46',
    },
    planCard: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 24,
      marginBottom: 16,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    planCardHighlighted: {
      borderColor: colors.primary,
      transform: [{ scale: 1.02 }],
    },
    popularBadge: {
      backgroundColor: colors.primary,
      paddingHorizontal: 16,
      paddingVertical: 6,
      borderRadius: 8,
      alignSelf: 'flex-start',
      marginBottom: 16,
    },
    popularBadgeText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#FFFFFF',
    },
    planName: {
      fontSize: 24,
      fontWeight: 'bold',
      color: colors.text,
      marginBottom: 8,
    },
    planDescription: {
      fontSize: 14,
      color: colors.textSecondary,
      marginBottom: 16,
      minHeight: 40,
    },
    priceContainer: {
      flexDirection: 'row',
      alignItems: 'baseline',
      marginBottom: 16,
    },
    price: {
      fontSize: 36,
      fontWeight: 'bold',
      color: colors.text,
    },
	    period: {
	      fontSize: 14,
	      color: colors.textSecondary,
	      marginLeft: 8,
	    },
	    billedNote: {
	      fontSize: 12,
	      color: colors.textSecondary,
	      fontStyle: 'italic',
	      marginTop: -8,
	      marginBottom: 12,
	    },
    ctaButton: {
      backgroundColor: colors.card,
      borderWidth: 2,
      borderColor: colors.border,
      paddingVertical: 14,
      borderRadius: 12,
      alignItems: 'center',
      marginBottom: 20,
    },
    ctaButtonHighlighted: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    ctaButtonText: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.text,
    },
    ctaButtonTextHighlighted: {
      color: '#FFFFFF',
    },
    featuresList: {
      gap: 12,
    },
    featureItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
    },
    featureIcon: {
      marginTop: 2,
    },
    featureText: {
      flex: 1,
      fontSize: 14,
      color: colors.text,
      lineHeight: 20,
    },
    faqSection: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 24,
      marginBottom: 24,
    },
    faqTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colors.text,
      marginBottom: 20,
    },
    faqItem: {
      marginBottom: 20,
    },
    faqQuestion: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 8,
    },
    faqAnswer: {
      fontSize: 14,
      color: colors.textSecondary,
      lineHeight: 20,
    },
    footer: {
      alignItems: 'center',
      paddingVertical: 32,
    },
    footerText: {
      fontSize: 14,
      color: colors.textSecondary,
      marginBottom: 8,
    },
	    contactLink: {
	      fontSize: 14,
	      fontWeight: '600',
	      color: colors.primary,
	    },
	  });

  const passType = billingPeriod === 'monthly' ? 'premium' : 'premium-yearly';
  const offer = offers?.plans.find((p) => p.type === passType);
  const displayedPlans: PricingPlan[] = offer
    ? [
        { id: 'free', name: 'Free', price: '0', period: '', description: 'The exercise library and your own log.', features: FREE_FEATURES, highlighted: false },
        {
          id: offer.type,
          name: offer.name,
          price: offer.price,
          period: 'one payment',
          description: offer.type === 'premium' ? 'AI planning and coaching for one month.' : 'The same as monthly, for 12 months.',
          features: PREMIUM_FEATURES,
          highlighted: true,
          saving: offer.saving,
        },
      ]
    : [];

  return (
    <View style={styles.container}>
      <ScreenHeader title="Pricing" onBackPress={() => navigation.goBack()} />

      <ScrollView style={styles.scrollContent} showsVerticalScrollIndicator={false}>
	        {/* Header */}
	        <View style={styles.header}>
	          <Text style={styles.title}>Premium passes</Text>
	          <Text style={styles.subtitle}>
	            AI workout plans and an AI coach. Pay once; nothing renews.
	          </Text>

          {/* Billing Toggle */}
          <View style={styles.billingToggle}>
            <TouchableOpacity
              style={[
                styles.toggleButton,
                billingPeriod === 'monthly' && styles.toggleButtonActive,
              ]}
              onPress={() => setBillingPeriod('monthly')}
            >
              <Text
                style={[
                  styles.toggleButtonText,
                  billingPeriod === 'monthly' && styles.toggleButtonTextActive,
                ]}
              >
                Monthly
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.toggleButton,
                billingPeriod === 'yearly' && styles.toggleButtonActive,
              ]}
              onPress={() => setBillingPeriod('yearly')}
            >
              <Text
                style={[
                  styles.toggleButtonText,
                  billingPeriod === 'yearly' && styles.toggleButtonTextActive,
                ]}
              >
                Yearly
              </Text>
            </TouchableOpacity>
          </View>

	          {offers ? (
	            <Text style={styles.regionDisclaimer}>{offers.reason} The price shown is the price you pay.</Text>
	          ) : offersQuery.isError ? (
	            <TouchableOpacity onPress={() => offersQuery.refetch()} accessibilityRole="button">
	              <Text style={styles.regionDisclaimer}>Prices could not be loaded. Tap to try again.</Text>
	            </TouchableOpacity>
	          ) : (
	            <Text style={styles.regionDisclaimer}>Loading prices…</Text>
	          )}
	        </View>

	        {/* Pricing Cards */}
	        {displayedPlans.map((plan) => {
	          const displayPrice = plan.id === 'free' ? 'Free' : plan.price;

	          return (
	            <View
	              key={plan.id}
	              style={[
	                styles.planCard,
	                plan.highlighted && styles.planCardHighlighted,
	              ]}
	            >
	              {plan.highlighted && (
	                <View style={styles.popularBadge}>
	                  <Text style={styles.popularBadgeText}>Premium</Text>
	                </View>
	              )}

	              <Text style={styles.planName}>{plan.name}</Text>
	              <Text style={styles.planDescription}>{plan.description}</Text>

	              <View style={styles.priceContainer}>
	                <Text style={styles.price}>{displayPrice}</Text>
	                <Text style={styles.period}>{plan.period}</Text>
	              </View>
	              {plan.saving ? <Text style={styles.billedNote}>{plan.saving}</Text> : null}

	              <TouchableOpacity
	                style={[
	                  styles.ctaButton,
	                  plan.highlighted && styles.ctaButtonHighlighted,
	                ]}
	                onPress={() => handleSelectPlan(plan)}
	              >
	                <Text
	                  style={[
	                    styles.ctaButtonText,
	                    plan.highlighted && styles.ctaButtonTextHighlighted,
	                  ]}
	                >
	                  {plan.id === 'free' ? 'Current Plan' : 'Get Premium'}
	                </Text>
	              </TouchableOpacity>

	              <View style={styles.featuresList}>
	                {plan.features.map((feature, index) => (
	                  <View key={index} style={styles.featureItem}>
	                    <MaterialCommunityIcons
	                      name="check-circle"
	                      size={20}
	                      color="#10B981"
	                      style={styles.featureIcon}
	                    />
	                    <Text style={styles.featureText}>{feature}</Text>
	                  </View>
	                ))}
	              </View>
	            </View>
	          );
	        })}

        {/* FAQ Section */}
        <View style={styles.faqSection}>
          <Text style={styles.faqTitle}>Frequently Asked Questions</Text>

          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>Will I be charged again?</Text>
            <Text style={styles.faqAnswer}>
              No. You pay once for one month or one year, and Premium ends on that date. We never charge you again automatically.
            </Text>
          </View>

          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>Do you offer refunds?</Text>
            <Text style={styles.faqAnswer}>
              {offers?.refundPolicy ?? 'Yes. Ask within 7 days of paying and we will refund you in full.'}
            </Text>
          </View>

          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>Can I upgrade/downgrade?</Text>
            <Text style={styles.faqAnswer}>
              Yes. If you buy another plan while Premium is active, the new time is added to the end.
            </Text>
          </View>

          <View style={styles.faqItem}>
            <Text style={styles.faqQuestion}>Is there a free trial?</Text>
            <Text style={styles.faqAnswer}>
              No. You pay the full price when you upgrade, and Premium starts as soon as the payment is confirmed. You can use the free plan for as long as you like.
            </Text>
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Questions? We're here to help.</Text>
          <TouchableOpacity>
            <Text style={styles.contactLink}>
              Contact our support team →
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
