"""Moves the Rounds mode Med kit button into #hud so the button editor can place it.
Usage: patch_medkit.py in.html out.html shop_in.js shop_out.js. Stops without writing if an anchor has changed."""
import sys
def edit(path, pairs):
    s = open(path, encoding='utf-8').read()
    for old, new in pairs:
        if s.count(old) != 1: sys.exit('Anchor found %d times in %s: %s' % (s.count(old), path, old[:90]))
        s = s.replace(old, new)
    return s
page = edit(sys.argv[1], [
    ('#buff{position:absolute;', '#rmed{position:absolute;left:var(--l);top:calc(var(--t) + 124px)}@media(max-height:480px){#rmed{left:calc(var(--l) + 200px);top:calc(var(--t) + 98px)}}\n#buff{position:absolute;'),
    ('  <div class="pad">\n', '  <button id="rmed" class="side" data-ctl="Med kit" hidden>Med kit</button>\n  <div class="pad">\n'),
])
shop = edit(sys.argv[3], [
    ("  const med = el('button', { id: 'rmed', className: 'med', hidden: true, onclick: () => pvp.useMed() });\n  med.dataset.ctl = 'Med kit'; // the button editor finds controls by this\n",
     "  // The page keeps this button in its HUD, so the button editor can place it before a match\n  const med = document.getElementById('rmed') ?? el('button', { id: 'rmed', className: 'med', hidden: true });\n  med.onclick = () => pvp.useMed();\n"),
    ('  wrap.append(shop, end, med, watch);', '  wrap.append(shop, end, watch);\n  if (!med.isConnected) wrap.append(med);'),
    ('return () => { offs.forEach((f) => f()); root.replaceChildren(); };', 'return () => { offs.forEach((f) => f()); med.hidden = true; med.onclick = null; root.replaceChildren(); };'),
])
open(sys.argv[2], 'w', encoding='utf-8').write(page); open(sys.argv[4], 'w', encoding='utf-8').write(shop)
