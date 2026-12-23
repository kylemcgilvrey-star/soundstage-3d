"""Builds headphones.json from AutoEq's published corrections (MIT licence, Jaakko Pasanen)."""
import re, json, sys, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
WANT = """Sony WH-1000XM3|Sony WH-1000XM4|Sony WH-1000XM5|Sony WH-1000XM6|Sony WF-1000XM4|Sony WF-1000XM5|Sony WH-CH720N|Sony WH-CH520|Sony MDR-7506|Sony MDR-V6|Sony PULSE 3D Wireless Headset|Apple AirPods Max|Apple AirPods Pro|Apple AirPods Pro2|Apple AirPods (2nd generation)|Apple AirPods (3rd generation)|Apple AirPods 4|Apple EarPods|Bose QuietComfort 35 II|Bose QuietComfort 45|Bose QuietComfort|Bose QuietComfort Ultra Headphones|Bose QuietComfort Ultra Earbuds|Bose Noise Cancelling Headphones 700|Sennheiser HD 599|Sennheiser HD 560S|Sennheiser HD 600|Sennheiser HD 650|Sennheiser HD 660S|Sennheiser HD 800 S|Sennheiser HD 280 Pro|Sennheiser Momentum 3|Sennheiser Momentum 4 Wireless|Sennheiser MOMENTUM 4 Wireless|Beyerdynamic DT 770 Pro|Beyerdynamic DT 880|Beyerdynamic DT 990 Pro|Beyerdynamic DT 900 Pro X|Beyerdynamic DT 700 Pro X|Audio-Technica ATH-M50x|Audio-Technica ATH-M40x|Audio-Technica ATH-M20x|Audio-Technica ATH-AD700X|AKG K240 Studio|AKG K371|AKG K702|AKG K712 Pro|Beats Solo 4|Beats Solo Pro|Beats Studio Pro|Beats Studio3 Wireless|Beats Studio Buds|Beats Fit Pro|Samsung Galaxy Buds2 Pro|Samsung Galaxy Buds3 Pro|Samsung Galaxy Buds FE|Anker Soundcore Life Q30|Anker Soundcore Space Q45|Anker Soundcore Space One|JBL Tune 760NC|JBL Tune 770NC|JBL Live 660NC|HyperX Cloud II|HyperX Cloud III|HyperX Cloud Alpha|Logitech G Pro X Gaming Headset|Logitech G PRO X 2 LIGHTSPEED|SteelSeries Arctis Nova Pro Wireless|SteelSeries Arctis Nova Pro|SteelSeries Arctis 7|SteelSeries Arctis Nova 7 Wireless|Razer BlackShark V2|Razer BlackShark V2 Pro|Corsair HS80 RGB Wireless|Philips SHP9500|Philips Fidelio X2HR|HIFIMAN Sundara|HIFIMAN Edition XS|HIFIMAN HE400se|Shure SRH840|Shure SRH1540|Shure SE215|Focal Clear|Audeze LCD-X|Audeze Maxwell|Moondrop Aria|Moondrop Chu|7Hz Salnotes Zero|Nothing Ear (2)|Google Pixel Buds Pro|Skullcandy Crusher Evo|Koss Porta Pro|Koss KSC75""".split('|')
idx = open(sys.argv[1], encoding='utf8').read(); rows = re.findall(r'^- \[(.+?)\]\((\./.+)\) by (\S+)', idx, re.M); by = {}
for n, p, who in rows: by.setdefault(n, []).append((['oratory1990','Rtings','crinacle'].index(who) if who in ('oratory1990','Rtings','crinacle') else 9, p, who))
def get(n):
    if n not in by: return n, None
    _, p, who = sorted(by[n])[0]; p = urllib.parse.unquote(p[2:])
    u = 'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/' + urllib.parse.quote(p + '/' + p.split('/')[-1] + ' ParametricEQ.txt')
    try: t = urllib.request.urlopen(u, timeout=30).read().decode()
    except Exception as e: return n, None
    f = [[{'LSC':'lowshelf','PK':'peaking','HSC':'highshelf'}[k], float(a), float(g), float(q)] for k, a, g, q in re.findall(r'ON (\w+) Fc (\S+) Hz Gain (\S+) dB Q (\S+)', t)]
    return n, {'by': who, 'pre': float(re.search(r'Preamp: (\S+)', t)[1]), 'f': f}
with ThreadPoolExecutor(8) as ex: res = list(ex.map(get, WANT))
print('missing', [n for n, v in res if not v]); ok = {n: v for n, v in sorted(res, key=lambda x: x[0].lower()) if v}; print(len(ok))
json.dump(ok, open(sys.argv[2], 'w'), separators=(',', ':'))
