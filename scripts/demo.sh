#!/usr/bin/env bash
# Runs the whole demo on this Mac: local Solana node, demo data, account server.
# Leave it running, then open ios/Pier.xcodeproj in Xcode and press Run.
#
#   ./scripts/demo.sh          start (keeps existing demo data)
#   ./scripts/demo.sh --reset  start over with fresh demo data
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Where the Solana tools live if they are not already on PATH.
TOOLS_HOME="${PIER_TOOLS_HOME:-$(cd "$ROOT/../.." && pwd)}"
export PATH="$TOOLS_HOME/.local/share/solana/install/active_release/bin:$TOOLS_HOME/.cargo/bin:$PATH"
command -v solana-test-validator >/dev/null || { echo "solana-test-validator를 찾지 못했습니다. Solana CLI를 설치해 주세요."; exit 1; }

RPC_URL="http://127.0.0.1:28899"
# Relative on purpose: the node stores this path inside its snapshots.
LEDGER="test-ledger-28"
[ -f target/deploy/pier.so ] || { echo "프로그램이 아직 빌드되지 않았습니다. 먼저 anchor build 를 실행해 주세요."; exit 1; }
# The built IDL carries the address the program was compiled for.
cp target/idl/pier.json sdk/pier.json
PROGRAM_ID="$(node -p "require('./sdk/pier.json').address")"
RESET=""
if [ "${1:-}" = "--reset" ] || [ ! -d "$LEDGER" ]; then RESET="--reset"; fi

pids=()
cleanup() { for pid in "${pids[@]:-}"; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT INT TERM

if solana -u "$RPC_URL" cluster-version >/dev/null 2>&1; then
  echo "로컬 노드가 이미 켜져 있습니다 ($RPC_URL)"
else
  echo "로컬 솔라나 노드를 켭니다"
  solana-test-validator --bpf-program "$PROGRAM_ID" target/deploy/pier.so $RESET \
    --ledger "$LEDGER" --quiet --limit-ledger-size 50000000 \
    --rpc-port 28899 --faucet-port 28990 --gossip-port 28001 --dynamic-port-range 28002-28040 \
    > "$ROOT/validator.log" 2>&1 &
  pids+=($!)
  for _ in $(seq 1 60); do
    solana -u "$RPC_URL" cluster-version >/dev/null 2>&1 && break
    kill -0 "${pids[0]}" 2>/dev/null || break
    sleep 1
  done
  if ! solana -u "$RPC_URL" cluster-version >/dev/null 2>&1; then
    echo "로컬 노드가 켜지지 않았습니다. validator.log 마지막 줄:"
    tail -3 "$ROOT/validator.log"
    echo "데이터가 꼬였다면 ./scripts/demo.sh --reset 으로 다시 시작해 주세요."
    exit 1
  fi
fi

if [ -n "$RESET" ]; then
  echo "데모 데이터를 넣습니다 (1~2분)"
  RPC_URL="$RPC_URL" node --import tsx scripts/seed.ts
  # The web console bundles the addresses of this deployment, so rebuild it.
  VITE_CLUSTER=localnet npx vite build >/dev/null
fi

[ -d dist ] || VITE_CLUSTER=localnet npx vite build >/dev/null

if curl -s -m 2 http://127.0.0.1:8787/api/health >/dev/null 2>&1; then
  echo "계정 서버가 이미 켜져 있습니다 (PID $(lsof -nP -iTCP:8787 -sTCP:LISTEN -t 2>/dev/null | head -1)). 코드를 바꿨다면 그 프로세스를 끄고 다시 실행해 주세요."
else
  echo "계정 서버를 켭니다"
  node --import tsx server/index.ts &
  pids+=($!)
  sleep 2
fi
IP="$(ipconfig getifaddr en0 2>/dev/null || true)"
cat <<MSG

준비됐습니다.
  아이폰 앱   Xcode에서 ios/Pier.xcodeproj 를 열고 시뮬레이터로 실행
  웹 화면     http://127.0.0.1:8787
  실제 아이폰  앱의 전체 탭에서 서버 주소를 http://${IP:-맥의IP}:8787 로 변경

끝내려면 Ctrl+C
MSG
wait
