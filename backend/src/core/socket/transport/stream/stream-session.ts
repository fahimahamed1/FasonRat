export function isStream(kind: string): boolean {
  return kind === 'camera_stream' || kind === 'mic_stream' || kind === 'hvnc_stream';
}
