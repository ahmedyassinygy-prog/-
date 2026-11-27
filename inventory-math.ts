export function extractShortCode(code: string): string {
  const trimmed = code.trim();
  const digitsMatch = trimmed.match(/(\d+)$/);
  if (digitsMatch) {
    const num = parseInt(digitsMatch[1], 10);
    if (!Number.isNaN(num)) return String(num);
  }
  return trimmed.toLowerCase();
}

export function computeStockStatus(
  currentStock: number,
  reorderLevel: number
): 'متوفر' | 'منخفض' | 'نفد' {
  if (currentStock <= 0) return 'نفد';
  if (currentStock <= reorderLevel) return 'منخفض';
  return 'متوفر';
}

export function matchesProductQuery(
  p: { code: string; shortCode: string; name: string },
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const qStripped = q.replace(/^0+/, '') || q;
  return (
    p.name.toLowerCase().includes(q) ||
    p.code.toLowerCase().includes(q) ||
    p.shortCode.toLowerCase() === q ||
    p.shortCode.toLowerCase() === qStripped ||
    p.code.toLowerCase().endsWith(q)
  );
}
