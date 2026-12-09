#!/usr/bin/env bash
# Fail if a built web bundle contains secret-like strings. Usage: check-web-bundle.sh <dir>...
# `sb_secret_` needs key characters after it: supabase-js itself ships the bare prefix literal.
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "usage: $0 <dir>..." >&2
  exit 2
fi

if grep -RInoE --include='*.js' --include='*.mjs' --include='*.cjs' --include='*.html' \
  -e 'service_role' -e 'sb_secret_[A-Za-z0-9_-]{10,}' -e 'PRIVATE' "$@"; then
  echo "::error::Forbidden secret-like strings found in web bundle (service_role / sb_secret_<key> / PRIVATE)"
  exit 1
fi
echo "Bundle secret grep OK ($*)"
