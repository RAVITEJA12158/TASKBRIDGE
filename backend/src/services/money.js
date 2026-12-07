// All amounts are integer paise. Commission is rounded to the nearest paise
// and the provider gets the remainder, so the two always add up exactly.
export function split(amount, ratePercent) {
  const commission = Math.round((amount * ratePercent) / 100);
  return { commission, provider: amount - commission };
}
