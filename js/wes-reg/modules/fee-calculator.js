/**
 * Fee calculation – identical rules to backend/apps-script/Fees.gs.
 *   Subtotal = module fees + transport + accommodation charge
 *   Total    = Subtotal − ambassador discount (ambassadors only, whole subtotal)
 */
export function calculateFee({ modules = [], transport = null, accommodation = false, accommodationCharge = 0, discountPercent = 0 }) {
  const lines = [];
  let moduleFees = 0;
  for (const m of modules) {
    moduleFees += m.fee;
    lines.push({ label: m.name + (m.category ? ` (${m.category})` : ''), amount: m.fee });
  }
  const transportCharge = transport ? transport.charge : 0;
  if (transport && transport.id !== 'NONE') lines.push({ label: `Transport – ${transport.label}`, amount: transportCharge });

  const accCharge = accommodation ? Number(accommodationCharge) || 0 : 0;
  if (accommodation && accCharge > 0) lines.push({ label: 'Accommodation – Separate room with private bathroom', amount: accCharge });

  const subtotal = moduleFees + transportCharge + accCharge;
  const pct = Math.max(0, Math.min(100, Number(discountPercent) || 0));
  const discountAmount = Math.round((subtotal * pct) / 100);
  if (discountAmount > 0) lines.push({ label: `Ambassador discount (${pct}%)`, amount: -discountAmount, discount: true });

  return { lines, moduleFees, transportCharge, accommodationCharge: accCharge, subtotal, discountPercent: pct, discountAmount, total: subtotal - discountAmount };
}

export const formatRs = (n) => `Rs. ${Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-PK')}`;
