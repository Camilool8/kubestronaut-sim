#!/usr/bin/env bash
set -euo pipefail
# As the first process it would ignore the signal, and every stop would wait
# ten seconds for it.
trap 'exit 0' TERM

# A new attempt starts on a clean machine. The reset leaves this mark. A restart
# in the middle of an attempt has none, and keeps the work.
mark=/etc/sim/new-attempt
if [ -e "$mark" ]; then
  find /home/candidate /tmp -mindepth 1 -delete || echo "warning: some files of the last attempt are still there" >&2
  cp -a /usr/share/sim/clean/home/candidate/. /home/candidate/
  rm -f "$mark"
fi

# After a restart the display still looks taken, and Xvnc would refuse to start.
rm -f /tmp/.X1-lock /tmp/.X11-unix/X1

echo "waiting for shared ssh key..."
until [ -s /shared/ssh/id_ed25519 ]; do sleep 2; done
install -d -m 700 -o candidate -g candidate /home/candidate/.ssh
install -m 600 -o candidate -g candidate /shared/ssh/id_ed25519 /home/candidate/.ssh/id_ed25519
install -m 644 -o candidate -g candidate /etc/sim/ssh_config /home/candidate/.ssh/config

clipboard_args='-AcceptCutText=1 -SendCutText=1 -SetPrimary=1 -SendPrimary=0 -MaxCutText 2097152'
su - candidate -c "Xvnc :1 -geometry 1920x1080 -depth 24 -SecurityTypes None -localhost yes ${clipboard_args}" &
xvnc_pid=$!
until su - candidate -c 'DISPLAY=:1 xset q' >/dev/null 2>&1; do
  kill -0 "$xvnc_pid" 2>/dev/null || { echo "Xvnc failed to start" >&2; exit 1; }
  sleep 1
done
su - candidate -c 'DISPLAY=:1 dbus-launch startxfce4' &
# Only the facilitator may connect: it sends this origin (desktop.Origin), and a
# web page that finds this container's address cannot.
websockify --heartbeat=30 --web /usr/share/novnc \
  --auth-plugin ExpectOrigin --auth-source http://simulator 6080 localhost:5901 &

# Opens a documentation page as a tab in the candidate's Firefox. Only the
# facilitator calls it, and only with a URL the current question declared.
sim-opener &

echo "desktop ready: noVNC on :6080, opener on :6081"
wait -n
