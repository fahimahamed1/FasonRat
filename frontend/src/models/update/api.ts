import api from '@/lib/api-client';

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  releaseNotes: string;
  publishedAt: string;
  checkedAt: string;
  repoUrl: string;
}

export const updateApi = {
  check: (force: boolean = false) =>
    api.get<{ success: boolean; data: UpdateCheckResult }>(`/update/check${force ? '?force=true' : ''}`),
};
