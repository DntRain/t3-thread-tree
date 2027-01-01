"""Stage an isolated, locked Node runtime for the local T3 stdio tools."""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

source = Path(__file__).resolve().parent
home = Path.home()
base = home / '.local/share/t3-thread-tree'
os.umask(0o077)
base.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(dir=base) as staging:
    package = Path(staging) / 'server'
    package.mkdir()
    for name in ('package.json', 'package-lock.json', 'memory-server.mjs', 'memory.mjs',
                 'tree.mjs', 'reference.mjs', 'budget.mjs'):
        shutil.copy2(source / name, package / name)
    subprocess.run(['npm', 'ci', '--ignore-scripts', '--prefer-offline', '--no-fund', '--no-audit'],
                   check=True, cwd=package)
    subprocess.run(['node', 'memory-server.mjs', '--sync'], cwd=package, check=True)
    target = base / 'memory-server'
    if target.exists() and not target.is_symlink():
        raise SystemExit('Unexpected memory-server directory')
    release = Path(tempfile.mkdtemp(prefix='memory-release-', dir=base))
    package.rename(release / 'server')
    link = Path(staging) / 'current'
    link.symlink_to(release / 'server')
    link.replace(target)
    print('Installed', target / 'memory-server.mjs')
