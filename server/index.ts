// Account server for the iPhone app.
//
// The app does not hold keys. Like a brokerage app, it talks to an account
// manager that signs on the investor's behalf; here that is this server with
// the bundled demo keys. It also exposes the other participants' actions
// (reporter, verifier, issuer, operator) so the whole cycle can be run from
// the app, and serves the built web console.
//
//   RPC is taken from app/src/demo/deployment.<cluster>.json (PIER_CLUSTER=devnet for devnet; local node by default)
//   PORT=8787 npx tsx server/index.ts

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import { Keypair } from "@solana/web3.js";
import { config } from "../app/src/chain";
import { setJsonLoader } from "../app/src/data";
import { IS_LOCAL, getState, perform, setFeeSource, templateList } from "../app/src/api";
import { explain } from "../app/src/errors";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.PORT ?? 8787);

setJsonLoader(async (relative) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, "app/public", relative), "utf8"));
  } catch {
    return null;
  }
});

// On a public network the server tops up demo wallets from its own key when it has one.
function loadFunder(): Keypair | null {
  const candidates = [
    process.env.FUNDER,
    path.join(ROOT, "../../.config/solana/id.json"),
    path.join(os.homedir(), ".config/solana/id.json"),
  ].filter(Boolean) as string[];
  for (const file of candidates) {
    try {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
    } catch {
      /* try the next one */
    }
  }
  return null;
}
if (!IS_LOCAL) setFeeSource(loadFunder());

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    if (url.pathname === "/api/health") return send(res, 200, { ok: true, network: config.cluster });
    if (url.pathname === "/api/templates") {
      return send(res, 200, templateList);
    }
    if (url.pathname === "/api/state") {
      return send(res, 200, await getState(url.searchParams.get("account") ?? "investorA"));
    }
    if (req.method === "POST" && url.pathname.startsWith("/api/")) {
      const name = url.pathname.slice("/api/".length);
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
      const result = await perform(name, body);
      return send(res, "error" in result && result.error === "없는 요청입니다." ? 404 : 200, result);
    }
    // Built web console, when present.
    const dist = path.join(ROOT, "dist");
    const file = path.join(dist, url.pathname === "/" ? "index.html" : url.pathname);
    if (file.startsWith(dist) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, { "content-type": mime[path.extname(file)] ?? "application/octet-stream" });
      return res.end(fs.readFileSync(file));
    }
    send(res, 404, { ok: false, error: "없는 주소입니다." });
  } catch (err) {
    console.error(err);
    send(res, 500, { ok: false, error: explain(err) });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`account server on http://127.0.0.1:${PORT} (${config.cluster}, ${config.rpcUrl})`);
});
