#!/usr/local/bin/python3
import os, sys, time, json, configparser, shutil, re, glob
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
# Restart in progress: stopping or starting, removed once Docker is started
DOCKER_STATE      = '/tmp/cappysan-system-tweaks.docker-restart'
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


def docker_state():
    """'stopping', 'starting', or '' when no restart is in progress."""
    try:
        # A restart is killed after 2 x 300 seconds (timeout -s KILL)
        if time.time() - os.path.getmtime(DOCKER_STATE) > 660:
            return ''
        with open(DOCKER_STATE) as f:
            return f.read().strip()
    except Exception:
        return ''


def write_state(state):
    try:
        if state:
            with open(DOCKER_STATE, 'w') as f:
                f.write(state)
        elif os.path.exists(DOCKER_STATE):
            os.remove(DOCKER_STATE)
    except Exception:
        pass


def install_daemon_json():
    """Same as the start and stop hooks: /etc/docker/daemon.json gets the settings, the
    original is kept in daemon.json.orig and put back when the settings are removed."""
    target, orig = '/etc/docker/daemon.json', '/etc/docker/daemon.json.orig'
    content = resolv.get_docker()
    if content:
        os.makedirs('/etc/docker', exist_ok=True)
        if not os.path.exists(target):
            open(target, 'a').close()
        if not os.path.exists(orig):
            shutil.copyfile(target, orig)
        with open(target + '.tmp', 'w') as f:
            f.write(content)
        os.replace(target + '.tmp', target)
    elif os.path.exists(orig):
        os.replace(orig, target)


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
            'docker_state':   docker_state(),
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
    # The state is written before replying, so the first status request sees it.
    try:
        install_daemon_json()
    except Exception as e:
        respond({'success': False, 'error_code': 500, 'error_msg': 'daemon.json: ' + str(e)})
        sys.exit(0)
    write_state('stopping')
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
                write_state('stopping' if what == 'stop' else 'starting')
                pid = os.fork()
                if pid == 0:
                    os.execve('/bin/nice', ['/bin/nice', '-n', '0', '/usr/bin/timeout', '-s', 'KILL', '300',
                                            DOCKER_START_STOP, what], env)
                os.waitpid(pid, 0)
            write_state('')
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

elif act == 'proxies-set':
    # All the virtual host proxies, as a JSON list, saved and applied at once
    try:
        truth = lambda v: v in (True, 1, '1', 'true', 'yes', 'on')
        resolv.save_proxies([{
            'host':           str(p.get('host', '')).strip(),
            'enabled':        truth(p.get('enabled', True)),
            'http':           str(p.get('http', '')).strip(),
            'http_proxy_to':  str(p.get('http_proxy_to', '')).strip(),
            'https':          truth(p.get('https')),
            'https_proxy_to': str(p.get('https_proxy_to', '')).strip(),
            'https_verify':   truth(p.get('https_verify')),
        } for p in json.loads(param('content') or '[]')])
        respond({'success': True, 'proxies': resolv.list_proxies()})
    except Exception as e:
        respond({'success': False, 'error_code': 500, 'error_msg': str(e)})

elif act == 'nginx-status':
    respond({'success': True, 'nginx_uptime': nginx_uptime()})

elif act == 'docker-status':
    respond({'success': True, 'docker_uptime': docker_uptime(), 'docker_state': docker_state()})

else:
    respond({'success': False, 'error_code': 400, 'error_msg': 'Unknown action: {}'.format(act)})
