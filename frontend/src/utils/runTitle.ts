/**
 * Helper to format readable titles for runs/reviews instead of internal hashes.
 * Format: "<document or portfolio name> · <date, time>"
 */

export function formatRunTitle(
  run?: {
    id?: string;
    filename?: string | null;
    pile_name?: string | null;
    started_at?: string | null;
    created_at?: string | null;
  } | null,
  fallbackPortfolioName?: string
): string {
  if (!run) return 'Select review';
  const name = run.filename || run.pile_name || fallbackPortfolioName || 'Document Review';
  const timestamp = run.started_at || run.created_at;
  if (!timestamp) return name;
  try {
    const d = new Date(timestamp);
    if (isNaN(d.getTime())) return name;
    const formattedDate = d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
    const formattedTime = d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${name} · ${formattedDate}, ${formattedTime}`;
  } catch {
    return name;
  }
}

