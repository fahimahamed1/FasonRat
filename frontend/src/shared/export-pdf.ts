import type { CallRecord, ContactEntry } from '@/shared/types';
import { formatDate, safeNum } from '@/shared/utils';

export function exportCallsPdf(calls: CallRecord[], deviceId: string): void {
  if (calls.length === 0) return;

  const now = new Date();
  const totalSeconds = calls.reduce((s, c) => s + safeNum(c.duration, 0), 0);
  const incoming = calls.filter((c) => c.type === 1).length;
  const outgoing = calls.filter((c) => c.type === 2).length;
  const missed = calls.filter((c) => c.type === 3).length;
  const rejected = calls.filter((c) => c.type === 5 || c.type === 6).length;

  const typeLabel = (t: number): string => {
    switch (t) {
      case 1:
        return 'Incoming';
      case 2:
        return 'Outgoing';
      case 3:
        return 'Missed';
      case 4:
        return 'Voicemail';
      case 5:
        return 'Rejected';
      case 6:
        return 'Blocked';
      default:
        return `Type ${t}`;
    }
  };

  const typeColor = (t: number): string => {
    switch (t) {
      case 1:
        return '#16a34a';
      case 2:
        return '#2563eb';
      case 3:
        return '#dc2626';
      case 5:
      case 6:
        return '#d97706';
      default:
        return '#6b7280';
    }
  };

  const formatDur = (d: string | number | undefined): string => {
    const sec = safeNum(d, 0);
    if (sec <= 0) return '-';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m < 60) return `${m}m ${s}s`;
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  };

  const rowsHtml = calls
    .map(
      (c) => `
    <tr>
      <td><span class="badge" style="background:${typeColor(c.type)}20;color:${typeColor(c.type)}">${typeLabel(c.type)}</span></td>
      <td class="num">${escapeHtml(c.number || '-')}</td>
      <td>${escapeHtml(c.name || '-')}</td>
      <td class="dur">${formatDur(c.duration)}</td>
      <td class="date">${c.date ? formatDate(c.date) : '-'}</td>
    </tr>
  `,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Call Log Report · ${escapeHtml(deviceId)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f2937; padding: 24px; }
  h1 { font-size: 20px; margin-bottom: 4px; }
  .subtitle { color: #6b7280; font-size: 12px; margin-bottom: 20px; }
  .stats { display: flex; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .stat { background: #f3f4f6; border-radius: 8px; padding: 10px 16px; min-width: 100px; }
  .stat-label { font-size: 10px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px; }
  .stat-value { font-size: 18px; font-weight: 600; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { text-align: left; padding: 8px 6px; border-bottom: 2px solid #e5e7eb; color: #6b7280; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
  td { padding: 6px; border-bottom: 1px solid #f3f4f6; }
  .num { font-family: 'SF Mono', Monaco, monospace; }
  .dur, .date { color: #6b7280; white-space: nowrap; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 10px; font-weight: 500; }
  .footer { margin-top: 24px; font-size: 10px; color: #9ca3af; text-align: center; }
  @media print {
    body { padding: 0; }
    .stats { gap: 8px; }
    .stat { min-width: 80px; padding: 6px 10px; }
    table { font-size: 10px; }
    tr { page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <h1>Call Log Report</h1>
  <div class="subtitle">Device: ${escapeHtml(deviceId)} · Generated: ${now.toLocaleString()}</div>

  <div class="stats">
    <div class="stat"><div class="stat-label">Total</div><div class="stat-value">${calls.length}</div></div>
    <div class="stat"><div class="stat-label">Incoming</div><div class="stat-value">${incoming}</div></div>
    <div class="stat"><div class="stat-label">Outgoing</div><div class="stat-value">${outgoing}</div></div>
    <div class="stat"><div class="stat-label">Missed</div><div class="stat-value">${missed}</div></div>
    <div class="stat"><div class="stat-label">Rejected</div><div class="stat-value">${rejected}</div></div>
    <div class="stat"><div class="stat-label">Talk Time</div><div class="stat-value">${formatDur(totalSeconds)}</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Type</th>
        <th>Number</th>
        <th>Name</th>
        <th>Duration</th>
        <th>Date</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="footer">${calls.length} entries · FasonRat Call Log Report</div>

  <script>
    // Auto-open print dialog after the document loads
    window.onload = function() {
      setTimeout(function() { window.print(); }, 300);
    };
  </script>
</body>
</html>`;

  const printWindow = window.open('', '_blank', 'noopener,noreferrer');
  if (!printWindow) {
    alert('Allow pop-ups to export the PDF');
    return;
  }
  printWindow.document.write(html);
  printWindow.document.close();
}

export function exportContactsPdf(contacts: ContactEntry[], deviceId: string): void {
  if (contacts.length === 0) return;

  const now = new Date();
  const withNumber = contacts.filter((c) => c.number).length;
  const withEmail = contacts.filter((c) => c.email).length;
  const withMultipleNumbers = contacts.filter((c) => (c.numbers?.length ?? 0) > 1).length;

  const typeLabel = (t?: number): string => {
    switch (t) {
      case 1:
        return 'Home';
      case 2:
        return 'Mobile';
      case 3:
        return 'Work';
      default:
        return t ? `Type ${t}` : '-';
    }
  };

  const rowsHtml = contacts
    .map(
      (c) => `
    <tr>
      <td>${escapeHtml(c.name || '-')}</td>
      <td class="num">${escapeHtml(c.number || '-')}</td>
      <td>${typeLabel(c.type)}</td>
      <td class="email">${escapeHtml(c.email || '-')}</td>
      <td class="count">${c.numbers?.length ?? (c.number ? 1 : 0)}</td>
    </tr>
  `,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Contacts Report · ${escapeHtml(deviceId)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f2937; padding: 24px; }
  h1 { font-size: 20px; margin-bottom: 4px; }
  .subtitle { color: #6b7280; font-size: 12px; margin-bottom: 20px; }
  .stats { display: flex; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .stat { background: #f3f4f6; border-radius: 8px; padding: 10px 16px; min-width: 100px; }
  .stat-label { font-size: 10px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px; }
  .stat-value { font-size: 18px; font-weight: 600; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { text-align: left; padding: 8px 6px; border-bottom: 2px solid #e5e7eb; color: #6b7280; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
  td { padding: 6px; border-bottom: 1px solid #f3f4f6; }
  .num { font-family: 'SF Mono', Monaco, monospace; }
  .email, .count { color: #6b7280; }
  .footer { margin-top: 24px; font-size: 10px; color: #9ca3af; text-align: center; }
  @media print {
    body { padding: 0; }
    table { font-size: 10px; }
    tr { page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <h1>Contacts Report</h1>
  <div class="subtitle">Device: ${escapeHtml(deviceId)} · Generated: ${now.toLocaleString()}</div>

  <div class="stats">
    <div class="stat"><div class="stat-label">Total</div><div class="stat-value">${contacts.length}</div></div>
    <div class="stat"><div class="stat-label">With Number</div><div class="stat-value">${withNumber}</div></div>
    <div class="stat"><div class="stat-label">With Email</div><div class="stat-value">${withEmail}</div></div>
    <div class="stat"><div class="stat-label">Multi-Number</div><div class="stat-value">${withMultipleNumbers}</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Name</th>
        <th>Number</th>
        <th>Type</th>
        <th>Email</th>
        <th>#</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="footer">${contacts.length} contacts · FasonRat Contacts Report</div>

  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 300);
    };
  </script>
</body>
</html>`;

  const printWindow = window.open('', '_blank', 'noopener,noreferrer');
  if (!printWindow) {
    alert('Allow pop-ups to export the PDF');
    return;
  }
  printWindow.document.write(html);
  printWindow.document.close();
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
