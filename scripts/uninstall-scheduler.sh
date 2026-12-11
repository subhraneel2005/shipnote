#!/usr/bin/env bash
set -euo pipefail

LABEL="com.shipnote.linkedin-automation"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ -f "$PLIST" ]; then
  launchctl unload "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Removed launchd job: $LABEL"
else
  echo "No installed job found at $PLIST"
fi

launchctl list | grep shipnote || true
