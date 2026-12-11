import type { WalletSession } from '../types';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function encodeBase58(bytes: Uint8Array): string {
  const digits = [0];
  for (const byte of bytes) {
    let carry = byte;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let result = '';
  for (const b of bytes) {
    if (b === 0) result += BASE58_ALPHABET[0];
    else break;
  }
  for (let i = digits.length - 1; i >= 0; i--) {
    result += BASE58_ALPHABET[digits[i]];
  }
  return result;
}

type Cluster = 'devnet' | 'mainnet-beta';

export interface ConnectResult {
  success: boolean;
  publicKeyBase58: string;
  walletLabel: string;
  authToken: string;
  error?: string;
}

export interface SignResult {
  success: boolean;
  signatureBase58: string;
  publicKeyBase58: string;
  walletLabel: string;
  authToken: string;
  error?: string;
}

async function getMwaModule() {
  try {
    const mwa = require('@solana-mobile/mobile-wallet-adapter-protocol-web3js');
    const web3 = require('@solana/web3.js');
    return { transact: mwa.transact, PublicKey: web3.PublicKey };
  } catch {
    return null;
  }
}

export async function connectWallet(cluster: Cluster): Promise<ConnectResult> {
  const mwa = await getMwaModule();
  if (!mwa) {
    return {
      success: false,
      publicKeyBase58: '',
      walletLabel: '',
      authToken: '',
      error: 'Mobile Wallet Adapter not available. Enable Demo Mode in Settings.',
    };
  }

  try {
    const result = await mwa.transact(async (wallet: any) => {
      const auth = await wallet.authorize({
        identity: {
          name: 'AnyPay',
          uri: 'https://anypay.app',
          icon: 'favicon.ico',
        },
        cluster,
      });
      return {
        success: true,
        publicKeyBase58: new mwa.PublicKey(auth.accounts[0].address).toBase58(),
        walletLabel: auth.wallet_uri_base ? 'Mobile Wallet' : 'Solana Wallet',
        authToken: auth.auth_token,
      };
    });
    return result as ConnectResult;
  } catch (err: any) {
    if (err?.message?.includes('Found no installed wallet')) {
      return {
        success: false,
        publicKeyBase58: '',
        walletLabel: '',
        authToken: '',
        error: 'No Solana wallet app installed. Install Phantom, Solflare, or Fake Wallet for testing.',
      };
    }
    return {
      success: false,
      publicKeyBase58: '',
      walletLabel: '',
      authToken: '',
      error: err?.message ?? 'Failed to connect wallet',
    };
  }
}

export async function signMessage(
  cluster: Cluster,
  message: string,
  authToken?: string
): Promise<SignResult> {
  const mwa = await getMwaModule();
  if (!mwa) {
    return {
      success: false,
      signatureBase58: '',
      publicKeyBase58: '',
      walletLabel: '',
      authToken: '',
      error: 'Mobile Wallet Adapter not available. Enable Demo Mode in Settings.',
    };
  }

  try {
    const encoded = new TextEncoder().encode(message);
    const result = await mwa.transact(async (wallet: any) => {
      let auth;
      if (authToken) {
        auth = await wallet.reauthorize({
          auth_token: authToken,
          identity: {
            name: 'AnyPay',
            uri: 'https://anypay.app',
            icon: 'favicon.ico',
          },
        });
      } else {
        auth = await wallet.authorize({
          identity: {
            name: 'AnyPay',
            uri: 'https://anypay.app',
            icon: 'favicon.ico',
          },
          cluster,
        });
      }

      const pubkey = new mwa.PublicKey(auth.accounts[0].address);
      const signatures = await wallet.signMessages({
        addresses: [pubkey.toBase58()],
        payloads: [encoded],
      });

      const sigBytes = signatures[0] as Uint8Array;
      const sigBase58 = encodeBase58(sigBytes);

      return {
        success: true,
        signatureBase58: sigBase58,
        publicKeyBase58: pubkey.toBase58(),
        walletLabel: 'Mobile Wallet',
        authToken: auth.auth_token,
      };
    });
    return result as SignResult;
  } catch (err: any) {
    return {
      success: false,
      signatureBase58: '',
      publicKeyBase58: '',
      walletLabel: '',
      authToken: '',
      error: err?.message ?? 'Failed to sign message',
    };
  }
}

export function demoConnectResult(): ConnectResult {
  return {
    success: true,
    publicKeyBase58: 'Seeker7x9K2mR4vQ8nL5tW3pC6jD1fH9sB2uE4gK8vM',
    walletLabel: 'Seeker Demo Wallet',
    authToken: 'demo_auth_token',
  };
}

export async function signAndSendTransaction(
  cluster: Cluster,
  recipientBase58: string,
  amountLamports: number,
  splMint?: string,
  authToken?: string
): Promise<{ success: boolean; signature: string; error?: string }> {
  const mwa = await getMwaModule();
  if (!mwa) {
    return { success: false, signature: '', error: 'MWA not available' };
  }

  try {
    const web3 = require('@solana/web3.js');
    const rpcUrl = cluster === 'mainnet-beta'
      ? 'https://api.mainnet-beta.solana.com'
      : 'https://api.devnet.solana.com';
    const connection = new web3.Connection(rpcUrl, 'confirmed');

    const result = await mwa.transact(async (wallet: any) => {
      let auth;
      if (authToken) {
        try {
          auth = await wallet.reauthorize({
            auth_token: authToken,
            identity: { name: 'AnyPay', uri: 'https://anypay.app', icon: 'favicon.ico' },
          });
        } catch {
          auth = await wallet.authorize({
            identity: { name: 'AnyPay', uri: 'https://anypay.app', icon: 'favicon.ico' },
            cluster,
          });
        }
      } else {
        auth = await wallet.authorize({
          identity: { name: 'AnyPay', uri: 'https://anypay.app', icon: 'favicon.ico' },
          cluster,
        });
      }

      const senderPubkey = new web3.PublicKey(auth.accounts[0].address);
      const recipientPubkey = new web3.PublicKey(recipientBase58);

      let tx: any;

      if (splMint) {
        const splToken = require('@solana/spl-token');
        const mintPubkey = new web3.PublicKey(splMint);

        const senderAta = await splToken.getAssociatedTokenAddress(mintPubkey, senderPubkey);
        const recipientAta = await splToken.getAssociatedTokenAddress(mintPubkey, recipientPubkey);

        tx = new web3.Transaction();

        try {
          await connection.getAccountInfo(recipientAta);
        } catch {
          tx.add(
            splToken.createAssociatedTokenAccountInstruction(
              senderPubkey, recipientAta, recipientPubkey, mintPubkey
            )
          );
        }

        tx.add(
          splToken.createTransferInstruction(senderAta, recipientAta, senderPubkey, amountLamports)
        );
      } else {
        tx = new web3.Transaction().add(
          web3.SystemProgram.transfer({
            fromPubkey: senderPubkey,
            toPubkey: recipientPubkey,
            lamports: amountLamports,
          })
        );
      }

      const { blockhash } = await connection.getLatestBlockhash();
      tx.recentBlockhash = blockhash;
      tx.feePayer = senderPubkey;

      const signed = await wallet.signTransactions({
        transactions: [tx],
      });

      const sig = await connection.sendRawTransaction(signed[0].serialize());
      await connection.confirmTransaction(sig, 'confirmed');

      return { success: true, signature: sig };
    });

    return result as { success: boolean; signature: string };
  } catch (err: any) {
    return {
      success: false,
      signature: '',
      error: err?.message ?? 'Transaction failed',
    };
  }
}

export function shortenAddress(address: string): string {
  if (address.length <= 10) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}
