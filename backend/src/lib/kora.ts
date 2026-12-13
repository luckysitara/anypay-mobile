/**
 * Kora Paymaster integration — gasless transactions on Solana.
 * User pays gas in USDC/USDT (the token they're already transferring).
 * No server keypair or SOL float needed — Kora handles everything.
 *
 * Flow:
 * 1. App builds unsigned transaction (transfer or swap)
 * 2. App calls estimateTransactionFee to get the token fee amount
 * 3. App calls getPaymentInstruction or manually adds the SPL fee transfer ix
 * 4. User signs the full transaction via MWA
 * 5. App sends the user-signed tx to Kora's signAndSendTransaction
 * 6. Kora validates, co-signs as fee payer, and broadcasts to Solana
 *
 * Docs: https://solana.com/docs/tools/kora
 */

const KORA_MAINNET_RPC = 'https://mainnet.kora-nodes.com';

// Supported fee tokens on the hosted Kora node
export const KORA_FEE_TOKENS = {
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  USDT: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
};

function getKoraEndpoint(): string {
  return (process.env.KORA_RPC_URL || '').trim() || KORA_MAINNET_RPC;
}

async function koraRpc(method: string, params: Record<string, any>): Promise<any> {
  const endpoint = getKoraEndpoint();
  const body = {
    jsonrpc: '2.0',
    id: 1,
    method,
    params,
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Kora RPC ${method} failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const json = await res.json() as any;
  if (json.error) {
    throw new Error(`Kora RPC error: ${json.error.message || JSON.stringify(json.error)}`);
  }

  return json.result;
}

export interface KoraFeeEstimate {
  feeInLamports: number;
  feeInToken: string | null;
  paymentAddress: string;
  signerPubkey: string;
}

/**
 * Estimate the token fee for a transaction.
 * Returns how much USDC/USDT the user needs to pay to cover gas.
 */
export async function estimateTransactionFee(
  transactionBase64: string,
  feeTokenMint: string
): Promise<KoraFeeEstimate> {
  const result = await koraRpc('estimateTransactionFee', {
    transaction: transactionBase64,
    fee_token: feeTokenMint,
    sig_verify: false,
  });

  return {
    feeInLamports: result.fee_in_lamports ?? 0,
    feeInToken: result.fee_in_token ?? null,
    paymentAddress: result.payment_address ?? '',
    signerPubkey: result.signer_pubkey ?? '',
  };
}

/**
 * Send a user-signed transaction to Kora for co-signing and broadcasting.
 * The transaction must already include the SPL fee payment instruction
 * and be signed by the user.
 * Kora validates, co-signs as fee payer, and submits to Solana.
 */
export async function signAndSendTransaction(
  signedTransactionBase64: string
): Promise<{ signature: string }> {
  const result = await koraRpc('signAndSendTransaction', {
    transaction: signedTransactionBase64,
    sig_verify: true,
  });

  if (!result?.signature) {
    throw new Error('Kora did not return a transaction signature.');
  }

  return { signature: result.signature };
}

/**
 * Check if Kora is reachable and get the signer info.
 */
export async function getKoraStatus(): Promise<{
  available: boolean;
  endpoint: string;
  signerPubkey: string | null;
  supportedFeeTokens: string[];
}> {
  try {
    // Use a minimal estimate call to check if Kora is up and get the signer pubkey
    // We'll use a dummy tx — Kora returns the signer even if the tx is invalid
    const endpoint = getKoraEndpoint();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'estimateTransactionFee',
        params: {
          transaction: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
          fee_token: KORA_FEE_TOKENS.USDC,
          sig_verify: false,
        },
      }),
    });

    if (!res.ok) {
      return {
        available: false,
        endpoint,
        signerPubkey: null,
        supportedFeeTokens: [],
      };
    }

    const json = await res.json() as any;
    return {
      available: true,
      endpoint,
      signerPubkey: json.result?.signer_pubkey ?? null,
      supportedFeeTokens: Object.keys(KORA_FEE_TOKENS),
    };
  } catch {
    return {
      available: false,
      endpoint: getKoraEndpoint(),
      signerPubkey: null,
      supportedFeeTokens: [],
    };
  }
}
