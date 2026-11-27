// The token radar's model, version radar-2: one snapshot of the protocol universe in, one ranked
// board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// pre-token protocol below the floor that passes the watchlist's own exclusion rule. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol). The
// watchlist's rule also leaves out wrapped, staked and bridged products of a token that already
// trades: a category of Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or
// CEX, a name carrying a whole word wrapped, staked or staking, a name beginning with an exchange's
// name, or a name ending in a version marker. Above the floor only the watchlist itself is ranked:
// the house's list is authoritative there, because it was built with the parent-protocol record the
// snapshot's ten fields do not carry, and 20 pre-token protocols at or above the floor are its
// sub-products. Below the floor the same rule is applied from the ten fields. The live-token
// protocols are kept apart and shown as the market's own values, never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures. The multiple is not a flat house
// number: each category's multiple is the median market-cap-to-TVL ratio of the live-token
// protocols in that category, read from this same snapshot; a category with fewer than three live
// comparables uses the snapshot-wide median. Multiples are clamped to [0.05, 2.0], so no thin
// comparable set can price a launch at a fantasy multiple or at nothing:
//
//   multiple   = clamp(median(mcap_usd / tvl_usd over live protocols of the category), 0.05, 2.0)
//   growth     = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   chains     = 1 + 0.02 x min(max(chains - 1, 0), 5)
//   implied    = max(1, round(tvl_usd x multiple x growthMult x maturityMult x chains))
//
// The constants are the house model's, stated in the dashboard and changeable in the model sandbox.
// No protocol name is ever special-cased: the same function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  multiple_floor: number;
  multiple_cap: number;
  min_live_comps: number;
  chain_step: number;
  chain_max_steps: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  multiple_floor: 0.05,
  multiple_cap: 2.0,
  min_live_comps: 3,
  chain_step: 0.02,
  chain_max_steps: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  is_watchlist: boolean;
  model: {
    category_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** One category's multiple, as the dashboard's table shows it. */
export interface CategoryMultiple {
  category: string;
  multiple: number;
  live_comps: number;
  fallback: boolean;
}

/** The dashboard's compact view of one row; the farm plan travels with it, so the page renders
 * exactly the steps board.json carries and the screenshots and the code cannot disagree. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  is_watchlist: boolean;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the multiples and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  pre_token_total: number;
  excluded_above_floor: number;
  excluded_below_floor: number;
  category_multiples: CategoryMultiple[];
  global_multiple: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories the watchlist's rule reads as a wrapped, staked or bridged product, or an exchange. */
const WRAPPED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Exchange names a protocol name must not begin with, per the watchlist's rule. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** A whole word wrapped, staked or staking anywhere in a name, in any case. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/**
 * Whether a protocol is one the board may rank below the floor: pre-token and not a wrapped,
 * staked or bridged product of a token that already trades, by the watchlist's own rule read from
 * the snapshot's ten fields. The watchlist itself is always ranked, whatever this says.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  if (VERSIONED.test(p.name)) return false;
  return true;
}

/** How many pre-token protocols the snapshot holds, and how many the board leaves out on each side
 * of the floor: the figure the dashboard states beside the board. */
export function excludedCounts(snapshot: Snapshot): { preTokenTotal: number; aboveFloor: number; belowFloor: number } {
  const watchlist = new Set(snapshot.watchlist);
  let preTokenTotal = 0;
  let aboveFloor = 0;
  let belowFloor = 0;
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) continue;
    preTokenTotal++;
    if (watchlist.has(p.slug)) continue;
    if (p.tvl_usd >= snapshot.floor_usd) {
      aboveFloor++;
    } else if (!isRankable(p)) {
      belowFloor++;
    }
  }
  return { preTokenTotal, aboveFloor, belowFloor };
}

/**
 * Every category's multiple from the live-token protocols of this snapshot: the median
 * market-cap-to-TVL ratio of the category's live protocols when it has at least
 * `model.min_live_comps` of them, else the snapshot-wide median, clamped to the model's floor and
 * cap. The map is keyed by the category as the snapshot writes it, with null as 'Other'.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { multiples: Map<string, number>; table: CategoryMultiple[]; global: number } {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    all.push(ratio);
    const key = p.category ?? 'Other';
    const list = byCategory.get(key);
    if (list === undefined) byCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const global = all.length > 0 ? median(all) : 0.25;
  const clamp = (m: number): number => Math.min(model.multiple_cap, Math.max(model.multiple_floor, m));
  const multiples = new Map<string, number>();
  const table: CategoryMultiple[] = [];
  for (const [category, ratios] of [...byCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const fallback = ratios.length < model.min_live_comps;
    const multiple = clamp(fallback ? global : median(ratios));
    multiples.set(category, multiple);
    table.push({ category, multiple: Math.round(multiple * 1e4) / 1e4, live_comps: ratios.length, fallback });
  }
  if (!multiples.has('Other')) {
    multiples.set('Other', clamp(global));
    table.push({ category: 'Other', multiple: Math.round(clamp(global) * 1e4) / 1e4, live_comps: 0, fallback: true });
  }
  return { multiples, table, global: clamp(global) };
}

/** The five multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  multiples: Map<string, number>,
): { implied: number; multiple: number; growthPct: number; growthMult: number; maturityMult: number; chainMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const chainMult = 1 + model.chain_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_max_steps);
  const multiple = multiples.get(protocol.category ?? 'Other') ?? multiples.get('Other')!;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * chainMult));
  return { implied, multiple, growthPct, growthMult, maturityMult, chainMult, age };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const { multiples } = categoryMultiples(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every pre-token protocol below the watchlist floor that passes the watchlist's
  // own exclusion rule. No cap and no TVL cut beyond the floor: the radar exists to find them all.
  // Above the floor only the watchlist is ranked, because the house built that list with the
  // parent-protocol record the snapshot's ten fields do not carry.
  for (const p of snapshot.protocols) {
    if (chosen.has(p.slug)) continue;
    if (p.tvl_usd >= snapshot.floor_usd) continue;
    if (!isRankable(p)) continue;
    chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, multiples);
    return { p, ...v, isWatchlist: snapshot.watchlist.includes(p.slug) };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    // Full precision, not round4: the dashboard recomputes this row from the
    // multiple it carries, and a rounded multiple makes the page's number
    // differ from the board's by a few dollars on every row.
    category_multiple: s.multiple,
    is_watchlist: s.isWatchlist,
    model: {
      category_multiple: s.multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      chain_multiplier: round4(s.chainMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** What one transaction costs on a chain, as an estimate a farmer can plan around. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $8 of gas';
  if (chain === 'Solana') return 'under $1 of gas';
  return 'about $2 of gas';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * What kind of protocol this is, for the farm plan: the category as the snapshot writes it, grouped
 * into the shapes a farmer actually acts on. A null category farms as a plain deposit.
 */
export type FarmKind =
  | 'lending'
  | 'cdp'
  | 'dex'
  | 'vault'
  | 'staking'
  | 'perps'
  | 'rwa'
  | 'insurance'
  | 'prediction'
  | 'chain'
  | 'stable'
  | 'payments'
  | 'governance'
  | 'index'
  | 'rates'
  | 'otc'
  | 'bridge'
  | 'default';

export function farmKind(p: SnapshotProtocol): FarmKind {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('uncollateralized')) return 'lending';
  if (c.includes('cdp') || c.includes('collateral') || c.includes('anchor btc') || c.includes('decentralized btc')) return 'cdp';
  if (c.includes('dex') || c.includes('liquidity manager') || c.includes('leveraged farm') || c === 'farm') return 'dex';
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator') || c.includes('basis trading') || c.includes('cedefi')) return 'vault';
  if (c.includes('staking') || c.includes('restak')) return 'staking';
  if (c.includes('perpetual') || c.includes('derivative')) return 'perps';
  if (c.includes('rwa')) return 'rwa';
  if (c.includes('insurance')) return 'insurance';
  if (c.includes('prediction')) return 'prediction';
  if (c === 'chain') return 'chain';
  if (c.includes('stable')) return 'stable';
  if (c.includes('payment') || c.includes('card')) return 'payments';
  if (c.includes('governance')) return 'governance';
  if (c.includes('index')) return 'index';
  if (c.includes('interest rate')) return 'rates';
  if (c.includes('otc')) return 'otc';
  if (c.includes('bridge')) return 'bridge';
  return 'default';
}

/** The plan's core action: what the farmer does with the capital, by the protocol's kind. */
function coreAction(kind: FarmKind, p: SnapshotProtocol, capital: number, chain: string): string {
  const name = p.name;
  switch (kind) {
    case 'lending':
      return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
    case 'cdp':
      return `Deposit $${capital} of collateral into ${name} on ${chain} and mint a small amount of its stable asset against it.`;
    case 'dex':
      return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
    case 'vault':
      return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the shares.`;
    case 'staking':
      return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
    case 'perps':
      return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
    case 'rwa':
      return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
    case 'insurance':
      return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
    case 'prediction':
      return `Fund $${capital} and place one market position on ${name}.`;
    case 'chain':
      return `Bridge $${capital} of USDC to ${chain} through its official bridge and use the funds in the chain's flagship app.`;
    case 'stable':
      return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
    case 'payments':
      return `Fund $${capital} into ${name} on ${chain} and make one real payment with it.`;
    case 'governance':
      return `Deposit $${capital} into ${name} on ${chain} and vote in its next governance round.`;
    case 'index':
      return `Buy $${capital} of the ${name} index on ${chain} and hold it.`;
    case 'rates':
      return `Deposit $${capital} into ${name} on ${chain} and open one interest-rate position.`;
    case 'otc':
      return `Fund $${capital} and post one quote on ${name}'s OTC desk on ${chain}.`;
    case 'bridge':
      return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
    default:
      return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  }
}

/** The weekly action that keeps the position counting: one repeatable move, by kind. */
function weeklyAction(kind: FarmKind, p: SnapshotProtocol, chain: string): string {
  const name = p.name;
  switch (kind) {
    case 'lending':
      return `Borrow $10 against the supply and repay it the same week, so the position shows borrow activity too.`;
    case 'cdp':
      return `Adjust the collateral or the minted amount by $10 once a week, so the vault shows fresh activity.`;
    case 'dex':
      return `Swap $10 through the pool once a week, so the position shows trading activity too.`;
    case 'vault':
      return `Top the vault up by $10 once a week and check its allocation after each deposit.`;
    case 'staking':
      return `Claim the week's rewards and restake them, so the stake compounds and the activity repeats.`;
    case 'perps':
      return `Close the hedge and open a fresh one once a week, keeping the margin on ${name}.`;
    case 'rwa':
      return `Check the yield payout once a week and hold through at least one distribution.`;
    case 'insurance':
      return `Check the policy and the claims page once a week, and extend the cover before it lapses.`;
    case 'prediction':
      return `Settle or place one market a week, so the account shows a fresh position each week.`;
    case 'chain':
      return `Make one transaction on ${chain} each week, such as a swap or a transfer in its flagship app.`;
    case 'stable':
      return `Move $10 of the stable asset in or out once a week, so the position shows fresh activity.`;
    case 'payments':
      return `Make one small payment through ${name} each week, so the account stays active.`;
    case 'governance':
      return `Vote in every round that opens while the deposit is in, and check the proposal page weekly.`;
    case 'index':
      return `Check the index composition once a week and rebalance only when it changes.`;
    case 'rates':
      return `Roll the rate position once a week, so the position shows a fresh trade each week.`;
    case 'otc':
      return `Refresh the quote once a week and answer any counter-offer the same day.`;
    case 'bridge':
      return `Bridge $10 back and forth once a week, so the route shows repeated use.`;
    default:
      return `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`;
  }
}

/** How to unwind the position, by kind: the exit is part of the plan, not an afterthought. */
function unwindAction(kind: FarmKind, p: SnapshotProtocol, capital: number): string {
  const name = p.name;
  switch (kind) {
    case 'lending':
      return `Repay any borrow first, then withdraw the supply in two steps, half first and then the rest.`;
    case 'cdp':
      return `Repay the minted amount in full, then withdraw the collateral in two steps.`;
    case 'dex':
      return `Remove the liquidity in two steps, half first and then the rest, and keep the pool's fee receipts.`;
    case 'vault':
      return `Redeem the vault shares in two steps, half first and then the rest, and check the exit fee before each.`;
    case 'staking':
      return `Unstake and wait out the unbonding period, then withdraw the stake and the receipt together.`;
    case 'perps':
      return `Close the hedge, wait for the settlement, then withdraw the margin in two steps.`;
    case 'rwa':
      return `Redeem the yield asset after a distribution, then withdraw the proceeds in two steps.`;
    case 'insurance':
      return `Let the cover run to its term, then withdraw the ${capital} and keep the policy record.`;
    case 'prediction':
      return `Close the open market positions, wait for settlement, then withdraw the funds.`;
    case 'chain':
      return `Bridge the funds back out in two steps, half first and then the rest, and keep the bridge receipts.`;
    case 'stable':
      return `Redeem the stable asset in two steps, half first and then the rest.`;
    case 'payments':
      return `Spend or withdraw the balance, then close the ${name} account only after the last payment clears.`;
    case 'governance':
      return `Withdraw the deposit after the round it voted in closes, and keep the vote receipts.`;
    case 'index':
      return `Sell the index holding in two steps, half first and then the rest.`;
    case 'rates':
      return `Close the rate position, wait for the settlement, then withdraw the deposit.`;
    case 'otc':
      return `Cancel any open quote, wait for the desk to confirm, then withdraw the funds.`;
    case 'bridge':
      return `Bridge the funds back in two steps, half first and then the rest, and keep the receipts.`;
    default:
      return `Withdraw the position in two steps, half first and then the rest, and keep every receipt.`;
  }
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names. The core action, the weekly action and the unwind all follow the protocol's kind; the
 * wallet, the points check, the hold, the claim safety and the log are the same discipline for
 * every farm.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const kind = farmKind(p);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, fund it on ${chain} with $${capital} of USDC plus gas money, and keep its seed phrase offline.`,
      cost: `${gas} for the first transaction`,
      time: '5 minutes',
    },
    {
      text: coreAction(kind, p, capital, chain),
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyAction(kind, p, chain),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Open ${p.name}'s own points or rewards page once a week and check that the actions above are counting.`,
      cost: 'no fee to check',
      time: '5 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `When a claim opens, use only the link ${p.name} itself publishes, and never pay anyone to claim for you.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: unwindAction(kind, p, capital),
      cost: gas,
      time: '15 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan carried along. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.category_multiple,
    is_watchlist: row.is_watchlist,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.is_watchlist).length;
  const counts = excludedCounts(snapshot);
  const { table, global } = categoryMultiples(snapshot, model);
  const boardCategories = new Set(board.map((r) => r.category ?? 'Other'));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    pre_token_total: counts.preTokenTotal,
    excluded_above_floor: counts.aboveFloor,
    excluded_below_floor: counts.belowFloor,
    category_multiples: table.filter((t) => boardCategories.has(t.category)).sort((a, b) => b.multiple - a.multiple || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0)),
    global_multiple: global,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
