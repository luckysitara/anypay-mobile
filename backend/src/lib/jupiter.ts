const JUPITER_API_BASE = 'https://api.jup.ag/swap/v1';

function jupHeaders(): Record<string, string> {
  const apiKey = (process.env.JUPITER_API_KEY || '').trim();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['x-api-key'] = apiKey;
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
  routePlan: any[];
  [key: string]: any;
}

export async function getJupiterQuote(params: {
  inputMint: string;
  outputMint: string;
  amountBaseUnits: string;
  swapMode?: 'ExactIn' | 'ExactOut';
  slippageBps?: number;
  maxAccounts?: number;
}): Promise<JupiterQuoteResponse> {
  const qs = new URLSearchParams({
    inputMint: params.inputMint,
    outputMint: params.outputMint,
    amount: params.amountBaseUnits,
    swapMode: params.swapMode ?? 'ExactOut',
    slippageBps: String(params.slippageBps ?? 75),
    maxAccounts: String(params.maxAccounts ?? 54),
  });

  const res = await fetch(`${JUPITER_API_BASE}/quote?${qs.toString()}`, {
    method: 'GET',
    headers: jupHeaders(),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Jupiter quote failed (${res.status}): ${text.slice(0, 140)}`);
  }

  return (await res.json()) as JupiterQuoteResponse;
}

export async function buildJupiterSwapTx(params: {
  quoteResponse: JupiterQuoteResponse;
  userPublicKey: string;
  destinationTokenAccount?: string;
}): Promise<{ swapTransaction: string; lastValidBlockHeight: number }> {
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
    const text = await res.text().catch(() => '');
    throw new Error(`Jupiter swap build failed (${res.status}): ${text.slice(0, 140)}`);
  }

  const json = (await res.json()) as any;
  if (!json.swapTransaction) {
    throw new Error('Jupiter did not return swapTransaction');
  }

  return {
    swapTransaction: json.swapTransaction,
    lastValidBlockHeight: json.lastValidBlockHeight ?? 0,
  };
}

export interface SwapInstructionsResponse {
  computeBudgetInstructions: SerializedInstruction[];
  setupInstructions: SerializedInstruction[];
  swapInstruction: SerializedInstruction;
  cleanupInstruction?: SerializedInstruction;
  addressLookupTableAddresses: string[];
}

export interface SerializedInstruction {
  programId: string;
  accounts: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>;
  data: string;
}

export async function getJupiterSwapInstructions(params: {
  quoteResponse: JupiterQuoteResponse;
  userPublicKey: string;
  destinationTokenAccount?: string;
}): Promise<SwapInstructionsResponse> {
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

  const res = await fetch(`${JUPITER_API_BASE}/swap-instructions`, {
    method: 'POST',
    headers: jupHeaders(),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Jupiter swap-instructions failed (${res.status}): ${text.slice(0, 140)}`);
  }

  return (await res.json()) as SwapInstructionsResponse;
}
