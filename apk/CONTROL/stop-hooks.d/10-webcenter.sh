#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
. /usr/local/AppCentral/cappysan-system-tweaks/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
. ${APKG_PKG_DIR}/env

# Web Center
# ==========
# Removes the Nginx configuration of the Web Center virtual host proxies,
# settings: /usr/etc/cappysan.conf, sections [PROXY:<host>], cf: CONTROL/tweaks.py
/usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/tweaks.py proxies-remove
