import { Commitment, Connection } from "@solana/web3.js";

// Public RPC endpoints (devnet in particular) answer bursts with 429. This
// connection keeps a few requests in flight at most, retries with growing
// waits on 429 and network errors, and confirms transactions by polling
// signature status instead of relying on a websocket that may be refused too.

const MAX_IN_FLIGHT = 4;
let inFlight = 0;
const waiting: (() => void)[] = [];
async function slot() {
  if (inFlight >= MAX_IN_FLIGHT) await new Promise<void>((resolve) => waiting.push(resolve));
  inFlight += 1;
}
function release() {
  inFlight -= 1;
  waiting.shift()?.();
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function patientFetch(input: any, init?: any): Promise<Response> {
  let wait = 400;
  for (let attempt = 0; ; attempt++) {
    await slot();
    try {
      const res = await fetch(input, init);
      if ((res.status === 429 || res.status >= 500) && attempt < 12) {
        await pause(wait + Math.random() * 200);
        wait = Math.min(wait * 1.8, 8_000);
        continue;
      }
      return res;
    } catch (err) {
      if (attempt >= 12) throw err;
      await pause(wait);
      wait = Math.min(wait * 1.8, 8_000);
    } finally {
      release();
    }
  }
}

export function makeConnection(rpcUrl: string, commitment: Commitment = "confirmed"): Connection {
  const isLocal = /127\.0\.0\.1|localhost/.test(rpcUrl);
  const connection = new Connection(rpcUrl, {
    commitment,
    fetch: isLocal ? undefined : (patientFetch as any),
    disableRetryOnRateLimit: !isLocal,
  });
  if (!isLocal) {
    // Confirm by polling; the websocket of a public endpoint may be refused.
    (connection as any).confirmTransaction = async (strategy: any, level?: Commitment) => {
      const signature = typeof strategy === "string" ? strategy : strategy.signature;
      const lastValid = typeof strategy === "string" ? undefined : strategy.lastValidBlockHeight;
      const want = level ?? commitment;
      for (let i = 0; i < 120; i++) {
        const { context, value } = await connection.getSignatureStatuses([signature]);
        const status = value[0];
        if (status?.err) return { context, value: { err: status.err } };
        if (status && (status.confirmationStatus === "finalized" || (want !== "finalized" && status.confirmationStatus === "confirmed"))) {
          return { context, value: { err: null } };
        }
        if (lastValid && i % 5 === 4 && (await connection.getBlockHeight(want)) > lastValid) {
          throw new Error(`Signature ${signature} has expired: block height exceeded.`);
        }
        await pause(1_000);
      }
      throw new Error(`Transaction ${signature} was not confirmed in time.`);
    };
  }
  return connection;
}
