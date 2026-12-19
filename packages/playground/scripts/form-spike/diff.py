import sys, json, numpy as np
from PIL import Image, ImageDraw, ImageFont
d = sys.argv[1]; dpr = float(sys.argv[2])
cases = ['name','long','para','tiny','choice','unicode']
rows = []; report = {}
for c in cases:
    a = np.asarray(Image.open(f'{d}/{c}-rest.png').convert('L')).astype(int)
    b = np.asarray(Image.open(f'{d}/{c}-typed.png').convert('L')).astype(int)
    h = min(a.shape[0], b.shape[0]); w = min(a.shape[1], b.shape[1]); a=a[:h,:w]; b=b[:h,:w]
    diff = np.abs(a-b)
    ink_a = a < 128; ink_b = b < 128
    def cen(m):
        ys, xs = np.nonzero(m); return (xs.mean(), ys.mean()) if len(xs) else (0,0)
    # ignore the box border: crop 4 device px inside the 3 css px margin + border
    m = int(3*dpr + 2*dpr)
    inner = (slice(m, h-m), slice(m, w-m))
    ca, cb = cen(ink_a[inner]), cen(ink_b[inner])
    # width of ink extent
    def ext(mk):
        ys, xs = np.nonzero(mk); return (xs.min(), xs.max(), ys.min(), ys.max()) if len(xs) else None
    report[c] = dict(
        mean_abs_diff=round(float(diff[inner].mean()),2),
        pct_px_diff_gt64=round(float((diff[inner]>64).mean()*100),2),
        ink_px_rest=int(ink_a[inner].sum()), ink_px_typed=int(ink_b[inner].sum()),
        centroid_shift_css_px=[round((cb[0]-ca[0])/dpr,2), round((cb[1]-ca[1])/dpr,2)],
        extent_rest=ext(ink_a[inner]) and [int(v) for v in ext(ink_a[inner])], extent_typed=ext(ink_b[inner]) and [int(v) for v in ext(ink_b[inner])])
    # triptych: rest / typed / diff (amplified, red)
    A = Image.open(f'{d}/{c}-rest.png').convert('RGB').crop((0,0,w,h)); B = Image.open(f'{d}/{c}-typed.png').convert('RGB').crop((0,0,w,h))
    D = np.full((h,w,3),255,np.uint8); amp = np.clip(diff*3,0,255).astype(np.uint8); D[...,1]=255-amp; D[...,2]=255-amp
    rows.append((c,[A,B,Image.fromarray(D)]))
json.dump(report, open(f'{d}/diff.json','w'), indent=1); print(json.dumps(report, indent=1))
# sheet
lab = 28; pad = 12
W = max(sum(im.width for im in ims)+pad*4 for _,ims in rows); H = sum(max(im.height for im in ims)+lab+pad for _,ims in rows)+lab
sheet = Image.new('RGB',(W,H),'white'); dr = ImageDraw.Draw(sheet)
try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
except: f = None
y = 0
dr.text((pad,y+4),'at rest (raster)   |   typing (browser)   |   difference x3', fill='black', font=f); y += lab
for c, ims in rows:
    r = report[c]
    dr.text((pad,y+4), f"{c}: {r['pct_px_diff_gt64']}% px differ, centroid shift {r['centroid_shift_css_px']} css px", fill='black', font=f); y += lab
    x = pad
    for im in ims: sheet.paste(im,(x,y)); x += im.width+pad
    y += max(im.height for im in ims)+pad
sheet.save(f'{d}/sheet.png')
