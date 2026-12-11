#!/usr/bin/env bash
set -euo pipefail

export FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"
export FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099"
export GCLOUD_PROJECT="demo-vyaptek-portal"
export BOOTSTRAP_ADMIN_USERNAME="admin"
export BOOTSTRAP_ADMIN_NAME="Vyaptek Admin"
export BOOTSTRAP_ADMIN_MOBILE="9999999999"
export BOOTSTRAP_ADMIN_TEMP_PASSWORD="TempAdmin123!"
export GITHUB_API_BASE_URL="${GITHUB_API_BASE_URL:-http://127.0.0.1:18081}"
export GITHUB_INSTALLER_TOKEN="${GITHUB_INSTALLER_TOKEN:-mock-e2e-pat}"

VITE_USE_EMULATORS=true VITE_FIREBASE_PROJECT_ID=demo-vyaptek-portal npm --prefix portal run build -- --mode emulator
./functions/node_modules/.bin/tsx functions/scripts/bootstrap-admin.ts
npx playwright test -c playwright.portal.config.ts
