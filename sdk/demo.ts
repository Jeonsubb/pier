import { Keypair, PublicKey } from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha256";

/**
 * Demo only: the meter key of an asset, derived from the program and the asset id,
 * so the seed script, the account server and the browser all sign as the same
 * meter. A real meter keeps its key inside the device.
 */
export function demoMeter(programId: PublicKey, assetId: number | bigint): Keypair {
  const seed = sha256(new TextEncoder().encode(`pier-demo-meter:${programId.toBase58()}:${assetId.toString()}`));
  return Keypair.fromSeed(seed);
}
