#!/usr/bin/env bash
set -euo pipefail

PROJ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LABEL="com.shipnote.linkedin-automation"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG_DIR="$PROJ/data/logs"

NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ]; then
  if [ -x "/opt/homebrew/bin/node" ]; then
    NODE_BIN="/opt/homebrew/bin/node"
  else
    echo "Could not find node. Install Node 22+ (Node 26 recommended)." >&2
    exit 1
  fi
fi

if [ ! -d "$PROJ/node_modules/tsx" ]; then
  echo "tsx is not installed. Run 'npm install' first." >&2
  exit 1
fi

mkdir -p "$HOME/Library/LaunchAgents" "$LOG_DIR"

DRAFT_TIME="09:30"
CADENCE="weekdays"
if [ -f "$PROJ/data/app.db" ] && command -v sqlite3 >/dev/null 2>&1; then
  DB_TIME="$(sqlite3 "$PROJ/data/app.db" "select value from settings where key='draftTime';" 2>/dev/null | tr -d '"' || true)"
  DB_CADENCE="$(sqlite3 "$PROJ/data/app.db" "select value from settings where key='cadence';" 2>/dev/null | tr -d '"' || true)"
  [ -n "$DB_TIME" ] && DRAFT_TIME="$DB_TIME"
  [ -n "$DB_CADENCE" ] && CADENCE="$DB_CADENCE"
fi

if ! [[ "$DRAFT_TIME" =~ ^[0-9]{1,2}:[0-9]{2}$ ]]; then
  DRAFT_TIME="09:30"
fi

HOUR="${DRAFT_TIME%%:*}"
MINUTE="${DRAFT_TIME##*:}"
HOUR=$((10#$HOUR))
MINUTE=$((10#$MINUTE))

xml_escape() {
  printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'
}

PROJ_XML="$(xml_escape "$PROJ")"
NODE_XML="$(xml_escape "$NODE_BIN")"
LOG_OUT_XML="$(xml_escape "$LOG_DIR/draft.out.log")"
LOG_ERR_XML="$(xml_escape "$LOG_DIR/draft.err.log")"

# launchd Weekday: 0/7 = Sunday, 1 = Monday … 6 = Saturday.
DAYS=(1 2 3 4 5)
if [ "$CADENCE" = "daily" ]; then
  DAYS=(0 1 2 3 4 5 6)
fi

INTERVALS=""
for day in "${DAYS[@]}"; do
  INTERVALS="${INTERVALS}    <dict>
      <key>Weekday</key><integer>${day}</integer>
      <key>Hour</key><integer>${HOUR}</integer>
      <key>Minute</key><integer>${MINUTE}</integer>
    </dict>
"
done

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>

  <key>ProgramArguments</key>
  <array>
    <string>${NODE_XML}</string>
    <string>--import</string>
    <string>tsx</string>
    <string>${PROJ_XML}/scripts/draft.ts</string>
  </array>

  <key>WorkingDirectory</key>
  <string>${PROJ_XML}</string>

  <key>StartCalendarInterval</key>
  <array>
${INTERVALS}  </array>

  <key>StandardOutPath</key>
  <string>${LOG_OUT_XML}</string>
  <key>StandardErrorPath</key>
  <string>${LOG_ERR_XML}</string>

  <key>RunAtLoad</key>
  <false/>

  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>NODE_ENV</key>
    <string>production</string>
  </dict>
</dict>
</plist>
EOF

launchctl unload "$PLIST" 2>/dev/null || true
launchctl load "$PLIST"
launchctl enable "gui/$(id -u)/$LABEL" 2>/dev/null || true

echo ""
echo "Installed launchd job: $LABEL"
echo "  plist:    $PLIST"
echo "  schedule: ${CADENCE} at ${DRAFT_TIME} (system local time)"
echo "  logs:     $LOG_DIR/draft.out.log"
echo ""
echo "Check it:   launchctl list | grep shipnote"
echo "Run now:    cd \"$PROJ\" && npm run draft"
echo "Remove it:  npm run scheduler:uninstall"
