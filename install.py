"""Install or launch T3 Thread Tree from one stable Linux menu entry."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import traceback

from builder import build, run

source = Path(__file__).resolve().parent
home = Path.home()
image = home / 'Applications/T3-Code.AppImage'
data = Path(os.getenv('XDG_DATA_HOME', home / '.local/share'))
base = data / 't3-thread-tree'
desktop = data / 'applications/t3code.desktop'
handler = desktop.with_name('com.t3tools.T3Code.desktop')
backup = base / 'launchers/stock'
runtime = base / 'installer'
state = base / 'active.json'
units = Path(os.getenv('XDG_CONFIG_HOME', home / '.config')) / 'systemd/user'
watcher = 't3-thread-tree-menu'
patch_files = ('patch.mjs', 'discover.mjs', 'panel.js', 'reference.js', 'reference.mjs',
               'tree.mjs', 'builder.py')
files = (*patch_files, 'install.py')
python = '/usr/bin/python3' if Path('/usr/bin/python3').exists() else sys.executable
command = f'"{python}" "{runtime}/install.py"'
launcher = 'Exec=' + command + ' --launch %U'
local = re.compile(re.escape(str(base)) + r'/T3-Code(?:-[0-9a-f]{12,32})?/(?:AppRun|t3code)')
stock = re.compile(re.escape(str(data)) + r'/t3-nightly-\d+/squashfs-root/(?:AppRun|t3code)')


def write(path, content):
    """Publish a complete file and avoid triggering the menu watcher on no-ops."""
    if path.is_file() and path.read_text() == content:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        staged = Path(tmp) / path.name
        staged.write_text(content)
        if path.parent == desktop.parent:
            run('desktop-file-validate', staged)
        staged.replace(path)


def revision(paths):
    h = hashlib.sha256()
    for path in paths:
        with path.open('rb') as f:
            h.update(hashlib.file_digest(f, 'sha256').digest())
    return h.hexdigest()[:24]


def deploy():
    release = base / ('installer-' + revision(source / name for name in files))
    with tempfile.TemporaryDirectory(dir=base) as tmp:
        staging = Path(tmp) / 'release'
        if not release.exists():
            staging.mkdir()
            for name in files:
                shutil.copyfile(source / name, staging / name)
            staging.rename(release)
        staging.symlink_to(release)
        staging.replace(runtime)


def fingerprint():
    stat = image.stat()
    return [stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns,
            revision(source / name for name in patch_files)]


def prepare(force=False):
    try:
        previous = json.loads(state.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        previous = {}
    prior = Path(previous.get('executable', ''))
    if not image.is_file() and prior.is_file():
        return previous
    stamp = fingerprint()
    if not force and previous.get('stamp') == stamp and os.access(prior, os.X_OK) and prior.is_file():
        return previous

    # Cache unsupported builds too. A replaced image, a new patch or --update retries.
    log = base / 'install.log'
    try:
        key = revision([image] + [source / name for name in patch_files])
        executable, version = build(image, base, key)
        result = dict(stamp=stamp, executable=str(executable), version=version, mode='tree')
    except Exception as error:
        detail = getattr(error, 'stderr', None) or b''
        write(log, traceback.format_exc() + detail.decode(errors='replace')[:4096])
        if not os.access(image, os.X_OK):
            raise
        result = dict(stamp=stamp, executable=str(image), version=None, mode='stock')
        print('Could not adapt this image. Using stock T3 Code. See', log, file=sys.stderr)
    if stamp != fingerprint():
        raise RuntimeError('T3 Code changed during installation. Please retry.')
    write(state, json.dumps(result, indent=2) + '\n')
    return result


def identify(entry):
    lines = re.findall(r'^Exec=.*$', entry, re.M)
    if len(lines) != 1:
        return None, None
    line = lines[0]
    if line == launcher or re.fullmatch(
            r'Exec="[^"]+/python[.0-9]*" "' + re.escape(str(runtime / 'install.py')) + r'" --launch %U', line):
        return 'managed', line
    match = re.fullmatch(r'Exec=(?:"([^"]+)"|(\S+)) %U', line)
    if match:
        path = match[1] or match[2]
        if path == str(image) or stock.fullmatch(path):
            return 'stock', line
        if local.fullmatch(path):
            return 'local', line
    return None, line


def original(path, entry):
    kind, line = identify(entry)
    if kind == 'stock':
        return entry
    if kind == 'local':
        folder = Path(line.removeprefix('Exec=').removesuffix(' %U').strip('"')).parent.name
        old = base / 'launchers' / folder / path.name
        if old.exists() and identify(old.read_text())[0] == 'stock':
            return old.read_text()
    if (backup / path.name).exists():
        return (backup / path.name).read_text()
    return entry.replace(line, f'Exec="{image}" %U')


def menu(version=None, restore=False):
    updates = {}
    saved = backup / desktop.name
    saved_version = re.search(r'^X-AppImage-Version=(.+)$', saved.read_text(), re.M) if saved.exists() else None
    upgraded = restore and saved_version and saved_version[1] != version and image.is_file()
    for path in (desktop, handler):
        if not path.exists() and path == handler:
            continue
        entry = path.read_text() if path.exists() else (backup / path.name).read_text()
        kind, line = identify(entry)
        if not kind:
            if path == handler:
                continue
            raise ValueError('Unrecognized T3 launcher. Leaving it untouched.')
        stock_entry = original(path, entry)
        if restore:
            edited = stock_entry
            if upgraded and kind != 'stock':
                # The AppImage advanced while our shortcut stayed installed.
                edited = edited.replace(identify(edited)[1], f'Exec="{image}" %U')
                value = 'X-AppImage-Version=' + version if version else ''
                edited = re.sub(r'^X-AppImage-Version=.*$', value, edited, flags=re.M)
        else:
            write(backup / path.name, stock_entry)
            edited = entry.replace(line, launcher)
            if path == handler and 'NoDisplay=true' not in edited.splitlines():
                edited = re.sub(r'^NoDisplay=.*\n?', '', edited, flags=re.M).rstrip() + '\nNoDisplay=true\n'
            if version:
                edited = re.sub(r'^X-AppImage-Version=.*$', 'X-AppImage-Version=' + version, edited, flags=re.M)
        if entry != edited or not path.exists():
            updates[path] = (entry, edited)
    for path, (before, after) in updates.items():
        if path.exists() and path.read_text() != before:
            raise RuntimeError('Launcher changed during installation. Please retry.')
        write(path, after)
    changed = bool(updates)
    if not restore:
        for path in desktop.parent.glob('t3-thread-tree-*.desktop'):
            if (re.fullmatch(r't3-thread-tree-\d+\.desktop', path.name) and
                    not path.is_symlink() and identify(path.read_text())[0] == 'local'):
                saved = base / 'launchers/retired' / revision([path]) / path.name
                saved.parent.mkdir(parents=True, exist_ok=True)
                path.replace(saved)
                changed = True
    if changed:
        run('update-desktop-database', desktop.parent)


def watch(enable):
    """Repair overwritten desktop entries without polling or launching the app."""
    unit = units / (watcher + '.path')
    service = unit.with_suffix('.service')
    if not enable and not unit.exists():
        return
    if not shutil.which('systemctl') or subprocess.run(
            ['systemctl', '--user', 'show-environment'], stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL).returncode:
        print('No systemd user manager. Menu repair runs only at launch.')
        return
    if enable:
        write(service, f"""[Unit]
Description=Keep one T3 Code menu entry

[Service]
Type=oneshot
ExecStart={command} --sync
""")
        write(unit, f"""[Unit]
Description=Watch for T3 Code launcher changes

[Path]
PathChanged={desktop.parent}
PathChanged={desktop}
PathChanged={handler}

[Install]
WantedBy=default.target
""")
        run('systemctl', '--user', 'daemon-reload')
        run('systemctl', '--user', 'enable', '--now', unit.name)
    else:
        run('systemctl', '--user', 'disable', '--now', unit.name)
        unit.unlink()
        service.unlink(missing_ok=True)
        run('systemctl', '--user', 'daemon-reload')


def main(args):
    action = args[0] if args else '--install'
    if action not in ('--install', '--update', '--restore', '--sync', '--launch', '--status') or (
            len(args) > 1 and action != '--launch'):
        sys.exit('Usage: python install.py [--update|--restore|--status]')
    base.mkdir(mode=0o700, parents=True, exist_ok=True)
    if action == '--status':
        print(state.read_text() if state.exists() else 'Not installed')
        return
    if action == '--restore':
        if desktop.exists() and not identify(desktop.read_text())[0]:
            sys.exit('Unrecognized T3 launcher. Nothing changed.')
        watch(False)
    with (base / 'installer.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if action == '--restore':
            menu(json.loads(state.read_text())['version'] if state.exists() else None, restore=True)
            state.unlink(missing_ok=True)
            print('Stock launcher restored.')
            return
        if action == '--sync':
            if state.exists():
                menu()
            return
        if action != '--launch':
            if not desktop.exists() and not (backup / desktop.name).exists():
                sys.exit('Missing desktop entry. Install the stock T3 Code launcher first.')
            if desktop.exists() and not identify(desktop.read_text())[0]:
                sys.exit('Unrecognized T3 launcher. Nothing changed.')
            deploy()
        last_update = state.stat().st_mtime_ns if state.exists() else None
        result = prepare(force=action == '--update')
        try:
            menu(result['version'])
        except Exception:
            if action != '--launch':
                raise
            traceback.print_exc()
    if action == '--launch':
        executable = result['executable']
        for key in ('ELECTRON_RUN_AS_NODE', 'APPDIR', 'APPIMAGE'):
            os.environ.pop(key, None)
        if result['mode'] == 'stock':
            os.environ['APPIMAGE_EXTRACT_AND_RUN'] = '1'
            if last_update != state.stat().st_mtime_ns and shutil.which('notify-send'):
                subprocess.run(['notify-send', 'T3 Thread Tree',
                                'Using stock T3 Code for this update. See ' + str(base / 'install.log')])
        os.execv(executable, [executable, *args[1:]])
    else:
        watch(True)
        print('Installed', result['mode'], result['version'] or '', 'at', result['executable'])


if __name__ == '__main__':
    main(sys.argv[1:])
