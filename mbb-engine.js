/* Newspaper projections are distinct from the published Elo engine. */
(function(root){
'use strict';
const permutations=a=>a.length?a.flatMap((v,i)=>permutations(a.filter((_,j)=>i!==j)).map(p=>[v,...p])):[[]];
const regions=['East','West','South','Midwest'];
const pairs=[[1,16],[8,9],[5,12],[4,13],[6,11],[3,14],[7,10],[2,15]];
// Sites/dates: https://www.ncaa.com/news/basketball-men/article/2026-05-07/2027-march-madness-mens-ncaa-tournament-schedule-dates
const sites=[
 {city:'Pittsburgh',arena:'PPG Paints Arena',days:'March 18 & 20',fri:false,point:[40.4393,-79.9891],key:'pittsburgh'},
 {city:'Omaha',arena:'CHI Health Center Omaha',days:'March 18 & 20',fri:false,point:[41.2627,-95.9281],key:'omaha'},
 {city:'Fort Worth',arena:'Ariat Arena (formerly Dickies)',days:'March 18 & 20',fri:false,point:[32.7416,-97.3693],key:'fort-worth'},
 {city:'Spokane',arena:'Numerica Veterans Arena',days:'March 18 & 20',fri:false,point:[47.6662,-117.4231],key:'spokane'},
 {city:'Charlotte',arena:'Spectrum Center',days:'March 19 & 21',fri:true,point:[35.2251,-80.8392],key:'charlotte'},
 {city:'Minneapolis',arena:'Target Center',days:'March 19 & 21',fri:true,point:[44.9795,-93.2760],key:'minneapolis'},
 {city:'Louisville',arena:'KFC Yum! Center',days:'March 19 & 21',fri:true,point:[38.2574,-85.7538],key:'louisville'},
 {city:'Sacramento',arena:'Golden 1 Center',days:'March 19 & 21',fri:true,point:[38.5802,-121.4996],key:'sacramento'}
];
const openingSites=[
 {city:'Dayton',key:'dayton',point:[39.7356,-84.2006],host:'ncaa:609713'},
 {city:'Wichita',key:'wichita',point:[37.6821,-97.3323],host:'ncaa:609522'}
];
const regionalKeys={East:'new-york',West:'los-angeles',South:'san-antonio',Midwest:'kansas-city'};
const regionSites={East:'New York · Madison Square Garden',West:'Los Angeles · Crypto.com Arena',South:'San Antonio · Frost Bank Center',Midwest:'Kansas City · T-Mobile Center'};
// 2026–27 men's registry IDs → [NCES UNITID, campus latitude, longitude].
// IPEDS HD2024 institutional directory: https://nces.ed.gov/ipeds/datacenter/data/HD2024.zip
// LIU uses its basketball campus in Brooklyn instead of IPEDS's Brookville address:
// https://www.liuathletics.com/facilities/steinberg-wellness-center/7
const campuses=Object.freeze({
 "ncaa:609469":[123961,34.0213,-118.2842], // Southern California — Los Angeles, CA
 "ncaa:609470":[149222,37.7142,-89.2173], // Southern Ill. — Carbondale, IL
 "ncaa:609471":[149231,38.7939,-89.9978], // SIUE — Edwardsville, IL
 "ncaa:609472":[228246,32.8436,-96.7834], // SMU — Dallas, TX
 "ncaa:609473":[176372,31.3266,-89.3312], // Southern Miss. — Hattiesburg, MS
 "ncaa:609474":[160621,30.5246,-91.1901], // Southern U. — Baton Rouge, LA
 "ncaa:609475":[230603,37.6746,-113.0701], // Southern Utah — Cedar City, UT
 "ncaa:609476":[179566,37.1993,-93.2813], // Missouri St. — Springfield, MO
 "ncaa:609477":[228459,29.8889,-97.9430], // Texas St. — San Marcos, TX
 "ncaa:609478":[160658,30.2122,-92.0202], // Louisiana — Lafayette, LA
 "ncaa:609479":[243744,37.4294,-122.1674], // Stanford — Stanford, CA
 "ncaa:609480":[228431,31.6211,-94.6491], // SFA — Nacogdoches, TX
 "ncaa:609481":[196097,40.9148,-73.1205], // Stony Brook — Stony Brook, NY
 "ncaa:609482":[196413,43.0366,-76.1340], // Syracuse — Syracuse, NY
 "ncaa:609483":[216339,39.9805,-75.1569], // Temple — Philadelphia, PA
 "ncaa:609484":[221838,36.1663,-86.8283], // Tennessee St. — Nashville, TN
 "ncaa:609485":[221847,36.1748,-85.5040], // Tennessee Tech — Cookeville, TN
 "ncaa:609486":[221740,35.0475,-85.3002], // Chattanooga — Chattanooga, TN
 "ncaa:609487":[221759,35.9521,-83.9259], // Tennessee — Knoxville, TN
 "ncaa:609488":[221768,36.3403,-88.8642], // UT Martin — Martin, TN
 "ncaa:609489":[228723,30.6187,-96.3365], // Texas A&M — College Station, TX
 "ncaa:609490":[228875,32.7096,-97.3648], // TCU — Fort Worth, TX
 "ncaa:609491":[229063,29.7210,-95.3611], // Texas Southern — Houston, TX
 "ncaa:609492":[229115,33.5834,-101.8748], // Texas Tech — Lubbock, TX
 "ncaa:609493":[228769,32.7297,-97.1130], // UT Arlington — Arlington, TX
 "ncaa:609494":[228778,30.2828,-97.7383], // Texas — Austin, TX
 "ncaa:609495":[228796,31.7702,-106.5041], // UTEP — El Paso, TX
 "ncaa:609496":[229027,29.5837,-98.6207], // UTSA — San Antonio, TX
 "ncaa:609497":[206084,41.6606,-83.6147], // Toledo — Toledo, OH
 "ncaa:609498":[164076,39.3936,-76.6112], // Towson — Towson, MD
 "ncaa:609499":[102368,31.7996,-85.9580], // Troy — Troy, AL
 "ncaa:609500":[160755,29.9401,-90.1221], // Tulane — New Orleans, LA
 "ncaa:609501":[207971,36.1523,-95.9459], // Tulsa — Tulsa, OK
 "ncaa:609502":[128328,39.0110,-104.8914], // Air Force — USAF Academy, CO
 "ncaa:609503":[197036,41.3890,-73.9568], // Army West Point — West  Point, NY
 "ncaa:609504":[164155,38.9805,-76.4817], // Navy — Annapolis, MD
 "ncaa:609505":[230728,41.7407,-111.8139], // Utah St. — Logan, UT
 "ncaa:609506":[230764,40.7625,-111.8460], // Utah — Salt Lake City, UT
 "ncaa:609507":[152600,41.4622,-87.0402], // Valparaiso — Valparaiso, IN
 "ncaa:609508":[221999,36.1466,-86.8034], // Vanderbilt — Nashville, TN
 "ncaa:609509":[216597,40.0365,-75.3405], // Villanova — Villanova, PA
 "ncaa:609510":[234030,37.5496,-77.4527], // VCU — Richmond, VA
 "ncaa:609511":[234085,37.7896,-79.4371], // VMI — Lexington, VA
 "ncaa:609512":[233921,37.2290,-80.4237], // Virginia Tech — Blacksburg, VA
 "ncaa:609513":[234076,38.0357,-78.5034], // Virginia — Charlottesville, VA
 "ncaa:609514":[199847,36.1336,-80.2774], // Wake Forest — Winston-Salem, NC
 "ncaa:609515":[236939,46.7304,-117.1582], // Washington St. — Pullman, WA
 "ncaa:609516":[236948,47.6554,-122.3051], // Washington — Seattle, WA
 "ncaa:609517":[230782,41.1926,-111.9448], // Weber St. — Ogden, UT
 "ncaa:609518":[238032,39.6344,-79.9544], // West Virginia — Morgantown, WV
 "ncaa:609519":[200004,35.3090,-83.1863], // Western Caro. — Cullowhee, NC
 "ncaa:609520":[149772,40.4681,-90.6869], // Western Ill. — Macomb, IL
 "ncaa:609521":[172699,42.2822,-85.6138], // Western Mich. — Kalamazoo, MI
 "ncaa:609522":[156125,37.7189,-97.2924], // Wichita St. — Wichita, KS
 "ncaa:609523":[231624,37.2695,-76.7082], // William & Mary — Williamsburg, VA
 "ncaa:609524":[218964,34.9415,-81.0314], // Winthrop — Rock Hill, SC
 "ncaa:609525":[240277,44.5323,-87.9200], // Green Bay — Green Bay, WI
 "ncaa:609526":[240444,43.0754,-89.4041], // Wisconsin — Madison, WI
 "ncaa:609527":[240453,43.0768,-87.8805], // Milwaukee — Milwaukee, WI
 "ncaa:609528":[206604,39.7806,-84.0649], // Wright St. — Dayton, OH
 "ncaa:609529":[240727,41.3118,-105.5793], // Wyoming — Laramie, WY
 "ncaa:609530":[206622,39.1495,-84.4746], // Xavier — Cincinnati, OH
 "ncaa:609531":[206695,41.1049,-80.6466], // Youngstown St. — Youngstown, OH
 "ncaa:609532":[106704,35.0779,-92.4577], // Central Ark. — Conway, AR
 "ncaa:609533":[224554,33.2421,-95.9046], // East Texas A&M — Commerce, TX
 "ncaa:609534":[151306,37.9624,-87.6772], // Southern Ind. — Evansville, IN
 "ncaa:609535":[167996,42.0590,-71.0806], // Stonehill — Easton, MA
 "ncaa:609536":[153603,42.0262,-93.6485], // Iowa St. — Ames, IA
 "ncaa:609537":[232423,38.4363,-78.8705], // James Madison — Harrisonburg, VA
 "ncaa:609538":[232566,37.2980,-78.3970], // Longwood — Farmville, VA
 "ncaa:609539":[217819,32.7842,-79.9398], // Col. of Charleston — Charleston, SC
 "ncaa:609540":[104717,33.5132,-112.1299], // Grand Canyon — Phoenix, AZ
 "ncaa:609541":[200800,41.0759,-81.5112], // Akron — Akron, OH
 "ncaa:609542":[100663,33.5057,-86.7993], // UAB — Birmingham, AL
 "ncaa:609543":[100858,32.5994,-85.4883], // Auburn — Auburn, AL
 "ncaa:609544":[110583,33.7828,-118.1120], // Long Beach St. — Long Beach, CA
 "ncaa:609545":[159717,30.1782,-93.2172], // McNeese — Lake Charles, LA
 "ncaa:609546":[180461,45.6667,-111.0488], // Montana St. — Bozeman, MT
 "ncaa:609547":[157386,38.1868,-83.4340], // Morehead St. — Morehead, KY
 "ncaa:609548":[190099,42.8195,-75.5363], // Colgate — Hamilton, NY
 "ncaa:609549":[129020,41.8091,-72.2499], // UConn — Storrs, CT
 "ncaa:609550":[153269,41.6013,-93.6522], // Drake — Des Moines, IA
 "ncaa:609551":[212106,40.4359,-79.9931], // Duquesne — Pittsburgh, PA
 "ncaa:609552":[159009,32.5238,-92.7132], // Grambling — Grambling, LA
 "ncaa:609553":[131520,38.9224,-77.0190], // Howard — Washington, DC
 "ncaa:609554":[145637,40.1047,-88.2291], // Illinois — Champaign, IL
 "ncaa:609555":[187985,35.0839,-106.6202], // New Mexico — Albuquerque, NM
 "ncaa:609556":[199193,35.7851,-78.6745], // NC State — Raleigh, NC
 "ncaa:609557":[171571,42.6746,-83.2164], // Oakland — Rochester Hills, MI
 "ncaa:609558":[209551,44.0451,-123.0758], // Oregon — Eugene, OR
 "ncaa:609559":[123554,37.8407,-122.1090], // Saint Mary's (CA) — Moraga, CA
 "ncaa:609560":[186432,40.7271,-74.0715], // Saint Peter's — Jersey City, NJ
 "ncaa:609561":[102049,33.4641,-86.7918], // Samford — Birmingham, AL
 "ncaa:609562":[219356,44.3175,-96.7821], // South Dakota St. — Brookings, SD
 "ncaa:609563":[137546,29.0355,-81.3007], // Stetson — DeLand, FL
 "ncaa:609564":[231174,44.4773,-73.1966], // Vermont — Burlington, VT
 "ncaa:609565":[197197,40.6156,-74.0929], // Wagner — Staten Island, NY
 "ncaa:609566":[157951,36.9850,-86.4568], // Western Ky. — Bowling Green, KY
 "ncaa:609567":[130794,41.3112,-72.9267], // Yale — New Haven, CT
 "ncaa:609568":[213987,42.1058,-80.0534], // Mercyhurst — Erie, PA
 "ncaa:609569":[141334,33.5736,-85.0978], // West Ga. — Carrollton, GA
 "ncaa:609570":[192323,43.0492,-76.0904], // Le Moyne — Syracuse, NY
 "ncaa:609571":[199412,35.1891,-80.8335], // Queens (NC) — Charlotte, NC
 "ncaa:609572":[177968,38.7854,-90.5013], // Lindenwood — Saint Charles, MO
 "ncaa:609573":[151324,39.4691,-87.4078], // Indiana St. — Terre Haute, IN
 "ncaa:609574":[151351,39.1661,-86.5266], // Indiana — Bloomington, IN
 "ncaa:609575":[151102,41.1173,-85.1090], // Purdue Fort Wayne — Fort Wayne, IN
 "ncaa:609576":[191931,40.9257,-73.7880], // Iona — New Rochelle, NY
 "ncaa:609577":[153658,41.6619,-91.5364], // Iowa — Iowa City, IA
 "ncaa:609578":[175856,32.2961,-90.2074], // Jackson St. — Jackson, MS
 "ncaa:609579":[101480,33.8229,-85.7653], // Jacksonville St. — Jacksonville, AL
 "ncaa:609580":[134945,30.3532,-81.6046], // Jacksonville — Jacksonville, FL
 "ncaa:609581":[155399,39.1886,-96.5811], // Kansas St. — Manhattan, KS
 "ncaa:609582":[155317,38.9585,-95.2476], // Kansas — Lawrence, KS
 "ncaa:609583":[203517,41.1467,-81.3425], // Kent St. — Kent, OH
 "ncaa:609584":[157085,38.0389,-84.5047], // Kentucky — Lexington, KY
 "ncaa:609585":[213367,40.0380,-75.1531], // La Salle — Philadelphia, PA
 "ncaa:609586":[213385,40.6996,-75.2098], // Lafayette — Easton, PA
 "ncaa:609587":[226091,30.0427,-94.0722], // Lamar University — Beaumont, TX
 "ncaa:609588":[213543,40.6068,-75.3802], // Lehigh — Bethlehem, PA
 "ncaa:609589":[232557,37.3502,-79.1822], // Liberty — Lynchburg, VA
 "ncaa:609590":[192448,40.6902,-73.9806], // LIU — Brooklyn, NY
 "ncaa:609591":[159391,30.4150,-91.1789], // LSU — Baton Rouge, LA
 "ncaa:609592":[159647,32.5283,-92.6500], // Louisiana Tech — Ruston, LA
 "ncaa:609593":[157289,38.2169,-85.7604], // Louisville — Louisville, KY
 "ncaa:609594":[166513,42.6529,-71.3268], // UMass Lowell — Lowell, MA
 "ncaa:609595":[198516,36.1041,-79.5034], // Elon — Elon, NC
 "ncaa:609596":[198561,35.2473,-81.6681], // Gardner-Webb — Boiling Springs, NC
 "ncaa:609597":[486840,34.0388,-84.5831], // Kennesaw St. — Kennesaw, GA
 "ncaa:609598":[218539,34.4658,-81.8745], // Presbyterian — Clinton, SC
 "ncaa:609599":[236595,47.6089,-122.3189], // Seattle U — Seattle, WA
 "ncaa:609600":[106412,34.2440,-92.0187], // Ark.-Pine Bluff — Pine Bluff, AR
 "ncaa:609601":[151111,39.7729,-86.1722], // IU Indy — Indianapolis, IN
 "ncaa:609602":[178402,39.0342,-94.5821], // Kansas City — Kansas City, MO
 "ncaa:609603":[136172,30.2719,-81.5091], // North Florida — Jacksonville, FL
 "ncaa:609604":[225627,29.4671,-98.4658], // UIW — San Antonio, TX
 "ncaa:609605":[218973,34.9594,-81.9336], // Wofford — Spartanburg, SC
 "ncaa:609606":[218742,34.9964,-81.9706], // USC Upstate — Spartanburg, SC
 "ncaa:609607":[219709,36.1356,-86.7948], // Belmont — Nashville, TN
 "ncaa:609608":[198695,35.9720,-79.9947], // High Point — High Point, NC
 "ncaa:609609":[224147,27.7137,-97.3239], // A&M-Corpus Christi — Corpus Christi, TX
 "ncaa:609610":[219976,36.1063,-86.7998], // Lipscomb — Nashville, TN
 "ncaa:609611":[433660,26.4636,-81.7726], // FGCU — Fort Myers, FL
 "ncaa:609612":[230737,40.2811,-111.7165], // Utah Valley — Orem, UT
 "ncaa:609613":[101879,34.8073,-87.6804], // North Ala. — Florence, AL
 "ncaa:609614":[222178,32.4689,-99.7098], // Abilene Christian — Abilene, TX
 "ncaa:609615":[100654,34.7834,-86.5685], // Alabama A&M — Normal, AL
 "ncaa:609616":[100724,32.3643,-86.2957], // Alabama St. — Montgomery, AL
 "ncaa:609617":[100751,33.2119,-87.5460], // Alabama — Tuscaloosa, AL
 "ncaa:609618":[196060,42.6855,-73.8247], // UAlbany — Albany, NY
 "ncaa:609619":[175342,31.8772,-91.1429], // Alcorn — Alcorn State, MS
 "ncaa:609620":[131159,38.9360,-77.0889], // American — Washington, DC
 "ncaa:609621":[197869,36.2155,-81.6806], // App State — Boone, NC
 "ncaa:609622":[104151,33.4177,-111.9344], // Arizona St. — Tempe, AZ
 "ncaa:609623":[104179,32.2327,-110.9508], // Arizona — Tucson, AZ
 "ncaa:609624":[106458,35.8424,-90.6800], // Arkansas St. — Jonesboro, AR
 "ncaa:609625":[106397,36.0700,-94.1770], // Arkansas — Fayetteville, AR
 "ncaa:609626":[106245,34.7233,-92.3398], // Little Rock — Little Rock, AR
 "ncaa:609627":[219602,36.5333,-87.3541], // Austin Peay — Clarksville, TN
 "ncaa:609628":[150136,40.2034,-85.4090], // Ball St. — Muncie, IN
 "ncaa:609629":[217688,32.9830,-80.0726], // Charleston So. — Charleston, SC
 "ncaa:609630":[223232,31.5469,-97.1210], // Baylor — Waco, TX
 "ncaa:609631":[132602,29.2072,-81.0329], // Bethune-Cookman — Daytona Beach, FL
 "ncaa:609632":[196079,42.0879,-75.9669], // Binghamton — Vestal, NY
 "ncaa:609633":[142115,43.6043,-116.2033], // Boise St. — Boise, ID
 "ncaa:609634":[164924,42.3362,-71.1692], // Boston College — Chestnut Hill, MA
 "ncaa:609635":[164988,42.3511,-71.1079], // Boston U. — Boston, MA
 "ncaa:609636":[201441,41.3755,-83.6409], // Bowling Green — Bowling Green, OH
 "ncaa:609637":[143358,40.6969,-89.6168], // Bradley — Peoria, IL
 "ncaa:609638":[230038,40.2509,-111.6493], // BYU — Provo, UT
 "ncaa:609639":[217156,41.8262,-71.4039], // Brown — Providence, RI
 "ncaa:609640":[217165,41.9201,-71.5395], // Bryant — Smithfield, RI
 "ncaa:609641":[211291,40.9543,-76.8826], // Bucknell — Lewisburg, PA
 "ncaa:609642":[196088,43.0009,-78.7895], // Buffalo — Buffalo, NY
 "ncaa:609643":[150163,39.8374,-86.1722], // Butler — Indianapolis, IN
 "ncaa:609644":[110422,35.2995,-120.6573], // Cal Poly — San Luis Obispo, CA
 "ncaa:609645":[110486,35.3500,-119.1047], // CSU Bakersfield — Bakersfield, CA
 "ncaa:609646":[110556,36.8112,-119.7446], // Fresno St. — Fresno, CA
 "ncaa:609647":[110565,33.8815,-117.8854], // Cal St. Fullerton — Fullerton, CA
 "ncaa:609648":[110608,34.2401,-118.5293], // CSUN — Northridge, CA
 "ncaa:609649":[110617,38.5594,-121.4235], // Sacramento St. — Sacramento, CA
 "ncaa:609650":[110705,34.4163,-119.8464], // UC Santa Barbara — Santa Barbara, CA
 "ncaa:609651":[110635,37.8719,-122.2605], // California — Berkeley, CA
 "ncaa:609652":[163046,39.3464,-76.6219], // Loyola Maryland — Baltimore, MD
 "ncaa:609653":[117946,33.9708,-118.4157], // LMU (CA) — Los Angeles, CA
 "ncaa:609654":[146719,42.0008,-87.6569], // Loyola Chicago — Chicago, IL
 "ncaa:609655":[161253,44.8993,-68.6693], // Maine — Orono, ME
 "ncaa:609656":[192703,40.8898,-73.9019], // Manhattan — Riverdale, NY
 "ncaa:609657":[192819,41.7209,-73.9355], // Marist — Poughkeepsie, NY
 "ncaa:609658":[239105,43.0390,-87.9280], // Marquette — Milwaukee, WI
 "ncaa:609659":[237525,38.4225,-82.4290], // Marshall — Huntington, WV
 "ncaa:609660":[163268,39.2567,-76.7116], // UMBC — Baltimore, MD
 "ncaa:609661":[163286,38.9882,-76.9447], // Maryland — College Park, MD
 "ncaa:609662":[163338,38.2074,-75.6869], // UMES — Princess Anne, MD
 "ncaa:609663":[166629,42.3860,-72.5267], // Massachusetts — Amherst, MA
 "ncaa:609664":[220862,35.1189,-89.9381], // Memphis — Memphis, TN
 "ncaa:609665":[140447,32.8291,-83.6494], // Mercer — Macon, GA
 "ncaa:609666":[204024,39.5078,-84.7330], // Miami (OH) — Oxford, OH
 "ncaa:609667":[135726,25.7213,-80.2787], // Miami (FL) — Coral Gables, FL
 "ncaa:609668":[171100,42.7321,-84.4761], // Michigan St. — East Lansing, MI
 "ncaa:609669":[170976,42.2784,-83.7348], // Michigan — Ann Arbor, MI
 "ncaa:609670":[220978,35.8480,-86.3606], // Middle Tenn. — Murfreesboro, TN
 "ncaa:609671":[174066,44.9729,-93.2355], // Minnesota — Minneapolis, MN
 "ncaa:609672":[176080,33.4549,-88.7901], // Mississippi St. — Mississippi State, MS
 "ncaa:609673":[176044,33.5141,-90.3413], // Mississippi Val. — Itta Bena, MS
 "ncaa:609674":[176017,34.3655,-89.5374], // Ole Miss — University, MS
 "ncaa:609675":[178396,38.9453,-92.3288], // Missouri — Columbia, MO
 "ncaa:609676":[185572,40.2801,-74.0064], // Monmouth — West Long Branch, NJ
 "ncaa:609677":[180489,46.8593,-113.9829], // Montana — Missoula, MT
 "ncaa:609678":[163453,39.3442,-76.5856], // Morgan St. — Baltimore, MD
 "ncaa:609679":[163462,39.6817,-77.3519], // Mount St. Mary's — Emmitsburg, MD
 "ncaa:609680":[157401,36.6124,-88.3236], // Murray St. — Murray, KY
 "ncaa:609681":[199111,35.6171,-82.5654], // UNC Asheville — Asheville, NC
 "ncaa:609682":[199120,35.9118,-79.0510], // North Carolina — Chapel Hill, NC
 "ncaa:609683":[199139,35.3060,-80.7309], // Charlotte — Charlotte, NC
 "ncaa:609684":[199148,36.0682,-79.8094], // UNC Greensboro — Greensboro, NC
 "ncaa:609685":[199218,34.2252,-77.8755], // UNCW — Wilmington, NC
 "ncaa:609686":[181464,40.8176,-96.7005], // Nebraska — Lincoln, NE
 "ncaa:609687":[181394,41.2588,-96.0085], // Omaha — Omaha, NE
 "ncaa:609688":[182281,36.1060,-115.1385], // UNLV — Las Vegas, NV
 "ncaa:609689":[182290,39.5436,-119.8154], // Nevada — Reno, NV
 "ncaa:609690":[110644,38.5397,-121.7496], // UC Davis — Davis, CA
 "ncaa:609691":[110653,33.6484,-117.8412], // UC Irvine — Irvine, CA
 "ncaa:609692":[110662,34.0718,-118.4422], // UCLA — Los Angeles, CA
 "ncaa:609693":[110671,33.9725,-117.3274], // UC Riverside — Riverside, CA
 "ncaa:609694":[198136,35.4091,-78.7382], // Campbell — Buies Creek, NC
 "ncaa:609695":[189705,42.9252,-78.8526], // Canisius — Buffalo, NY
 "ncaa:609696":[128771,41.6925,-72.7660], // Central Conn. St. — New Britain, CT
 "ncaa:609697":[132903,28.6022,-81.2009], // UCF — Orlando, FL
 "ncaa:609698":[169248,43.5912,-84.7752], // Central Mich. — Mount Pleasant, MI
 "ncaa:609699":[144005,41.7184,-87.6094], // Chicago St. — Chicago, IL
 "ncaa:609700":[201885,39.1312,-84.5143], // Cincinnati — Cincinnati, OH
 "ncaa:609701":[217864,32.7972,-79.9588], // The Citadel — Charleston, SC
 "ncaa:609702":[217882,34.6794,-82.8351], // Clemson — Clemson, SC
 "ncaa:609703":[202134,41.5023,-81.6744], // Cleveland St. — Cleveland, OH
 "ncaa:609704":[218724,33.7950,-79.0118], // Coastal Carolina — Conway, SC
 "ncaa:609705":[126818,40.5748,-105.0807], // Colorado St. — Fort Collins, CO
 "ncaa:609706":[126614,40.0088,-105.2708], // Colorado — Boulder, CO
 "ncaa:609707":[190150,40.8083,-73.9619], // Columbia — New York, NY
 "ncaa:609708":[162283,39.3113,-76.6587], // Coppin St. — Baltimore, MD
 "ncaa:609709":[190415,42.4472,-76.4831], // Cornell — Ithaca, NY
 "ncaa:609710":[181002,41.2654,-95.9478], // Creighton — Omaha, NE
 "ncaa:609711":[182670,43.7041,-72.2899], // Dartmouth — Hanover, NH
 "ncaa:609712":[198385,35.4998,-80.8440], // Davidson — Davidson, NC
 "ncaa:609713":[202480,39.7395,-84.1761], // Dayton — Dayton, OH
 "ncaa:609714":[144740,41.8776,-87.6272], // DePaul — Chicago, IL
 "ncaa:609715":[130934,39.1872,-75.5405], // Delaware St. — Dover, DE
 "ncaa:609716":[130943,39.6796,-75.7528], // Delaware — Newark, DE
 "ncaa:609717":[127060,39.6780,-104.9633], // Denver — Denver, CO
 "ncaa:609718":[169716,42.4142,-83.1392], // Detroit Mercy — Detroit, MI
 "ncaa:609719":[212054,39.9552,-75.1901], // Drexel — Philadelphia, PA
 "ncaa:609720":[198419,36.0011,-78.9376], // Duke — Durham, NC
 "ncaa:609721":[198464,35.6072,-77.3683], // East Carolina — Greenville, NC
 "ncaa:609722":[220075,36.3016,-82.3670], // ETSU — Johnson City, TN
 "ncaa:609723":[144892,39.4798,-88.1757], // Eastern Ill. — Charleston, IL
 "ncaa:609724":[156620,37.7408,-84.3008], // Eastern Ky. — Richmond, KY
 "ncaa:609725":[169798,42.2517,-83.6274], // Eastern Mich. — Ypsilanti, MI
 "ncaa:609726":[235097,47.4907,-117.5838], // Eastern Wash. — Cheney, WA
 "ncaa:609727":[150534,37.9715,-87.5316], // Evansville — Evansville, IN
 "ncaa:609728":[129242,41.1577,-73.2559], // Fairfield — Fairfield, CT
 "ncaa:609729":[184603,40.8972,-74.0290], // FDU — Teaneck, NJ
 "ncaa:609730":[133650,30.4285,-84.2902], // Florida A&M — Tallahassee, FL
 "ncaa:609731":[133669,26.3724,-80.1030], // Fla. Atlantic — Boca Raton, FL
 "ncaa:609732":[133951,25.7573,-80.3739], // FIU — Miami, FL
 "ncaa:609733":[134097,30.4431,-84.2951], // Florida St. — Tallahassee, FL
 "ncaa:609734":[134130,29.6463,-82.3479], // Florida — Gainesville, FL
 "ncaa:609735":[191241,40.8594,-73.8827], // Fordham — Bronx, NY
 "ncaa:609736":[218070,34.9247,-82.4405], // Furman — Greenville, SC
 "ncaa:609737":[232186,38.8319,-77.3071], // George Mason — Fairfax, VA
 "ncaa:609738":[131469,38.8992,-77.0484], // George Washington — Washington, DC
 "ncaa:609739":[131496,38.9088,-77.0735], // Georgetown — Washington, DC
 "ncaa:609740":[139931,32.4262,-81.7840], // Ga. Southern — Statesboro, GA
 "ncaa:609741":[139940,33.7527,-84.3867], // Georgia St. — Atlanta, GA
 "ncaa:609742":[139755,33.7724,-84.3948], // Georgia Tech — Atlanta, GA
 "ncaa:609743":[139959,33.9563,-83.3740], // Georgia — Athens, GA
 "ncaa:609744":[235316,47.6665,-117.4006], // Gonzaga — Spokane, WA
 "ncaa:609745":[232265,37.0199,-76.3392], // Hampton — Hampton, VA
 "ncaa:609746":[166027,42.3745,-71.1183], // Harvard — Cambridge, MA
 "ncaa:609747":[141574,21.2986,-157.8190], // Hawaii — Honolulu, HI
 "ncaa:609748":[191649,40.7160,-73.6008], // Hofstra — Hempstead, NY
 "ncaa:609749":[166124,42.2375,-71.8082], // Holy Cross — Worcester, MA
 "ncaa:609750":[225399,29.6938,-95.5160], // Houston Christian — Houston, TX
 "ncaa:609752":[225511,29.7204,-95.3435], // Houston — Houston, TX
 "ncaa:609753":[142276,42.8638,-112.4323], // Idaho St. — Pocatello, ID
 "ncaa:609756":[142285,46.7274,-117.0142], // Idaho — Moscow, ID
 "ncaa:609758":[145813,40.5094,-88.9901], // Illinois St. — Normal, IL
 "ncaa:609759":[145600,41.8718,-87.6505], // UIC — Chicago, IL
 "ncaa:609762":[183044,43.1359,-70.9325], // New Hampshire — Durham, NH
 "ncaa:609764":[185828,40.7420,-74.1771], // NJIT — Newark, NJ
 "ncaa:609765":[188030,32.2816,-106.7521], // New Mexico St. — Las Cruces, NM
 "ncaa:609767":[159939,30.0277,-90.0671], // New Orleans — New Orleans, LA
 "ncaa:609769":[193973,43.1373,-79.0367], // Niagara — Niagara University, NY
 "ncaa:609771":[159966,29.7945,-90.8016], // Nicholls — Thibodaux, LA
 "ncaa:609773":[232937,36.8484,-76.2614], // Norfolk St. — Norfolk, VA
 "ncaa:609775":[199102,36.0728,-79.7734], // N.C. A&T — Greensboro, NC
 "ncaa:609777":[199157,35.9742,-78.8986], // N.C. Central — Durham, NC
 "ncaa:609779":[200332,46.8931,-96.8008], // North Dakota St. — Fargo, ND
 "ncaa:609781":[200280,47.9217,-97.0717], // North Dakota — Grand Forks, ND
 "ncaa:609783":[227216,33.2112,-97.1484], // North Texas — Denton, TX
 "ncaa:609785":[159993,32.5277,-92.0737], // ULM — Monroe, LA
 "ncaa:609786":[167358,42.3400,-71.0888], // Northeastern — Boston, MA
 "ncaa:609788":[105330,35.1884,-111.6537], // Northern Ariz. — Flagstaff, AZ
 "ncaa:609790":[127741,40.4109,-104.6928], // Northern Colo. — Greeley, CO
 "ncaa:609792":[147703,41.9339,-88.7664], // NIU — Dekalb, IL
 "ncaa:609793":[154095,42.5149,-92.4597], // UNI — Cedar Falls, IA
 "ncaa:609796":[157447,39.0297,-84.4635], // Northern Ky. — Highland Heights, KY
 "ncaa:609797":[160038,31.7507,-93.0978], // Northwestern St. — Natchitoches, LA
 "ncaa:609799":[147767,42.0504,-87.6799], // Northwestern — Evanston, IL
 "ncaa:609801":[152080,41.7031,-86.2390], // Notre Dame — Notre Dame, IN
 "ncaa:609803":[204796,39.9998,-83.0075], // Ohio St. — Columbus, OH
 "ncaa:609805":[204857,39.3268,-82.1010], // Ohio — Athens, OH
 "ncaa:609807":[207388,36.1231,-97.0697], // Oklahoma St. — Stillwater, OK
 "ncaa:609808":[207500,35.2094,-97.4442], // Oklahoma — Norman, OK
 "ncaa:609810":[232982,36.8864,-76.3067], // Old Dominion — Norfolk, VA
 "ncaa:609812":[207582,36.0491,-95.9525], // Oral Roberts — Tulsa, OK
 "ncaa:609813":[209542,44.5639,-123.2747], // Oregon St. — Corvallis, OR
 "ncaa:609815":[120883,37.9814,-121.3123], // Pacific — Stockton, CA
 "ncaa:609817":[227368,26.3068,-98.1736], // UTRGV — Edinburg, TX
 "ncaa:609819":[214777,40.7965,-77.8628], // Penn St. — University Park, PA
 "ncaa:609821":[215062,39.9509,-75.1939], // Penn — Philadelphia, PA
 "ncaa:609822":[121150,34.0378,-118.7071], // Pepperdine — Malibu, CA
 "ncaa:609824":[215293,40.4444,-79.9533], // Pittsburgh — Pittsburgh, PA
 "ncaa:609826":[209807,45.5116,-122.6863], // Portland St. — Portland, OR
 "ncaa:609828":[209825,45.5727,-122.7267], // Portland — Portland, OR
 "ncaa:609830":[227526,30.0924,-95.9895], // Prairie View — Prairie View, TX
 "ncaa:609832":[186131,40.3487,-74.6594], // Princeton — Princeton, NJ
 "ncaa:609834":[217402,41.8427,-71.4374], // Providence — Providence, RI
 "ncaa:609836":[243780,40.4282,-86.9144], // Purdue — West Lafayette, IN
 "ncaa:609838":[130226,41.4189,-72.8941], // Quinnipiac — Hamden, CT
 "ncaa:609840":[233277,37.1369,-80.5497], // Radford — Radford, VA
 "ncaa:609841":[217484,41.4847,-71.5274], // Rhode Island — Kingston, RI
 "ncaa:609843":[227757,29.7179,-95.4020], // Rice — Houston, TX
 "ncaa:609845":[233374,37.5774,-77.5388], // Richmond — University of Richmond, VA
 "ncaa:609848":[186283,40.2788,-74.7378], // Rider — Lawrenceville, NJ
 "ncaa:609850":[215655,40.5204,-80.2105], // Robert Morris — Moon Township, PA
 "ncaa:609851":[186380,40.4988,-74.4463], // Rutgers — New Brunswick, NJ
 "ncaa:609854":[130253,41.2209,-73.2433], // Sacred Heart — Fairfield, CT
 "ncaa:609856":[195164,42.0802,-78.4811], // St. Bonaventure — Saint Bonaventure, NY
 "ncaa:609861":[195809,40.7225,-73.7961], // St. John's (NY) — Queens, NY
 "ncaa:609864":[215770,39.9944,-75.2383], // Saint Joseph's — Philadelphia, PA
 "ncaa:609866":[179159,38.6368,-90.2351], // Saint Louis — Saint Louis, MO
 "ncaa:609868":[227881,30.7147,-95.5462], // Sam Houston — Huntsville, TX
 "ncaa:609870":[122409,32.7752,-117.0712], // San Diego St. — San Diego, CA
 "ncaa:609871":[122436,32.7708,-117.1921], // San Diego — San Diego, CA
 "ncaa:609874":[122612,37.7766,-122.4505], // San Francisco — San Francisco, CA
 "ncaa:609876":[122755,37.3366,-121.8806], // San Jose St. — San Jose, CA
 "ncaa:609878":[110361,33.9293,-117.4256], // California Baptist — Riverside, CA
 "ncaa:609880":[166850,42.6683,-71.1242], // Merrimack — North Andover, MA
 "ncaa:609882":[156286,38.2193,-85.7050], // Bellarmine — Louisville, KY
 "ncaa:609883":[110680,32.8777,-117.2359], // UC San Diego — La Jolla, CA
 "ncaa:609885":[230171,37.1028,-113.5659], // Utah Tech — Saint George, UT
 "ncaa:609887":[228529,32.2178,-98.2190], // Tarleton St. — Stephenville, TX
 "ncaa:609889":[174914,44.9434,-93.1890], // St. Thomas (MN) — Saint Paul, MN
 "ncaa:609891":[122931,37.3484,-121.9378], // Santa Clara — Santa Clara, CA
 "ncaa:609893":[186584,40.7423,-74.2460], // Seton Hall — South Orange, NJ
 "ncaa:609895":[195474,42.7176,-73.7526], // Siena — Loudonville, NY
 "ncaa:609897":[102094,30.6960,-88.1787], // South Alabama — Mobile, AL
 "ncaa:609899":[218733,33.4980,-80.8487], // South Carolina St. — Orangeburg, SC
 "ncaa:609901":[218663,33.9968,-81.0269], // South Carolina — Columbia, SC
 "ncaa:609903":[219471,42.7860,-96.9253], // South Dakota — Vermillion, SD
 "ncaa:609905":[137351,28.0615,-82.4132], // South Fla. — Tampa, FL
 "ncaa:609907":[179557,37.3111,-89.5312], // Southeast Mo. St. — Cape Girardeau, MO
 "ncaa:609909":[160612,30.5147,-90.4687], // Southeastern La. — Hammond, LA
 "ncaa:610406":[129941,41.2913,-72.9615], // New Haven — West Haven, CT
 "pending-ncaa-id:west-florida":[138354,30.5491,-87.2185], // West Florida — Pensacola, FL
});
// Approximate arena positions. 2027 sites: https://www.ncaa.com/mens-final-four/future-info
const regionalVenueCoordinates={East:[40.7505,-73.9934],West:[34.0430,-118.2673],South:[29.4270,-98.4375],Midwest:[39.0979,-94.5803]};
function campusMiles(a,b){
 if(!a||!b)return null;
 const rad=x=>x*Math.PI/180;
 const d= Math.sin(rad(b[0]-a[0])/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(rad(b[1]-a[1])/2)**2;
 return Math.round(3958.76*2*Math.asin(Math.sqrt(Math.min(1,d))));
}
const preferredRegions=(distances,allowed)=>allowed.slice().sort((a,b)=>(distances[a]??Infinity)-(distances[b]??Infinity)||regions.indexOf(a)-regions.indexOf(b));
// No. 1 seeds receive their preferred remaining legal region in true-seed order.
// In the absence of announced preferences, model closest-venue choice (not a committee guarantee).
function assignTopRegions(group,distances,allowedRegions,overallPreference){
 const remaining=new Set(regions),assignment={};
 for(let i=0;i<group.length;i++){
  const slot=group[i],later=group.slice(i+1);
  const available=[...remaining].filter(r=>allowedRegions(slot).includes(r));
  const order=preferredRegions(distances(slot.teams[0]),available);
  if(i===0&&order.includes(overallPreference))order.unshift(...order.splice(order.indexOf(overallPreference),1));
  // Leave a legal path for the remaining top seeds (e.g. a school that cannot play Sundays).
  const canPlace=(slots,open)=>!slots.length||open.some(r=>allowedRegions(slots[0]).includes(r)&&canPlace(slots.slice(1),open.filter(x=>x!==r)));
  const region=order.find(r=>canPlace(later,[...remaining].filter(x=>x!==r)));
  if(!region)return null;
  assignment[region]=slot;remaining.delete(region);
 }
 return regions.map(r=>assignment[r]);
}
const id=g=>[g.home_id||g.home,g.away_id||g.away];
const neutralGame=g=>g.site==='neutral'||g.neutral===true||g.neutral_site===true;
function verifiedFinal(g){
 if(!g)return false;
 const [home,away]=id(g);
 const score=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isInteger(Number(v))&&Number(v)>=0;
 const phase=String(g.phase||g.state||g.status?.type?.state||'').toLowerCase();
 return !!home&&!!away&&home!==away&&score(g.home_score)&&score(g.away_score)&&Number(g.home_score)!==Number(g.away_score)&&!['pre','in','live','scheduled'].includes(phase);
}
// Use the same certified finals as the primary 1500-start RETRO rankings.
// Never replay duplicate games or infer a result from a scheduled fixture.
function verifiedGames(retro,ledger){
 const canonical=retro?.season==='2026-27'&&retro.model==='retro-clean-slate'&&Number.isInteger(retro.games_played)&&Array.isArray(retro.events)&&retro.events.length===retro.games_played;
 const rows=canonical?retro.events:(ledger?.season==='2026-27'&&Array.isArray(ledger.games)?ledger.games:[]);
 const seen=new Set();
 return rows.filter(g=>{
  if(!verifiedFinal(g))return false;
  const [home,away]=id(g);
  const key=[String(g.date||''),home,away].join('|');
  if(seen.has(key))return false;
  seen.add(key);
  return true;
 });
}
function resume(teams,games,net={}){
 const lookup=new Map(teams.map(t=>[t.team_id,t]));
 return teams.map(t=>{
 let wab=0,sos=0,w=0,l=0,road=0;const quadrants=Array.from({length:4},()=>[0,0]);let netGames=0;
 const played=games.filter(g=>verifiedFinal(g)&&id(g).includes(t.team_id));
 for(const g of played){const [h,a]=id(g),home=h===t.team_id,opp=lookup.get(home?a:h);if(!opp)continue;
 const won=Number(home?g.home_score:g.away_score)>Number(home?g.away_score:g.home_score);
 won?w++:l++;if(won&&!home&&!neutralGame(g))road++;
 const advantage=neutralGame(g)?0:(home?65:-65);
 wab+=(won?1:0)-1/(1+10**((opp.elo-1650-advantage)/400));sos+=opp.elo;
 const rank=net[opp.team_id];if(rank){netGames++;const cuts=g.site==='neutral'?[50,100,200]:(home?[30,75,160]:[75,135,240]);const q=cuts.findIndex(c=>rank<=c);quadrants[q<0?3:q][won?0:1]++;}
 }
 const n=w+l;return {...t,resume:{w,l,road,wab,n,sos:n?sos/n:null,quadrants,netGames},selectionScore:n?1500+60*wab+0.15*(t.elo-1500):t.elo};
 });
}
const postseasonBans={"New Haven":"https://necsports.com/news/2026/7/24/MBB_WBB_Schedule_Reveal_2627.aspx","Mercyhurst":"https://necsports.com/news/2026/7/24/MBB_WBB_Schedule_Reveal_2627.aspx","West Georgia":"https://uwgathletics.com/story.aspx?file_date=8%2F6%2F2025&filename=athletics-uwg-to-fully-join-ncaa-division-i-by-fall-2027-under-accelerated-plan","West Ga.":"https://uwgathletics.com/news/2026/6/24/general-university-cc1-1-of-west-georgia-advances-to-year-three-of-ncaa-division-i-reclassification-process.aspx","Alabama A&M":"https://aamusports.com/news/2026/5/5/general-alabama-am-university-receives-ncaa-apr-penalties.aspx","Detroit Mercy":"https://detroittitans.com/news/2026/5/4/a-statement-on-mens-basketball-apr-report.aspx"};
// Before freezing true seeds, reserve overall 65–76 for the 12 lowest AQs.
// The 2027 NCAA men's and women's rules prescribe six adjacent matchups. The
// first two pairs feed the 15 line; the remaining four feed the 16 line.
// As the regular-season rematch rule is an avoid-if-possible consideration,
// scrub only within one of those lines, and only for an entirely clean pairing.
function scrubAQSeedLine(teams,conflict){
 const clean=order=>order.every((t,i)=>i%2===1||!conflict(t,order[i+1]));
 if(clean(teams))return teams;
 const before=new Map(teams.map((t,i)=>[t.team_id,i]));
 let best=teams,bestSwaps=Infinity,bestMoved=Infinity;
 for(const order of permutations(teams)){
  if(!clean(order))continue;
  let swaps=0,moved=0;
  for(let i=0;i<order.length;i++){
   const old=before.get(order[i].team_id);
   if(i!==old)moved++;
   for(let j=0;j<i;j++)if(before.get(order[j].team_id)>old)swaps++;
  }
  if(swaps<bestSwaps||(swaps===bestSwaps&&moved<bestMoved)){
   best=order;bestSwaps=swaps;bestMoved=moved;
  }
 }
 return best;
}
function field(teams,games=[],{women=false,overallRegionPreference=null,overallFirstWeekendPreference=null,venueUsage={}}={}){
 const womenReclassifying = new Set(["2441","2385","2698"]);
 const banSource=t=>women?(womenReclassifying.has(String(t.team_id))?
  (String(t.team_id)==="2698"?postseasonBans["West Georgia"]:postseasonBans["New Haven"]):null):postseasonBans[t.team];
 const banned=t=>Boolean(banSource(t));
 const excluded=teams.filter(banned).map(t=>({...t,source:banSource(t)}));
 const ranked=resume(teams,games).filter(t=>!banned(t)).sort((a,b)=>b.selectionScore-a.selectionScore||a.team.localeCompare(b.team));
 const confs=[...new Set(ranked.map(t=>t.conference).filter(Boolean))];
 if(confs.length!==32)throw Error('The field needs 32 verified conference groups.');
 const auto=confs.map(c=>ranked.find(t=>t.conference===c)).sort((a,b)=>b.selectionScore-a.selectionScore);
 const autoIds=new Set(auto.map(t=>t.team_id));
 const atLargePool=ranked.filter(t=>!autoIds.has(t.team_id)&&(!women||(t.wins+t.losses>0&&t.wins>=t.losses)));
 const at=atLargePool.slice(0,44);
 if(at.length!==44)throw Error('The field needs 44 eligible projected at-large teams.');
 const meetings=new Map(),pairKey=(a,b)=>[String(a),String(b)].sort().join('|');
 for(const g of games)if(verifiedFinal(g)){const [a,b]=id(g),key=pairKey(a,b);meetings.set(key,(meetings.get(key)||0)+1)}
 const count=(a,b)=>meetings.get(pairKey(a.team_id,b.team_id))||0;
 const openingConflict=(a,b)=>a.conference===b.conference||count(a,b)>0;
 const rawSeedList=[...auto,...at].sort((a,b)=>b.selectionScore-a.selectionScore);
 const rawSeed=new Map(rawSeedList.map((t,i)=>[t.team_id,i+1]));
 const openingAQIds=new Set(auto.slice(-12).map(t=>t.team_id));
 const lowestAQ=rawSeedList.filter(t=>openingAQIds.has(t.team_id));
 const seedOrderedAQ=[
  ...scrubAQSeedLine(lowestAQ.slice(0,4),openingConflict),
  ...scrubAQSeedLine(lowestAQ.slice(4),openingConflict)
 ];
 const aqBaselineSeed=new Map(lowestAQ.map((t,i)=>[t.team_id,i+65]));
 const ordered=[...rawSeedList.filter(t=>!openingAQIds.has(t.team_id)),...seedOrderedAQ];
 const selected=ordered.map((t,i)=>({...t,trueSeed:i+1,bid:autoIds.has(t.team_id)?'Projected AQ':'At-large'}));
 const selectedMap=new Map(selected.map(t=>[t.team_id,t]));
 const aqSeedAdjustments=selected.flatMap(t=>{
  const from=rawSeed.get(t.team_id),cutoffSeed=aqBaselineSeed.get(t.team_id)??t.trueSeed;
  if(from===t.trueSeed&&cutoffSeed===t.trueSeed)return [];
  return [{team:t.team,teamId:t.team_id,from,to:t.trueSeed,
   reason:t.trueSeed===cutoffSeed?'Opening Round AQ cutoff':'Avoid known Opening Round rematch within the same bracket seed line'}];
 });
 const opening=[];const openingIds=new Set(),violations=[],placementNotes=[];
 function appendOpening(a,b,bid){
  openingIds.add(a.team_id);openingIds.add(b.team_id);opening.push({teams:[a,b],trueSeed:a.trueSeed,bid,opening:true});
  if(openingConflict(a,b))violations.push('Opening Round rematch: '+a.team+' / '+b.team);
 }
 const aqTeams=selected.slice(64);
 for(let i=0;i<aqTeams.length;i+=2)appendOpening(aqTeams[i],aqTeams[i+1],'AQ');
 function pairAtLargeOpening(list){
  const pool=list.map(t=>selectedMap.get(t.team_id)).sort((a,b)=>a.trueSeed-b.trueSeed);
  function solve(remaining){if(!remaining.length)return {cost:0,pairs:[]};const a=remaining[0];let best=null;
   for(let i=1;i<remaining.length;i++){const b=remaining[i],rest=solve(remaining.filter((_,j)=>j!==0&&j!==i));
    const cost=rest.cost+(a.conference===b.conference?100000:0)+(count(a,b)?1000:0)+i-1;
    if(!best||cost<best.cost)best={cost,pairs:[[a,b],...rest.pairs]};}return best;
  }
  for(const [a,b] of solve(pool).pairs)appendOpening(a,b,'At-large');
 }
 pairAtLargeOpening(at.slice(-12));
 // The six AQ pairs feed two 15 and four 16 slots; at-large pairs stay on their compressed seed lines.
 const aq=opening.filter(o=>o.bid==='AQ').sort((a,b)=>a.trueSeed-b.trueSeed);
 const rest=[...selected.filter(t=>!openingIds.has(t.team_id)).map(t=>({teams:[t],trueSeed:t.trueSeed,bid:t.bid})),...opening.filter(o=>o.bid!=='AQ')].sort((a,b)=>a.trueSeed-b.trueSeed);
 const slots=[...rest,...aq];
 const bracket=Object.fromEntries(regions.map(r=>[r,{}]));
 const order=pairs.flat(),round=(a,b)=>{let x=order.indexOf(a),y=order.indexOf(b),k=1;while((x>>k)!==(y>>k))k++;return k};
 const byu=s=>s.teams.some(t=>/Brigham Young|^BYU$/.test(t.team));
 const distancesByTeam=new Map(women?[]:selected.map(t=>{
  const point=campuses[t.team_id]?.slice(1);
  return [t.team_id,Object.fromEntries(regions.map(r=>[r,campusMiles(point,regionalVenueCoordinates[r])]))];
 }));
 const distances=t=>distancesByTeam.get(t.team_id)||{};
 const playedAt=(t,key)=>venueUsage?.gamesByTeam?.[t.team_id]?.[key]||0;
 const allowedRegions=slot=>regions.filter(r=>(!byu(slot)||['West','South'].includes(r))&&slot.teams.every(t=>playedAt(t,regionalKeys[r])<=3));
 const topRegions=women?null:assignTopRegions(slots.slice(0,4),distances,allowedRegions,overallRegionPreference);
 if(!women&&!topRegions)throw Error('No legal regional placement for the four No. 1 seeds.');
 const regionalPathOrder=women?[0,1,2,3]:topRegions.map(s=>s.trueSeed-1);
 const homeRegion=t=>Object.values(distances(t)).some(Number.isFinite)
  ?preferredRegions(distances(t),allowedRegions({teams:[t]}))[0]:null;
 const nearestRegional=new Map(women?[]:selected.map(t=>[t.team_id,homeRegion(t)]));
 function travelCost(slot,r){
  if(women)return 0;
  const region=regions[r];
  return slot.teams.reduce((total,t)=>{
   const miles=distances(t)[region],nearest=distances(t)[nearestRegional.get(t.team_id)];
   return total+(Number.isFinite(miles)&&Number.isFinite(nearest)?Math.max(0,miles-nearest):0);
  },0)/slot.teams.length;
 }
 function priorityCost(line,group,perm){
  if(women)return 0;
  const placedAt=new Map(perm.map((slot,r)=>[slot,regions[r]]));
  let cost=0;
  for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
   const high=group[i],low=group[j],natural=nearestRegional.get(high.teams[0].team_id);
   if(natural&&low.teams.every(t=>nearestRegional.get(t.team_id)===natural)&&placedAt.get(low)===natural&&placedAt.get(high)!==natural)
    cost+=10000;
  }
  if(line===2&&perm.find((slot,r)=>topRegions[r].trueSeed===1)?.trueSeed===5)cost+=25000;
  return cost;
 }
 const confCount=new Map();for(const t of selected)confCount.set(t.conference,(confCount.get(t.conference)||0)+1);
 // The first four protected seeds from a league get the separate-region
 // priority. A fifth protected team may share a region under NCAA principles.
 const protectedByLeague=new Map();
 for(const t of selected.slice(0,16)){
  const list=protectedByLeague.get(t.conference)||[];
  list.push(t.team_id);protectedByLeague.set(t.conference,list);
 }
 const protectedPair=(a,b)=>!women&&a.conference===b.conference&&
  (protectedByLeague.get(a.conference)||[]).slice(0,4).includes(a.team_id)&&
  (protectedByLeague.get(a.conference)||[]).slice(0,4).includes(b.team_id);
 const protectedPenalty=(a,b)=>protectedPair(a,b)?100000000:!women&&a.conference===b.conference?100000:0;
 const early=(a,b,r)=>{let cost=0;
  for(const t of a.teams)for(const u of b.teams){
   const m=count(t,u);
   if(t.conference===u.conference){
    const projected=Math.max(m,Math.min(3,m+1),2); const min=women?3:projected>=3?4:3;
    if(r<min)cost+=!women&&confCount.get(t.conference)>=9?100000:1000000;
    cost+=r===1?20000:r===2?300:r===3?30:0;
   }else if(r<=(women?2:1)&&m)cost+=10000;
  }return cost;
 };
 const womenPods=[[1,16,8,9],[5,12,4,13],[6,11,3,14],[7,10,2,15]];
 const womenPod=seed=>womenPods.findIndex(pod=>pod.includes(seed));
 function addCost(slot,line,r,grid){
  let cost=0;
  if(women&&slot.opening&&grid[r].some((prior,i)=>prior.opening&&womenPod(i+1)===womenPod(line)))cost+=1000000000;
  if(!women&&!allowedRegions(slot).includes(regions[r]))cost+=1000000000;
  for(let j=1;j<line;j++){const prev=grid[r][j-1];if(!prev)continue;
   if(line<=4&&!women)for(const t of prev.teams)for(const u of slot.teams)cost+=protectedPenalty(t,u);
   cost+=early(slot,prev,round(line,j));
  }
  return cost;
 }
 // Beam search across entire seed lines, preserving true seed order and avoiding greedy regional traps.
 let beam=[{grid:[[],[],[],[]],cost:0}];
 for(let line=1;line<=16;line++){
  const group=slots.slice((line-1)*4,line*4),next=[];
  const fourAssignments=women&&line<=4?[line%2?group:group.slice().reverse()]:!women&&line===1?[topRegions]:permutations(group);
  for(const state of beam)for(const perm of fourAssignments){
   let cost=state.cost+priorityCost(line,group,perm);
   const grid=state.grid.map((row,r)=>{cost+=addCost(perm[r],line,r,state.grid)+travelCost(perm[r],r);return [...row,perm[r]]});
   if(line===4){const sums=grid.map(row=>row.reduce((n,s)=>n+s.trueSeed,0));cost+=Math.max(0,Math.max(...sums)-Math.min(...sums)-6)*(women?1000:75000);}
   // Keep the S-curve as a tie-break in the order of the actual No. 1 seeds, not the region labels.
   cost+=perm.reduce((n,s,r)=>n+Math.abs(group.indexOf(s)-(line%2?regionalPathOrder[r]:3-regionalPathOrder[r])),0)*(line===2?1:.01);
   if(women&&line===2&&perm[0]===group[0])cost+=100;
   next.push({grid,cost});
  }
  next.sort((a,b)=>a.cost-b.cost);beam=next.slice(0,128);
 }
 const grid=beam[0].grid;
 // Try one-line swaps only if they improve the complete bracket; preserve AQ opening slots and top four lines.
 const original=new Map(slots.map((s,i)=>[s,Math.floor(i/4)+1]));
 function scoreGrid(){let total=0;for(let r=0;r<4;r++)for(let i=0;i<16;i++)total+=addCost(grid[r][i],i+1,r,grid);return total}
 let cost=scoreGrid();for(let pass=0;pass<3;pass++){let changed=false;
  for(let i=4;i<14;i++)for(let r=0;r<4;r++)for(let q=0;q<4;q++){const a=grid[r][i],b=grid[q][i+1];if((a.opening&&(!women||a.bid==='AQ'))||(b.opening&&(!women||b.bid==='AQ'))||Math.abs(original.get(a)-(i+2))>1||Math.abs(original.get(b)-(i+1))>1)continue;
   grid[r][i]=b;grid[q][i+1]=a;const c=scoreGrid();if(c<cost){cost=c;changed=true}else{grid[r][i]=a;grid[q][i+1]=b}
  }
  if(women)for(let i=4;i<16;i++)for(let r=0;r<4;r++)for(let q=r+1;q<4;q++){
   const a=grid[r][i],b=grid[q][i];
   grid[r][i]=b;grid[q][i]=a;const c=scoreGrid();
   if(c<cost){cost=c;changed=true;}else{grid[r][i]=a;grid[q][i]=b;}
  }
  if(!changed)break;
 }
 // Improve a women's early-round placement only if ordinary swaps leave
 // a conflict. Search legal exchanges across non-protected placements, with
 // deterministic restarts to get past local minima. Keep the best result
 // only; never trade a legal Opening Round pod for fewer rematches.
 if(women){
  const cells=grid.flatMap((row,r)=>row.slice(4).map((slot,i)=>({r,line:i+5,pod:womenPod(i+5)})));
  const fits=(slot,line)=>(slot.opening&&slot.bid==='AQ'?original.get(slot)===line:Math.abs(original.get(slot)-line)<=1);
  const pairCost=new Map(grid.flat().map(a=>[a,new Map(grid.flat().map(b=>[b,
   (a.opening&&b.opening?1000000:0)+a.teams.reduce((sum,t)=>sum+b.teams.reduce((n,u)=>
    n+(t.conference===u.conference?20:count(t,u)>0?1:0),0),0)]))]));
  const costOf=(book,r,p)=>womenPods[p].reduce((total,a,i,pod)=>total+
   pod.slice(0,i).reduce((n,b)=>n+pairCost.get(book[r][a-1]).get(book[r][b-1]),0),0);
  const originalCost=grid.reduce((total,_,r)=>total+womenPods.reduce((n,__,p)=>n+costOf(grid,r,p),0),0);
  let best=originalCost,bestGrid=null;
  if(best>0){
   let random=891209;
   const draw=()=>{random^=random<<13;random^=random>>>17;random^=random<<5;return (random>>>0)/4294967296;};
   for(let attempt=0;attempt<5&&best>0;attempt++){
    const trial=(attempt%2===1&&bestGrid?bestGrid:grid).map(row=>row.slice());
    let energy=trial.reduce((total,_,r)=>total+womenPods.reduce((n,__,p)=>n+costOf(trial,r,p),0),0);
    for(let step=0;step<14000&&best>0;step++){
     const a=cells[Math.floor(draw()*cells.length)],b=cells[Math.floor(draw()*cells.length)];
     if(a===b||Math.abs(a.line-b.line)>2)continue;
     const left=trial[a.r][a.line-1],right=trial[b.r][b.line-1];
     if(!fits(left,b.line)||!fits(right,a.line))continue;
     const distinct=a.r!==b.r||a.pod!==b.pod;
     const affected=()=>costOf(trial,a.r,a.pod)+(distinct?costOf(trial,b.r,b.pod):0);
     const before=affected();
     trial[a.r][a.line-1]=right;trial[b.r][b.line-1]=left;
     const change=affected()-before;
     const temperature=24*(1-step/14000)**2+.12;
     if(change<=0||draw()<Math.exp(-change/temperature)){
      energy+=change;
      if(energy<best){best=energy;bestGrid=trial.map(row=>row.slice());}
     }else {trial[a.r][a.line-1]=left;trial[b.r][b.line-1]=right;}
    }
   }
  }
  if(bestGrid)for(let r=0;r<4;r++)grid[r]=bestGrid[r];
 }
 for(let r=0;r<4;r++)for(let i=0;i<16;i++)bracket[regions[r]][i+1]={...grid[r][i],seed:i+1};
 for(let r=0;r<4;r++)for(let i=0;i<16;i++)for(let j=0;j<i;j++)for(const a of grid[r][i].teams)for(const b of grid[r][j].teams){
  const m=count(a,b),rd=round(i+1,j+1);
  const conf=a.conference===b.conference;
  if(conf&&(i<4&&j<4&&protectedPair(a,b)||rd<(women?3:Math.max(m,Math.min(3,m+1),2)>=3?4:3)))
   violations.push(regions[r]+': '+a.team+' / '+b.team+' — conference separation review (round '+rd+').');
  else if(!conf&&m&&rd<=(women?2:1))violations.push(regions[r]+': '+a.team+' / '+b.team+' — nonconference rematch (round '+rd+').');
  else if(!women&&conf&&i<4&&j<4&&(protectedByLeague.get(a.conference)?.length||0)>4)
   placementNotes.push(regions[r]+': '+a.team+' / '+b.team+' share a region. The '+a.conference+' has '+protectedByLeague.get(a.conference).length+' teams on the top four seed lines, where NCAA rules allow flexibility.');
 }
 const sums=grid.map(row=>row.slice(0,4).reduce((n,s)=>n+s.trueSeed,0));
 const meetingIssues=violations.slice();
 let firstWeekendReview=null;
 if(!women){
 const pods=[];
 for(const region of regions)for(const seeds of [[1,16,8,9],[4,13,5,12],[3,14,6,11],[2,15,7,10]])pods.push({region,seeds,slots:seeds.map(s=>bracket[region][s])});
 // Protected teams select in true-seed order. A four-team group can share a first-weekend site
 // with a group from a different regional; regional location does not determine that site.
 pods.sort((a,b)=>a.slots[0].trueSeed-b.slots[0].trueSeed);
 const point=t=>campuses[t.team_id]?.slice(1);
 const near=(t,site)=>campusMiles(point(t),site.point);
 const openingAllowed=(o,site)=>o.teams.every(t=>t.team_id!==site.host&&playedAt(t,site.key)<=3);
 const groups=pods.map(pod=>{
  const anchor=pod.slots[0].teams[0], teams=pod.slots.flatMap(s=>s.teams);
  const playIns=pod.slots.filter(s=>s.opening);
  const originRestrictions=playIns.map(s=>openingSites.filter(site=>openingAllowed(s,site)));
  const daysRestricted=teams.some(t=>/Brigham Young|^BYU$/.test(t.team));
  let order=sites.filter(site=>{
   if(daysRestricted&&site.fri)return false;
   // Confirmed recurring home floors are excluded even in a missing season-use snapshot.
   if(teams.some(t=>playedAt(t,site.key)>3||(site.key==='omaha'&&t.team==='Creighton')||(site.key==='louisville'&&t.team==='Louisville')))return false;
   // Basketball committee discretion: flag a clear first-round home-crowd disadvantage.
   // This is a conservative projection proxy, not an NCAA mileage cutoff.
   const own=near(anchor,site);
   return !pod.slots[1].teams.some(t=>Number.isFinite(own)&&own>125&&Number.isFinite(near(t,site))&&near(t,site)<=25);
  }).sort((a,b)=>(near(anchor,a)??Infinity)-(near(anchor,b)??Infinity)||a.city.localeCompare(b.city));
  if(anchor.trueSeed===1&&overallFirstWeekendPreference){
   const pref=order.findIndex(site=>site.city===overallFirstWeekendPreference);
   if(pref>=0)order.unshift(...order.splice(pref,1));
  }
  return {...pod,anchor,options:order,playIns,originRestrictions};
 });
 const used=Array(8).fill(0), assigned=Array(16), forced=Array(4).fill(0);
 const memo=new Set();
 const lex=(pos,tue,thuOnes,thuTwos)=>{
  if(pos===16)return tue===6;
  const g=groups[pos],seed=g.anchor.trueSeed;
  const key=[pos,tue,thuOnes,thuTwos,used.join(''),forced.join('')].join('/');
  if(memo.has(key))return false;
  for(const site of g.options){
   const si=sites.indexOf(site);
   if(used[si]===2||(!site.fri&&((seed===4&&thuOnes===3)||(seed===8&&thuTwos===3))))continue;
   const n=g.playIns.length,newTue=tue+(site.fri?0:n),starting=site.fri?2:0;
   if(newTue>6||g.originRestrictions.some(xs=>xs.length===0))continue;
   for(const xs of g.originRestrictions)if(xs.length===1)forced[starting+openingSites.indexOf(xs[0])]++;
   const ok=forced[starting]<=3&&forced[starting+1]<=3;
   if(ok){used[si]++;assigned[pos]=site;
    if(lex(pos+1,newTue,thuOnes+Number(!site.fri&&seed<=4),thuTwos+Number(!site.fri&&seed>=5&&seed<=8)))return true;
    used[si]--;
   }
   for(const xs of g.originRestrictions)if(xs.length===1)forced[starting+openingSites.indexOf(xs[0])]--;
  }
  memo.add(key);return false;
 };
 const bookings=lex(0,0,0,0), origins=new Map();
 if(!bookings)violations.push('No legal first-weekend assignment with current venue, host, capacity and turnaround constraints.');
 else{
  groups.forEach((pod,i)=>{
   const site=assigned[i];
   pod.slots.forEach(slot=>slot.site=site);
   pod.playIns.forEach(slot=>{
    const game=opening.find(o=>o.teams===slot.teams);
    if(game)Object.assign(game,{seed:slot.seed,region:pod.region,site,openingDate:site.fri?'March 17':'March 16'});
   });
  });
  for(const day of ['March 16','March 17']){
   const gamesThatDay=opening.filter(o=>o.openingDate===day);
   const minTravel=(pos,usage)=>{
    if(pos===gamesThatDay.length)return {cost:0,sites:[]};
    const o=gamesThatDay[pos];let best=null;
    for(const site of openingSites){
     const idx=openingSites.indexOf(site);
     if(usage[idx]===3||!openingAllowed(o,site))continue;
     const u=usage.slice();u[idx]++;
     const remain=minTravel(pos+1,u);if(!remain)continue;
     const cost=remain.cost+campusMiles(site.point,o.site.point)+o.teams.reduce((t,a)=>t+(near(a,site)||0),0)/2;
     if(!best||cost<best.cost)best={cost,sites:[site,...remain.sites]};
    }
    return best;
   };
   const selection=minTravel(0,[0,0]);
   if(!selection)violations.push('No legal Dayton/Wichita distribution after selecting first-weekend sites.');
   else gamesThatDay.forEach((o,i)=>{o.openingSite=selection.sites[i].city;origins.set(o,selection.sites[i]);});
  }
 }
 firstWeekendReview={
  pods:bookings?groups.map((pod,i)=>({team:pod.anchor.team,trueSeed:pod.anchor.trueSeed,region:pod.region,site:assigned[i].city,arena:assigned[i].arena,miles:near(pod.anchor,assigned[i]),firstChoice:pod.options[0]?.city})):[],
  sitesLegal:bookings&&groups.every((pod,i)=>pod.options.includes(assigned[i]))&&used.every(n=>n===2),
  openingLegal:opening.every(o=>origins.has(o)&&openingAllowed(o,origins.get(o))),
  venueEvidenceAsOf:venueUsage?.through||null
 };
 }else{
  for(const region of regions){
   const slots=bracket[region];
   for(const pod of womenPods){
    const hostSeed=Math.min(...pod),host=slots[hostSeed].teams[0];
    const hostLabel=host.team+' · projected campus host';
    for(const seed of pod){
     const slot=slots[seed];
     slot.site={city:hostLabel,hostId:String(host.team_id)};
     if(slot.opening)Object.assign(opening.find(o=>o.teams===slot.teams),{seed,region,site:slot.site});
    }
   }
  }
 }
 // Audit every generated field, including lower-seed assignments, before publication.
 const geographicReview=women?null:{
  semifinalPaths:[[1,4],[2,3]].map(seeds=>seeds.map(seed=>regions.find(r=>bracket[r][1].trueSeed===seed))),
  verifiedCampuses:selected.filter(t=>nearestRegional.get(t.team_id)).length,
  topSeeds:regions.map(region=>{
   const t=bracket[region][1].teams[0];
   return {team:t.team,trueSeed:t.trueSeed,region,venue:regionSites[region],miles:distances(t)[region],closestRegion:nearestRegional.get(t.team_id)};
  }).sort((a,b)=>a.trueSeed-b.trueSeed)
 };
 const flat=regions.flatMap(r=>Object.values(bracket[r]));
 const placed=flat.flatMap(s=>s.teams);
 const actualOpening=flat.filter(s=>s.opening);
 const expectedAQ=auto.slice(-12).map(t=>t.team_id),expectedAL=at.slice(-12).map(t=>t.team_id);
 const sameSet=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(v=>b.includes(v));
 const check=(label,pass)=>({label,pass:!!pass});
 const expectedAQPairKeys=Array.from({length:6},(_,i)=>[65+i*2,66+i*2].join('/'));
 const actualAQPairKeys=actualOpening.filter(s=>s.bid==='AQ').map(s=>s.teams.map(t=>t.trueSeed).sort((a,b)=>a-b).join('/'));
 const audit=[
  check('Known postseason-ineligible teams excluded',placed.every(t=>!banned(t))),
  check('76 unique teams in 64 bracket slots',placed.length===76&&flat.length===64&&sameSet(placed.map(t=>t.team_id),selected.map(t=>t.team_id))),
  check('32 automatic qualifiers and 44 at-large teams',auto.length===32&&at.length===44&&new Set(auto.map(t=>t.conference)).size===32),
  check('Four slots on each of the 16 seed lines',Array.from({length:16},(_,i)=>flat.filter(s=>s.seed===i+1).length===4).every(Boolean)),
  check('12 Opening Round games, two teams per game, no bid-type crossover',actualOpening.length===12&&actualOpening.every(s=>s.teams.length===2&&s.teams.every(t=>t.bid===(s.bid==='AQ'?'Projected AQ':'At-large')))&&flat.filter(s=>!s.opening).every(s=>s.teams.length===1)),
  check('Exactly the 12 lowest AQs and 12 lowest at-large teams in Opening Round',sameSet(actualOpening.filter(s=>s.bid==='AQ').flatMap(s=>s.teams.map(t=>t.team_id)),expectedAQ)&&sameSet(actualOpening.filter(s=>s.bid==='At-large').flatMap(s=>s.teams.map(t=>t.team_id)),expectedAL)),
  check('Two AQ games on seed 15; four AQ games on seed 16',actualOpening.filter(s=>s.bid==='AQ'&&s.seed===15).length===2&&actualOpening.filter(s=>s.bid==='AQ'&&s.seed===16).length===4),
  check('AQ pairings follow true seeds 65–76 in adjacent pairs',sameSet(actualAQPairKeys,expectedAQPairKeys)),
  check('All placements within one line of initial bracket slot',regions.every((r,j)=>Object.values(bracket[r]).every(s=>Math.abs(s.seed-original.get(grid[j][s.seed-1]))<=1))),
  ...(!women?[check('Opening Round site/date capacity and next-round turnaround',opening.every(o=>o.site&&o.openingDate===(o.site.fri?'March 17':'March 16'))&&['Dayton','Wichita'].every(city=>['March 16','March 17'].every(d=>opening.filter(o=>o.openingSite===city&&o.openingDate===d).length===3)))]:[]),
  ...(!women?[
   check('All regional assignments clear modeled venue and Sunday restrictions',regions.every(r=>Object.values(bracket[r]).every(slot=>allowedRegions(slot).includes(r)))),
   check('Overall No. 1 and No. 4 regional paths share a semifinal, as do No. 2 and No. 3',geographicReview.semifinalPaths.flat().length===4&&new Set(geographicReview.semifinalPaths.flat()).size===4),
   check('Two legal four-team groups at each first-weekend site',firstWeekendReview.sitesLegal),
   check('Opening Round host and facility-use restrictions',firstWeekendReview.openingLegal)
  ]:[]),
  ...(!women?[check('Campus coordinates available for all projected men’s teams',geographicReview.verifiedCampuses===76)]:[]),
  check('Top-four regional true-seed totals differ by no more than six',Math.max(...sums)-Math.min(...sums)<=6),
  ...(women?[
   check('Women’s top-four seed lines follow true-seed order',regions.every((region,i)=>
    [i+1,8-i,9+i,16-i].every((seed,j)=>bracket[region][j+1].trueSeed===seed))),
   check('Women’s Opening Round feeds 12 separate projected campus sites',
    new Set(opening.map(game=>game.site?.hostId)).size===12),
   check('Women’s projected at-large teams are at least .500 in current Division I results',
    at.every(team=>team.wins+team.losses>0&&team.wins>=team.losses))
  ]:[]),
  check('Conference placement and known early rematch checks',meetingIssues.length===0)
 ];
 for(const a of audit)if(!a.pass&&a.label!=='Conference placement and known early rematch checks')violations.push('Audit: '+a.label);
 return {selected,auto,at,bubble:(women?atLargePool:ranked).filter(t=>!selectedMap.has(t.team_id)).slice(0,8),bracket,opening,violations,meetingIssues,placementNotes,audit,excluded,mode:games.length?'Experimental résumé forecast':'Preseason Elo field',regions,pairs,regionSites,geographicReview,firstWeekendReview,aqSeedAdjustments};
}
const api={resume,field,verifiedGames,regions,pairs,sites,regionSites,campusMiles,assignTopRegions};if(typeof module!=='undefined')module.exports=api;root.MBBEngine=api;
})(typeof window!=='undefined'?window:globalThis);
