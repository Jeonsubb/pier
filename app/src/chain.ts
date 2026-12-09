import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { PierClient, PROGRAM_ID } from "../../sdk";
import { demoMeter } from "../../sdk/demo";
import { makeConnection } from "../../sdk/connection";
import localDeployment from "./demo/deployment.localnet.json";
import devnetDeployment from "./demo/deployment.devnet.json";
import storedKeys from "./demo/keys.json";

export { PROGRAM_ID };
// Which deployment to use: PIER_CLUSTER for the server, VITE_CLUSTER for a web
// build. Without either, the dev server uses the local node and a production
// web build uses devnet.
const nodeEnv = (globalThis as any).process?.env ?? {};
const viteEnv = (import.meta as any).env ?? {};
const cluster: string = nodeEnv.PIER_CLUSTER || viteEnv.VITE_CLUSTER || (viteEnv.PROD ? "devnet" : "localnet");

export const config = (cluster === "devnet" ? devnetDeployment : localDeployment) as {
  cluster: string;
  rpcUrl: string;
  programId: string;
  payoutMint: string;
  assets: Record<string, { id: number; address: string }>;
  seededAt: string;
};

// The server may read through another RPC (PIER_RPC_URL) when the public one rate-limits.
if (nodeEnv.PIER_RPC_URL) config.rpcUrl = nodeEnv.PIER_RPC_URL;
export const connection = makeConnection(config.rpcUrl, "confirmed");
export const payoutMint = new PublicKey(config.payoutMint);

const keypairs: Record<string, Keypair> = Object.fromEntries(
  Object.entries(storedKeys as Record<string, number[]>).map(([name, secret]) => [
    name,
    Keypair.fromSecretKey(Uint8Array.from(secret)),
  ]),
);
export const walletOf = (name: string): PublicKey => keypairs[name].publicKey;
/** Demo key by role name. Only for demo funding; real roles hold their own keys. */
export const keypairOf = (name: string): Keypair => keypairs[name];
/** Demo meter of an asset (see sdk/demo.ts). */
export const meterOf = (assetId: number): Keypair => demoMeter(PROGRAM_ID, assetId);
/** The demo verifiers, in the order they attest. */
export const verifierKeys = ["verifier", "verifier2", "verifier3"];

const clients = new Map<string, PierClient>();
/** Client that signs with one of the bundled demo keys. */
export function clientFor(name: string): PierClient {
  let client = clients.get(name);
  if (!client) {
    client = PierClient.fromKeypair(connection, keypairs[name]);
    clients.set(name, client);
  }
  return client;
}
/** Read-only client. Uses a throwaway key that never signs anything. */
export const reader = PierClient.fromKeypair(connection, Keypair.generate());

/** Investor accounts that can use the app. Each signs with a bundled demo key. */
export type Account = { id: string; label: string; hint: string };

export const accounts: Account[] = [
  { id: "investorA", label: "김민지", hint: "일반투자자, 보유 승인됨" },
  { id: "investorB", label: "이도윤", hint: "일반투자자, 보유 승인됨" },
  { id: "investorC", label: "한빛자산운용", hint: "전문투자자, 보유 한도 없음" },
  { id: "investorD", label: "박서준", hint: "보유 승인을 받지 않은 계좌" },
];

/** Label for a wallet that belongs to one of the demo roles. */
export function nameOfWallet(wallet: PublicKey | string): string {
  const key = typeof wallet === "string" ? wallet : wallet.toBase58();
  const names: Record<string, string> = {
    ...Object.fromEntries(accounts.map((a) => [a.id, a.label])),
    issuer: "발행인",
    reporter: "데이터 수집기",
    verifier: "검증기관 A",
    verifier2: "검증기관 B",
    verifier3: "검증기관 C",
    admin: "플랫폼 운영자",
    kyc: "자격 확인 기관",
    registrar: "전자등록기관",
    shipOwner: "선주",
    charterer: "용선자",
  };
  for (const [name, kp] of Object.entries(keypairs)) {
    if (kp.publicKey.toBase58() === key) return names[name] ?? name;
  }
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

/** Demo only: mints test won to a wallet with the token's mint key. */
export async function giveTestWon(to: PublicKey, amount: number): Promise<string> {
  const admin = keypairs.admin;
  const account = await getOrCreateAssociatedTokenAccount(connection, admin, payoutMint, to);
  return mintTo(connection, admin, payoutMint, account.address, admin, amount);
}

export async function wonBalance(owner: PublicKey): Promise<number> {
  // One request: the token amount sits at byte 64 of an SPL token account.
  const accounts = await connection.getTokenAccountsByOwner(owner, { mint: payoutMint });
  let total = 0;
  for (const { account } of accounts.value) total += Number(account.data.readBigUInt64LE(64));
  return total;
}

export function explorerUrl(kind: "tx" | "address", value: string): string {
  const cluster =
    config.cluster === "devnet"
      ? "?cluster=devnet"
      : `?cluster=custom&customUrl=${encodeURIComponent(config.rpcUrl)}`;
  return `https://explorer.solana.com/${kind}/${value}${cluster}`;
}

export async function sha256Hex(data: string | ArrayBuffer): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const hexOf = (bytes: number[]) => bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
export const bytesOfHex = (hex: string) =>
  Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
