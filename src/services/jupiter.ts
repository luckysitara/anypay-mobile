const JUPITER_API_BASE = 'https://api.jup.ag/swap/v1';
const JUPITER_API_KEY = process.env.EXPO_PUBLIC_JUPITER_API_KEY?.trim() || '';

function jupHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (JUPITER_API_KEY) {
    headers['x-api-key'] = JUPITER_API_KEY;
  }
  return headers;
}

export interface JupiterQuoteResponse {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: 'ExactIn' | 'ExactOut';
  slippageBps: number;
  priceImpactPct: string;
  routePlan: Array<{
    swapInfo: {
      ammKey: string;
      label?: string;
      inputMint: string;
      outputMint: string;
      inAmount: string;
      outAmount: string;
    };
    percent: number;
  }>;
  [key: string]: any;
}

export interface GetQuoteParams {
  inputMint: string;
  outputMint: string;
  /** Integer base units (for ExactIn = input base units; for ExactOut = desired output base units) */
  amountBaseUnits: string;
  swapMode?: 'ExactIn' | 'ExactOut';
  slippageBps?: number;
}

export async function getJupiterQuote(params: GetQuoteParams): Promise<JupiterQuoteResponse> {
  const {
    inputMint,
    outputMint,
    amountBaseUnits,
    swapMode = 'ExactOut',
    slippageBps = 75,
  } = params;

  const qs = new URLSearchParams({
    inputMint,
    outputMint,
    amount: amountBaseUnits,
    swapMode,
    slippageBps: String(slippageBps),
  });

  const res = await fetch(`${JUPITER_API_BASE}/quote?${qs.toString()}`, {
    method: 'GET',
    headers: jupHeaders(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Jupiter quote failed (${res.status}): ${errText.slice(0, 120)}`);
  }

  return (await res.json()) as JupiterQuoteResponse;
}

export interface BuildSwapTxParams {
  quoteResponse: JupiterQuoteResponse;
  userPublicKey: string;
  /** Optional recipient SPL Associated Token Account for atomic Pay-with-Any-Token settlements */
  destinationTokenAccount?: string;
}

export interface BuildSwapTxResult {
  swapTransaction: string; // base64-encoded VersionedTransaction
  lastValidBlockHeight: number;
}

export async function buildJupiterSwapTransaction(
  params: BuildSwapTxParams
): Promise<BuildSwapTxResult> {
  const body: Record<string, any> = {
    quoteResponse: params.quoteResponse,
    userPublicKey: params.userPublicKey,
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: 'auto',
  };

  if (params.destinationTokenAccount) {
    body.destinationTokenAccount = params.destinationTokenAccount;
  }

  const res = await fetch(`${JUPITER_API_BASE}/swap`, {
    method: 'POST',
    headers: jupHeaders(),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Jupiter swap build failed (${res.status}): ${errText.slice(0, 120)}`);
  }

  const json = await res.json();
  if (!json.swapTransaction) {
    throw new Error('Jupiter did not return a swap transaction.');
  }

  return {
    swapTransaction: json.swapTransaction,
    lastValidBlockHeight: json.lastValidBlockHeight ?? 0,
  };
}
