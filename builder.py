"""Build a verified, separate T3 AppDir without modifying a running installation."""
import json
import os
import struct
import subprocess
import tempfile
from pathlib import Path

source = Path(__file__).resolve().parent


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


def build(image, base, key):
    with tempfile.TemporaryDirectory(dir=base) as scratch:
        work = Path(scratch)
        run(image, '--appimage-extract', cwd=work, stdout=subprocess.DEVNULL)
        app = work / 'squashfs-root'
        archive = app / 'resources/app.asar'
        if not (app / 'AppRun').is_file():
            raise ValueError('Missing AppRun')
        original = inventory(archive)
        dirs = {str(Path(name).parent) for name, props in original.items() if props[1]}
        top = [d for d in dirs if not any(str(p) in dirs for p in Path(d).parents)]
        client = work / 'src'
        run('asar', 'extract', archive, client)
        run('node', source / 'patch.mjs', client, stderr=subprocess.PIPE)
        view = next(client.glob('apps/server/dist/client/assets/ChatView-*.js'))
        with view.open() as js:
            run('node', '--input-type=module', '--check', stdin=js)
        packed = work / 'app.asar'
        run('asar', 'pack', client, packed, '--unpack-dir', '{' + ','.join(top) + '}')
        new = inventory(packed)
        changed = {k for k in original.keys() | new.keys() if original.get(k) != new.get(k)}
        if changed != {str(view.relative_to(client))}:
            raise ValueError('Unexpected package changes: ' + str(sorted(changed)[:6]))
        print('Only changed module:', *changed)
        packed.replace(archive)
        run(app / 't3code', archive / 'apps/server/dist/bin.mjs', '--version',
            env={**os.environ, 'ELECTRON_RUN_AS_NODE': '1'})
        target = base / ('T3-Code-' + key)
        if target.exists():
            if inventory(target / 'resources/app.asar') != new:
                raise ValueError('Existing installation does not match the new build')
        else:
            app.rename(target)
        return target / 'AppRun', json.loads((client / 'package.json').read_text())['version']
