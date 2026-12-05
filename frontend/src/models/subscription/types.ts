export interface SubscribeForm {
  methodId: number;
  txid: string;
  amount: string;
}

export type SubscriptionStatus = 'trial' | 'active' | 'pending' | 'rejected' | 'expired' | 'none';

export interface PaymentRequestView {
  id: number;
  methodName: string;
  currency: string;
  network: string;
  amount: string;
  txid: string;
  hasScreenshot: boolean;
  status: 'pending' | 'approved' | 'rejected';
  periodDays: number;
  rejectReason: string | null;
  adminNote: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface PlanPaymentMethod {
  id: number;
  name: string;
  currency: string;
  network: string;
  walletAddress: string;
}

export interface SubscriptionPlan {
  enabled: boolean;
  price: { cents: number; display: string; periodDays: number };
  trial: { enabled: boolean; days: number; startedAt: string | null; expiresAt: string | null };
  status: SubscriptionStatus;
  statusLabel: string;
  periodStart: string | null;
  periodEnd: string | null;
  daysRemaining: number | null;
  instructions: string;
  paymentMethods: PlanPaymentMethod[];
  pendingRequest: PaymentRequestView | null;
  recentRequests: PaymentRequestView[];
}

export interface PaymentMethodItem {
  id: number;
  name: string;
  currency: string;
  network: string;
  walletAddress: string;
  enabled: boolean;
  sortOrder: number;
}

export interface SubscriptionSettingsView {
  enabled: boolean;
  monthlyPriceCents: number;
  priceDisplay: string;
  periodDays: number;
  trialEnabled: boolean;
  trialDays: number;
  paymentInstructions: string;
  updatedBy: string | null;
  updatedAt: string;
  paymentMethods: PaymentMethodItem[];
  activeSubscribers: number;
}
