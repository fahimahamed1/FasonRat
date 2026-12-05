import api from '@/lib/api-client';
import type { SubscribeForm } from './types';

export const subscriptionApi = {
  getPlan: () => api.get('/subscription/plan'),
  subscribe: (form: SubscribeForm, screenshot: File | null) => {
    const body = new FormData();
    body.append('methodId', String(form.methodId));
    body.append('txid', form.txid);
    body.append('amount', form.amount);
    if (screenshot) body.append('screenshot', screenshot);
    return api.post('/subscription/subscribe', body, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
  },
  getSettings: () => api.get('/subscription/settings'),
  updateSettings: (data: {
    enabled?: boolean;
    monthlyPriceCents?: number;
    periodDays?: number;
    trialEnabled?: boolean;
    trialDays?: number;
    paymentInstructions?: string;
  }) => api.put('/subscription/settings', data),
  listPaymentMethods: () => api.get('/subscription/payment-methods'),
  createPaymentMethod: (data: {
    name: string;
    currency: string;
    network: string;
    walletAddress: string;
    enabled?: boolean;
    sortOrder?: number;
  }) => api.post('/subscription/payment-methods', data),
  updatePaymentMethod: (
    id: number,
    data: {
      name?: string;
      currency?: string;
      network?: string;
      walletAddress?: string;
      enabled?: boolean;
      sortOrder?: number;
    },
  ) => api.put(`/subscription/payment-methods/${id}`, data),
  deletePaymentMethod: (id: number) => api.delete(`/subscription/payment-methods/${id}`),
};
