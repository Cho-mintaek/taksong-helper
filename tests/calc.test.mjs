import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcCall, toNum, dayTotal } from '../js/core/calc.js';
const S = { commissionRate: 20, applyTax: true, targetHourly: 15000 };
const base = { fare: 45000, toPickupMin: 20, toPickupCost: 1500, driveMin: 70, returnMin: 60, returnCost: 9800, extraCost: 0 };

test('기본 계산', () => {
  const r = calcCall(base, S);
  assert.deepEqual(r, { commission: 9000, tax: 1485, costs: 11300, net: 23215, totalMin: 150, hourly: 9286, verdict: 'bad' });
});
test('건당 정액 수수료', () => { assert.equal(calcCall(base, { ...S, perCallFee: 2000 }).commission, 11000); });
test('하루 합계', () => { assert.equal(dayTotal([10000, 5000], 1000), 14000); assert.equal(dayTotal([], 1000), 0); });
test('세금 끄면 tax 0', () => { assert.equal(calcCall(base, { ...S, applyTax: false }).tax, 0); });
test('판정 경계', () => {
  assert.equal(calcCall({ fare: 15000, driveMin: 60 }, { commissionRate: 0, applyTax: false, targetHourly: 15000 }).verdict, 'good');
  assert.equal(calcCall({ fare: 10500, driveMin: 60 }, { commissionRate: 0, applyTax: false, targetHourly: 15000 }).verdict, 'ok');
  assert.equal(calcCall({ fare: 10499, driveMin: 60 }, { commissionRate: 0, applyTax: false, targetHourly: 15000 }).verdict, 'bad');
});
test('빈 입력은 NaN 없이 none', () => {
  const r = calcCall({ fare: '', driveMin: '' }, S);
  assert.equal(r.hourly, null); assert.equal(r.verdict, 'none');
  for (const v of Object.values(r)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
});
test('시간 0이면 hourly null', () => { assert.equal(calcCall({ fare: 30000 }, S).hourly, null); });
test('손해 콜은 음수 순수익, bad', () => {
  const r = calcCall({ fare: 10000, driveMin: 30, returnCost: 20000 }, S);
  assert.ok(r.net < 0); assert.equal(r.verdict, 'bad');
});
test('toNum', () => {
  assert.equal(toNum('45,000'), 45000); assert.equal(toNum(''), 0);
  assert.equal(toNum('abc'), 0); assert.equal(toNum(undefined), 0); assert.equal(toNum(12), 12);
});
