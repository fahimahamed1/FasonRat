export function buildWifiQRString(ssid: string, password: string, security: string, hidden: boolean): string {
  const escape = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
  const sec = security.toUpperCase().includes('WPA')
    ? 'WPA'
    : security.toUpperCase().includes('WEP')
      ? 'WEP'
      : 'nopass';
  const parts = [`T:${sec}`, `S:${escape(ssid)}`];
  if (sec !== 'nopass') parts.push(`P:${escape(password)}`);
  if (hidden) parts.push('H:true');
  return `WIFI:${parts.join(';')};;`;
}
