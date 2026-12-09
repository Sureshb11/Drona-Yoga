#!/usr/bin/env bash
# Deploys a protected Vercel **preview** from a temporary copy of the repository whose
# apps/web/vercel.json has no crons. Vercel Hobby rejects sub-daily crons on every deployment,
# previews included, and previews never run crons anyway. Production deploys use the real
# vercel.json from the repository and need Vercel Pro (docs/DEPLOYMENT.md).
#
# Usage: pnpm deploy:preview            (extra arguments go to `vercel deploy`)
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
if [ ! -f "$root/.vercel/project.json" ]; then
  echo "Not linked: run 'vercel link --project <name>' in $root first." >&2
  exit 1
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Same exclusions as the upload itself, plus git metadata.
rsync -a --exclude-from="$root/.vercelignore" --exclude=.git "$root/" "$tmp/"

# Refuse to deploy if anything secret or local slipped into the copy.
leaks="$(find "$tmp" \( -name '.env' -o -name '.env.*' -o -name '.data' -o -name '*.pem' -o -name '*.key' \) ! -name '.env.example' -print)"
if [ -n "$leaks" ]; then
  echo "Refusing to deploy: these must not be uploaded:" >&2
  echo "$leaks" | sed "s|$tmp/||" >&2
  exit 1
fi

node -e '
  const fs = require("node:fs");
  const file = process.argv[1];
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  delete config.crons;
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
' "$tmp/apps/web/vercel.json"

vercel deploy --yes --environment preview --cwd "$tmp" "$@"
