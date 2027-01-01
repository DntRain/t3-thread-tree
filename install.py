"""Install a version-checked local AppDir and keep the stock launcher for rollback."""
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

source = Path(__file__).resolve().parent
home = Path.home()
image = home / 'Applications/T3-Code.AppImage'
data = Path(os.getenv('XDG_DATA_HOME', home / '.local/share'))
base = data / 't3-thread-tree'
desktop = data / 'applications/t3code.desktop'
handler = desktop.with_name('com.t3tools.T3Code.desktop')
backup = base / 't3code.desktop.original'
old_exec = f'Exec={image} %U'
local_exec = re.compile(r'^Exec="' + re.escape(str(base)) + r'/T3-Code(?:-[0-9a-f]{12})?/AppRun" %U$', re.M)


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def inventory(archive):
    with archive.open('rb') as f:
        length = struct.unpack('<4I', f.read(16))[3]
        tree = json.loads(f.read(length))['files']

    def entries(folder, prefix=''):
        for name, entry in folder.items():
            path = prefix + name
            if 'files' in entry:
                yield from entries(entry['files'], path + '/')
            else:
                yield path, (entry['integrity']['hash'], entry.get('unpacked', False),
                             entry.get('executable', False))
    return dict(entries(tree))


def extracted_launcher(entry):
    pattern = r'^Exec="(' + re.escape(str(data)) + r'/t3-nightly-\d+/squashfs-root)/AppRun" %U$'
    match = re.search(pattern, entry, re.M)
    return Path(match[1]) if match else None


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').digest()


def stage_launcher(work, path, entry):
    staged = work / path.name
    staged.write_text(entry)
    run('desktop-file-validate', staged)
    return staged


def install(update=False):
    base.mkdir(mode=0o700, parents=True, exist_ok=True)
    entry = desktop.read_text()
    match = local_exec.search(entry)
    stock = extracted_launcher(entry)
    if update:
        if not stock and not match and old_exec not in entry.splitlines():
            sys.exit('Cannot verify existing installation and backup. Nothing changed.')
    elif match or old_exec not in entry.splitlines():
        sys.exit('Existing local build or custom launcher. Use --update for the tree launcher.')
    with tempfile.TemporaryDirectory(dir=base) as scratch:
        work = Path(scratch)
        run(image, '--appimage-extract', cwd=work, stdout=subprocess.DEVNULL)
        app = work / 'squashfs-root'
        archive = app / 'resources/app.asar'
        if stock and digest(stock / 'resources/app.asar') != digest(archive):
            sys.exit('The active desktop build differs from the AppImage. Nothing changed.')
        original = inventory(archive)
        dirs = {str(Path(name).parent) for name, props in original.items() if props[1]}
        top = [d for d in dirs if not any(str(p) in dirs for p in Path(d).parents)]
        client = work / 'src'
        run('asar', 'extract', archive, client)
        run('node', source / 'patch.mjs', client)
        view = next(client.glob('apps/server/dist/client/assets/ChatView-*.js'))
        with view.open() as js:
            run('node', '--input-type=module', '--check', stdin=js)
        packed = work / 'app.asar'
        run('asar', 'pack', client, packed, '--unpack-dir', '{' + ','.join(top) + '}')
        new = inventory(packed)
        changed = {k for k in original.keys() | new.keys() if original.get(k) != new.get(k)}
        if changed != {str(view.relative_to(client))}:
            sys.exit('Unexpected package changes: ' + str(sorted(changed)[:6]))
        print('Only changed module:', *changed)
        # Keep open Electron processes on their original ASAR and resources.
        build_id = new[str(view.relative_to(client))][0][:12]
        target = base / (f'T3-Code-{build_id}' if update else 'T3-Code')
        new_exec = f'Exec="{target}/AppRun" %U'
        if target.exists() and inventory(target / 'resources/app.asar') != new:
            sys.exit('An unrelated build occupies the target directory.')
        packed.replace(archive)
        run(app / 't3code', archive / 'apps/server/dist/bin.mjs', '--version',
            env={**os.environ, 'ELECTRON_RUN_AS_NODE': '1'})
        previous = Path(match[0].split('"')[1]).parent if match else stock
        old_line = match[0] if match else f'Exec="{stock}/AppRun" %U' if stock else old_exec
        updates = {desktop: (entry, entry.replace(old_line, new_exec))}
        if previous and handler.exists():
            uri = handler.read_text()
            line = f'Exec={previous}/t3code %U'
            if line in uri.splitlines():
                updates[handler] = (uri, uri.replace(line, f'Exec={target}/t3code %U'))
        staged = {path: stage_launcher(work, path, value) for path, (_, value) in updates.items()}
        if any(path.read_text() != old for path, (old, _) in updates.items()):
            sys.exit('Launcher changed during installation. Retry the update.')
        if not target.exists():
            app.rename(target)
        if previous != target:
            save = base / 'launchers' / target.name
            save.mkdir(parents=True, exist_ok=True)
            for path in updates:
                prior = base / 'launchers' / previous.name / path.name if match else None
                if prior and prior.exists():
                    shutil.copy2(prior, save / path.name)
                elif match and path == desktop and backup.exists():
                    shutil.copy2(backup, save / path.name)
                else:
                    shutil.copy2(path, save / path.name)
        for path, staged_file in staged.items():
            staged_file.replace(path)
    print('Installed in', target)


def restore():
    match = local_exec.search(desktop.read_text())
    if not match:
        sys.exit('Not the tree launcher. Leaving the entry untouched.')
    target = Path(match[0].split('"')[1]).parent
    saved = base / 'launchers' / target.name
    original = saved / desktop.name if saved.exists() else backup
    if not original.exists():
        sys.exit('Missing launcher backup.')
    if (saved / handler.name).exists() and handler.exists():
        if f'Exec={target}/t3code %U' in handler.read_text().splitlines():
            shutil.copy2(saved / handler.name, handler)
    shutil.copy2(original, desktop)
    print('Original launcher restored. Exit custom builds before removing them from', base)


if __name__ == '__main__':
    if sys.argv[1:] == ['--restore']:
        restore()
    elif sys.argv[1:] == ['--update']:
        install(update=True)
    elif len(sys.argv) == 1:
        install()
    else:
        sys.exit('Usage: python install.py [--restore|--update]')
    run('update-desktop-database', desktop.parent)
