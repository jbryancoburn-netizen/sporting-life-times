from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import unittest

SOURCE=Path(__file__).resolve().parents[1]
DII=('d2-mens-basketball.html','d2-womens-basketball.html','d2-team.html','d2-game.html')
class Publication(unittest.TestCase):
 def test_only_dii_basketball_owns_its_crests(self):
  with TemporaryDirectory() as tmp:
   root=Path(tmp)
   (root/'scripts').mkdir()
   script=root/'scripts'/'inject-team-crests.py'
   script.write_bytes((SOURCE/'scripts'/'inject-team-crests.py').read_bytes())
   for f in ('site-tab-icons.js','shared-team-crests.css','shared-team-crests.js'):
    (root/f).touch()
   generic='<link rel="stylesheet" href="shared-team-crests.css?v=old"><script src="shared-team-crests.js?v=old" defer></script>'
   for f in (*DII,'d2-football.html',*(f'paper-{i}.html' for i in range(130))):
    (root/f).write_text(f'<html><head>{generic if f in DII else ""}</head><body></body></html>')
   run(['python',str(script)],check=True,capture_output=True)
   run(['python',str(script),'--check'],check=True,capture_output=True)
   for f in DII:
    page=(root/f).read_text()
    self.assertNotIn('shared-team-crests',page)
    self.assertIn('site-tab-icons.js',page)
   self.assertIn('shared-team-crests.js?v=20261204watermarkguard1',(root/'d2-football.html').read_text())
