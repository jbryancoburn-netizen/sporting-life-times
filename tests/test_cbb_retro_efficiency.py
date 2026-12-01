import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from build_cbb_retro_efficiency import fit, possession, impact, ranks
class EfficiencyTests(unittest.TestCase):
    def test_player_split(self):
        row=["1","Test",20,2,5,3,1,2,2,12,4]
        self.assertAlmostEqual(sum(impact(row)),20+2*1.05+5*.35+3*1.25+1*1.65+2*.90-2*1.65-12*.85-4*.374)
        self.assertAlmostEqual(possession([row]),13.9)
    def test_fit(self):
        o,d,mu,e=fit(["A","B"],[("A","B",90,60,70,0)]*5)
        self.assertGreater(o["A"],o["B"])
        self.assertLess(d["A"],d["B"])
        self.assertEqual(e,0)
    def test_provisional(self):
        r=[{"games":2,"x":99},{"games":3,"x":80}]
        ranks(r,"x","rank",True)
        self.assertNotIn("rank",r[0])
        self.assertEqual(r[1]["rank"],1)
