import api from '@/lib/api-client';

export interface UserNotificationItem {
  id: number;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationsData {
  notifications: UserNotificationItem[];
  unread: number;
}

export const notificationsApi = {
  list: () => api.get('/notifications'),
  markRead: (id: number) => api.post(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
};
