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

# Crontab
# =======
# Remove the watchdog line, cf: post-install.sh
if test "x${APKG_PKG_STATUS}" != "xupgrade"; then
  crontab -l 2>/dev/null | sed '/cappysan-system-tweaks/d' | crontab -
fi

# ------------------------------------------------------------------------------
exit 0
