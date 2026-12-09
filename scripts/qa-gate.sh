#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

echo "========================================================"
echo " UMA Forms App — Continuous Biomechanical QA Gate"
echo " Branch: $(git rev-parse --abbrev-ref HEAD)"
echo "========================================================"

echo ""
echo "[1/3] Checking remaining KNOWN_INSIDE_BODY ratchet entries..."
KNOWN_COUNT=$(grep -cE "^\s*'taegeuk-" src/animation/physicalConstraints.test.ts || true)
echo "  Remaining KNOWN_INSIDE_BODY steps: ${KNOWN_COUNT} (target: 0)"

echo ""
echo "[2/3] Running Vitest biomechanical, collision, and domain suite..."
TEST_STATUS=0
npm test || TEST_STATUS=$?

echo ""
echo "[3/3] Running TypeScript + Vite production build..."
BUILD_STATUS=0
npm run build || BUILD_STATUS=$?

echo ""
echo "========================================================"
echo " QA Gate Summary:"
echo "   KNOWN_INSIDE_BODY entries : ${KNOWN_COUNT} (target: 0)"
echo "   Vitest suite              : $([ $TEST_STATUS -eq 0 ] && echo PASS || echo FAIL)"
echo "   Production build          : $([ $BUILD_STATUS -eq 0 ] && echo PASS || echo FAIL)"
echo "========================================================"

exit $(( TEST_STATUS != 0 || BUILD_STATUS != 0 ))
