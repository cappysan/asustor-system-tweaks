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
    ;;

  stop)
    # Don't remove to re-install the files, with double docker restart
    if test "x${APKG_PKG_STATUS}" == "xupgrade" -o "x${APKG_PKG_STATUS}" == "xswitch"; then
      logger "[${WHAT}] Not removing user configuration since it's an upgrade..."
      exit 0
    fi
    logger "[${WHAT}] Removing system tweaks..."
    rm -f "${APKG_PKG_DIR}/active"
    ./CONTROL/stop-hook.sh
    ;;

  restart)
    # Do not switch files off/on in sequence, just do it once.
    # Otherwise it'll restart docker both times
    ./CONTROL/start-stop.sh start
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
