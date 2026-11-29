#!/usr/local/bin/python3
import os, sys, json, configparser, shutil, re, glob
from urllib.parse import parse_qs

# Settings in /usr/etc/cappysan.conf, shared with the start and stop hooks
sys.path.insert(0, '/usr/local/AppCentral/cappysan-system-tweaks/CONTROL')
import tweaks as resolv  # noqa: E402

REQUEST_METHOD = os.environ.get('REQUEST_METHOD', '')
QUERY_STRING   = os.environ.get('QUERY_STRING', '')
CONTENT_LENGTH = os.environ.get('CONTENT_LENGTH', '0')

body = ''
if REQUEST_METHOD == 'POST':
    try:
        length = int(CONTENT_LENGTH)
    except (ValueError, TypeError):
        length = 0
    if length > 0:
        body = sys.stdin.read(length)

def get_params(qs, body):
    p = {}
    for k, v in parse_qs(qs, keep_blank_values=True).items():
        p[k] = v[0]
    for k, v in parse_qs(body, keep_blank_values=True).items():
        p[k] = v[0]
    return p

params = get_params(QUERY_STRING, body)

def param(name, default=''):
    return params.get(name, default)

def respond(data):
    print('Content-Type: application/json\r\n\r\n' + json.dumps(data), end='', flush=True)

NAS_CONF = '/etc/nas.conf'
DOCKERD  = '/usr/local/AppCentral/docker-ce/bin/dockerd'
# Files that can be downloaded from the "Contents of" links
DOWNLOADS = {
    'resolv.conf': '/etc/resolv.conf',
    'daemon.json': '/etc/docker/daemon.json',
    'hosts':       '/etc/hosts',
}
DOCKER_START_STOP = '/usr/local/AppCentral/docker-ce/CONTROL/start-stop.sh'
# ASUSTOR Nginx, the package name has the version: nginx-1.18.0
NGINX_PKG         = 'nginx-1.*'
PHP_PKG           = 'php8*'


def app_installed(package):
    """Installed application: /usr/local/AppCentral/<package>, the name may be a glob pattern."""
    return bool(glob.glob('/usr/local/AppCentral/' + package))

def read_ini_value(path, section, key):
    try:
        with open(path) as f:
            raw = '[__root__]\n' + f.read()
        cp = configparser.RawConfigParser(strict=False)
        cp.read_string(raw)
        for s in cp.sections():
            if s.lower() == section.lower():
                for k, v in cp.items(s):
                    if k.lower() == key.lower():
                        return v.strip()
    except Exception:
        pass
    return ''

def ipv6_enabled():
    return read_ini_value(NAS_CONF, 'Network', 'IPv6Enable').lower() in ('yes', 'true', '1')

def docker_pid():
    for pid in os.listdir('/proc'):
        if not pid.isdigit():
            continue
        # /proc/<pid>/exe is not readable for processes of other users,
        # but /proc/<pid>/cmdline is.
        try:
            with open('/proc/{}/cmdline'.format(pid), 'rb') as f:
                argv0 = f.read().split(b'\0', 1)[0]
            if argv0.decode(errors='replace') == DOCKERD:
                return pid
        except Exception:
            pass
    return None

def nginx_uptime():
    """Seconds since the Nginx master process started, or -1 when it is not running."""
    # The master process rewrites its command line:
    #   nginx: master process /usr/local/AppCentral/nginx-1.18.0/data/sbin/nginx -c ...
    # /proc/<pid>/cmdline and /proc/<pid>/stat are readable for processes of other users.
    oldest = None
    for pid in os.listdir('/proc'):
        if not pid.isdigit():
            continue
        try:
            with open('/proc/{}/cmdline'.format(pid), 'rb') as f:
                cmdline = f.read().replace(b'\0', b' ').decode(errors='replace')
            if '/AppCentral/nginx-1.' not in cmdline:
                continue
            if not (cmdline.startswith('nginx: master') or os.path.basename(cmdline.split(' ', 1)[0]) == 'nginx'):
                continue
            with open('/proc/{}/stat'.format(pid)) as f:
                # The command name may contain spaces: split after the closing parenthesis.
                start_ticks = int(f.read().rsplit(')', 1)[1].split()[19])
            if oldest is None or start_ticks < oldest:
                oldest = start_ticks
        except Exception:
            pass
    if oldest is None:
        return -1
    try:
        with open('/proc/uptime') as f:
            sys_uptime = float(f.read().split()[0])
        return max(0, int(sys_uptime - oldest / os.sysconf('SC_CLK_TCK')))
    except Exception:
        return -1


def docker_uptime():
    """Seconds since dockerd started, or -1 when it is not running."""
    pid = docker_pid()
    if pid is None:
        return -1
    try:
        with open('/proc/{}/stat'.format(pid)) as f:
            # The command name may contain spaces: split after the closing parenthesis.
            fields = f.read().rsplit(')', 1)[1].split()
        start_ticks = int(fields[19])  # field 22: starttime, in clock ticks since boot
        with open('/proc/uptime') as f:
            sys_uptime = float(f.read().split()[0])
        return max(0, int(sys_uptime - start_ticks / os.sysconf('SC_CLK_TCK')))
    except Exception:
        return -1

def read_file(path):
    try:
        with open(path) as f:
            return f.read()
    except Exception:
        return ''


act = param('act')
tab = param('tab')
if tab not in ('dns', 'webcenter', 'docker', 'hosts'):
    tab = 'dns'

if act == 'get':

    if tab == 'dns':
        conf = resolv.read_conf()
        respond({
            'success':         True,
            'override':        conf['override'],
            'search':          conf['search'],
            'options':         conf['options'],
            'nameservers':     resolv.nameservers(),
            'default_content': resolv.default_content(),
            'system_content':  read_file('/etc/resolv.conf'),
        })

    elif tab == 'docker':
        respond({
            'success':        True,
            'content':        resolv.get_docker(),
            'docker_uptime':  docker_uptime(),
            'installed':      app_installed('docker-ce'),
        })

    elif tab == 'webcenter':
        uptime = nginx_uptime()
        respond({
            'success':   True,
            'installed':     app_installed(NGINX_PKG),
            # Web Center is active when Nginx and PHP are installed, and Nginx is running
            'webcenter':     app_installed(NGINX_PKG) and app_installed(PHP_PKG) and uptime >= 0,
            'nginx_uptime':  uptime,
            'proxies':       resolv.list_proxies(),
        })

    elif tab == 'hosts':
        content = resolv.get_hosts()
        respond({
            'success':        True,
            'active':         bool(content),
            'content':        content,
            'system_content': read_file('/etc/hosts'),
            'hosts_orig':     read_file('/etc/hosts.orig'),
        })

elif act == 'set':

    if tab == 'dns':
        clean = lambda v: re.sub(r'\s+', ' ', re.sub(r'[,;]', ' ', v)).strip()
        try:
            resolv.write_conf(param('override') in ('1', 'true', 'yes', 'on'),
                              clean(param('search')), clean(param('options')))
            resolv.apply()
            respond({'success': True})
        except Exception as e:
            respond({'success': False, 'error_code': 500, 'error_msg': str(e)})

    elif tab == 'docker':
        try:
            resolv.set_docker(param('content'))
            respond({'success': True})
        except Exception as e:
            respond({'success': False, 'error_code': 500, 'error_msg': str(e)})

    elif tab == 'hosts':
        try:
            resolv.set_hosts(param('content'))
            respond({'success': True})
        except Exception as e:
            respond({'success': False, 'error_code': 500, 'error_msg': str(e)})

elif act == 'restart':
    ret = os.system('/usr/local/AppCentral/cappysan-system-tweaks/CONTROL/start-stop.sh restart')
    respond({'success': True})

elif act == 'restart-docker':
    if not os.path.exists(DOCKER_START_STOP):
        respond({'success': False, 'error_code': 500, 'error_msg': 'docker-ce is not installed'})
        sys.exit(0)

    # Same as App Central (libappcentral.so): detached with setsid, then
    #   /bin/nice -n N /usr/bin/timeout -s KILL T <start-stop.sh> stop|start
    # with a clean environment, so nothing is tied to this CGI request.
    if os.fork() == 0:
        os.setsid()
        if os.fork() == 0:
            devnull = os.open(os.devnull, os.O_RDWR)
            for fd in (0, 1, 2):
                os.dup2(devnull, fd)
            os.closerange(3, 1024)
            os.chdir('/')
            env = {
                'PATH': '/usr/local/sbin:/usr/local/bin:/usr/builtin/sbin:/usr/builtin/bin:/usr/sbin:/usr/bin:/sbin:/bin',
                'HOME': '/root',
                'LANG': 'C',
            }
            for what in ('stop', 'start'):
                pid = os.fork()
                if pid == 0:
                    os.execve('/bin/nice', ['/bin/nice', '-n', '0', '/usr/bin/timeout', '-s', 'KILL', '300',
                                            DOCKER_START_STOP, what], env)
                os.waitpid(pid, 0)
        os._exit(0)
    os.wait()
    respond({'success': True})

elif act == 'download' and param('file') in DOWNLOADS:
    name    = param('file')
    content = read_file(DOWNLOADS[name])
    sys.stdout.write('Content-Type: text/plain\r\n'
                     'Content-Disposition: attachment; filename="{}"\r\n'
                     'Content-Length: {}\r\n\r\n'.format(name, len(content.encode())))
    sys.stdout.write(content)
    sys.stdout.flush()

elif act in ('proxy-save', 'proxy-delete'):
    try:
        if act == 'proxy-save':
            resolv.save_proxy(param('old_host').strip(), {
                'host':           param('host').strip(),
                'enabled':        param('enabled', '1') in ('1', 'true', 'yes', 'on'),
                'http':           param('http').strip(),
                'http_proxy_to':  param('http_proxy_to').strip(),
                'https':          param('https') in ('1', 'true', 'yes', 'on'),
                'https_proxy_to': param('https_proxy_to').strip(),
                'https_verify':   param('https_verify') in ('1', 'true', 'yes', 'on'),
            })
        else:
            resolv.delete_proxy(param('host').strip())
        respond({'success': True, 'proxies': resolv.list_proxies()})
    except Exception as e:
        respond({'success': False, 'error_code': 500, 'error_msg': str(e)})

elif act == 'nginx-status':
    respond({'success': True, 'nginx_uptime': nginx_uptime()})

elif act == 'docker-status':
    respond({'success': True, 'docker_uptime': docker_uptime()})

else:
    respond({'success': False, 'error_code': 400, 'error_msg': 'Unknown action: {}'.format(act)})
