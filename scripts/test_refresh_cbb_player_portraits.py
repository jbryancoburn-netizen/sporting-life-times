import unittest
from refresh_cbb_player_portraits import school_rows,normalize,espn_candidate
class SourceFixtures(unittest.TestCase):
    page = """<title>Women's Basketball 2026–27</title>
      <img class="roster-card-item__image" src="/athletes/nunez.jpg" alt="Ari Núñez">
      <img class="roster-card-item__image" src="/default-player.png" alt="Jamie Chen">
      <img class="news" src="/game-photo.jpg" alt="Ari Núñez">
      <a href="/sports/womens-basketball/roster/cora-may/9" aria-label="Cora May jersey number 3 full bio" data-test-id="s-person-details__thumbnail-link">
        <picture><source type="image/webp" srcset="/portrait-cora.webp" data-test-id="s-image-resized__source-item--webp"></picture>
      </a><source type="image/webp" srcset="/irrelevant.webp" data-test-id="s-image-resized__source-item--webp">
      <script id="__NUXT_DATA__" type="application/json">
      [{"player":1,"photo":2,"roster_id":3,"relative_url":4,"jersey_number":8},
       {"full_name":5},{"title":6,"url":7},19,"/basketball/roster/season/2026-27/player/lea-good",
       "Lea Good","Lea Good.jpg","/good.jpg","00"]
      </script>"""
    def test_current_school_roster_only(self):
        path='https://example.edu/basketball/roster'
        self.assertEqual(school_rows(path,self.page,'men'),{})
        self.assertEqual(school_rows(path,self.page.replace('2026–27','2025–26'),'women'),{})
        self.assertEqual(school_rows(path,self.page,'women'),{
            'arinunez':[('https://example.edu/athletes/nunez.jpg',None)],
            'coramay':[('https://example.edu/portrait-cora.webp',3)],
            'leagood':[('https://example.edu/good.jpg',0)]
        })
    def test_explicit_espn_player_id(self):
        url='https://a.espncdn.com/i/headshots/mens-college-basketball/players/full/123.png'
        p={'headshot':{'href':url}}
        self.assertEqual(espn_candidate(p,'men','123'),url)
        self.assertFalse(espn_candidate(p,'men','234'))
        self.assertFalse(espn_candidate(p,'women','123'))
        self.assertEqual(normalize(" T.Á. O’Neil "), 'taoneil')
if __name__=='__main__':unittest.main()
