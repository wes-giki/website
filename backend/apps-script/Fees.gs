/**
 * Fee calculation. The website shows the same breakdown live, but the amount
 * saved is always the one calculated here.
 *
 *   Subtotal = module fees + transport charge + accommodation charge
 *   Total    = Subtotal − ambassador discount (ambassadors only, on the whole subtotal)
 */
function calculateFee(selectedModules, transportOption, accommodation, accommodationCharge, discountPercent) {
  var lines = [];
  var moduleFees = 0;
  selectedModules.forEach(function (m) {
    moduleFees += m.fee;
    lines.push({ label: m.name + (m.category ? ' (' + m.category + ')' : ''), amount: m.fee });
  });

  var transportCharge = transportOption ? transportOption.charge : 0;
  if (transportOption && transportOption.id !== 'NONE') {
    lines.push({ label: 'Transport – ' + transportOption.label, amount: transportCharge });
  }

  var accCharge = accommodation ? (Number(accommodationCharge) || 0) : 0;
  if (accommodation && accCharge > 0) {
    lines.push({ label: 'Accommodation – Separate room with private bathroom', amount: accCharge });
  }

  var subtotal = moduleFees + transportCharge + accCharge;
  var pct = Math.max(0, Math.min(100, Number(discountPercent) || 0));
  var discountAmount = Math.round(subtotal * pct / 100);
  if (discountAmount > 0) {
    lines.push({ label: 'Ambassador discount (' + pct + '%)', amount: -discountAmount });
  }

  return {
    lines: lines,
    moduleFees: moduleFees,
    transportCharge: transportCharge,
    accommodationCharge: accCharge,
    subtotal: subtotal,
    discountPercent: pct,
    discountAmount: discountAmount,
    total: subtotal - discountAmount
  };
}
