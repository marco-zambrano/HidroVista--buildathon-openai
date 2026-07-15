#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 prediction_audit.py collect
python3 prediction_audit.py validate
