#!/usr/bin/env sh
# SPDX-License-Identifier: MIT
#
. /usr/local/AppCentral/cappysan-system-tweaks/.env.install
cd ${APKG_PKG_DIR:-/nonexistent} || exit 1
. ${APKG_PKG_DIR}/env


logger "[${WHAT}] Configuring /etc/hosts..."

# Make a backup that will serve as header
if test ! -f /etc/hosts.orig; then
  cp -f /etc/hosts /etc/hosts.orig
fi

# Entries: /usr/etc/cappysan.conf, section [HOSTS], cf: CONTROL/tweaks.py
cat /etc/hosts.orig > /etc/hosts
echo "" >> /etc/hosts
/usr/local/bin/python3 ${APKG_PKG_DIR}/CONTROL/tweaks.py hosts-content >> /etc/hosts
chown root:root /etc/hosts
