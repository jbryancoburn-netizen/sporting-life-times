import unittest
from scripts.refresh_d2_coaches_polls import refresh, map_schools

def table(gender, ranks):
    rows = []
    for i,r in enumerate(ranks):
        row=[str(r),f'School {i}', '8-0','400','1'] if gender=='men' else [str(r),f'School {i} (8-0)','400','1','0']
        rows.append('<tr>'+''.join(f'<td>{c}</td>' for c in row)+'</tr>')
    headline = 'Through Games NOV. 29, 2026' if gender=='men' else 'WBCA NCAA Division II Coaches’ Poll — 12/01/2026'
    return headline+'<table><tr><td>Rank</td><td>School</td><td>C</td><td>D</td><td>E</td></tr>'+''.join(rows)+'</table>'
class Poll(unittest.TestCase):
    def test_accepts_exact_top25_and_preserves_tied_ranks(self):
        simple=refresh('men', table('men',range(1,26)))
        self.assertEqual(simple['games_through'],'2026-11-29')
        t=refresh('women',table('women',[1,2,3,4,5,'6t','6t',*range(8,26)]))
        self.assertEqual([x['rank'] for x in t['rows'][5:8]],[6,6,8])
    def test_refuses_partial_or_older_tables(self):
        with self.assertRaises(ValueError): refresh('men',table('men',range(1,21)))
        with self.assertRaises(ValueError): refresh('men',table('men',range(1,26)),{'games_through':'2026-12-01'})
    def test_refuses_cross_division_identity(self):
        with self.assertRaises(ValueError): map_schools('men',[],{'division':'I','gender':'men'})
if __name__=='__main__': unittest.main()
