"""Publish game-specific DII venue evidence without guessing or changing ratings."""
from collections import Counter
import json
import re
from urllib.parse import parse_qs, urlsplit

try:
    from .d2_game_venues import place
except ImportError:
    from d2_game_venues import place


CONFERENCES = set("""
caccathletics.org conferencecarolinas.com eccsports.org gliac.org glvcsports.com
gnacsports.com goccaa.org greatamericanconference.com greatmidwestsports.com
gscsports.org lonestarconference.org mountaineast.org northeast10.org northernsun.org
peachbeltconference.org psacsports.org rmacsports.org sunshinestateconference.com
theciaa.com themiaa.com thepacwest.com thesac.com thesiac.com
""".split())


# Manually reviewed university, tournament organizer, or authorized event hosts.
REVIEWED_FINAL_SOURCE_HOSTS = set("""
dominicanathletics.com esuhornets.com gannonsports.com goaugie.com goriverhawksgo.com
goskyhawks.com goswords.com gothunderwolves.com griffinathletics.com kingtornado.com
kwcpanthers.com lewisflyers.com lopers.com mssulions.com msumavericks.com nmuwildcats.com
ohiodominicanpanthers.com parksiderangers.com rattlerathletics.com salemtigers.com
scsuhuskies.com snhupenmen.com stjomosports.com uttylerpatriots.com warriorathletics.com
westminstergriffins.com wscwildcats.com www.flocollege.com www.flohoops.com
www.gbcathletics.com www.kovalchickcomplex.com www.udc.edu
""".split())

def secure_url(value):
    if not isinstance(value, str) or any(c in value for c in '\n\r\t'):
        return None
    try:
        url = urlsplit(value)
    except ValueError:
        return None
    return url if url.scheme == "https" and url.hostname and not url.username else None


def official_game_box(url, gender):
    if not url:
        return False
    sport = "mens-basketball" if gender == "men" else "womens-basketball"
    short_sports = {"mbb", "mbball", "basketball-men"} if gender == "men" else {
        "wbb", "wbball", "wbasket", "basketball-women"}
    if url.hostname == "www.ncaa.com":
        return bool(re.fullmatch(r"/game/[0-9]+", url.path))
    if url.hostname == "wildcats.athletics.wilmu.edu" and gender == "women":
        if re.fullmatch(r"/sports/wbkb/2026-27/boxscores/[0-9]{8}_[a-z0-9]+\.xml", url.path):
            return True
    if (re.search(r"/sports/" + sport + r"/stats/2026-(?:20)?27/", url.path) and
            re.search(r"/boxscore/[^/]+$", url.path)):
        return True
    if url.path.endswith("/boxscore.aspx"):
        params = parse_qs(url.query)
        short = params.get("path", [""])[0].lower()
        return bool(params.get("id") and short in short_sports)
    if url.hostname in CONFERENCES and url.path.endswith("/stats.aspx"):
        params = parse_qs(url.query)
        return params.get("year") == ["2026"] and params.get("path", [""])[0].lower() in short_sports
    return False


def dated_schedule(url, gender):
    if not url:
        return False
    sport = "mens-basketball" if gender == "men" else "womens-basketball"
    if "/sports/" + sport + "/schedule" in url.path:
        return True
    short_sports = {"mbb", "mbball", "basketball-men"} if gender == "men" else {
        "wbb", "wbball", "wbasket", "basketball-women"}
    q = parse_qs(url.query)
    short_path=(url.hostname in {"govalkyries.com","wnmumustangs.com"} and
                any(re.fullmatch(r"/sports/"+short+r"/schedule(?:/2026-27(?:26)?|/)?",
                                 url.path) for short in short_sports))
    return short_path or (url.path.endswith("/schedule.aspx") and (
        url.hostname in CONFERENCES or q.get("path", [""])[0].lower() in short_sports))


def exact(game, row, gender):
    if not isinstance(row, dict) or any(row.get(k) != game.get(k) for k in ("id", "date", "away", "home")):
        return None
    val = place(row.get("venue"))
    city = place(row.get("venue_city"))
    arena, sep, city_part = val.partition(" · ")
    if not sep or not city or city != city_part or arena.casefold() == city.casefold():
        return None
    url = secure_url(row.get("source_url"))
    kind = row.get("kind")
    if kind == "official_upcoming_clasico_broadcast_card":
        # The organizer's general schedule and one product slug were stale.
        # Review the exact printed title card against NCAA/school date and participants.
        approved = {'6664167': {'date': '2026-12-18',
                     'away': 'ashland',
                     'home': 'pr-bayamon',
                     'venue': 'Coliseo Guillermo Angulo · Carolina, PR',
                     'venue_city': 'Carolina, PR',
                     'source_url': 'https://puertoricocollegesportstours.vhx.tv/products/ashland-men-vs-upr-bayamon',
                     'organizer_product_title': 'Ashland Men vs UPR Bayamon - Puerto Rico College Sports Tours',
                     'corroborating_source_url': 'https://vhx.imgix.net/puertoricocollegesportsto/assets/126533a9-fe07-4396-8bd3-c8d5750872f2.png?auto=format%2Ccompress&fit=crop&h=720&w=1280',
                     'title_card_date': '2026-12-18',
                     'title_card_away': 'ashland',
                     'title_card_home': 'pr-bayamon',
                     'title_card_venue_as_printed': 'Guillermo Angulo Stadium',
                     'title_card_tip_as_printed': '1:00 PM AST',
                     'title_card_season_as_printed': 2026,
                     'title_card_sha256': '5f8468dbb55582cd4a48e7e8973519667918e277f638365301f9e3d5e963fd47',
                     'school_schedule_url': 'https://goashlandeagles.com/sports/mens-basketball/schedule/2026-27?grid=true',
                     'official_fixture_url': 'https://www.ncaa.com/game/6664167',
                     'status_as_reviewed': 'scheduled',
                     'source_role': 'neutral',
                     'source_school': 'ashland',
                     'date_as_posted': '2026-12-18'},
         '6664166': {'date': '2026-12-19',
                     'away': 'ashland',
                     'home': 'pr-rio-piedras',
                     'venue': 'Coliseo Roger Luis Mendoza · Caguas, PR',
                     'venue_city': 'Caguas, PR',
                     'source_url': 'https://puertoricocollegesportstours.vhx.tv/products/ashland-vs-upr-bayamon-men',
                     'organizer_product_title': 'Ashland vs UPR Rio Piedras (Men) - Puerto Rico College Sports Tours',
                     'corroborating_source_url': 'https://vhx.imgix.net/puertoricocollegesportsto/assets/377173a4-013b-4433-8f5f-2b1fdd9141bc.png?auto=format%2Ccompress&fit=crop&h=720&w=1280',
                     'title_card_date': '2026-12-19',
                     'title_card_away': 'ashland',
                     'title_card_home': 'pr-rio-piedras',
                     'title_card_venue_as_printed': 'Roger Mendoza Stadium',
                     'title_card_tip_as_printed': '4:00 PM AST',
                     'title_card_season_as_printed': 2026,
                     'title_card_sha256': '3dc36c90d3b4d41430deae6362448ab1d91b986f3254ce38c09c2556ab83d398',
                     'school_schedule_url': 'https://goashlandeagles.com/sports/mens-basketball/schedule/2026-27?grid=true',
                     'official_fixture_url': 'https://www.ncaa.com/game/6664166',
                     'status_as_reviewed': 'scheduled',
                     'source_role': 'neutral',
                     'source_school': 'ashland',
                     'date_as_posted': '2026-12-19'}}
        record = approved.get(game.get("id"))
        if (gender != "men" or not record or game.get("status") not in {"scheduled","live","final"} or
                game.get("neutral") is not True or game.get("source_url") != record["official_fixture_url"] or
                any(row.get(k) != expected for k, expected in record.items())):
            return None
        return "Named court on exact official Clásico broadcast card"
    if kind == "official_final_clasico_broadcast_card":
        # Reviewed event-specific cards show the exact teams, date, and venue.
        # Their scheduled times must not overwrite the published game state.
        cards = {
            "6676520": ("2026-11-13", "pr-rio-piedras", "upr-rio-piedras", 117, 57, "8274",
                        "9f241943-ea54-4a31-954d-bd06916d1d2f"),
            "6676524": ("2026-11-14", "pr-bayamon", "upr-bayamon", 110, 63, "8275",
                        "2ac42bc0-0626-4a08-8131-70fe10850775"),
        }
        ident = game.get("id")
        card = cards.get(ident)
        if not card:
            return None
        date, home, opponent, away_score, home_score, school_id, asset_id = card
        if (gender != "men" or game.get("status") != "final" or game.get("verified") is not True or
                (game["date"], game["away"], game["home"]) != (date, "walsh", home) or
                (game.get("away_score"), game.get("home_score")) != (away_score, home_score) or
                (row.get("away_score"), row.get("home_score")) != (away_score, home_score) or
                row.get("published_neutral") is not bool(game.get("neutral")) or
                row.get("fixture_result_url") != game.get("source_url") or
                row.get("fixture_result_url") != "https://www.ncaa.com/game/" + ident or
                row.get("school_result_url") !=
                f"https://athletics.walsh.edu/sports/mens-basketball/stats/2026-27/{opponent}/boxscore/{school_id}" or
                row.get("broadcast_listing_url") !=
                f"https://puertoricocollegesportstours.vhx.tv/products/walsh-university-vs-{opponent}-men" or
                not url or url.hostname != "vhx.imgix.net" or url.fragment or
                url.path != f"/puertoricocollegesportsto/assets/{asset_id}.png" or
                url.query != "auto=format%2Ccompress&fit=crop&h=720&w=1280" or
                arena != "Coliseo Roger Luis Mendoza" or city != "Caguas, PR"):
            return None
        return "Named court on exact official Clásico broadcast card"

    if kind in {"official_final_box", "official_final_recap", "official_final_event", "official_final_site_schedule"}:
        if (game.get("status") != "final" or game.get("verified") is not True or
                any(type(row.get(k)) is not int or row.get(k) != game.get(k)
                    for k in ("away_score", "home_score"))):
            return None
        if kind == "official_final_box":
            return "Official game box score" if official_game_box(url, gender) else None
        if (not url or url.hostname not in REVIEWED_FINAL_SOURCE_HOSTS or
                not row.get("fixture_result_url") or row["fixture_result_url"] != game.get("source_url") or
                not secure_url(row["fixture_result_url"]) or
                row.get("published_neutral") is not bool(game.get("neutral"))):
            return None
        return {
            "official_final_recap": "Named court on exact reviewed official game recap",
            "official_final_event": "Named court on exact reviewed tournament or event listing",
            "official_final_site_schedule": "Named court on exact reviewed official school fixture",
        }[kind]
    if game.get("status") not in {"scheduled", "live", "final"}:
        return None
    if kind == "broadcast_event":
        bcast_id = str(row.get("broadcaster_event_id") or "")
        if (not url or url.hostname != "www.flohoops.com" or not bcast_id.isdecimal()
                or not url.path.startswith(f"/events/{bcast_id}-")
                or not secure_url(row.get("facility_verification_url"))):
            return None
    elif kind == "official_dated_schedule":
        college_calendar = (url and url.hostname == "www.cn.edu"
                            and re.fullmatch(r"/event/(?:mens|womens)-basketball-(?:at|vs)-[^/]+/",url.path)
                            and url.path.startswith("/event/" + ("mens" if gender=="men" else "womens") + "-")
                            and row.get("source_school") in {"carson-newman", "carson-newman-university"}
                            and dated_schedule(secure_url(row.get("school_schedule_url")),gender))
        if not (dated_schedule(url, gender) or college_calendar):
            return None
    elif kind == "reviewed_king_named_calendar":
        womens = gender == "women"
        king = "king-university" if womens else "king"
        fixtures = ({
            "2026-12-19": ("emmanuel-university-georgia", "2:00 PM ET"),
            "2027-01-02": ("bluefield-state-university", "2:00 PM ET"),
            "2027-01-16": ("erskine-college", "2:00 PM ET"),
            "2027-02-06": ("barton-college", "2:00 PM ET"),
            "2027-02-09": ("converse-university", "5:30 PM ET"),
        } if womens else {
            "2026-12-19": ("emmanuel", "4:00 PM ET"),
            "2027-01-16": ("erskine", "4:00 PM ET"),
        })
        approved_sport = "womens-basketball" if womens else "mens-basketball-jv"
        event = ("/event/king-university-womens-basketball-home-game" if womens else
                 "/event/king-university-mens-basketball")
        if (not url or url.hostname != "events.explorebristol.com" or url.path != event
                or url.query or url.fragment or row.get("source_role") != "home"
                or row.get("source_school") != king or row.get("date_as_posted") != game["date"]
                or fixtures.get(game["date"]) != (game["away"], row.get("time_as_posted"))
                or row.get("listed_site") != "King University, SCC"
                or row.get("school_schedule_url") != f"https://kingtornado.com/sports/{approved_sport}/schedule/2026-27?grid=true"
                or row.get("conference_fixture_url") != ("https://conferencecarolinas.com/schedule.aspx?schedule="
                                                        + ("4681" if womens else "4667"))
                or row.get("facility_verification_url") != "https://kingtornado.com/facilities/student-center-complex/9"
                or arena != "Student Center Complex" or city != "Bristol, TN"):
            return None
    elif kind == "reviewed_single_site_tournament":
        if gender != "men" or row.get("date_as_posted") != game["date"]:
            return None
        # Exact reviewed editions only. One participant calendar and the
        # host's actual tournament/fixture evidence must both be retained.
        case = (game["id"], game["date"], game["away"], game["home"], row.get("source_role"))
        if case == ("6667838", "2026-12-19", "alaska-anchorage", "westmont", "home"):
            if (row.get("tournament") != "46th Tom Byron Classic"
                    or row.get("source_url") != "https://athletics.biola.edu/sports/mens-basketball/schedule/2026-27?grid=true"
                    or row.get("school_schedule_url") != "https://athletics.westmont.edu/sports/mens-basketball/schedule/2026-27?grid=true"
                    or row.get("organizer_url") != "https://westmont.ticketspice.com/copy-westmont-basketball-home-games"
                    or row.get("second_participant_venue_url") != "https://alaskananooks.com/sports/mens-basketball/schedule"
                    or row.get("facility_verification_url") != "https://athletics.westmont.edu/sports/2017/6/8/facilities.aspx"
                    or arena != "Murchison Gymnasium" or city != "Santa Barbara, CA"):
                return None
        elif case == ("6675653", "2026-12-20", "clayton-state", "southern-wesleyan", "neutral"):
            if (row.get("tournament") != "Ross Morkem Memorial / North Georgia Classic / Conference Crossover"
                    or row.get("source_url") != "https://ungathletics.com/news/2026/9/3/mens-basketball-north-georgia-mens-basketball-unveils-2026-27-schedule.aspx"
                    or row.get("school_schedule_url") != "https://claytonstatesports.com/sports/mens-basketball/schedule/2026-27?grid=true"
                    or row.get("visitor_schedule_url") != "https://swuathletics.com/sports/mens-basketball/schedule/2026-27?grid=true"
                    or row.get("organizer_url") != "https://ungathletics.com/sports/mens-basketball/schedule/2026-27?grid=true"
                    or row.get("facility_verification_url") != "https://ungathletics.com/facilities/?id=16"
                    or arena != "Lynn Cottrell Arena at the UNG Convocation Center" or city != "Dahlonega, GA"):
                return None
        else:
            return None
    elif kind == "official_dominican_doubleheader":
        expected = (("jefferson-thomas-jefferson", "dominican-ny") if gender=="men"
                    else ("thomas-jefferson-university", "dominican-university-new-york"))
        if (not url or url.hostname != "www.duny.edu" or url.query or url.fragment
                or url.path != "/events/mulligan-heller-alumni-games/"
                or row.get("date_as_posted") != "2027-01-30" or game.get("date") != "2027-01-30"
                or (game["away"],game["home"]) != expected or row.get("source_role") != "home"
                or row.get("source_school") != expected[1]
                or arena != "Hennessy Center" or city != "Orangeburg, NY"):
            return None
    elif kind == "official_nmu_doubleheader_ticket":
        school = "northern-michigan" if gender == "men" else "northern-michigan-university"
        permitted_pairs = {
            "2027-01-07": ("michigan-tech", "michigan-technological-university"),
            "2027-01-16": ("saginaw-valley-state", "saginaw-valley-state-university"),
            "2027-01-28": ("ferris-state", "ferris-state-university"),
            "2027-02-11": ("grand-valley-state", "grand-valley-state-university"),
            "2027-02-13": ("purdue-northwest", "purdue-university-northwest"),
            "2027-02-25": ("parkside-wisconsin-parkside", "university-of-wisconsin-parkside"),
            "2027-02-27": ("roosevelt", "roosevelt-university"),
        }
        edition_pair = permitted_pairs.get(game["date"])
        if (not edition_pair or game["away"] != edition_pair[0 if gender == "men" else 1]
                or not url or url.hostname != "nmu.universitytickets.com"
                or url.path != "/w/packages/PackageDetail.aspx" or url.query != "PackageNewID=204" or url.fragment
                or row.get("source_school") != school or row.get("source_role") != "home"
                or row.get("date_as_posted") != game["date"]
                or row.get("school_schedule_url") !=
                f"https://nmuwildcats.com/sports/{gender}s-basketball/schedule/2026-27?grid=true"
                or row.get("facility_verification_url") !=
                "https://nmuwildcats.com/sports/2021/8/16/information-vandament-arena.aspx"
                or arena != "Vandament Arena" or city != "Marquette, MI"):
            return None
    elif kind == "official_seosu_doubleheader":
        if (not url or url.hostname != "www.se.edu" or
                url.path not in {"/event/basketball-vs-harding-dh/",
                                 "/event/basketball-vs-arkansas-tech-dh/",
                                 "/event/basketball-vs-ouachita-baptist-dh/"} or
                row.get("source_school") != ("southeastern-oklahoma-state" if gender == "men" else
                                              "southeastern-oklahoma-state-university") or
                row.get("source_role") != "home" or row.get("date_as_posted") != game["date"] or
                arena != "Bloomer Sullivan Arena" or city != "Durant, OK"):
            return None
    elif kind == "official_winona_campus_event":
        edition_school = "winona-state" if gender == "men" else "winona-state-university"
        edition_sport = "mens" if gender == "men" else "womens"
        if (not url or url.hostname != "www.winona.edu" or url.query or url.fragment or
                not re.fullmatch(r"/about/event/wsu-" + edition_sport + r"-basketball-vs-[a-z-]+-2026/", url.path) or
                row.get("source_school") != edition_school or row.get("source_role") != "home" or
                row.get("date_as_posted") != game["date"] or
                arena != "McCown Gymnasium" or city != "Winona, MN"):
            return None
    elif kind == "official_tampa_athletics_calendar":
        edition_school = "tampa" if gender == "men" else "university-of-tampa"
        if (not url or url.hostname != "www.trumba.com" or url.query or url.fragment or
                url.path != "/events-calendar/fl/tampa/ut-events/tampa-events/ut-events-athletics" or
                row.get("source_school") != edition_school or row.get("source_role") != "home" or
                row.get("date_as_posted") != game["date"] or
                arena != "Bob Martinez Athletics Center" or city != "Tampa, FL"):
            return None
    elif kind == "official_merced_doubleheader":
        schedule = secure_url(row.get("school_schedule_url"))
        edition_school = "uc-merced" if gender == "men" else "university-of-california-merced"
        event_paths = {
            "2026-12-20": ("fresno-pacific-kv1c3m", "fresno-pacific", "fresno-pacific-university"),
            "2027-01-02": ("cal-state-domingue-podjvu", "cal-state-dominguez-hills",
                           "california-state-university-dominguez-hills"),
            "2027-02-20": ("cal-state-monterey-351v57", "cal-state-monterey-bay",
                           "california-state-university-monterey-bay"),
            "2027-02-25": ("cal-state-san-marc-d77ggx", "cal-state-san-marcos",
                           "california-state-university-san-marcos"),
        }
        event = event_paths.get(game["date"])
        if (not event or not url or url.hostname != "tickets.ucmercedbobcats.com" or url.query or url.fragment
                or url.path != "/event/mens-and-womens-basketball-vs-" + event[0]
                or game["away"] != event[1 if gender == "men" else 2]
                or not schedule or schedule.hostname != "ucmercedbobcats.com"
                or schedule.path != f"/sports/{gender}s-basketball/schedule/2026-27"
                or row.get("source_school") != edition_school or row.get("source_role") != "home"
                or row.get("date_as_posted") != game["date"]
                or row.get("facility_verification_url") !=
                "https://ucmercedbobcats.com/facilities/greg-and-cathie-hostetler-court/2"
                or arena != "Joseph Edward Gallo Recreation Center" or city != "Merced, CA"):
            return None
    elif kind == "official_utd_calendar_event":
        if (not url or url.hostname != "calendar.utdallas.edu" or
                not re.fullmatch(r"/event/comet-womensmens-basketball-[0-9]+",url.path) or
                row.get("source_school") != "university-of-texas-at-dallas" or
                row.get("source_role") != "home" or
                row.get("date_as_posted") != game["date"] or
                row.get("facility_verification_url") != "https://utdcomets.com/sports/2025/7/14/utd-activity-center.aspx" or
                arena != "UTD Activity Center (Main Gym)" or city != "Richardson, TX"):
            return None
    elif kind == "official_fayetteville_ticket_schedule":
        schedule = secure_url(row.get("official_school_schedule_url"))
        season_announcement = secure_url(row.get("official_same_season_arena_announcement"))
        if (not url or url.hostname != "fsubroncos.com" or
                url.path != "/sports/2025/11/17/basketball-ticket-information.aspx" or
                not schedule or schedule.hostname != url.hostname or not dated_schedule(schedule,gender) or
                not season_announcement or season_announcement.hostname != url.hostname or
                not season_announcement.path.startswith("/news/2026/10/5/" + ("mens" if gender=="men" else "womens") + "-basketball-") or
                row.get("source_school") != ("fayetteville-state" if gender=="men" else "fayetteville-state-university") or
                row.get("source_role") != "home" or row.get("date_as_posted") != game["date"] or
                arena != "Felton J. Capel Arena" or city != "Fayetteville, NC"):
            return None
    elif kind == "reviewed_school_ticket_event":
        alt = secure_url(row.get("sports_schedule_corroboration"))
        if (not url or not alt or not dated_schedule(alt, gender) or
                row.get("source_role") != "home" or row.get("date_as_posted") != game["date"]):
            return None
        if gender == "women" and row.get("source_school") == "northwood-university":
            if (url.hostname != "events.hometownticketing.com" or
                    url.path != "/boxoffice/northwood/entity/schools/1" or
                    not row.get("ticket_edition_proof") or
                    row.get("facility_verification_url") != "https://calendar.northwood.edu/riepma_arena_799" or
                    arena != "Riepma Arena" or city != "Midland, MI"):
                return None
        elif (gender != "men" or row.get("source_school") != "carson-newman" or
              url.hostname != "carson-newman-university-f36q.vivenushop.com" or
              url.path != "/event/mens-basketball-vs-lincoln-memorial-fbenj2" or
              alt.hostname != "lmurailsplitters.com" or arena != "Holt Fieldhouse" or
              city != "Jefferson City, TN"):
            return None
    elif kind == "official_ticket_event":
        schedule=secure_url(row.get("school_schedule_url"))
        if (not url or url.hostname!="events.hometownticketing.com"
                or url.path!="/boxoffice/shepherdrams/entity/schools/1"
                or row.get("source_school") not in {"shepherd", "shepherd-university"}
                or not schedule or schedule.hostname!="shepherdrams.com"
                or not dated_schedule(schedule,gender)
                or row.get("vendor_authority_url")!="https://shepherdrams.com/news/2026/7/24/general-shepherd-athletics-is-moving-to-hometown-ticketing.aspx"
                or row.get("facility_verification_url")!="https://shepherdrams.com/sports/2018/7/30/facilities.aspx"
                or arena!="Butcher Athletic Center" or city!="Shepherdstown, WV"):
            return None
    else:
        return None
    role = row.get("source_role")
    school = row.get("source_school")
    if role == "neutral":
        if not game.get("neutral") or school not in (game["away"], game["home"]):
            return None
    elif role not in {"home", "away"} or game.get("neutral") or game.get(role) != school:
        return None
    return {"broadcast_event": "Dated broadcast event; facility independently verified",
            "official_ticket_event": "Named venue on dated school ticket listing",
            "official_dated_schedule": "Named venue on exact official school fixture",
            "official_utd_calendar_event": "Named venue on official UT Dallas varsity event calendar",
            "official_merced_doubleheader": "Named venue on dated UC Merced Athletics doubleheader ticket",
            "reviewed_king_named_calendar": "Exact posted varsity event in the named King Student Center Complex",
            "reviewed_single_site_tournament": "Official same-edition tournament fixtures and named venue",
            "official_dominican_doubleheader": "Named court on exact Dominican University varsity doubleheader",
            "official_winona_campus_event": "Named court on official Winona State varsity event calendar",
            "official_tampa_athletics_calendar": "Named court on dated University of Tampa Athletics event calendar",
            "official_seosu_doubleheader": "Named venue on exact official Southeastern Oklahoma doubleheader",
            "official_nmu_doubleheader_ticket": "Named arena on exact Northern Michigan varsity doubleheader ticket schedule",
            "official_fayetteville_ticket_schedule": "Named court on dated Fayetteville State ticket schedule",
            "reviewed_school_ticket_event": "Named court on game-specific official school ticket listing"}[kind]


def apply_verified_venue_batch(gender, games, evidence):
    """Fill only a vacant unique fixture or supersede an explicitly reviewed bad venue."""
    applied = Counter()
    if evidence.get("season") != "2026-27":
        return {}
    paircounts = Counter((g["date"], frozenset((g["away"], g["home"]))) for g in games)
    game_ids = Counter(g["id"] for g in games)
    records = evidence.get(gender, {})
    for game in games:
        row = records.get(game["id"])
        if row is None:
            continue
        if (game_ids[game["id"]] != 1 or
                paircounts[(game["date"], frozenset((game["away"], game["home"])))] != 1):
            applied["ambiguous_fixture"] += 1
            continue
        method = exact(game, row, gender)
        if not method:
            applied["rejected"] += 1
            continue
        current = place(game.get("venue"))
        replace = place(row.get("replace_venue"))
        if "replace_venue" in row:
            corroboration = secure_url(row.get("corroborating_source_url"))
            primary = secure_url(row.get("source_url"))
            if (row["kind"] != "official_final_box" or not replace or not primary or
                    not corroboration or corroboration.hostname == primary.hostname or
                    not official_game_box(corroboration, gender) or replace == place(row["venue"])):
                applied["rejected"] += 1
                continue
            if current and current.casefold() not in {replace.casefold(), place(row["venue"]).casefold()}:
                applied["changed_since_review"] += 1
                continue
        if current and (not replace or current.casefold() == place(row["venue"]).casefold()):
            applied["already_named"] += 1
            continue
        game.update(venue=place(row["venue"]), venue_city=place(row["venue_city"]),
                    venue_source_url=row["source_url"], venue_method=method)
        proof = row.get("facility_verification_url")
        if proof:
            game["venue_facility_source_url"] = proof
        if "source_site_role" in row:
            # Preserve as a source observation only. This venue loader never
            # changes a neutral flag, a rating, or the original result record.
            game["venue_site_role_as_reported"] = row["source_site_role"]
        corroboration = row.get("corroborating_source_url")
        if secure_url(corroboration):
            game["venue_corroboration_url"] = corroboration
        if replace:
            if current:
                game["prior_venue_as_reported"] = current
        applied[row["kind"]] += 1
    return dict(applied)


def apply_reviewed_site_roles(gender, games, evidence, prior_games=()):
    """Change home advantage only after an exact, independently sourced adjudication."""
    if evidence.get("season") != "2026-27":
        return 0
    records = (evidence.get("reviewed_roles") or {}).get(gender, {})
    pairs = Counter((g["date"], frozenset((g["away"], g["home"]))) for g in games)
    fixed = 0
    for game in games:
        row = records.get(game["id"], {})
        if (row.get("neutral_evidence_status") not in {"double-explicit", "explicit-and-host", "school-and-conference"}
                or any(row.get(k) != game.get(k) for k in ("id", "date", "away", "home"))
                or pairs[(game["date"], frozenset((game["away"], game["home"])))] != 1
                or game.get("conference_game") is True):
            continue
        hosts = {url.hostname.removeprefix("www.") for url in map(secure_url, row.get("independent_sources", [])) if url}
        if len(hosts) < 2:
            continue
        if game["status"] == "final":
            if (game.get("verified") is not True or
                any(type(row.get(k)) is not int or row[k] != game.get(k) for k in ("away_score", "home_score"))):
                continue
        elif game["status"] != "scheduled" or row.get("status") != "scheduled":
            continue
        expected = place(row.get("venue"))
        actual = place(game.get("venue"))
        if row.get("require_archived_pick_clear") is True:
            # These retrospective corrections do not invalidate or silently
            # regrade a frozen pick. None of the reviewed rows has one today.
            def has_pick(candidate):
                return (candidate.get("retro_mens_pick") is not None and
                        candidate.get("date") == game["date"] and
                        {candidate.get("away"),candidate.get("home")}=={game["away"],game["home"]})
            if (not actual or not expected or has_pick(game) or any(map(has_pick,prior_games))):
                continue
        if actual and expected and expected.casefold() != actual.casefold():
            continue
        fixed += int(not game.get("neutral"))
        game.update(neutral=True, site_designation="Neutral site confirmed by independent official sources",
                    neutral_source_url=row["independent_sources"][0], neutral_source_urls=row["independent_sources"])
        if row.get("score_review_as_reviewed"):
            game["site_review_score_dispute"] = {"status":"unresolved", "details":row["score_review_as_reviewed"],
                                                "sources":row.get("score_discrepancy_sources",[])}
        # Do not guess the building even if the host/site role is confirmed.
        if not actual and not expected and row.get("venue_city"):
            game["venue_city"] = row["venue_city"]
    return fixed


def load_verified_venue_batch(path):
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))
