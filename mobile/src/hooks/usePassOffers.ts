import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../services/api';

export type PlanOffer = {
  type: 'premium' | 'premium-yearly';
  name: string;
  amount: number;
  currency: string;
  /** Formatted on the server, e.g. "₹299" or "$5". */
  price: string;
  months: number;
  period: string;
  saving: string | null;
};

export type PlansData = {
  tier: 'india' | 'international';
  currency: string;
  reason: string;
  renews: false;
  refundPolicy: string;
  plans: PlanOffer[];
};

/** Prices come from the server so the app shows exactly what Razorpay will charge (PAY-08). */
export function usePassOffers() {
  return useQuery({
    queryKey: ['subscription-plans'],
    queryFn: async () => (await apiClient.getPassOffers()) as PlansData,
    staleTime: 10 * 60 * 1000,
  });
}
