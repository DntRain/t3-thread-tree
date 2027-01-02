"""Installer tests run entirely under a temporary home, with no user services."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


class InstallerTest(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory())) / 'test home'
        self.enterContext(patch.dict(os.environ, HOME=str(root), XDG_DATA_HOME=str(root / 'data'),
                                     XDG_CONFIG_HOME=str(root / 'config')))
        spec = importlib.util.spec_from_file_location('installer', Path(__file__).with_name('install.py'))
        app = self.app = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(app)
        self.enterContext(patch.object(app, 'watch'))
        self.build = self.enterContext(patch.object(app, 'build', side_effect=self.fake_build))
        app.image.parent.mkdir(parents=True)
        app.image.write_text('#!/bin/sh\necho stock "$@"\n')
        app.image.chmod(0o755)
        app.desktop.parent.mkdir(parents=True)
        self.stock = self.entry(app.image)
        app.desktop.write_text(self.stock)
        app.handler.write_text(self.stock + 'NoDisplay=true\n')

    def entry(self, executable):
        return f'[Desktop Entry]\nName=T3 Code (Nightly)\nType=Application\nExec="{executable}" %U\n'

    def fake_build(self, image, base, key):
        target = base / ('T3-Code-' + key) / 'AppRun'
        target.parent.mkdir(exist_ok=True)
        target.write_text('#!/bin/sh\necho tree "$@"\n')
        target.chmod(0o755)
        return target, '0.1.19-nightly.20270102.7157'

    def launch(self):
        script = self.app.runtime / 'install.py'
        return subprocess.check_output([sys.executable, script, '--launch', 't3code://test?x=1&y=2'],
                                       text=True).strip()

    def test_single_entry_repair_and_restore(self):
        app = self.app
        old = app.desktop.with_name('t3-thread-tree-7111.desktop')
        old.write_text(self.entry(app.base / 'T3-Code-012345abcdef/AppRun'))
        unrelated = app.desktop.with_name('t3-thread-tree-1000.desktop')
        unrelated.write_text(self.entry('/other/AppRun'))
        app.main([])
        self.assertFalse(old.exists())
        self.assertTrue(list((app.base / 'launchers/retired').rglob(old.name)))
        self.assertTrue(unrelated.exists())
        self.assertIn(app.launcher, app.desktop.read_text())
        self.assertIn(app.launcher, app.handler.read_text())
        self.assertIn('NoDisplay=true', app.handler.read_text())
        self.assertEqual(self.launch(), 'tree t3code://test?x=1&y=2')
        app.desktop.write_text(self.stock)
        app.main(['--sync'])
        self.assertIn(app.launcher, app.desktop.read_text())
        stamp = app.desktop.stat().st_mtime_ns
        app.main(['--sync'])
        self.assertEqual(stamp, app.desktop.stat().st_mtime_ns)
        self.build.assert_called_once()
        app.main(['--restore'])
        self.assertEqual(app.desktop.read_text(), self.stock)
        self.assertEqual(app.handler.read_text(), self.stock + 'NoDisplay=true\n')
        self.assertFalse(app.state.exists())

    def test_replaced_image_and_cached_fallback(self):
        app = self.app
        app.main([])
        first = json.loads(app.state.read_text())['executable']
        app.image.write_text(app.image.read_text() + '# incompatible\n')
        self.build.side_effect = ValueError('unknown T3 marker')
        result = app.prepare()
        self.assertEqual(result['mode'], 'stock')
        self.assertTrue(Path(first).exists())
        self.assertIn('unknown T3 marker', (app.base / 'install.log').read_text())
        self.assertEqual(self.launch(), 'stock t3code://test?x=1&y=2')
        self.assertEqual(app.prepare(), result)
        self.assertEqual(self.build.call_count, 2)
        app.image.write_text(app.image.read_text() + '# next build\n')
        self.build.side_effect = self.fake_build
        self.assertEqual(app.prepare()['mode'], 'tree')
        self.assertEqual(self.build.call_count, 3)

    def test_reject_custom_launcher(self):
        app = self.app
        custom = self.entry('/custom/T3')
        app.desktop.write_text(custom)
        with self.assertRaises(SystemExit):
            app.main([])
        self.assertEqual(app.desktop.read_text(), custom)
        self.build.assert_not_called()

    def test_concurrent_image_change_does_not_publish(self):
        app = self.app
        app.main([])
        previous = app.state.read_text()

        def racing_update(image, base, key):
            image.write_text('another update')
            return self.fake_build(image, base, key)

        self.build.side_effect = racing_update
        with self.assertRaisesRegex(RuntimeError, 'changed during installation'):
            app.prepare(force=True)
        self.assertEqual(app.state.read_text(), previous)

    def test_migrate_a_legacy_installation_and_keep_stock_backups(self):
        app = self.app
        target = app.base / 'T3-Code-012345abcdef'
        saved = app.base / 'launchers' / target.name
        saved.mkdir(parents=True)
        (saved / app.desktop.name).write_text(self.stock)
        (saved / app.handler.name).write_text(self.stock + 'NoDisplay=true\n')
        app.desktop.write_text(self.entry(target / 'AppRun'))
        app.handler.write_text(self.entry(target / 't3code') + 'NoDisplay=true\n')
        app.main([])
        # T3 re-registers its own hidden URL handler on startup.
        current = Path(json.loads(app.state.read_text())['executable']).parent
        app.handler.write_text(self.entry(current / 't3code') + 'NoDisplay=true\n')
        app.main(['--sync'])
        self.assertIn(app.launcher, app.handler.read_text())
        app.main(['--restore'])
        self.assertEqual(app.desktop.read_text(), self.stock)
        self.assertEqual(app.handler.read_text(), self.stock + 'NoDisplay=true\n')
