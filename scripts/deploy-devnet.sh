#!/usr/bin/env bash
# Deploys the program to Solana devnet and fills it with demo data.
#
#   ./scripts/deploy-devnet.sh            deploy (or upgrade) and seed
#   ./scripts/deploy-devnet.sh --seed     seed only
#
# Needs a funded devnet key: FUNDER, default ~/.config/solana/id.json.
# About 2 SOL stays locked in the program, about 1.9 SOL goes to demo wallets.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
TOOLS_HOME="${PIER_TOOLS_HOME:-$(cd "$ROOT/../.." && pwd)}"
export PATH="$TOOLS_HOME/.local/share/solana/install/active_release/bin:$TOOLS_HOME/.cargo/bin:$PATH"
FUNDER="${FUNDER:-$TOOLS_HOME/.config/solana/id.json}"
[ -f "$FUNDER" ] || FUNDER="$HOME/.config/solana/id.json"
RPC_URL="${RPC_URL:-https://api.devnet.solana.com}"

[ -f target/deploy/pier.so ] || { echo "run 'anchor build' first" >&2; exit 1; }
cp target/idl/pier.json sdk/pier.json
PROGRAM_ID="$(node -p "require('./sdk/pier.json').address")"
echo "funder  $(solana address -k "$FUNDER")  $(solana balance -k "$FUNDER" -u "$RPC_URL")"
echo "program $PROGRAM_ID"

if [ "${1:-}" != "--seed" ]; then
  # Room for a slightly larger build later without extending the account.
  solana program deploy target/deploy/pier.so \
    --program-id target/deploy/pier-keypair.json \
    --max-len 780000 \
    --keypair "$FUNDER" -u "$RPC_URL" \
    --with-compute-unit-price 20000 --max-sign-attempts 100
  solana program show "$PROGRAM_ID" -u "$RPC_URL"
fi

RPC_URL="$RPC_URL" FUNDER="$FUNDER" node --import tsx scripts/seed.ts
echo "funder left: $(solana balance -k "$FUNDER" -u "$RPC_URL")"
