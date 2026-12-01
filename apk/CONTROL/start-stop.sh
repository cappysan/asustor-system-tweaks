#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
# ------------------------------------------------------------------------------
. /usr/local/AppCentral/cappysan-system-tweaks/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
if test -f ${APKG_PKG_DIR}/env; then
  . ${APKG_PKG_DIR}/env
fi
# ------------------------------------------------------------------------------

case $1 in
  start)
    logger "[${WHAT}] Applying system tweaks..."
    touch "${APKG_PKG_DIR}/active"
    ./CONTROL/start-hook.sh
    # Watchdog, cf: watchdog. Added again in case the crontab was reset.
    (crontab -l 2>/dev/null; echo "*/2 * * * * ${APKG_PKG_DIR}/CONTROL/start-stop.sh watchdog >/dev/null 2>&1") | sort | uniq | crontab -
    ;;

  stop)
    # Stopping puts back the system files of ADM (resolv.conf, hosts, daemon.json,
    # Nginx websites). The settings, /usr/etc/cappysan.conf, are never removed.
    # During an upgrade the system files are kept as they are, to avoid restarting
    # Docker twice: the new version applies them again when it starts.
    if test "x${APKG_PKG_STATUS}" == "xupgrade" -o "x${APKG_PKG_STATUS}" == "xswitch"; then
      exit 0
    fi
    logger "[${WHAT}] Disabling system tweaks..."
    rm -f "${APKG_PKG_DIR}/active"
    ./CONTROL/stop-hook.sh
    ;;

  restart)
    # Do not switch files off/on in sequence, just do it once.
    # Otherwise it'll restart docker both times
    ./CONTROL/start-stop.sh start
    ;;

  watchdog)
    # Run every 2 minutes by cron, only while the package is active (not disabled
    # in App Central): /etc/resolv.conf is replaced by ADM, for example when Docker restarts.
    test -f "${APKG_PKG_DIR}/active" || exit 0
    # Only one watchdog at a time
    mkdir /var/run/cappysan-system-tweaks-watchdog 2>/dev/null || exit 0
    /usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/tweaks.py dns-check
    rmdir /var/run/cappysan-system-tweaks-watchdog
    ;;

  reload)
    # Do not switch files off/on in sequence, just do it once.
    # Otherwise it'll restart docker every time
    if test -f "${APKG_PKG_DIR}/active"; then
      ./CONTROL/start-stop.sh restart
    else
      logger "[${WHAT}] Service is stopped, cannot reload."
    fi
    ;;

  *)
    echo "usage: $0 {start|stop|restart|reload}"
    exit 1
    ;;
esac

exit 0
