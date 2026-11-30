#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
# ------------------------------------------------------------------------------
# Save variables
APKG_PKG_DIR=/usr/local/AppCentral/${APKG_PKG_NAME}
APKG_PKG_SHORT_VER="${APKG_PKG_VER%-*}"
export APKG_PKG_VER APKG_PKG_SHORT_VER
env | grep APKG | grep -v APKG_PKG_STATUS \
  | grep -v " " | sort > ${APKG_PKG_DIR}/.env.install
# ------------------------------------------------------------------------------

cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
if test -f ${APKG_PKG_DIR}/env; then
  . ${APKG_PKG_DIR}/env
fi

# Permissions
# ===========
# Ensure permissions are limited to root user for the application folder.
chown -R root:root ${APKG_PKG_DIR}


# Crontab
# =======
# Watchdog: write /etc/resolv.conf again when it was replaced, cf: start-stop.sh
logger "[${WHAT}] Installing crontab..."
(crontab -l 2>/dev/null; echo "*/2 * * * * ${APKG_PKG_DIR}/CONTROL/start-stop.sh watchdog >/dev/null 2>&1") | sort | uniq | crontab -


logger "[${WHAT}] Application installed."

# ------------------------------------------------------------------------------
exit 0
