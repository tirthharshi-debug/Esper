#!/bin/sh
for prof_dir in /root/.mozilla/firefox/*.default*; do
  [ -d "$prof_dir" ] || continue
  user_js="$prof_dir/user.js"
  if ! grep -q 'remote.active-protocols' "$user_js" 2>/dev/null; then
    printf '\nuser_pref("remote.active-protocols", 3);\n' >> "$user_js"
  fi
  if ! grep -q 'remote.enabled' "$user_js" 2>/dev/null; then
    printf 'user_pref("remote.enabled", true);\n' >> "$user_js"
  fi
done

has_port=0
for arg in "$@"; do
  case "$arg" in
    --remote-debugging-port*) has_port=1 ;;
  esac
done

if [ "$has_port" -eq 0 ]; then
  port_listening=0
  if command -v ss >/dev/null 2>&1; then
    ss -tln 2>/dev/null | grep -q ':9222 ' && port_listening=1
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c "import socket; s=socket.socket(); s.settimeout(0.2); s.connect(('127.0.0.1',9222)); s.close()" 2>/dev/null && port_listening=1
  fi
  if [ "$port_listening" -eq 0 ]; then
    set -- --remote-debugging-port=9222 "$@"
  fi
fi

exec /usr/bin/firefox "$@"
