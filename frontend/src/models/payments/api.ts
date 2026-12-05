import api from '@/lib/api-client';

export interface AdminPaymentRequestView {
  id: number;
  userId: string;
  username: string | null;
  methodId: number | null;
  methodName: string;
  currency: string;
  network: string;
  amount: string;
  txid: string;
  hasScreenshot: boolean;
  periodDays: number;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string | null;
  rejectReason: string | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface PaymentsListData {
  requests: AdminPaymentRequestView[];
  counts: { pending: number; approved: number; rejected: number };
}

export const paymentsApi = {
  listRequests: (params?: { status?: 'pending' | 'approved' | 'rejected'; search?: string }) =>
    api.get('/payments/requests', { params }),
  getRequest: (id: number) => api.get(`/payments/requests/${id}`),
  approve: (id: number, adminNote?: string) => api.post(`/payments/requests/${id}/approve`, { adminNote }),
  reject: (id: number, reason: string) => api.post(`/payments/requests/${id}/reject`, { reason }),
  screenshotUrl: (id: number) => `/api/payments/requests/${id}/screenshot`,
};
