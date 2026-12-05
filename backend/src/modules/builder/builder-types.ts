export interface BuildProgress {
  step: string;
  message: string;
  complete: boolean;
  error: string | null;
  time: string;
  appName?: string;
}

export interface BuildState {
  inProgress: Set<string>;
  progress: Map<string, BuildProgress & { _buildToken?: number }>;
}
