import { BPS, runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

// WHY: A fill costs 4 bps fee + 2 bps slippage + ~4 bps pool fee + ~1.6 bps impact per 100 USDC clip,
// so a round trip is ~26 bps; the only thing that pays is holding the asset and stepping aside when
// the price is stretched above its own 4-hour mean, then buying it back when it is stretched below.
// The churn sweeps of the 4-hour race are dropped: this race's guardrail is 1 filled trade, not 20,
// so churn would only burn fees.
//
// The dev window showed: 1,440 one-minute bars, cbBTC 60,478.80 -> 59,524.52 (-1.58%),
// 1-minute return sd 5.88 bps, 228 flat bars, pool depth 718k-1,023k USDC; the unchanged
// 4-hour-race bot carried the asset and graded -18.267177 USDC on it, and this brake grades
// +1.442080 USDC over 52 fills with 2.28% max drawdown.

const CHUNK = 100_000_000n;
const ENTRY_BARS = 4;
const ENTRY_CHUNKS_PER_BAR = 3;
const MAX_SLIPPAGE_BPS = 100;
const BAND_LOOKBACK = 240;
const Z_ENTER = -1.0;
const Z_EXIT = 1.0;
const FLIP_COOLDOWN = 60;
const REENTRY_CHUNKS_PER_BAR = 10;

const closes: number[] = [];
let long = true;
let lastFlip = -1_000_000;
let filled = 0;

function minBigInt(a: bigint, b: bigint, c: bigint): bigint {
  let m = a;
  if (b < m) m = b;
  if (c < m) m = c;
  return m;
}

function bandZ(closeNum: number, window: number[]): number {
  if (window.length < BAND_LOOKBACK) return 0;
  const subWindow = window.slice(window.length - BAND_LOOKBACK);
  let sum = 0;
  for (const c of subWindow) sum += c;
  const mean = sum / subWindow.length;
  let sqSum = 0;
  for (const c of subWindow) {
    const diff = c - mean;
    sqSum += diff * diff;
  }
  const sd = Math.sqrt(sqSum / subWindow.length);
  return sd > 0 ? (closeNum - mean) / sd : 0;
}

function quoteToUnits(notional: bigint, close: bigint, qtyScale: bigint, priceScale: bigint, quoteScale: bigint): bigint {
  return (notional * 10n ** (qtyScale + priceScale)) / (close * 10n ** quoteScale);
}

await runBars({
  onBatch(state, batch) {
    // 1. Count the fills
    for (const f of batch.fills) {
      if (f.status === 'filled') {
        filled++;
      }
    }

    // 2. Symbol and position info
    const symbol = state.hello.symbols[0].symbol;
    const pos = state.positions.get(symbol);
    const qty = pos?.qty ?? 0n;
    const posVal = state.value(symbol, qty);

    // 3. Compute z-score
    const closeBig = state.close(symbol);
    const closeNum = closeBig !== null ? Number(closeBig) : 0;
    const z = bandZ(closeNum, closes);
    if (closeBig !== null) {
      closes.push(closeNum);
    }

    // 4. Brake
    if (long === true && z > Z_EXIT && state.seq - lastFlip >= FLIP_COOLDOWN && qty > 0n) {
      long = false;
      lastFlip = state.seq;
      return [{ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    if (long === false && z < Z_ENTER && state.seq - lastFlip >= FLIP_COOLDOWN) {
      long = true;
      lastFlip = state.seq;
      // fall through to step 6 (buy ladder will deploy cash this same reply)
    }

    // 5. If long is false, hold cash
    if (!long) {
      return [];
    }

    // 6. Trim
    const symInfo = state.hello.symbols.find((s) => s.symbol === symbol)!;
    const qtyScale = BigInt(symInfo.qty_scale);
    const priceScale = BigInt(symInfo.price_scale);
    const quoteScale = BigInt(state.hello.capital.quote_scale);

    const room = (BigInt(state.hello.caps.max_weight_bps) * state.equity) / BPS - posVal;
    if (room <= -CHUNK && qty > 0n && closeBig !== null) {
      const chunkQty = quoteToUnits(CHUNK, closeBig, qtyScale, priceScale, quoteScale);
      const sellQty = qty < chunkQty ? qty : chunkQty;
      if (sellQty > 0n) {
        return [{ side: 'sell', symbol, qty: sellQty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }

    // 7. Buy ladder
    const n = state.seq < ENTRY_BARS ? ENTRY_CHUNKS_PER_BAR : REENTRY_CHUNKS_PER_BAR;
    let spent = 0n;
    const orders: OrderInput[] = [];
    for (let i = 0; i < n; i++) {
      const cashRoom = state.cash - spent;
      const weightR = state.weightRoom(symbol) - spent;
      const take = minBigInt(CHUNK, cashRoom, weightR);
      if (take < CHUNK) {
        break;
      }
      orders.push({
        side: 'buy',
        symbol,
        notional_quote_units: take,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      });
      spent += take;
    }
    return orders;
  },
});
