import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from stage_desk_switch import CSS, LINKS, MARKER, add_switch, stage_desk_switch

PAGE = ('<!DOCTYPE html><html><head><title>Example</title></head>'
        '<body class="edition"><header>Edition header</header>'
        '<main><script>const config = { html: "<header>" };</script></main></body></html>')

class StageDeskSwitchTests(unittest.TestCase):
    def test_cross_links_are_static_before_the_edition_header(self):
        for name in ('sports.html', 'ncaam-slate.html', 'nba.html', 'd2-game.html',
                     'politics.html', 'politics-members.html', 'politics-house.html'):
            with self.subTest(name=name):
                result = add_switch(PAGE, name)
                self.assertEqual(result.count(MARKER), 1)
                self.assertLess(result.index(MARKER), result.index('<header>Edition header'))
                for label, href in LINKS:
                    current = ' aria-current="page"' if href == name else ""
                    self.assertIn(f'<a href="{href}"{current}>{label}</a>', result)
                self.assertIn('const config = { html: "<header>" };', result)
                self.assertEqual(add_switch(result, name), result)

    def test_skip_link_remains_before_the_switch_and_redirects_are_preserved(self):
        skip = '<a class="skip-link" href="#main">Skip to main content</a>'
        result = add_switch(PAGE.replace('<header>', skip+'<header>', 1), 'index.html')
        self.assertLess(result.index(skip), result.index(MARKER))
        redirect = PAGE.replace('</head>', '<META content="0; url=sports.html" HTTP-EQUIV="refresh"></head>')
        self.assertEqual(add_switch(redirect, 'old.html'), redirect)

    def test_cbb_header_cache_version_is_updated_not_other_scripts(self):
        a = '<script defer src="cbb-edition-navigation.js?v=old"></script>'
        b = "<script src='cbb-edition-navigation.js'></script>"
        c = '<script src="other.js?v=old"></script>'
        staged = add_switch(PAGE.replace('</head>',a+b+c+'</head>'), 'ncaam-slate.html')
        self.assertEqual(staged.count('cbb-edition-navigation.js?v=desk-switch-20261211'), 2)
        self.assertIn(c, staged)

    def test_staging_fails_closed_when_a_shared_destination_is_missing(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            with self.assertRaisesRegex(ValueError, 'Desk switch destination'):
                stage_desk_switch(root)
            (root / CSS).touch()
            for _, href in LINKS:
                (root / href).write_text(PAGE)
            (root / 'release-check.html').write_text(PAGE)
            self.assertEqual(stage_desk_switch(root), len(LINKS))
            self.assertEqual(stage_desk_switch(root), 0)
            self.assertNotIn(MARKER, (root / 'release-check.html').read_text())

if __name__ == "__main__":
    unittest.main()
