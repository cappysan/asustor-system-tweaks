#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
. /usr/local/AppCentral/cappysan-system-tweaks/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
. ${APKG_PKG_DIR}/env

if test -f /etc/resolv.conf.orig; then
  logger "[${WHAT}] Restoring /etc/resolv.conf..."
  /usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/tweaks.py dns-restore
fi
