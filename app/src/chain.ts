import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { PierClient, PROGRAM_ID } from "../../sdk";
import deployment from "./demo/deployment.json";
import storedKeys from "./demo/keys.json";

export { PROGRAM_ID };
export const config = deployment as {
  cluster: string;
  rpcUrl: string;
  programId: string;
  payoutMint: string;
  assets: Record<string, { id: number; address: string }>;
  seededAt: string;
};

export const connection = new Connection(config.rpcUrl, "confirmed");
export const payoutMint = new PublicKey(config.payoutMint);

const keypairs: Record<string, Keypair> = Object.fromEntries(
  Object.entries(storedKeys as Record<string, number[]>).map(([name, secret]) => [
    name,
    Keypair.fromSecretKey(Uint8Array.from(secret)),
  ]),
);
export const walletOf = (name: string): PublicKey => keypairs[name].publicKey;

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

export type RoleId =
  | "visitor"
  | "investorA"
  | "investorB"
  | "investorC"
  | "investorD"
  | "issuer"
  | "reporter"
  | "verifier"
  | "operator";

export type Role = {
  id: RoleId;
  label: string;
  hint: string;
  kind: "visitor" | "investor" | "issuer" | "reporter" | "verifier" | "operator";
  /** Demo key this role signs with. */
  key?: string;
};

export const roles: Role[] = [
  { id: "visitor", label: "방문자", hint: "누구나 볼 수 있는 공시 화면입니다.", kind: "visitor" },
  { id: "investorA", label: "투자자 A (일반)", hint: "보유 승인을 받은 일반투자자입니다.", kind: "investor", key: "investorA" },
  { id: "investorB", label: "투자자 B (일반)", hint: "보유 승인을 받은 일반투자자입니다.", kind: "investor", key: "investorB" },
  { id: "investorC", label: "투자자 C (전문)", hint: "보유 한도가 없는 전문투자자입니다.", kind: "investor", key: "investorC" },
  { id: "investorD", label: "지갑 D (미승인)", hint: "보유 승인을 받지 않은 지갑입니다.", kind: "investor", key: "investorD" },
  { id: "issuer", label: "발행인 (운용사)", hint: "자산을 등록하고 수익을 정산합니다.", kind: "issuer", key: "issuer" },
  { id: "reporter", label: "계량 데이터 수집기", hint: "설비 실적을 기간별로 제출합니다.", kind: "reporter", key: "reporter" },
  { id: "verifier", label: "검증기관", hint: "독립 자료로 실적을 대조합니다.", kind: "verifier", key: "verifier" },
  { id: "operator", label: "플랫폼 운영자", hint: "발행인과 투자자 자격을 관리합니다.", kind: "operator", key: "admin" },
];

export const investorRoles = roles.filter((r) => r.kind === "investor");

/** Label for a wallet that belongs to one of the demo roles. */
export function nameOfWallet(wallet: PublicKey | string): string {
  const key = typeof wallet === "string" ? wallet : wallet.toBase58();
  const names: Record<string, string> = {
    investorA: "투자자 A",
    investorB: "투자자 B",
    investorC: "투자자 C",
    investorD: "지갑 D",
    issuer: "발행인",
    reporter: "데이터 수집기",
    verifier: "검증기관",
    admin: "플랫폼 운영자",
    kyc: "자격 확인 기관",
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
  const accounts = await connection.getTokenAccountsByOwner(owner, { mint: payoutMint });
  let total = 0;
  for (const { pubkey } of accounts.value) {
    const balance = await connection.getTokenAccountBalance(pubkey);
    total += Number(balance.value.amount);
  }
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
