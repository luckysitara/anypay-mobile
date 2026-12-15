import type { WalletToken } from '../types';
import { fetchSwapQuote, type JupiterQuoteResponse } from './api';

export interface SplitSwapLeg {
  token: WalletToken;
  /** Exact USDC output this swap leg produces into the sender's wallet */
  usdcOutAmount: number;
  /** Estimated input tokens spent from `token` */
  estimatedInputUi: number;
  quote: JupiterQuoteResponse;
}

export interface SplitPaymentPlan {
  canSplit: boolean;
  reason?: string;
  targetUsdcAmount: number;
  existingUsdcUsed: number;
  swapLegs: SplitSwapLeg[];
  totalTxCount: number;
  estimatedGasSol: number;
}

const SOL_GAS_RESERVE = 0.003;
const MAX_SWAP_LEGS = 3;
const SAFETY_CUSHION = 0.95; // Leave 5% headroom for slippage / price movement per leg
const MIN_LEG_USD = 0.5;

/**
 * Computes a multi-asset Split-Pay plan to settle `targetUsdcAmount` USDC
 * when no single token covers the full payment, but the combined portfolio does.
 *
 * Strategy: Consolidate-then-Pay
 * 1) Use existing USDC balance first (0 swaps needed)
 * 2) Greedily pick up to 3 liquid non-USDC tokens (largest USD balance first)
 *    and fetch live Jupiter ExactOut quotes into sender's own USDC ATA
 * 3) Final leg sends ONE clean `targetUsdcAmount` USDC transfer to the recipient
 */
export async function planSplitPayment(params: {
  tokens: WalletToken[];
  targetUsdcAmount: number;
  usdcMint: string;
  backendBaseUrl?: string;
}): Promise<SplitPaymentPlan> {
  const { tokens, targetUsdcAmount, usdcMint, backendBaseUrl } = params;

  const fail = (reason: string): SplitPaymentPlan => ({
    canSplit: false,
    reason,
    targetUsdcAmount,
    existingUsdcUsed: 0,
    swapLegs: [],
    totalTxCount: 0,
    estimatedGasSol: 0,
  });

  if (!Number.isFinite(targetUsdcAmount) || targetUsdcAmount <= 0) {
    return fail('Amount must be greater than zero.');
  }

  const usdcToken = tokens.find((t) => t.mintAddress === usdcMint);
  const existingUsdc = usdcToken ? Math.max(usdcToken.balance, 0) : 0;
  const existingUsdcUsed = Math.min(existingUsdc, targetUsdcAmount);
  let remainingUsdc = Number((targetUsdcAmount - existingUsdcUsed).toFixed(6));

  if (remainingUsdc <= 0.000001) {
    return fail('Your USDC balance already covers this payment directly.');
  }

  // Filter eligible liquid non-USDC tokens with usable USD value
  const candidates = tokens
    .filter((t) => t.mintAddress !== usdcMint && t.balance > 0 && t.usdPrice > 0)
    .map((t) => {
      const usableBal = t.isNative ? Math.max(t.balance - SOL_GAS_RESERVE, 0) : t.balance;
      const maxUsdcFromToken = usableBal * t.usdPrice * SAFETY_CUSHION;
      return { token: t, usableBal, maxUsdcFromToken };
    })
    .filter((c) => c.maxUsdcFromToken >= MIN_LEG_USD)
    .sort((a, b) => b.maxUsdcFromToken - a.maxUsdcFromToken);

  const totalAvailableUsd =
    existingUsdcUsed + candidates.slice(0, MAX_SWAP_LEGS).reduce((s, c) => s + c.maxUsdcFromToken, 0);

  if (totalAvailableUsd < targetUsdcAmount) {
    return fail(
      `Combined usable portfolio (~$${totalAvailableUsd.toFixed(2)}) is below $${targetUsdcAmount.toFixed(2)} USDC (after gas & slippage reserve).`
    );
  }

  // Greedily allocate USDC targets per leg
  const plannedLegs: Array<{ token: WalletToken; usableBal: number; usdcOutAmount: number }> = [];
  for (const c of candidates) {
    if (remainingUsdc <= 0.0001 || plannedLegs.length >= MAX_SWAP_LEGS) break;
    const takeUsdc = Number(Math.min(remainingUsdc, c.maxUsdcFromToken).toFixed(6));
    if (takeUsdc < MIN_LEG_USD && remainingUsdc >= MIN_LEG_USD) continue;
    plannedLegs.push({
      token: c.token,
      usableBal: c.usableBal,
      usdcOutAmount: takeUsdc,
    });
    remainingUsdc = Number((remainingUsdc - takeUsdc).toFixed(6));
  }

  if (remainingUsdc > 0.005 || plannedLegs.length === 0) {
    return fail('Unable to split across up to 3 tokens with enough liquidity.');
  }

  // Fetch live Jupiter ExactOut quotes for each swap leg in parallel
  const quotedLegs: SplitSwapLeg[] = [];
  const results = await Promise.allSettled(
    plannedLegs.map(async (leg) => {
      const outBaseUnits = String(Math.ceil(leg.usdcOutAmount * 1_000_000));
      const quote = await fetchSwapQuote(
        {
          inputMint: leg.token.mintAddress,
          outputMint: usdcMint,
          amountBaseUnits: outBaseUnits,
          swapMode: 'ExactOut',
          slippageBps: 100,
        },
        backendBaseUrl
      );
      const maxInUi =
        Number(quote.otherAmountThreshold || quote.inAmount) / Math.pow(10, leg.token.decimals);
      if (!Number.isFinite(maxInUi) || maxInUi > leg.usableBal) {
        throw new Error(`Insufficient ${leg.token.symbol} after live slippage quote.`);
      }
      const estimatedInputUi = Number(quote.inAmount) / Math.pow(10, leg.token.decimals);
      return {
        token: leg.token,
        usdcOutAmount: leg.usdcOutAmount,
        estimatedInputUi,
        quote,
      };
    })
  );

  for (const r of results) {
    if (r.status === 'rejected') {
      return fail(r.reason?.message || 'One of the split swap routes is currently unavailable.');
    }
    quotedLegs.push(r.value);
  }

  const totalTxCount = quotedLegs.length + 1; // swap legs + 1 final USDC transfer
  const estimatedGasSol = Number((quotedLegs.length * 0.00004 + 0.000005).toFixed(6));

  return {
    canSplit: true,
    targetUsdcAmount,
    existingUsdcUsed,
    swapLegs: quotedLegs,
    totalTxCount,
    estimatedGasSol,
  };
}
