/* Copyright (c) 2026 Cappysan. All rights reserved. */

Ext.define('AS.ARC.apps.systemtweaks.core', {
    extend: 'Ext.util.Observable',

    apiUrl:  AS.ARC.util.getUserAppsPath() + 'cappysan-system-tweaks/' + 'persistence.cgi',
    imgUrl:  AS.ARC.util.getUserAppsPath() + 'cappysan-system-tweaks/images/',

    constructor: function (config) {
        Ext.apply(this, config);
        this.callParent();
        this.init(config);
    },

    init: function () {
        var fn = this;

        fn.win = fn.desktop.createWindow({
            app:       fn.app,
            id:        fn.id,
            itemId:    fn.id,
            title:     '<div class="as-header" style="background-image:url(' + AS.ARC.util.fixDc('/apps/cappysan-system-tweaks/images/icon-app-task.png') + ');background-position:50%;background-repeat:no-repeat;"></div><div class="as-header-text">System Tweaks</div>',

            width:     780,
            height:    650,
            minWidth:  720,
            minHeight: 650,
            resizable: true,
            border:    false,
            layout:    'fit',
            items:     [fn.getMainPanel()],
            listeners: {
                afterrender: function (win) {
                    win.header.items.items[1].hide();
                    // Same classes as the ADM applications with a tab panel (cf: AS.ARC._appSelectorBase.openFn)
                    win.el.dom.querySelector('.x-window-header').classList.add('as-window-header-no-tab');
                    win.el.dom.classList.add('as-fnunction-panel-has-tab');
                    // 10px divider as in RADIUS Server; the layout must be redone, otherwise the
                    // content keeps the space of the default divider and covers the rest of it
                    var main = win.down('#main');
                    main.layout.splitters.west.setWidth(10);
                    if (main.updateLayout) { main.updateLayout(); } else { main.doLayout(); }
                    fn.navGrid.getSelectionModel().select(0);
                },
                // The positions are only up to date once the window layout is done
                resize: function () {
                    Ext.defer(function () {
                        if (fn.win && !fn.win.isDestroyed) { fn.resizeResultTextarea(); }
                    }, 50);
                },
                // Unsaved settings: ask before closing, cf: confirmLeave
                beforeclose: function (win) {
                    if (fn._closeConfirmed) { return true; }
                    if (!fn.activePageChanged()) { return true; }
                    fn.confirmLeave(function () { fn._closeConfirmed = true; win.close(); });
                    return false;
                },
                close: function () {
                    fn.stopDockerStatus();
                    fn.stopNginxStatus();
                }
            }
        });
    },

    resizeResultTextarea: function () {
        var fn       = this,
            win      = fn.win,
            tabPanel = win.down('#tabPanel'),
            scope    = (tabPanel && tabPanel.getActiveTab()) || win,
            textarea = scope.down('textarea[readOnly=true]'),
            proxies  = scope.down('#proxiesGrid');

        // Virtual Host Proxies: the list fills the page down to its bottom, minus the fieldset padding
        if (proxies && proxies.el) {
            var fieldset    = proxies.up('fieldset'),
                proxiesPage = (fieldset || proxies).up('panel'),
                padding     = fieldset ? Math.max(fieldset.el.getBottom() - proxies.el.getBottom(), 0) : 0,
                ph          = proxiesPage.body.getBottom() - proxies.el.getTop() - padding - 10;
            if (ph < 120) { ph = 120; }
            if (ph !== proxies.getHeight()) { proxies.setHeight(ph); }
        }

        if (!textarea) { return; }

        var page = textarea.up('panel');
        if (page && page.body && textarea.el) {
            var h = page.body.getBottom() - textarea.el.getTop() - 16;
            if (h > 60) { textarea.setHeight(h); }
            return;
        }

        var winHeight    = win.getHeight(),
            taEl         = textarea.el,
            taTop        = taEl ? taEl.getTop() : 0,
            winTop       = win.el.getTop(),
            headerHeight = win.header ? win.header.getHeight() : 0,
            footerHeight = 40,
            padding      = 16,
            newHeight    = winHeight - (taTop - winTop) - footerHeight - padding;

        if (newHeight > 60) {
            textarea.setHeight(newHeight);
        }
    },

    getNavGrid: function () {
        var fn = this;

        fn.navGrid = Ext.create('Ext.grid.Panel', {
            itemId: 'navGrid',
            store: Ext.create('Ext.data.ArrayStore', {
                fields: ['title', 'tabId'],
                data: [
                    [_S('SYSTEMTWEAKS', 'TAB_NETWORK'), 'network'],
                    [_S('SYSTEMTWEAKS', 'TAB_WEBCENTER'), 'webcenter'],
                    [_S('SYSTEMTWEAKS', 'TAB_DOCKER'),  'docker']
                ]
            }),
            hideHeaders: true,
            height:      '100%',
            border:      false,
            columns: [{
                flex:     1,
                renderer: function (v, metadata, record) {
                    var _p = AS.ARC.util.getUserAppsPath() + 'cappysan-system-tweaks/images/';
                    var icons = {
                        network: AS.ARC.util.fixDc('apps/settings/images/icon-fn-network.png'),
                        webcenter: AS.ARC.util.fixDc('/apps/cappysan-system-tweaks/images/icon-fn-webcenter.png'),
                        docker:  AS.ARC.util.fixDc('/apps/cappysan-system-tweaks/images/icon-fn-docker.png')
                    };
                    var iconUrl = icons[record.data.tabId] || icons.network;
                    return '<div class="fn-block">' +
                           '<div class="fn-icon" style="background-image:url(' + iconUrl + ');background-repeat:no-repeat;background-position:center center;background-size:contain;"></div>' +
                           '<div class="fn-title" style="width:130px;">' + record.data.title + '</div>' +
                           '<div class="x-clear"></div>' +
                           '</div>';
                }
            }],
            selModel: { preventFocus: true },
            listeners: {
                // Titles are hidden when the bar is collapsed to the icons
                resize: function (grid) {
                    var w      = grid.getWidth(),
                        titles = grid.el.dom.querySelectorAll('.fn-title'),
                        i;
                    for (i = 0; i < titles.length; i++) {
                        titles[i].style.opacity = (w === 54 || w === 64) ? '0' : '1';
                    }
                },
                beforeselect: function (model, record) {
                    if (fn._confirmed) { fn._confirmed = false; return true; }
                    if (!fn.activePageChanged()) { return true; }
                    fn.confirmLeave(function () { fn._confirmed = true; model.select(record); });
                    return false;
                },
                selectionchange: function (model, selections) {
                    if (selections.length > 0) {
                        fn.switchTab(selections[0].get('tabId'));
                    }
                }
            }
        });

        return fn.navGrid;
    },

    // Left tab -> horizontal tabs. A horizontal tab name selects its left tab.
    sections: {
        network: ['dns', 'hosts'],
        dns:     ['dns', 'hosts'],
        hosts:   ['dns', 'hosts'],
        webcenter: ['webcenter'],
        docker:  ['docker']
    },

    switchTab: function (tabId) {
        var fn        = this,
            cardPanel = fn.win.down('#cardPanel'),
            tabs      = fn.sections[tabId] || fn.sections.network,
            active    = Math.max(0, Ext.Array.indexOf(tabs, tabId)),
            results   = {};

        fn.stopDockerStatus();
        fn.stopNginxStatus();
        fn.win.el.mask(_S('COMMON', 'LOADING'));

        var render = function () {
            fn.win.el.unmask();
            cardPanel.removeAll();
            // Same look as AS.ARC.fnTabPanel, without its listeners which expect ADM page objects
            var tabPanel = cardPanel.add(Ext.create('Ext.tab.Panel', {
                itemId:         'tabPanel',
                cls:            'as-tab-panel',
                border:         true,
                minButtonWidth: 90,
                items:          [],
                listeners: {
                    beforetabchange: function (panel, newTab, oldTab) {
                        if (fn._confirmed) { fn._confirmed = false; return true; }
                        if (!oldTab || !fn.pageChanged(oldTab)) { return true; }
                        fn.confirmLeave(function () { fn._confirmed = true; panel.setActiveTab(newTab); });
                        return false;
                    },
                    tabchange: function () { Ext.defer(function () { fn.resizeResultTextarea(); }, 50); }
                }
            }));
            Ext.each(tabs, function (t) {
                var json = results[t];
                if (t === 'dns')   { fn.renderDnsTab(tabPanel, json); }
                if (t === 'hosts') { fn.renderHostsTab(tabPanel, json); }
                if (t === 'webcenter') {
                    // Nginx installed: the proxies can be configured, even when Web Center is not active
                    if (json.installed) {
                        fn.renderNginxTab(tabPanel, json);
                        if (json.webcenter) { fn.startNginxStatus(); }
                    }
                    else { fn.renderWebCenterTab(tabPanel); }
                }
                if (t === 'docker') {
                    if (json.installed) { fn.renderDockerTab(tabPanel, json); fn.startDockerStatus(); }
                    else { fn.renderMessageTab(tabPanel, _S('SYSTEMTWEAKS', 'TAB_DOCKER'), _S('SYSTEMTWEAKS', 'DOCKER_NOT_INSTALLED')); }
                }
            });
            tabPanel.setActiveTab(active);
            if (fn._pendingTip) {
                var tip = fn._pendingTip;
                fn._pendingTip = null;
                Ext.defer(function () { fn.showStatusTip(tip); }, 100);
            }
            Ext.defer(function () { fn.resizeResultTextarea(); }, 150);
        };

        var load = function (i) {
            if (i === tabs.length) { render(); return; }
            AS.ARC.ajax({
                url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'get', tab: tabs[i] }),
                method: 'post',
                success: function (json) { results[tabs[i]] = json; load(i + 1); },
                failure: function (json) {
                    fn.win.el.unmask();
                    AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
                }
            });
        };
        load(0);
    },

    renderMessageTab: function (tabPanel, title, message) {
        tabPanel.add(Ext.create('Ext.panel.Panel', {
            title:  title,
            height: '100%',
            cls:    'as-page-panel app-cappysan-system-tweaks',
            border: false,
            items:  [{ xtype: 'displayfield', value: message }]
        }));
    },

    /* ── Web Center tab ─────────────────────────────────────────────────── */
    renderNginxTab: function (tabPanel, json) {
        var fn = this;

        fn._webcenterJson = json;

        tabPanel.add(Ext.create('Ext.panel.Panel', {
            title:  _S('SYSTEMTWEAKS', 'TAB_GENERAL'),
            height: '100%',
            cls:    'as-page-panel app-cappysan-system-tweaks',
            border: false,
            layout:     'anchor',
            autoScroll: true,
            defaults:   { anchor: '100%' },
            items:  [{
                xtype:  'box',
                itemId: json.webcenter ? 'nginxStatus' : 'webcenterInactive',
                style:  'margin: 0 0 10px 0;',
                html:   json.webcenter ? fn.nginxStatusHtml(json.nginx_uptime)
                                       : '<span style="color:#c62828;font-weight:bold;">' + _S('SYSTEMTWEAKS', 'WEBCENTER_INACTIVE') + '</span>'
            }, fn.webCenterLinkConfig('LINK_WEBCENTER_SETTINGS'), {
                xtype:    'fieldset',
                title:    _S('SYSTEMTWEAKS', 'SECTION_PROXIES'),
                style:    'margin-top: 20px;',
                defaults: { anchor: '100%' },
                items:    [fn.getProxiesGrid(json.proxies || [])]
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    fn.statusTipConfig(),
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        text:    _S('COMMON', 'APPLY'),
                        handler: function () { fn.saveWebCenterTab(); }
                    }
                ]
            }]
        }));
    },

    PROXY_FIELDS: ['host', 'enabled', 'http', 'http_proxy_to', 'https', 'https_proxy_to', 'https_verify'],

    proxiesList: function () {
        var fn   = this,
            grid = fn.win.down('#proxiesGrid'),
            list = [];
        if (!grid) { return null; }
        grid.getStore().each(function (rec) {
            var p = {};
            Ext.each(fn.PROXY_FIELDS, function (f) { p[f] = rec.get(f); });
            list.push(p);
        });
        return list;
    },

    webcenterChanged: function () {
        var fn    = this,
            list  = fn.proxiesList(),
            saved = [];
        if (list === null) { return false; }
        Ext.each((fn._webcenterJson || {}).proxies || [], function (rec) {
            var p = {};
            Ext.each(fn.PROXY_FIELDS, function (f) { p[f] = rec[f]; });
            saved.push(p);
        });
        return fn.canonicalJson(list) !== fn.canonicalJson(saved);
    },

    saveWebCenterTab: function () {
        var fn = this;

        if (!fn.webcenterChanged()) {
            fn.showStatusTip('unchanged');
            return;
        }

        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'proxies-set' }),
            method: 'post',
            params: { content: JSON.stringify(fn.proxiesList()) },
            success: function () {
                fn.win.el.unmask();
                fn._pendingTip = 'applied';
                fn.switchTab('webcenter');
            },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    getProxiesGrid: function (proxies) {
        var fn = this;

        var store = Ext.create('Ext.data.Store', {
            fields: ['host', 'enabled', 'http', 'http_proxy_to', 'https', 'https_proxy_to', 'https_verify'],
            data:   proxies
        });

        var grid = Ext.create('Ext.grid.Panel', {
            itemId:          'proxiesGrid',
            store:           store,
            border:          false,
            sortableColumns: false,
            height:          271,
            scroll:          'vertical',
            style:           { border: '#BBB 1px solid' },
            columns: [{
                header:       _S('SYSTEMTWEAKS', 'COL_HOST'),
                dataIndex:    'host',
                menuDisabled: true,
                flex:         2
            }, {
                header:       _S('SYSTEMTWEAKS', 'COL_STATUS'),
                dataIndex:    'enabled',
                menuDisabled: true,
                width:        90,
                renderer: function (v) { return _S('SYSTEMTWEAKS', v ? 'STATUS_ENABLED' : 'STATUS_DISABLED'); }
            }, {
                header:       'HTTP',
                dataIndex:    'http',
                menuDisabled: true,
                flex:         2,
                renderer: function (v, meta, rec) {
                    if (v === 'redirect') { return _S('SYSTEMTWEAKS', 'HTTP_REDIRECT'); }
                    if (v === 'proxy')    { return Ext.String.htmlEncode(rec.get('http_proxy_to')); }
                    return '-';
                }
            }, {
                header:       'HTTPS',
                dataIndex:    'https',
                menuDisabled: true,
                flex:         2,
                renderer: function (v, meta, rec) {
                    if (!v) { return '-'; }
                    var url = rec.get('https_proxy_to');
                    return Ext.String.htmlEncode(url) +
                           ((url.indexOf('https://') === 0 && !rec.get('https_verify')) ? ' ' + _S('SYSTEMTWEAKS', 'TLS_INSECURE') : '');
                }
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'top',
                items: [{
                    text:    _S('SYSTEMTWEAKS', 'BTN_NEW'),
                    handler: function () { fn.showProxyPopup(null, store); }
                }, {
                    text:     _S('SYSTEMTWEAKS', 'BTN_MODIFY'),
                    itemId:   'proxiesModifyBtn',
                    disabled: true,
                    handler: function () {
                        var sel = grid.getSelectionModel().getSelection();
                        if (sel.length) { fn.showProxyPopup(sel[0], store); }
                    }
                }, {
                    text:     _S('SYSTEMTWEAKS', 'BTN_DELETE'),
                    itemId:   'proxiesDeleteBtn',
                    disabled: true,
                    handler: function () {
                        var sel = grid.getSelectionModel().getSelection();
                        if (sel.length) { fn.confirmDeleteProxy(sel[0], store); }
                    }
                }]
            }],
            listeners: {
                selectionchange: function (model, sel) {
                    grid.down('#proxiesModifyBtn').setDisabled(!sel.length);
                    grid.down('#proxiesDeleteBtn').setDisabled(!sel.length);
                },
                itemdblclick: function (view, rec) { fn.showProxyPopup(rec, store); }
            }
        });

        return grid;
    },

    confirmDeleteProxy: function (record, store) {
        var fn = this,
            popup;

        popup = Ext.create('AS.ARC.msgWindow', {
            parentWin: fn.win,
            title:     _S('COMMON', 'WARNING'),
            width:     480,
            height:    200,
            iconType:  'warning',
            asItems: [{
                xtype: 'displayfield',
                value: Ext.String.format(_S('SYSTEMTWEAKS', 'CONFIRM_DELETE_PROXY'), Ext.String.htmlEncode(record.get('host')))
            }],
            fbar: [{
                text:    _S('SYSTEMTWEAKS', 'BTN_DELETE'),
                handler: function () {
                    popup.close();
                    store.remove(record);
                }
            }, {
                text:    _S('COMMON', 'CANCEL'),
                handler: function () { popup.close(); }
            }]
        });
        popup.show();
    },

    showProxyPopup: function (record, store) {
        var fn     = this,
            lw     = 140,
            // The path is optional: https://127.0.0.1:9090 or https://127.0.0.1:9090/path
            urlRe  = /^https?:\/\/[^\s\/;{}$'"\\]+(\/[^\s;{}$'"\\]*)?$/,
            hostRe = /^(\*\.)?[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*$/,
            get    = function (key, def) { return record ? record.get(key) : def; },
            popup;

        var update = function () {
            if (!popup) { return; }
            popup.down('#proxyHttp').clearInvalid();
            var http  = popup.down('#proxyHttp').getValue(),
                https = popup.down('#proxyHttps').getValue(),
                url   = popup.down('#proxyHttpsTo').getValue() || '';
            popup.down('#proxyHttpTo').setDisabled(http !== 'proxy');
            popup.down('#proxyHttpsTo').setDisabled(!https);
            popup.down('#proxyHttpsVerify').setDisabled(!https || url.indexOf('http://') === 0);
        };

        popup = Ext.create('AS.ARC.msgWindow', {
            parentWin: fn.win,
            title:     record ? _S('SYSTEMTWEAKS', 'POPUP_TITLE_MODIFY_PROXY') : _S('SYSTEMTWEAKS', 'POPUP_TITLE_NEW_PROXY'),
            width:     640,
            height:    390,
            iconType:  'info',
            asItems: [{
                xtype:      'checkbox',
                itemId:     'proxyEnabled',
                fieldLabel: AS.ARC.util.fontToBold(_S('SYSTEMTWEAKS', 'COL_STATUS')),
                labelWidth: lw,
                boxLabel:   _S('SYSTEMTWEAKS', 'STATUS_ENABLED'),
                checked:    get('enabled', true)
            }, {
                xtype:      'textfield',
                itemId:     'proxyHost',
                fieldLabel: AS.ARC.util.fontToBold(_S('SYSTEMTWEAKS', 'LABEL_PROXY_HOST')),
                labelWidth: lw,
                width:      440,
                emptyText:  'e.g. prometheus.example.com',
                value:      get('host', ''),
                validator:  function (v) { return hostRe.test(Ext.String.trim(v)) || _S('SYSTEMTWEAKS', 'ERR_INVALID_HOST'); }
            }, {
                xtype:        'combobox',
                itemId:       'proxyHttp',
                fieldLabel:   AS.ARC.util.fontToBold('HTTP'),
                labelWidth:   lw,
                width:        440,
                editable:     false,
                queryMode:    'local',
                displayField: 'text',
                valueField:   'value',
                store: Ext.create('Ext.data.ArrayStore', {
                    fields: ['value', 'text'],
                    data: [
                        ['none',     _S('SYSTEMTWEAKS', 'HTTP_NONE')],
                        ['redirect', _S('SYSTEMTWEAKS', 'HTTP_REDIRECT')],
                        ['proxy',    _S('SYSTEMTWEAKS', 'HTTP_PROXY')]
                    ]
                }),
                value:     get('http', 'redirect'),
                listeners: { change: update }
            }, {
                xtype:      'textfield',
                itemId:     'proxyHttpTo',
                fieldLabel: _S('SYSTEMTWEAKS', 'LABEL_PROXY_TO'),
                labelWidth: lw,
                width:      440,
                emptyText:  'e.g. http://127.0.0.1:8080/',
                value:      get('http_proxy_to', ''),
                validator:  function (v) { return urlRe.test(Ext.String.trim(v)) || _S('SYSTEMTWEAKS', 'ERR_INVALID_URL'); }
            }, {
                xtype:      'checkbox',
                itemId:     'proxyHttps',
                fieldLabel: AS.ARC.util.fontToBold('HTTPS'),
                labelWidth: lw,
                boxLabel:   _S('SYSTEMTWEAKS', 'LABEL_ENABLE_HTTPS'),
                checked:    get('https', true),
                listeners:  { change: update }
            }, {
                xtype:      'textfield',
                itemId:     'proxyHttpsTo',
                fieldLabel: _S('SYSTEMTWEAKS', 'LABEL_PROXY_TO'),
                labelWidth: lw,
                width:      440,
                emptyText:  'e.g. https://127.0.0.1:9090',
                value:      get('https_proxy_to', ''),
                validator:  function (v) { return urlRe.test(Ext.String.trim(v)) || _S('SYSTEMTWEAKS', 'ERR_INVALID_URL'); },
                listeners:  { change: update }
            }, {
                xtype:      'checkbox',
                itemId:     'proxyHttpsVerify',
                fieldLabel: ' ',
                labelSeparator: '',
                labelWidth: lw,
                boxLabel:   _S('SYSTEMTWEAKS', 'LABEL_TLS_VERIFY'),
                checked:    get('https_verify', false)
            }],
            fbar: [{
                text:    _S('COMMON', 'OK'),
                handler: function () {
                    var hostF   = popup.down('#proxyHost'),
                        httpF   = popup.down('#proxyHttp'),
                        httpToF = popup.down('#proxyHttpTo'),
                        httpsF  = popup.down('#proxyHttps'),
                        httpsToF = popup.down('#proxyHttpsTo'),
                        host    = Ext.String.trim(hostF.getValue()),
                        http    = httpF.getValue(),
                        httpTo  = Ext.String.trim(httpToF.getValue()),
                        https   = httpsF.getValue(),
                        httpsTo = Ext.String.trim(httpsToF.getValue());

                    // Disabled fields are not validated
                    var valid = hostF.validate();
                    valid = httpToF.validate() && valid;
                    valid = httpsToF.validate() && valid;
                    if (!valid) { return; }
                    if (http === 'redirect' && !https) { httpF.markInvalid(_S('SYSTEMTWEAKS', 'ERR_REDIRECT_HTTPS')); return; }
                    if (http === 'none' && !https)     { httpF.markInvalid(_S('SYSTEMTWEAKS', 'ERR_HTTP_OR_HTTPS')); return; }

                    var duplicate = store.findBy(function (r) { return r !== record && r.get('host') === host; }) !== -1;
                    if (duplicate) { hostF.markInvalid(_S('SYSTEMTWEAKS', 'ERR_HOST_EXISTS')); return; }

                    // Saved and applied with the Apply button
                    var values = {
                        host:           host,
                        enabled:        !!popup.down('#proxyEnabled').getValue(),
                        http:           http,
                        http_proxy_to:  http === 'proxy' ? httpTo : '',
                        https:          !!https,
                        https_proxy_to: https ? httpsTo : '',
                        https_verify:   !!popup.down('#proxyHttpsVerify').getValue()
                    };
                    if (record) { record.set(values); } else { store.add(values); }
                    popup.close();
                }
            }, {
                text:    _S('COMMON', 'CANCEL'),
                handler: function () { popup.close(); }
            }]
        });
        popup.show();
        update();
    },

    renderWebCenterTab: function (tabPanel) {
        var fn = this;

        tabPanel.add(Ext.create('Ext.panel.Panel', {
            title:  _S('SYSTEMTWEAKS', 'TAB_GENERAL'),
            height: '100%',
            cls:    'as-page-panel app-cappysan-system-tweaks',
            border: false,
            items:  [fn.webCenterLinkConfig('WEBCENTER_REQUIRED')]
        }));
    },

    webCenterLinkConfig: function (textKey) {
        var fn = this;

        // Same as the "View Network Settings" link of the DNS tab
        return {
            xtype:  'box',
            autoEl: { tag: 'div' },
            style:  'margin: 4px 0 6px 0;',
            html:   '<a href="#" class="persistence-settings-link">' + _S('SYSTEMTWEAKS', textKey) + '</a>',
            listeners: {
                render: function (box) {
                    box.el.on('click', function (e) {
                        e.preventDefault();
                        fn.openWebCenter();
                    }, null, { delegate: 'a' });
                }
            }
        };
    },

    // Same call as the "View Network Settings" link of the DNS tab
    openWebCenter: function () {
        AS.ARC.core.openApp('app-webCenter');
    },

    nginxStatusHtml: function (uptime) {
        var up = (typeof uptime === 'number' && uptime >= 0);
        return AS.ARC.util.fontToBold(_S('SYSTEMTWEAKS', 'LABEL_NGINX_UPTIME')) + ' ' +
               (up ? '<span style="color:#2e7d32;font-weight:bold;">' + this.formatDuration(uptime) + '</span>'
                   : '<span style="color:#c62828;font-weight:bold;">' + _S('SYSTEMTWEAKS', 'STATUS_DOWN') + '</span>');
    },

    startNginxStatus: function () {
        var fn = this;
        fn.stopNginxStatus();
        fn._nginxStatusTimer = setInterval(function () { fn.pollNginxStatus(); }, 3000);
    },

    stopNginxStatus: function () {
        var fn = this;
        if (fn._nginxStatusTimer) {
            clearInterval(fn._nginxStatusTimer);
            fn._nginxStatusTimer = null;
        }
    },

    pollNginxStatus: function () {
        var fn  = this,
            box = (fn.win && !fn.win.isDestroyed) ? fn.win.down('#nginxStatus') : null;

        // Tab changed or window closed
        if (!box) { fn.stopNginxStatus(); return; }

        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'nginx-status' }),
            method: 'post',
            success: function (json) {
                var b = (fn.win && !fn.win.isDestroyed) ? fn.win.down('#nginxStatus') : null;
                if (b) { b.update(fn.nginxStatusHtml(json.nginx_uptime)); }
            },
            failure: function () {}
        });
    },

    /* ── Status tip ─────────────────────────────────────────────────────── */
    // Same field, icons, texts and animation as the ADM applications, cf: AS.ARC.statusTip
    statusTipConfig: function () {
        return { xtype: 'displayfield', itemId: 'statusTip', width: 350, hidden: true, value: '' };
    },

    showStatusTip: function (kind) {
        var fn       = this,
            tabPanel = (fn.win && !fn.win.isDestroyed) ? fn.win.down('#tabPanel') : null,
            page     = tabPanel ? tabPanel.getActiveTab() : null,
            field    = page ? page.down('#statusTip') : null,
            icon, text;

        if (!field || !field.el) { return; }

        if (kind === 'unchanged') {
            // AS.ARC.statusTip.showSetNotChange
            icon = '<img style="margin-right:8px;" src="resources/images/icons/' + AS.ARC.util.fixDc('alert.png') + '" alt="" >';
            text = '<span>' + _S('COMMON', 'SETTING_NO_CHANGE') + '</span>';
        } else {
            // AS.ARC.statusTip.showApply
            icon = '<img style="margin-right:8px;" src="resources/images/icons/common_16x16/' + AS.ARC.util.fixDc('common-icon_16X16_status_tip_ok.png') + '" alt="" >';
            text = '<span>' + _S('COMMON', 'APPLY_CHANGE') + '</span>';
        }

        // AS.ARC.statusTip.showMsgAfterApply
        if (fn._tipTimer) { clearTimeout(fn._tipTimer); }
        field.hide();
        field.setValue(icon + ' ' + text);
        field.el.fadeIn({ useDisplay: true });
        field.show();
        fn._tipTimer = setTimeout(function () {
            if (field.el && !field.isDestroyed) { field.el.fadeOut({ useDisplay: false }); }
            fn._tipTimer = null;
        }, 5000);
    },

    /* ── Unsaved settings ───────────────────────────────────────────────── */
    // Same confirmation as the ADM applications, cf: AS.ARC.fnTabPanel.onDataConfirm
    confirmLeave: function (onYes) {
        var fn = this,
            popup;

        popup = Ext.create('AS.ARC.msgWindow', {
            parentWin: fn.win,
            title:     _S('COMMON', 'CONFIRMATION'),
            width:     400,
            height:    200,
            iconType:  'question',
            asItems:   [{ xtype: 'displayfield', value: _S('COMMON', 'CONFIRM_SETTING_MODIFY') }],
            fbar: [{
                text:    _S('COMMON', 'YES'),
                handler: function () { popup.close(); onYes(); }
            }, {
                text:    _S('COMMON', 'NO'),
                handler: function () { popup.close(); }
            }]
        });
        popup.show();
    },

    activePageChanged: function () {
        var fn       = this,
            tabPanel = (fn.win && !fn.win.isDestroyed) ? fn.win.down('#tabPanel') : null,
            page     = tabPanel ? tabPanel.getActiveTab() : null;
        return page ? fn.pageChanged(page) : false;
    },

    // Settings of the page differ from the ones loaded
    pageChanged: function (page) {
        var fn = this;
        if (page.down('#dnsOverride'))     { return fn.dnsChanged(); }
        if (page.down('#hostsGrid'))       { return fn.hostsChanged(); }
        if (page.down('#dockerLogDriver')) { return fn.dockerChanged(); }
        if (page.down('#proxiesGrid'))     { return fn.webcenterChanged(); }
        return false;
    },

    dnsChanged: function () {
        var fn       = this,
            override = fn.win.down('#dnsOverride'),
            search   = fn.win.down('#dnsSearch'),
            options  = fn.win.down('#dnsOptions'),
            json     = fn._dnsJson || {};
        if (!override || !search || !options) { return false; }
        return !(!!override.getValue() === (json.override === true) &&
                 fn.cleanDnsList(search.getValue())  === fn.cleanDnsList(json.search) &&
                 fn.cleanDnsList(options.getValue()) === fn.cleanDnsList(json.options));
    },

    hostsLines: function () {
        var grid  = this.win.down('#hostsGrid'),
            lines = [];
        if (!grid) { return null; }
        grid.getStore().each(function (rec) {
            var ip   = Ext.String.trim(rec.get('ip')),
                host = Ext.String.trim(rec.get('host'));
            if (ip && host) { lines.push(ip + '\t' + host); }
        });
        return lines;
    },

    normalizeHosts: function (text) {
        return Ext.Array.filter(Ext.Array.map(String(text || '').split('\n'), function (l) {
            return Ext.String.trim(l.split('#')[0]).split(/\s+/).join(' ');
        }), function (l) { return l !== ''; }).join('\n');
    },

    hostsChanged: function () {
        var fn    = this,
            lines = fn.hostsLines();
        if (lines === null) { return false; }
        return fn.normalizeHosts(lines.join('\n')) !== fn.normalizeHosts((fn._hostsJson || {}).content);
    },

    // daemon.json settings of the Docker tab, the empty fields use their defaults
    dockerConfig: function () {
        var fn          = this,
            logDriver   = fn.win.down('#dockerLogDriver'),
            maxSizeNum  = fn.win.down('#dockerMaxSizeNum'),
            maxSizeUnit = fn.win.down('#dockerMaxSizeUnit'),
            maxFile     = fn.win.down('#dockerMaxFile'),
            liveRestore = fn.win.down('#dockerLiveRestore'),
            metricsEnabled = fn.win.down('#dockerMetricsEnabled'),
            metrics     = fn.win.down('#dockerMetrics'),
            cfg         = {};

        if (!logDriver) { return null; }
        if (logDriver.getValue() !== 'default') {
            var sizeNum = (maxSizeNum.getValue() !== null && maxSizeNum.getValue() !== '') ? maxSizeNum.getValue() : 256;
            var fileNum = (maxFile.getValue()    !== null && maxFile.getValue()    !== '') ? maxFile.getValue()    : 7;
            cfg['log-driver'] = logDriver.getValue();
            cfg['log-opts'] = {
                'max-size': String(parseInt(sizeNum, 10)) + maxSizeUnit.getValue(),
                'max-file': String(parseInt(fileNum, 10))
            };
        }
        if (liveRestore.getValue()) { cfg['live-restore'] = true; }
        if (metricsEnabled && metricsEnabled.getValue()) {
            var metricsVal = metrics ? Ext.String.trim(metrics.getValue()) : '';
            cfg['metrics-addr'] = metricsVal || '0.0.0.0:9323';
        }
        return cfg;
    },

    dockerChanged: function () {
        var fn  = this,
            cfg = fn.dockerConfig(),
            current;
        if (cfg === null) { return false; }
        try { current = JSON.parse((fn._dockerJson || {}).content || '{}') || {}; } catch (e) { return true; }
        return fn.canonicalJson(current) !== fn.canonicalJson(cfg);
    },

    // Same JSON whatever the key order
    canonicalJson: function (value) {
        var fn = this;
        if (Ext.isArray(value)) {
            return '[' + Ext.Array.map(value, function (v) { return fn.canonicalJson(v); }).join(',') + ']';
        }
        if (value !== null && typeof value === 'object') {
            return '{' + Ext.Array.map(Ext.Object.getKeys(value).sort(), function (k) {
                return JSON.stringify(k) + ':' + fn.canonicalJson(value[k]);
            }).join(',') + '}';
        }
        return JSON.stringify(value);
    },

    /* ── DNS tab ────────────────────────────────────────────────────────── */
    renderDnsTab: function (cardPanel, json) {
        var fn         = this,
            layoutCfg  = (AS.ARC.config && AS.ARC.config.layout) || {},
            // Same label width as the official ADM applications
            labelWidth = (layoutCfg.indentWidth || 0) + (layoutCfg.labelWidthSmall || 120);

        fn._dnsJson = json;

        cardPanel.add(Ext.create('Ext.panel.Panel', {
            title:  _S('SYSTEMTWEAKS', 'TAB_DNS'),
            height: '100%',
            cls:    'as-page-panel app-cappysan-system-tweaks',
            border: false,
            layout: 'anchor',
            defaults: { anchor: '100%' },
            items: [{
                xtype:    'fieldset',
                title:    _S('SYSTEMTWEAKS', 'SECTION_GLOBAL'),
                defaults: { labelWidth: labelWidth, anchor: '100%', msgTarget: AS.ARC.config.msgTarget },
                items: [{
                    xtype:     'checkbox',
                    itemId:    'dnsOverride',
                    boxLabel:  _S('SYSTEMTWEAKS', 'LABEL_OVERRIDE_DNS'),
                    checked:   json.override === true,
                    listeners: { change: function () { fn.updateDnsPreview(); } }
                }, {
                    xtype:      'textfield',
                    fieldLabel: _S('SYSTEMTWEAKS', 'LABEL_SEARCH'),
                    itemId:     'dnsSearch',
                    emptyText:  'e.g. example.com',
                    value:      json.search || '',
                    listeners:  { change: function () { fn.updateDnsPreview(); } }
                }, {
                    xtype:      'textfield',
                    fieldLabel: _S('SYSTEMTWEAKS', 'LABEL_OPTIONS'),
                    itemId:     'dnsOptions',
                    emptyText:  'e.g. ndots:2 timeout:1',
                    value:      json.options || '',
                    listeners:  { change: function () { fn.updateDnsPreview(); } }
                }, {
                    xtype:   'box',
                    autoEl:  { tag: 'div' },
                    style:   'margin: 4px 0 6px ' + (labelWidth + 5) + 'px;',
                    html:    '<a href="#" class="persistence-settings-link">' + _S('SYSTEMTWEAKS', 'LINK_NETWORK_SETTINGS') + '</a>',
                    listeners: {
                        render: function (box) {
                            box.el.on('click', function (e) {
                                e.preventDefault();
                                AS.ARC.core.openApp('app-settings', 'network');
                            }, null, { delegate: 'a' });
                        }
                    }
                }]
            }, {
                xtype:    'fieldset',
                title:    _S('SYSTEMTWEAKS', 'SECTION_RESULT'),
                defaults: { anchor: '100%' },
                items: [{
                    xtype: 'displayfield',
                    value: 'Contents of <a href="' + AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'download', file: 'resolv.conf' }) + '" download="resolv.conf">/etc/resolv.conf</a>:'
                }, {
                    xtype:      'textarea',
                    itemId:     'dnsPreview',
                    anchor:     '100%',
                    height:     140,
                    readOnly:   true,
                    cls:        'persistence-conf-view persistence-readonly-area',
                    value:      json.system_content || ''
                }]
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    fn.statusTipConfig(),
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        text:    _S('COMMON', 'APPLY'),
                        handler: function () { fn.saveDnsTab(); }
                    }
                ]
            }]
        }));
    },

    cleanDnsList: function (value) {
        return Ext.String.trim(String(value || '').replace(/[,;]/g, ' ').replace(/\s+/g, ' '));
    },

    updateDnsPreview: function () {
        var fn       = this,
            override = fn.win.down('#dnsOverride'),
            search   = fn.win.down('#dnsSearch'),
            options  = fn.win.down('#dnsOptions'),
            preview  = fn.win.down('#dnsPreview');

        if (!override || !search || !options || !preview) { return; }

        var json = fn._dnsJson || {};

        var lines      = [],
            searchVal  = fn.cleanDnsList(search.getValue()),
            optionsVal = fn.cleanDnsList(options.getValue());

        if (searchVal)  { lines.push('search '  + searchVal); }
        if (optionsVal) { lines.push('options ' + optionsVal); }

        // Not overridden: the file generated by ADM, with the search and options lines
        // added or replaced (cf: tweaks.merge)
        if (!override.getValue()) {
            Ext.each(String(json.default_content || '').replace(/\n$/, '').split('\n'), function (line) {
                var word = (Ext.String.trim(line).split(/\s+/))[0];
                if (searchVal && (word === 'search' || word === 'domain')) { return; }
                if (optionsVal && word === 'options') { return; }
                lines.push(line);
            });
            preview.setValue(lines.join('\n'));
            return;
        }

        Ext.each(json.nameservers || [], function (ns) { lines.push('nameserver ' + ns); });

        preview.setValue(lines.join('\n'));
    },

    saveDnsTab: function () {
        var fn       = this,
            override = fn.win.down('#dnsOverride'),
            search   = fn.win.down('#dnsSearch'),
            options  = fn.win.down('#dnsOptions');

        if (!fn.dnsChanged()) {
            fn.showStatusTip('unchanged');
            return;
        }

        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'set', tab: 'dns' }),
            method: 'post',
            params: {
                override: (override && override.getValue()) ? '1' : '0',
                search:   search  ? fn.cleanDnsList(search.getValue())  : '',
                options:  options ? fn.cleanDnsList(options.getValue()) : ''
            },
            success: function () {
                fn.win.el.unmask();
                fn._pendingTip = 'applied';
                fn.switchTab('dns');
            },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    /* ── Docker tab ─────────────────────────────────────────────────────── */
    renderDockerTab: function (cardPanel, json) {
        var fn  = this,
            cfg = {};

        fn._dockerJson = json;

        // Parse existing daemon.json content; empty content becomes {}
        var rawContent = json.content || '';
        if (Ext.String.trim(rawContent) === '') {
            cfg = {};
        } else {
            try { cfg = Ext.decode(rawContent); } catch (e) { cfg = {}; }
        }

        var logOpts     = cfg['log-opts'] || {};
        var lw          = 160;
        var currentDriver = cfg['log-driver'] || 'default';

        cardPanel.add(Ext.create('Ext.panel.Panel', {
            title:  _S('SYSTEMTWEAKS', 'TAB_DOCKER'),
            height: '100%',
            cls:    'as-page-panel app-cappysan-system-tweaks',
            border: false,
            layout: 'anchor',
            defaults: { anchor: '100%' },
            items: [{
                xtype:  'box',
                itemId: 'dockerStatus',
                style:  'margin: 0 0 10px 0;',
                html:   fn.dockerStatusHtml(json.docker_uptime, json.docker_state)
            }, {
                xtype:    'fieldset',
                title:    _S('SYSTEMTWEAKS', 'SECTION_GLOBAL'),
                defaults: { anchor: '100%', msgTarget: AS.ARC.config.msgTarget },
                items: [{
                    xtype:      'combo',
                    fieldLabel: AS.ARC.util.fontToBold('log-driver'),
                    labelWidth: lw,
                    itemId:     'dockerLogDriver',
                    store:      ['default', 'local', 'json-file'],
                    editable:   false,
                    value:      currentDriver,
                    anchor:     '100%',
                    listeners: {
                        change: function (combo, newVal) {
                            var fset      = combo.up('fieldset'),
                                sizeRow   = fset.down('#dockerMaxSizeRow'),
                                fileField = fset.down('#dockerMaxFile');
                            var show = (newVal !== 'default');
                            if (sizeRow)   { sizeRow.setVisible(show); }
                            if (fileField) { fileField.setVisible(show); }
                            fn.updateDockerPreview();
                        }
                    }
                }, {
                    // fieldcontainer: same label and input alignment as the other fields
                    xtype:      'fieldcontainer',
                    itemId:     'dockerMaxSizeRow',
                    fieldLabel: AS.ARC.util.fontToBold('log-opts.max-size'),
                    labelWidth: lw,
                    layout:     'hbox',
                    anchor:     '100%',
                    hidden:     currentDriver === 'default',
                    items: [{
                        xtype:         'numberfield',
                        itemId:        'dockerMaxSizeNum',
                        minValue:      0,
                        flex:          1,
                        allowDecimals: false,
                        emptyText:     'e.g. 256',
                        value:         (function() {
                            var v = logOpts['max-size'] || '';
                            return parseInt(v, 10) || undefined;
                        }()),
                        listeners: { change: function () { fn.updateDockerPreview(); } }
                    }, {
                        xtype:    'combo',
                        itemId:   'dockerMaxSizeUnit',
                        store:    ['m', 'g'],
                        editable: false,
                        width:    55,
                        value:    (function() {
                            var v = logOpts['max-size'] || '';
                            return v && v.slice(-1) === 'g' ? 'g' : 'm';
                        }()),
                        listeners: { change: function () { fn.updateDockerPreview(); } }
                    }]
                }, {
                    xtype:      'numberfield',
                    fieldLabel: AS.ARC.util.fontToBold('log-opts.max-file'),
                    labelWidth: lw,
                    itemId:     'dockerMaxFile',
                    minValue:   1,
                    maxValue:   30,
                    emptyText:  'e.g. 7',
                    value:      parseInt(logOpts['max-file'], 10) || undefined,
                    anchor:     '100%',
                    hidden:     currentDriver === 'default',
                    listeners: { change: function () { fn.updateDockerPreview(); } }
                }, {
                    xtype:      'checkboxfield',
                    fieldLabel: AS.ARC.util.fontToBold('live-restore'),
                    labelWidth: lw,
                    itemId:     'dockerLiveRestore',
                    anchor:     '100%',
                    checked:    cfg['live-restore'] === true,
                    listeners: { change: function () { fn.updateDockerPreview(); } }
                }, {
                    xtype:      'fieldcontainer',
                    fieldLabel: AS.ARC.util.fontToBold('metrics-addr'),
                    labelWidth: lw,
                    anchor:     '100%',
                    layout:     'hbox',
                    items: [{
                        xtype:      'checkboxfield',
                        itemId:     'dockerMetricsEnabled',
                        checked:    !!cfg['metrics-addr'],
                        listeners: {
                            change: function (cb, checked) {
                                var f = cb.up('container').down('#dockerMetrics');
                                if (f) { f.setDisabled(!checked); }
                                fn.updateDockerPreview();
                            }
                        }
                    }, {
                        xtype:      'textfield',
                        itemId:     'dockerMetrics',
                        flex:       1,
                        emptyText:  'e.g. 0.0.0.0:9323',
                        disabled:   !cfg['metrics-addr'],
                        style:      'margin-left:4px;',
                        listeners: {
                            afterrender: function (f) {
                                if (cfg['metrics-addr']) { f.setValue(cfg['metrics-addr']); }
                            },
                            change: function () { fn.updateDockerPreview(); }
                        }
                    }, {
                        xtype:   'button',
                        text:    'default',
                        style:   'margin-left:4px;',
                        handler: function () {
                            var f = this.up('container').down('#dockerMetrics');
                            if (f) { f.setValue('0.0.0.0:9323'); }
                            fn.updateDockerPreview();
                        }
                    }]
                }]
            }, {
                xtype:    'fieldset',
                title:    _S('SYSTEMTWEAKS', 'SECTION_RESULT'),
                defaults: { anchor: '100%' },
                items: [{
                    xtype: 'displayfield',
                    value: 'Contents of <a href="' + AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'download', file: 'daemon.json' }) + '" download="daemon.json">/etc/docker/daemon.json</a>:'
                }, {
                    xtype:      'textarea',
                    itemId:     'dockerPreview',
                    anchor:     '100%',
                    height:     140,
                    readOnly:   true,
                    cls:        'persistence-conf-view persistence-readonly-area',
                    value:      json.content || ''
                }]
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    fn.statusTipConfig(),
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        text:    _S('COMMON', 'APPLY'),
                        handler: function () { fn.saveDockerTab(); }
                    }
                ]
            }]
        }));
    },

    // Docker restart after Apply: it is slow, a popup shows its progress until Docker
    // is started again
    restartDocker: function () {
        var fn = this,
            popup, timer,
            started = Date.now();

        popup = Ext.create('AS.ARC.msgWindow', {
            parentWin: fn.win,
            title:     _S('SYSTEMTWEAKS', 'TAB_DOCKER'),
            width:     400,
            height:    180,
            iconType:  'info',
            closable:  false,
            asItems:   [{ xtype: 'displayfield', itemId: 'dockerRestartMsg', value: fn.dockerStateHtml('stopping') }],
            fbar:      []
        });
        popup.show();

        var finish = function () {
            clearInterval(timer);
            if (!popup.isDestroyed) { popup.close(); }
            if (fn.win && !fn.win.isDestroyed) {
                fn._pendingTip = 'applied';
                fn.switchTab('docker');
            }
        };

        var poll = function () {
            AS.ARC.ajax({
                url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'docker-status' }),
                method: 'post',
                success: function (json) {
                    var msg = popup.isDestroyed ? null : popup.down('#dockerRestartMsg');
                    if (json.docker_state) {
                        if (msg) { msg.setValue(fn.dockerStateHtml(json.docker_state)); }
                    } else {
                        finish();
                    }
                },
                failure: function () {}
            });
            // Safety limit: the popup closes after 2 minutes
            if (Date.now() - started > 120000) { finish(); }
        };

        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'restart-docker' }),
            method: 'post',
            success: function () { timer = setInterval(poll, 2000); },
            failure: function (json) {
                if (!popup.isDestroyed) { popup.close(); }
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    dockerStateHtml: function (state) {
        return '<span style="color:#ef6c00;font-weight:bold;">' +
               _S('SYSTEMTWEAKS', state === 'starting' ? 'STATUS_DOCKER_STARTING' : 'STATUS_DOCKER_STOPPING') + '</span>';
    },

    dockerStatusHtml: function (uptime, state) {
        var up    = (typeof uptime === 'number' && uptime >= 0),
            label = AS.ARC.util.fontToBold(_S('SYSTEMTWEAKS', 'LABEL_DOCKER_UPTIME')) + ' ';
        if (state) { return label + this.dockerStateHtml(state); }
        return label +
               (up ? '<span style="color:#2e7d32;font-weight:bold;">' + this.formatDuration(uptime) + '</span>'
                   : '<span style="color:#c62828;font-weight:bold;">' + _S('SYSTEMTWEAKS', 'STATUS_DOWN') + '</span>');
    },

    formatDuration: function (seconds) {
        var units = [['day', 86400], ['hour', 3600], ['minute', 60]],
            parts = [];

        Ext.each(units, function (u) {
            var n = Math.floor(seconds / u[1]);
            seconds -= n * u[1];
            if (n > 0) { parts.push(n + ' ' + u[0] + (n > 1 ? 's' : '')); }
        });
        if (parts.length === 0) {
            parts.push(seconds + ' second' + (seconds === 1 ? '' : 's'));
        }
        return parts.join(', ');
    },

    startDockerStatus: function () {
        var fn = this;
        fn.stopDockerStatus();
        fn._dockerStatusTimer = setInterval(function () { fn.pollDockerStatus(); }, 3000);
    },

    stopDockerStatus: function () {
        var fn = this;
        if (fn._dockerStatusTimer) {
            clearInterval(fn._dockerStatusTimer);
            fn._dockerStatusTimer = null;
        }
    },

    pollDockerStatus: function () {
        var fn = this,
            box = (fn.win && !fn.win.isDestroyed) ? fn.win.down('#dockerStatus') : null;

        // Tab changed or window closed
        if (!box) { fn.stopDockerStatus(); return; }

        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'docker-status' }),
            method: 'post',
            success: function (json) {
                var b = (fn.win && !fn.win.isDestroyed) ? fn.win.down('#dockerStatus') : null;
                if (b) { b.update(fn.dockerStatusHtml(json.docker_uptime, json.docker_state)); }
            },
            failure: function () {}
        });
    },

    updateDockerPreview: function () {
        var fn          = this,
            logDriver   = fn.win.down('#dockerLogDriver'),
            maxSizeNum  = fn.win.down('#dockerMaxSizeNum'),
            maxSizeUnit = fn.win.down('#dockerMaxSizeUnit'),
            maxFile     = fn.win.down('#dockerMaxFile'),
            liveRestore = fn.win.down('#dockerLiveRestore'),
            metricsEnabled = fn.win.down('#dockerMetricsEnabled'),
            metrics     = fn.win.down('#dockerMetrics'),
            preview     = fn.win.down('#dockerPreview');

        if (!logDriver || !preview) { return; }

        var driverVal = logDriver.getValue();
        var isDefault = (driverVal === 'default');
        var cfg = {};

        if (!isDefault) {
            var sizeNum = (maxSizeNum && maxSizeNum.getValue() !== null && maxSizeNum.getValue() !== '') ? maxSizeNum.getValue() : 256;
            var fileNum = (maxFile    && maxFile.getValue()    !== null && maxFile.getValue()    !== '') ? maxFile.getValue()    : 7;
            if (sizeNum >= 1 && fileNum >= 1 && fileNum <= 30) {
                cfg['log-driver'] = driverVal;
                cfg['log-opts'] = {
                    'max-size': String(parseInt(sizeNum, 10)) + (maxSizeUnit ? maxSizeUnit.getValue() : 'm'),
                    'max-file': String(parseInt(fileNum, 10))
                };
            }
        }

        if (liveRestore && liveRestore.getValue()) { cfg['live-restore'] = true; }

        if (metricsEnabled && metricsEnabled.getValue()) {
            var metricsVal = metrics ? Ext.String.trim(metrics.getValue()) : '';
            cfg['metrics-addr'] = metricsVal || '0.0.0.0:9323';
        }

        preview.setValue(JSON.stringify(cfg, null, 2));
    },

    saveDockerTab: function () {
        var fn          = this,
            logDriver   = fn.win.down('#dockerLogDriver'),
            maxSizeNum  = fn.win.down('#dockerMaxSizeNum'),
            maxSizeUnit = fn.win.down('#dockerMaxSizeUnit'),
            maxFile     = fn.win.down('#dockerMaxFile'),
            liveRestore = fn.win.down('#dockerLiveRestore'),
            metricsEnabled = fn.win.down('#dockerMetricsEnabled'),
            metrics     = fn.win.down('#dockerMetrics');

        var driverVal = logDriver.getValue();
        var isDefault = (driverVal === 'default');
        var cfg = {};

        if (!isDefault) {
            var sizeNum = (maxSizeNum.getValue() !== null && maxSizeNum.getValue() !== '') ? maxSizeNum.getValue() : 256;
            var fileNum = (maxFile.getValue()    !== null && maxFile.getValue()    !== '') ? maxFile.getValue()    : 7;
            if (sizeNum < 1) {
                maxSizeNum.markInvalid('Must be a number >= 1');
                return;
            }
            if (fileNum < 1 || fileNum > 30) {
                maxFile.markInvalid('Must be between 1 and 30');
                return;
            }
            cfg['log-driver'] = driverVal;
            cfg['log-opts'] = {
                'max-size': String(parseInt(sizeNum, 10)) + maxSizeUnit.getValue(),
                'max-file': String(parseInt(fileNum, 10))
            };
        }

        if (liveRestore.getValue()) { cfg['live-restore'] = true; }

        if (metricsEnabled && metricsEnabled.getValue()) {
            var metricsVal = metrics ? Ext.String.trim(metrics.getValue()) : '';
            cfg['metrics-addr'] = metricsVal || '0.0.0.0:9323';
        }

        // Build daemon.json content in JS — single line to avoid CGI multiline issues
        var content = JSON.stringify(cfg);

        if (!fn.dockerChanged()) {
            fn.showStatusTip('unchanged');
            return;
        }

        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'set', tab: 'docker' }),
            method: 'post',
            params: { content: content },
            success: function () {
                fn.win.el.unmask();
                fn.restartDocker();
            },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    /* ── Hosts tab ──────────────────────────────────────────────────────── */
    renderHostsTab: function (cardPanel, json) {
        var fn   = this,
            rows = [];

        fn._hostsJson = json;

        if (json.content) {
            Ext.each(json.content.split('\n'), function (line) {
                line = Ext.String.trim(line);
                if (!line || line.charAt(0) === '#') { return; }
                var parts = line.split(/[ \t]+/);
                if (parts.length >= 2) {
                    rows.push({ ip: parts[0], host: parts.slice(1).join(' ') });
                }
            });
        }

        var store = Ext.create('Ext.data.Store', {
            fields:   ['ip', 'host'],
            data:     rows,
            listeners: {
                datachanged: function () { fn.updateHostsPreview(); },
                update:      function () { fn.updateHostsPreview(); },
                add:         function () { fn.updateHostsPreview(); },
                remove:      function () { fn.updateHostsPreview(); }
            }
        });

        var grid = Ext.create('Ext.grid.Panel', {
            itemId:          'hostsGrid',
            store:           store,
            border:          false,
            sortableColumns: false,
            height:          271,
            // Rows can be reordered by drag and drop: the order is kept in /etc/hosts
            viewConfig: {
                plugins: { ptype: 'gridviewdragdrop', dragText: _S('SYSTEMTWEAKS', 'DRAG_TEXT') },
                listeners: {
                    drop: function () { fn.updateHostsMoveButtons(); fn.updateHostsPreview(); }
                }
            },
            scroll:          'vertical',
            style: {
                border: '#BBB 1px solid'
            },
            columns: [{
                header:       _S('SYSTEMTWEAKS', 'COL_IP'),
                dataIndex:    'ip',
                menuDisabled: true,
                flex:         1
            }, {
                header:       _S('SYSTEMTWEAKS', 'COL_HOST'),
                dataIndex:    'host',
                menuDisabled: true,
                flex:         2
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'top',
                items: [{
                    text:    _S('SYSTEMTWEAKS', 'BTN_ADD'),
                    handler: function () { fn.showHostPopup('add', null, store); }
                }, {
                    text:     _S('SYSTEMTWEAKS', 'BTN_MODIFY'),
                    itemId:   'hostsModifyBtn',
                    disabled: true,
                    handler: function () {
                        var sel = grid.getSelectionModel().getSelection();
                        if (sel.length) { fn.showHostPopup('modify', sel[0], store); }
                    }
                }, {
                    text:     _S('SYSTEMTWEAKS', 'BTN_DELETE'),
                    itemId:   'hostsDeleteBtn',
                    disabled: true,
                    handler: function () {
                        var sel = grid.getSelectionModel().getSelection();
                        if (sel.length) { fn.confirmDeleteHost(sel, store); }
                    }
                }, '-', {
                    text:     _S('SYSTEMTWEAKS', 'BTN_MOVE_UP'),
                    itemId:   'hostsUpBtn',
                    disabled: true,
                    handler:  function () { fn.moveHost(-1); }
                }, {
                    text:     _S('SYSTEMTWEAKS', 'BTN_MOVE_DOWN'),
                    itemId:   'hostsDownBtn',
                    disabled: true,
                    handler:  function () { fn.moveHost(1); }
                }]
            }],
            listeners: {
                selectionchange: function (model, sel) {
                    var has = sel.length > 0;
                    grid.down('#hostsModifyBtn').setDisabled(!has);
                    grid.down('#hostsDeleteBtn').setDisabled(!has);
                    fn.updateHostsMoveButtons();
                },
                itemdblclick: function (view, rec) { fn.showHostPopup('modify', rec, store); }
            }
        });

        cardPanel.add(Ext.create('Ext.panel.Panel', {
            title:  _S('SYSTEMTWEAKS', 'TAB_HOSTS'),
            height: '100%',
            cls:    'as-page-panel app-cappysan-system-tweaks',
            border: false,
            layout:     'anchor',
            autoScroll: true,
            defaults: { anchor: '100%' },
            items: [{
                xtype:    'fieldset',
                title:    'Hosts',
                defaults: { anchor: '100%' },
                items:    [grid]
            }, {
                xtype:    'fieldset',
                title:    _S('SYSTEMTWEAKS', 'SECTION_RESULT'),
                defaults: { anchor: '100%' },
                items: [{
                    xtype: 'displayfield',
                    value: 'Contents of <a href="' + AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'download', file: 'hosts' }) + '" download="hosts">/etc/hosts</a>:'
                }, {
                    xtype:      'textarea',
                    itemId:     'hostsPreview',
                    anchor:     '100%',
                    height:     140,
                    readOnly:   true,
                    cls:        'persistence-conf-view persistence-readonly-area',
                    value:      json.system_content || ''
                }]
            }],
            dockedItems: [{
                xtype: 'toolbar',
                dock:  'bottom',
                ui:    'footer',
                items: [
                    fn.statusTipConfig(),
                    { xtype: 'component', flex: 1 },
                    {
                        xtype:   'button',
                        text:    _S('COMMON', 'APPLY'),
                        handler: function () { fn.saveHostsTab(); }
                    }
                ]
            }]
        }));
    },

    confirmDeleteHost: function (records, store) {
        var fn    = this,
            names = Ext.Array.map(records, function (r) {
                return Ext.String.htmlEncode(r.get('ip') + ' ' + r.get('host'));
            }),
            popup;

        popup = Ext.create('AS.ARC.msgWindow', {
            parentWin: fn.win,
            title:     _S('COMMON', 'WARNING'),
            width:     480,
            height:    200,
            iconType:  'warning',
            asItems: [{
                xtype: 'displayfield',
                value: Ext.String.format(_S('SYSTEMTWEAKS', 'CONFIRM_DELETE_HOST'), names.join('<br>'))
            }],
            fbar: [{
                text:    _S('SYSTEMTWEAKS', 'BTN_DELETE'),
                handler: function () { popup.close(); store.remove(records); }
            }, {
                text:    _S('COMMON', 'CANCEL'),
                handler: function () { popup.close(); }
            }]
        });
        popup.show();
    },

    showHostPopup: function (mode, record, store) {
        var fn       = this,
            isModify = (mode === 'modify');

        fn.hostPopup = Ext.create('AS.ARC.msgWindow', {
            parentWin: fn.win,
            title:     isModify ? _S('SYSTEMTWEAKS', 'POPUP_TITLE_MODIFY') : _S('SYSTEMTWEAKS', 'POPUP_TITLE_ADD'),
            width:     480,
            height:    200,
            iconType:  'info',
            asItems: [{
                xtype:      'textfield',
                fieldLabel: AS.ARC.util.fontToBold(_S('SYSTEMTWEAKS', 'LABEL_IP_ADDRESS')),
                itemId:     'popupIp',
                labelWidth: 70,
                width:      340,
                value:      isModify ? record.get('ip') : ''
            }, {
                xtype:      'textfield',
                fieldLabel: AS.ARC.util.fontToBold(_S('SYSTEMTWEAKS', 'COL_HOST')),
                itemId:     'popupHost',
                labelWidth: 70,
                width:      340,
                value:      isModify ? record.get('host') : ''
            }],
            fbar: [{
                text:    _S('COMMON', 'OK'),
                handler: function () {
                    var ipFld = fn.hostPopup.down('#popupIp'),
                        hFld  = fn.hostPopup.down('#popupHost');

                    if (!ipFld || !hFld) { return; }

                    var ip   = Ext.String.trim(ipFld.getValue()),
                        host = Ext.String.trim(hFld.getValue().replace(/[,;]/g, ' ').replace(/ {2,}/g, ' '));

                    // IPv4: dotted decimal, IPv6: colon-hex (full, compressed, mapped)
                    var ipv4Re = /^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
                    var ipv6Re = /^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/;

                    if (!ip) {
                        ipFld.markInvalid(_S('SYSTEMTWEAKS', 'ERR_INVALID_IP'));
                        return;
                    }
                    if (!ipv4Re.test(ip) && !ipv6Re.test(ip)) {
                        ipFld.markInvalid(_S('SYSTEMTWEAKS', 'ERR_INVALID_IP'));
                        return;
                    }
                    if (!host) {
                        hFld.markInvalid(_S('COMMON', 'REQUIRED'));
                        return;
                    }
                    if (ip.indexOf("'") !== -1 || ip.indexOf('"') !== -1) {
                        ipFld.markInvalid(_S('SYSTEMTWEAKS', 'ERR_NO_QUOTES'));
                        return;
                    }
                    if (host.indexOf("'") !== -1 || host.indexOf('"') !== -1) {
                        hFld.markInvalid(_S('SYSTEMTWEAKS', 'ERR_NO_QUOTES'));
                        return;
                    }

                    if (isModify) {
                        record.set('ip',   ip);
                        record.set('host', host);
                    } else {
                        store.add({ ip: ip, host: host });
                    }
                    fn.hostPopup.close();
                }
            }, {
                text:    _S('COMMON', 'CANCEL'),
                handler: function () { fn.hostPopup.close(); }
            }]
        });

        fn.hostPopup.show();
    },

    moveHost: function (delta) {
        var fn    = this,
            grid  = fn.win.down('#hostsGrid'),
            store = grid.getStore(),
            sel   = grid.getSelectionModel().getSelection();

        if (!sel.length) { return; }

        var rec = sel[0],
            idx = store.indexOf(rec),
            to  = idx + delta;

        if (to < 0 || to >= store.getCount()) { return; }

        store.remove(rec);
        store.insert(to, rec);
        grid.getSelectionModel().select(rec);
        fn.updateHostsMoveButtons();
        fn.updateHostsPreview();
    },

    updateHostsMoveButtons: function () {
        var fn   = this,
            grid = fn.win.down('#hostsGrid');

        if (!grid) { return; }

        var store = grid.getStore(),
            sel   = grid.getSelectionModel().getSelection(),
            idx   = sel.length ? store.indexOf(sel[0]) : -1;

        grid.down('#hostsUpBtn').setDisabled(idx <= 0);
        grid.down('#hostsDownBtn').setDisabled(idx < 0 || idx >= store.getCount() - 1);
    },

    updateHostsPreview: function () {
        var fn      = this,
            grid    = fn.win.down('#hostsGrid'),
            preview = fn.win.down('#hostsPreview');

        if (!grid || !preview) { return; }

        var lines = [];
        grid.getStore().each(function (rec) {
            var ip   = Ext.String.trim(rec.get('ip')),
                host = Ext.String.trim(rec.get('host'));
            if (ip && host) { lines.push(ip + '\t' + host); }
        });

        var origContent = Ext.String.trim((fn._hostsJson || {}).hosts_orig || ''),
            userContent = lines.join('\n'),
            combined    = origContent && userContent ? origContent + '\n\n' + userContent
                        : origContent || userContent;

        preview.setValue(combined);
    },

    saveHostsTab: function () {
        var fn    = this,
            grid  = fn.win.down('#hostsGrid'),
            lines = [];

        grid.getStore().each(function (rec) {
            var ip   = Ext.String.trim(rec.get('ip')),
                host = Ext.String.trim(rec.get('host'));
            if (ip && host) { lines.push(ip + '\t' + host); }
        });

        if (!fn.hostsChanged()) {
            fn.showStatusTip('unchanged');
            return;
        }

        fn.win.el.mask(_S('COMMON', 'APPLYING'));
        AS.ARC.ajax({
            url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'set', tab: 'hosts' }),
            method: 'post',
            params: { content: lines.join('\n') },
            success: function () {
                fn.win.el.unmask();
                AS.ARC.ajax({
                    url:    AS.ARC.util.getApiUrlWithSid(fn.apiUrl, { act: 'restart' }),
                    method: 'post',
                    success: function () { fn._pendingTip = 'applied'; fn.switchTab('hosts'); },
                    failure: function () { fn.switchTab('hosts'); }
                });
            },
            failure: function (json) {
                fn.win.el.unmask();
                AS.ARC.util.showMsgWindow({ 5000: _S('COMMON', 'SESSION_TIMEOUT') }, json, fn.win);
            }
        });
    },

    /* ── Layout ─────────────────────────────────────────────────────────── */
    getMainPanel: function () {
        var fn = this;

        return Ext.create('Ext.panel.Panel', {
            itemId: 'main',
            border: false,
            layout: 'border',
            items: [{
                region:   'west',
                itemId:   'westPanel',
                cls:      'as-selector-panel',
                border:   false,
                split:    true,
                width:    250,
                maxWidth: 350,
                minWidth: 64,
                layout: 'fit',
                items:  [fn.getNavGrid()]
            }, {
                region: 'center',
                xtype:  'panel',
                itemId: 'cardPanel',
                cls:    'as-function-panel',
                border: false,
                layout: 'fit'
            }]
        });
    }
});

Ext.define('AS.ARC.apps.systemtweaks.main', {
    extend:     'AS.ARC._appBase',
    appTag:     'cappysan-system-tweaks',
    title:      'System Tweaks',
    appMaxNum:  1,
    appOpenNum: 0,
    appIsReady: true,
    appWins:    [],

    createWindow: function () {
        var desktop = this.core.getDesktop(),
            app     = this;

        if ((this.appOpenNum === this.appMaxNum) || !this.appIsReady) {
            this.appWins[0].show();
            return;
        }

        this.appIsReady = false;

        var persistence = Ext.create('AS.ARC.apps.systemtweaks.core', {
            app:     this,
            desktop: desktop,
            id:      this.id + '-' + Ext.id()
        });

        persistence.win.on('render', function () {
            app.appOpenNum++;
            app.appIsReady = true;
        });

        persistence.win.on('beforeclose', function () {
            app.appOpenNum--;
            app.appIsReady = true;
            app.appWins.pop();
        });

        persistence.win.show();
        this.appWins.push(persistence.win);
        return persistence.win;
    }
});
