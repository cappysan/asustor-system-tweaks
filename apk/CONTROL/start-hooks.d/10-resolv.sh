#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
. /usr/local/AppCentral/cappysan-system-tweaks/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
. ${APKG_PKG_DIR}/env


# Resolv.conf
# ===========
# Settings: /usr/etc/cappysan.conf, section [DNS], cf: CONTROL/tweaks.py
logger "[${WHAT}] Configuring /etc/resolv.conf..."
/usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/tweaks.py dns-apply
