// 콜 계산: 순수 함수만 둔다 (브라우저와 node 테스트에서 같이 쓴다).

export const TAX_RATE = 0.033;

export function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v == null) return 0;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

export function calcCall(input, settings) {
  const fare = toNum(input.fare);
  const toPickupMin = toNum(input.toPickupMin);
  const driveMin = toNum(input.driveMin);
  const returnMin = toNum(input.returnMin);
  const costs = toNum(input.toPickupCost) + toNum(input.returnCost) + toNum(input.extraCost);

  const commission = Math.round(fare * toNum(settings.commissionRate) / 100) + toNum(settings.perCallFee);
  const tax = settings.applyTax ? Math.round(fare * TAX_RATE) : 0;
  const net = fare - commission - tax - costs;
  const totalMin = toPickupMin + driveMin + returnMin;
  const hourly = totalMin > 0 ? Math.round(net / (totalMin / 60)) : null;

  const target = toNum(settings.targetHourly);
  let verdict;
  if (fare <= 0 || hourly === null) verdict = 'none';
  else if (hourly >= target) verdict = 'good';
  else if (hourly >= target * 0.7) verdict = 'ok';
  else verdict = 'bad';

  return { commission, tax, costs, net, totalMin, hourly, verdict };
}

// 하루 순수익 합계. 운행이 있는 날에만 하루 관리비를 뺀다.
export function dayTotal(nets, dailyFee) {
  if (!nets.length) return 0;
  return nets.reduce((a, b) => a + b, 0) - toNum(dailyFee);
}
