#!/usr/bin/env bash
set -euo pipefail

if ! command -v firebase >/dev/null 2>&1; then
  echo "Firebase CLI belum terpasang. Jalankan: npm install -g firebase-tools" >&2
  exit 1
fi

firebase deploy --only database --project discutions-forums
