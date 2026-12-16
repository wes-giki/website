// Ensures the website's live fee and the backend's saved fee can never disagree.
// Usage: node tests/frontend/fee-parity.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';
import { calculateFee } from '../../js/wes-reg/modules/fee-calculator.js';

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../../backend/apps-script/Fees.gs', import.meta.url), 'utf8'), ctx);

const modules = [
  { id: 'A', name: 'Startup – Concept', fee: 1500, category: 'Health' },
  { id: 'B', name: 'HerSpeaks – Urdu', fee: 800 },
  { id: 'C', name: 'FemFest Stall', fee: 3000 }
];
const transports = [{ id: 'NONE', label: 'None', charge: 0 }, { id: 'ISB', label: 'Islamabad', charge: 1200 }];
let cases = 0;
for (let n = 1; n <= modules.length; n++) {
  for (const t of transports) {
    for (const acc of [true, false]) {
      for (const accCharge of [0, 750, 5000]) {
        for (const pct of [0, 50, 75, 100]) {
          const mods = modules.slice(0, n);
          const front = calculateFee({ modules: mods, transport: t, accommodation: acc, accommodationCharge: accCharge, discountPercent: pct });
          const back = ctx.calculateFee(mods, t, acc, accCharge, pct);
          assert.strictEqual(front.total, back.total);
          assert.strictEqual(front.discountAmount, back.discountAmount);
          assert.strictEqual(front.subtotal, back.subtotal);
          assert.strictEqual(JSON.stringify(front.lines.map((l) => [l.label, l.amount])), JSON.stringify(back.lines.map((l) => [l.label, l.amount])));
          cases++;
        }
      }
    }
  }
}
console.log(`Fee parity: ${cases} combinations match between website and backend.`);
