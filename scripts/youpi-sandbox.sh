#!/usr/bin/env bash
# Codespaces / Linux. No Cloudflare, bank or production credentials needed.
set -euo pipefail
umask 077
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
revision=405327c27d78ae9d0dccdb1e2d2426cefc359477
if ! node -e 'const [m,n,p]=process.versions.node.split(".").map(Number);process.exit(m===24&&(n>22||n===22&&p>=1)?0:1)'; then
  echo "Use Node 24.22.1 or a newer Node 24 release. In Codespaces run nvm install 24, then nvm use 24." >&2
  exit 1
fi
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
echo "Preparing pinned YouPI test server $revision"
cd "$tmp"
export GIT_TERMINAL_PROMPT=0
git init -q gateway
git -C gateway fetch -q --depth=1 https://github.com/youpi-pg/YouPI-PG.git "$revision"
git -C gateway checkout -q --detach FETCH_HEAD
test "$(git -C gateway rev-parse HEAD)" = "$revision"
(
  cd gateway
  # The lockfile includes a pinned public Git dependency. No SSH key is needed.
  GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=url.https://github.com/.insteadOf GIT_CONFIG_VALUE_0=ssh://git@github.com/ \
    npm ci --no-audit --no-fund --ignore-scripts
)
# Run in a clean environment. Never load KPM's .env, API keys or signed-in tokens.
env -i PATH="$PATH" HOME="$tmp" NODE_ENV=test timeout 40s \
  node "$root/backend/sandbox/youpi.mjs" "$tmp/gateway"
echo "YouPI sandbox passed. No funds moved. Temporary test data will be removed."
