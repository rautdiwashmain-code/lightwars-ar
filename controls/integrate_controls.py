"""Adds button layouts to game/index.html. Usage: integrate_controls.py in.html out.html. Stops if an anchor has changed."""
import sys
s = open(sys.argv[1], encoding='utf-8').read()
def sub(old, new):
    global s
    if s.count(old) != 1: sys.exit('Anchor found %d times: %s' % (s.count(old), old[:90]))
    s = s.replace(old, new)
def after(old, new): sub(old, old + new)
def before(old, new): sub(old, new + old)

after('<script src="shield/lw-shield.js"></script>\n', '<script src="controls/lw-controls.js"></script>\n')
before('<button id="quit" class="line">', '<button id="layout" class="line" hidden>Customize buttons</button>')
after('<button id="go2" class="line">No camera</button>', '<button id="layout2" class="line" hidden>Customize buttons</button>')
before('/* hud */', '#layout2{grid-column:1/-1}@media(max-height:480px){#title .foot{max-width:520px!important}#title h1{font-size:48px!important}#title .two{grid-template-columns:repeat(3,auto)}#layout2{grid-column:auto}}\n')
before('/* ---------- Looking around:', '''/* ---------- Button layouts. Optional part: without the file the buttons keep their places ---------- */
const layout = window.LWControls?.create({ hud: $('hud'), onOpen: () => { if (!S.kit) Object.assign(S, { kit: { ...CONFIG.kit }, light: CONFIG.player.light, hp: CONFIG.player.hp, over: 0, dbl: 0 }); hudCommon(); }, onChange: n => layoutText(n) });
const layoutText = n => { $('layout').textContent = 'Customize buttons: ' + n; };
if (layout) { $('layout').hidden = $('layout2').hidden = false; layoutText(layout.name); $('layout').onclick = $('layout2').onclick = () => layout.open(); }

''')
# The set of buttons differs per mode, so place them again when a game starts, and never leave the editor open over another screen
after("$('dodge').hidden = look.motion;", " layout?.refresh();")
after("$('hud').hidden = false; $('dodge').hidden = true;", " layout?.refresh();")
sub("function toTitle() { S.mode = 'title';", "function toTitle() { layout?.close(); S.mode = 'title';")
sub("function endMatch() { if (S.mode !== 'pvp') return;", "function endMatch() { if (S.mode !== 'pvp') return; layout?.close();")
open(sys.argv[2], 'w', encoding='utf-8').write(s)
