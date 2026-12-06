#!/usr/bin/env bash
# Starts a fresh local validator with the program loaded, runs the end-to-end check, stops it.
# The validator is started and stopped inside this one script on purpose.
set -euo pipefail
cd "$(dirname "$0")/.."
TOOLS_HOME="${PIER_TOOLS_HOME:-$(cd ../.. && pwd)}"
export PATH="$TOOLS_HOME/.local/share/solana/install/active_release/bin:$TOOLS_HOME/.cargo/bin:$PATH"
BASE="${PORT_BASE:-38}"
RPC_URL="http://127.0.0.1:${BASE}899"
LEDGER="test-ledger-${BASE}"
PROGRAM_ID="$(solana address -k target/deploy/pier-keypair.json)"
cp target/idl/pier.json sdk/pier.json

if solana -u "$RPC_URL" cluster-version >/dev/null 2>&1; then
  echo "something is already answering on ${RPC_URL}; set PORT_BASE to another value" >&2
  exit 1
fi
solana-test-validator --bpf-program "$PROGRAM_ID" target/deploy/pier.so --reset --ledger "$LEDGER" --quiet \
  --rpc-port "${BASE}899" --faucet-port "${BASE}990" --gossip-port "${BASE}001" \
  --dynamic-port-range "${BASE}002-${BASE}040" > "${LEDGER}.log" 2>&1 &
VALIDATOR_PID=$!
trap 'kill "$VALIDATOR_PID" 2>/dev/null || true; wait "$VALIDATOR_PID" 2>/dev/null || true; rm -rf "$LEDGER"' EXIT
for _ in $(seq 1 40); do
  if solana -u "$RPC_URL" cluster-version >/dev/null 2>&1; then break; fi
  sleep 1
done
RPC_URL="$RPC_URL" node --import tsx scripts/e2e.ts
