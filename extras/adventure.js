// Adventure: a mode for one player. The Ash Host climbs out of your floor, wave after wave, and every eighth wave one of its five lords comes. You carry every gun,
// call artillery, and call your guard, Blitz, to fight beside you. lw-extras.js calls the hooks returned here.
// Nothing is loaded or drawn until the mode is started.
import { createPeople } from './people.js?v=56';
import { createGear } from './gear.js?v=56';
import { createGrowls } from './growls.js?v=56';
import { strike } from './moves.js?v=56';
import { createLastStand } from './laststand.js?v=56';
import { createWorkshop } from './workshop.js?v=56';
import { createGuards, createGuardFight, GUARDS } from './guards.js?v=56';
import { createHost, LORDS } from './host.js?v=56';
import { SOULS, createTricks } from './souls.js?v=56';
import { createShadows } from './shadows.js?v=56';
import { LIGHT } from './roomlight.js?v=56';

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.random() * a.length | 0], wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const SLOTS = ['pulse', 'scar', 'ak47', 'deagle', 'mg', 'launcher', 'khukuri'];
const LAUNCHER = { name: 'Rocket launcher', model: 'scar', real: true, damage: 130, rate: 0.9, mag: 4, reserve: 8, most: 12, crate: 4, reload: 3.4, aimDamage: 1, aimRate: 1, zoom: [1.5, 3], kick: 0.05, width: 0.02, shell: true };
export const RULES = { live: 6, helpFor: 30, helpRest: 14, strikes: 2, strikesMost: 4, heal: 40, easy: 0.72, plate: 0.76, spread: 0.95 }; // plate: how much of a bullet gets through their armour, set for guns that always have their best parts; spread: how far to each side they come from, in radians, so you can stay seated
const CSS = `
body.adv #radar,body.adv #dmg,body.adv #core,body.adv #lamps,body.adv .combo,body.adv #combo,body.adv #score,body.adv #grenade{display:none!important}
body.adv #dodge,body.adv #wave:not(.boss){display:none!important}body.adv #hud .arrow{filter:opacity(.7)}
.advb{position:fixed;z-index:1;width:54px;height:54px;border-radius:50%;border:2px solid #ffffffd9;background:var(--glass,#0b110f80);color:#fff;display:none;place-items:center;padding:0;touch-action:manipulation}
#advd{position:fixed;inset:0;pointer-events:none;display:none;background:radial-gradient(ellipse at 50% 55%,#0b0e1a3d 30%,#05060ca6)}body.adv #advd{display:block}#advd.real{background-image:none}
body.adv .advb,body.gds #crewb{display:grid}.advb svg{width:28px;height:28px}.advb.down{background:#ffffff59}.advb.wait{border-color:#ffffff4d}.advb.wait svg{opacity:.4}
.advb::after{content:"";position:absolute;inset:-2px;border-radius:50%;background:conic-gradient(#fff calc(var(--k,1)*1turn),#0000 0);-webkit-mask:radial-gradient(farthest-side,#0000 calc(100% - 3px),#000 calc(100% - 2px));mask:radial-gradient(farthest-side,#0000 calc(100% - 3px),#000 calc(100% - 2px))}.advb.full::after{display:none}
.advb span{position:absolute;right:-5px;top:-5px;min-width:20px;height:20px;border-radius:10px;background:#fff;color:#131a28;font:600 13px/20px Saira,system-ui,sans-serif;text-align:center}
#crewb{right:calc(var(--r) + var(--in,30px) + 14px);bottom:calc(var(--low,90px) + var(--big,84px) + 74px)}#artyb{left:calc(var(--l) + var(--in,30px) + 14px);bottom:calc(var(--low,90px) + var(--big,84px) + 18px)}
body #crewb{border-color:#a8dcff;background:#07060a url(@FACE@) center/cover;box-shadow:0 0 16px -4px #a8dcff}#crewb svg{display:none}#crewb.wait{filter:grayscale(1) brightness(.55);box-shadow:none}#crewb::after{content:"";position:absolute;inset:-3px;border-radius:50%;background:conic-gradient(#e9f7ff calc(var(--k,1)*1turn),#0000 0);-webkit-mask:radial-gradient(farthest-side,#0000 calc(100% - 4px),#000 calc(100% - 3px));mask:radial-gradient(farthest-side,#0000 calc(100% - 4px),#000 calc(100% - 3px))}#crewb.call{animation:gcall .7s infinite alternate}@keyframes gcall{to{box-shadow:0 0 30px 8px #a8dcff}}
body.adv #slots{gap:4px!important}body.adv #slots button{width:48px!important}body.adv #slots:not(.open) button:not(.on){display:none!important}body.adv #slots:not(.open) .on{border-color:#ffffff66!important}
#advcard{position:fixed;left:0;right:0;top:calc(var(--t) + 62px);z-index:2;text-align:center;pointer-events:none;opacity:0;transition:opacity .35s;color:#fff;text-shadow:0 2px 8px #000c,0 0 2px #000;padding:0 18%}
#advcard.on{opacity:1}#advcard b{display:block;font:italic 800 38px/1 "Saira Extra Condensed",sans-serif;text-transform:uppercase;letter-spacing:.02em}#advcard span{font:500 15px/1.35 Saira,system-ui,sans-serif}
#laststand{background:linear-gradient(#1a1030,#7a2418 55%,#ff8a2c)}#adventure{background:url("data:image/svg+xml;base64,@SVG@") center/cover}
#pick.n6{grid-template-columns:repeat(6,1fr);gap:8px}#pick.n6 .mode{padding-left:14px;padding-right:14px;clip-path:polygon(14px 0,100% 0,calc(100% - 14px) 100%,0 100%)!important}#pick.n6 .mode b{font-size:min(15px,1.75vw)!important}#pick.n6 .mode span{font-size:min(12px,1.45vw)!important}#pick.n5{grid-template-columns:repeat(5,1fr)}#pick.n4{grid-template-columns:repeat(4,1fr)}#pick.n5 .mode,#pick.n4 .mode{padding-left:18px;padding-right:18px}#pick.n5 .mode b{font-size:min(17px,2vw)!important}#pick.n4 .mode b{font-size:min(19px,2.5vw)!important}#pick.n5 .mode span{font-size:min(13px,1.7vw)!important}#pick.n5 .mode{clip-path:polygon(18px 0,100% 0,calc(100% - 18px) 100%,0 100%)!important}
@media(orientation:portrait){#pick.n6,#pick.n5,#pick.n4{grid-template-columns:1fr}}`;
const ART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 240" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#2a0f3f"/><stop offset=".6" stop-color="#b8322a"/><stop offset="1" stop-color="#ff9a3c"/></linearGradient></defs><rect width="300" height="240" fill="url(#a)"/><circle cx="212" cy="66" r="34" fill="#ffe7b0"/><path fill="#1a0b22" d="M0 200c60-18 120-8 170-14s90-10 130 2v52H0z"/></svg>`;

export function createAdventure(g, { ranks, guest }) {
  const { THREE, $, S, CONFIG, scene, camera, snd, vis, store, ex, slots } = g, V3 = THREE.Vector3, F = CONFIG.floor;
  const el = (html, to) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const e = t.content.firstChild; to.append(e); return e; };
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS.replace('@SVG@', btoa(ART)).replace('@FACE@', new URL('./blitz.webp', import.meta.url).href) }));
  const card = el('<div id="advcard"><b></b><span></span></div>', $('hud'));
  const mood = document.createElement('div'); mood.id = 'advd'; $('cam').after(mood); // the room a little darker, under everything that is drawn
  const crewB = el('<button id="crewb" class="advb" data-ctl="Guards" aria-label="Call Blitz, your guard"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"><path d="M16 3l10 4v8c0 7-4 11-10 14C10 26 6 22 6 15V7z"/><path fill="currentColor" stroke="none" d="M16 9l2 4.500 4.800.500-3.600 3.200 1 4.800-4.200-2.500-4.200 2.500 1-4.800L9.200 14l4.800-.500z"/></svg><span></span></button>', $('hud'));
  const artyB = el('<button id="artyb" class="advb" data-ctl="Artillery" aria-label="Artillery"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.200"><circle cx="16" cy="19" r="8"/><path d="M16 7v7M16 24v6M4 19h7M21 19h7"/><path fill="currentColor" stroke="none" d="M13.500 1h5l1 5-3.500 4-3.500-4z"/></svg><span></span></button>', $('hud'));

  let on = false, kit = null, busy = null, clock = 0, jobs = [], foes = [], bodies = [], holes = [], shells = [], stage = 0, plan = null, nextIn = 0, rests = [0], pickT = 0, dimT = 0, strikes = 0, openT = 0, attackers = 0, cardT = 0, pals = [], seen = new Set(), slowT = 0, slowK = 1, chain = 0, chainT = 0, burstN = 0, burstT = 0, helped = false;
  const tint = new THREE.Color(1, 1, 1), DUSK = new THREE.Color(0.94, 0.78, 0.68), lamp = { value: new V3(-0.42, 0.8, 0.43).normalize() }, eye = () => g.eye();
  const later = (s, f) => jobs.push([clock + s, f]);
  const tell = (name, story, s = 3.4) => { card.firstChild.textContent = name; card.lastChild.textContent = story || ''; card.classList.add('on'); cardT = s; };

  // ---------- loading, the first time only ----------
  async function load() {
    if (kit) return kit; if (busy) return busy;
    return (busy = (async () => {
      if (!vis) throw new Error('Adventure needs the 3D models'); const ok = await vis.loadHuman(); if (!ok) throw new Error('No body');
      const room = () => tint, gear = createGear(THREE, { lamp, room }), people = createPeople(THREE, { vis, scene, floor: F, lamp }), sound = createGrowls({ snd, eye });
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), f = x.createRadialGradient(64, 64, 4, 64, 64, 64); f.addColorStop(0, '#000c'); f.addColorStop(0.5, '#0007'); f.addColorStop(1, '#0000'); x.fillStyle = f; x.fillRect(0, 0, 128, 128); const dark = new THREE.CanvasTexture(c);
      const disc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blob = (s, z = s) => { const m = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ map: dark, transparent: true, depthWrite: false, opacity: 0.75 })); m.scale.set(s, 1, z); m.position.y = F + 0.01; scene.add(m); return m; };
      const craft = createWorkshop(THREE, { gear, scene, floor: F }), guards = createGuards(THREE, { people, gear, craft }), host = createHost(THREE, { people, gear, craft }), shadows = createShadows(THREE, { scene, renderer: g.renderer, lamp, floor: F });
      kit = { guards, host, shadows, gear, people, sound, blob, disc, hole: holeShape(), rocks: gear.forge([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => [new THREE.IcosahedronGeometry(0.05 + (i % 4) * 0.022, 0), i % 3 ? 0x3a2f24 : 0x5a4a38, { at: [Math.cos(i * 0.628) * (0.42 + (i % 3) * 0.07), 0.01, Math.sin(i * 0.628) * (0.36 + (i % 2) * 0.09)], turn: [i, i * 2, i * 3] }])) }; arm(); return kit;
    })().catch((e) => { busy = null; throw e; }));
  }
  /** The launcher sits in the hands of a rifle whose own shape is hidden. */
  function arm() {
    if (g.guns.launcher) return; CONFIG.guns.launcher = { ...LAUNCHER }; const m = vis.blaster('scar'), { rod, ring, box, lathe, cone, ball } = kit.gear.geo, M = { metal: 0.8 }, T = [-Math.PI / 2, 0, 0], O = 0x4c5638, D = 0x23262a; m.hullMat.visible = m.glowMat.visible = false; for (const a of m.anchors) a.on = 0;
    const tube = kit.gear.mesh([[rod(0.05, 0.05, 0.86, 26), O, { at: [0, 0.062, -0.1], turn: T, metal: 0.25 }], [lathe([[0.044, 0], [0.066, 0], [0.068, 0.03], [0.054, 0.09], [0.044, 0.09]], 26), D, { at: [0, 0.062, -0.45], turn: T, ...M }], [lathe([[0.044, 0], [0.078, -0.09], [0.074, -0.09], [0.04, 0]], 26), D, { at: [0, 0.062, 0.33], turn: T, ...M }], ...[-0.34, -0.12, 0.12, 0.27].map((z) => [ring(0.051, 0.006, 26), D, { at: [0, 0.062, z], ...M }]), [ring(0.051, 0.007, 26), 0xd8a62a, { at: [0, 0.062, -0.4], metal: 0.2 }],
      [box(0.03, 0.03, 0.13), D, { at: [0, -0.004, 0.02], metal: 0.3 }], [box(0.026, 0.022, 0.16), D, { at: [-0.058, 0.1, -0.06], metal: 0.5 }], [rod(0.02, 0.024, 0.13, 16), D, { at: [-0.062, 0.122, -0.07], turn: T, metal: 0.6 }], [rod(0.017, 0.017, 0.004, 16), 0x16283a, { at: [-0.062, 0.122, 0.0], turn: T, metal: 0.9 }], [box(0.05, 0.012, 0.2), D, { at: [0, 0.004, -0.19], metal: 0.3 }], [cone(0.038, 0.12, 18), 0x6a2018, { at: [0, 0.062, -0.55], turn: T, metal: 0.3 }], [ball(0.012), 0xc8ccd0, { at: [0, 0.062, -0.61], ...M }]]);
    kit.launcherMat = tube.material; kit.launcher = tube; m.pic = new URL('./launcher.webp', import.meta.url).href; tube.scale.setScalar(0.62); tube.position.set(0.012, 0.004, -0.13); m.rig.add(tube); m.object3d.visible = false; m.setFinish = m.setParts = () => {}; g.guns.launcher = m; g.gunRig.add(m.object3d);
  }
  const holeShape = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.translate(128, 128); x.fillStyle = '#0b0705'; x.beginPath(); for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, r = 70 + 16 * Math.sin(i * 2.4) + 9 * Math.sin(i * 5.1); x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); x.strokeStyle = '#1a110bdd'; x.lineCap = 'round'; for (let i = 0; i < 13; i++) { let a = i / 13 * TAU + Math.sin(i * 9) * 0.2, r = 66; x.lineWidth = 5; x.beginPath(); x.moveTo(Math.cos(a) * r, Math.sin(a) * r); for (let j = 0; j < 4; j++) { r += 14; a += Math.sin(i * 3 + j * 5) * 0.16; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

  // ---------- marks on the room ----------
  const dust = (p, s = 1, c = 0x8a7a64) => { g.burst(p, c, Math.round(14 * s) + 4, 1.8 * s + 0.6); };
  function openFloor(x, z, s) { const m = new THREE.Mesh(kit.disc, new THREE.MeshBasicMaterial({ map: kit.hole, transparent: true, depthWrite: false })); m.position.set(x, F + 0.006, z); m.rotation.y = rnd(0, 6); scene.add(m); const r = kit.gear.mesh(kit.rocks); r.position.set(x, F, z); r.rotation.y = rnd(0, 6); scene.add(r); holes.push({ m, r, s, t: 0 }); }
  const flesh = (e) => e.stuff === 'human', SPARK = { ash: 0xff7a20 };
  function blood(e, at, k = 1) { if (flesh(e)) { if (ex('blood')) g.burst(at, 0x9a1010, Math.round(12 * k), 2.2); } else g.burst(at, SPARK[e.stuff] || 0xffffff, Math.round(12 * k), 2.8); }

  // ---------- everything that can be shot ----------
  const A = new V3(), B = new V3(), C = new V3(), D = new V3(), P = new V3();
  const bonePos = (body, n, out) => out.setFromMatrixPosition(body.bone[n].matrixWorld);
  /** Does the line from o along d pass within r of the stretch a to b? Answers how far along, or 0. */
  function touches(o, d, a, b, r) {
    const u = C.subVectors(b, a), w = D.subVectors(o, a), uu = u.dot(u), ud = u.dot(d), wu = w.dot(u), wd = w.dot(d), k = uu - ud * ud; let s = k > 1e-5 ? clamp((wu - ud * wd) / k, 0, 1) : 0; const t = Math.max(0, s * ud - wd); s = uu > 1e-6 ? clamp((t * ud + wu) / uu, 0, 1) : 0;
    P.copy(o).addScaledVector(d, t).sub(a).addScaledVector(u, -s); return t > 0.05 && P.lengthSq() < r * r ? t : 0;
  }
  const PERSON = [['head', 'neck', 'head', 0.125, 1], ['body', 'hips', 'neck', 0.19, 0], ['limb', 'armL', 'foreL', 0.075, 0], ['limb', 'foreL', 'handL', 0.07, 0], ['limb', 'armR', 'foreR', 0.075, 0], ['limb', 'foreR', 'handR', 0.07, 0], ['limb', 'thighL', 'shinL', 0.1, 0], ['limb', 'shinL', 'footL', 0.085, 0], ['limb', 'thighR', 'shinR', 0.1, 0], ['limb', 'shinR', 'footR', 0.085, 0]];
  function ray(e, o, d, more) {
    if (e.gone) return 0; let best = 0, zone = null, deep = 0; const b = e.body, z = b.size, list = PERSON; if (touches(o, d, e.pos, e.pos, 1.4 * z + 0.9) === 0) return 0;
    if (e.shield && !e.open) { bonePos(b, 'handL', A); B.copy(A); A.y -= 0.32 * z; B.y += 0.3 * z; const t = touches(o, d, A, B, 0.33 * z); if (t) { best = t; zone = 'guard'; deep = 0.1; } }
    for (const [name, from, to, r, ahead] of list) { bonePos(b, from, A); bonePos(b, to, B); if (ahead) B.y += 0.13 * z; const t = touches(o, d, A, B, r * z + more); if (t && (!best || t < best) && !(zone === 'guard' && name === 'body')) { best = t; zone = name; deep = r * z * 0.85; } }
    if (e.core && best) { A.copy(b.rest.chest).multiplyScalar(-1); A.x += 0; A.y += 1.285; A.z -= 0.15; A.applyMatrix4(b.bone.chest.matrixWorld); if (P.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)).dot(d) < 0) { const t = touches(o, d, A, B.copy(A).setY(A.y + 0.001), 0.105 * z + more); if (t && t < best + 0.5 * z) { best = t; zone = 'core'; deep = 0; } } }
    if (best) (e.spot ||= new V3()).copy(o).addScaledVector(d, best - deep); e.zone = zone; return best;
  }
  const UP = new V3(0, 1, 0), STUB = { hit() {}, setHealth() {}, setCharge() {}, setShield() {}, setPhase() {}, dispose() {} };
  function add(body, o) {
    const e = { type: 'adv', d: { hp: o.hp, r: 0.42 * body.size, dmg: (o.dmg *= RULES.easy), pts: o.pts || 100 }, m: { g: new THREE.Group(), v: STUB }, shade: { position: new V3(), material: { dispose() {} }, removeFromParent() {} }, nodes: [], t: 0, stun: 0, charge: 0, cd: 0, hitT: 0, r: 9, pos: new V3(), brain: () => {}, body, x: o.x, z: o.z, yaw: 0, y: 0, state: 'rise', st: 0, rest: rnd(0.3, 1), poise: 0, side: Math.random() < 0.5 ? -1 : 1, ...o, max: o.hp };
    e.az = Math.atan2(e.x, -e.z); e.ray = (a, d, more) => ray(e, a, d, more); e.at_ = () => bonePos(body, 'spine1', new V3()); e.take = (n, blast) => take(e, n, blast); e.dies = () => dies(e); e.hue = flesh(e) ? 0x9a1010 : SPARK[e.stuff];
    e.dark = kit.blob(0.95 * body.size); e.dark.visible = !!o.ally; e.yaw = Math.atan2(e.x, e.z); body.place(e.x, e.z, e.yaw); body.step(0.001); body.pose(); body.o.updateMatrixWorld(true); e.pos.copy(e.at_()); if (o.ally) return e; foes.push(e); S.foes.push(e); if (o.big) { S.bossE = e; S.bossName = o.name; } return e;
  }
  /** A hit: where it lands decides what it does. */
  function take(e, n, blast) {
    const z = e.zone; e.zone = null; e.lastHit = blast ? '' : z; const at = e.at_(); if (e.state === 'rise') n *= 0.6; if (z && !blast && !helped) n *= RULES.plate;
    if (z === 'guard' && !blast) { kit.sound.play('clank', at, { volume: 0.7 }); g.burst(bonePos(e.body, 'handL', A).clone(), 0xffe0a0, 8, 3); e.body.jolt(0.3, 0); e.guardHits = (e.guardHits || 0) + n; if (e.guardHits > 90) { e.guardHits = 0; stagger(e, 1.6); } return 0; }
    let k = blast ? 1 : { head: 2.4, limb: 0.65, core: 3.4 }[z] || 1; if (z === 'core') { g.burst(e.spot, 0xffc060, 26, 4); kit.sound.play('poof', at, { rate: 1.5, volume: 0.8 }); e.poise += n; } if (e.shock > 0) k *= 1.35; n = last.take(e, n * k);
    if (!blast) blood(e, z === 'head' ? bonePos(e.body, 'head', new V3()) : at, z === 'head' ? 1.3 : 0.8); kit.sound.play(z === 'head' || flesh(e) ? 'cut' : 'clank', at, { volume: z === 'head' ? 0.5 : 0.28, rate: z === 'head' ? 0.8 : 1.15 });
    if (!blast && z) wound(e, z); if (blast?.isVector3 && !e.big) e.toss = new V3(e.x - blast.x, 0, e.z - blast.z).normalize().multiplyScalar(clamp(n / 34, 1, 3.4)).setY(clamp(n / 26, 1.8, 4.2));
    e.body.jolt(clamp(n / 26, 0.35, 2.2) / (e.big ? 5 : 1), rnd(-1, 1)); e.poise += n; const hold = e.poiseMax || 40; if (e.poise > hold) { e.poise = 0; stagger(e, e.big ? 0.7 : 0.55); } if (e.leapT > 0 && n > 12) { e.leapT = 0; e.vy = Math.min(e.vy, 0); e.fell = true; stagger(e, 1.5); }
    return n;
  }
  /** A shot leaves its mark on the body, where it went in. */
  function wound(e, z) {
    const w = e.body.u?.wounds?.value; if (!w || e.stuff === 'human') return; const T = z === 'head' ? ['head'] : z === 'body' || z === 'core' ? ['chest', 'spine1', 'spine', 'hips'] : ['armL', 'foreL', 'armR', 'foreR', 'thighL', 'shinL', 'thighR', 'shinR']; let best = null, d = 1e9; for (const n of T) { if (!e.body.bone[n] || !e.body.rest[n]) continue; const x = bonePos(e.body, n, A).distanceTo(e.spot); if (x < d) { d = x; best = n; } }
    if (!best) return; if (!e.cut) { e.cut = 0; if (!flesh(e)) e.body.u.woundC.value.set(SPARK[e.stuff]).multiplyScalar(2.2); } const p = e.body.bone[best].worldToLocal(P.copy(e.spot)).add(e.body.rest[best]); w.set([p.x, p.y, p.z, z === 'head' ? 0.034 : rnd(0.036, 0.052)], (e.cut++ % 8) * 4);
  }
  const byAlly = (f) => { helped = true; f(); helped = false; }, slow = (s, k = 0.3) => { if (s > slowT) { slowT = s; slowK = k; } };
  const CHAIN = { 3: ['Three in a row', ''], 5: ['Unstoppable', 'One more artillery call'], 8: ['They are afraid of you', 'You feel stronger'], 12: ['Legend', 'One more artillery call'] };
  /** What makes a kill feel like one: runs of kills, and time that slows when it was a big one. */
  function thrill(e) { if (last?.won) return;
    burstN = burstT > 0 ? burstN + 1 : 1; burstT = 0.35; if (e.big) slow(1.5, 0.22); else if (burstN === 3) slow(0.75, 0.25); if (helped) return; chain++; chainT = 3.2; const c = CHAIN[chain]; if (!c) return; tell(c[0], c[1], 1.6); snd.fx('wave_clear'); if (chain === 5 || chain === 12) strikes = Math.min(RULES.strikesMost, strikes + 1); if (chain === 8) S.hp = Math.min(CONFIG.player.hp, S.hp + 25);
  }
  /** A red drum. One good shot, and everything near it flies. */
  let DRUM = null; const drums = [];
  function drum(x, z) {
    DRUM ||= kit.gear.forge([[kit.gear.geo.rod(0.27, 0.27, 0.84, 26), 0xa81712, { at: [0, 0.42, 0], metal: 0.45 }], ...[0.02, 0.29, 0.56, 0.83].map((y) => [kit.gear.geo.ring(0.272, 0.013, 30), 0x7c100c, { at: [0, y, 0], turn: [Math.PI / 2, 0, 0], metal: 0.6 }]), [kit.gear.geo.rod(0.25, 0.25, 0.012, 24), 0x5c1410, { at: [0, 0.842, 0], metal: 0.6 }], [kit.gear.geo.rod(0.035, 0.035, 0.03, 10), 0x2a2a2a, { at: [0.12, 0.855, 0.05], metal: 0.8 }], ...[0, 1, 2, 3].map((i) => [kit.gear.geo.box(0.12, 0.12, 0.008), 0xf0b414, { at: [Math.sin(i * 1.571) * 0.268, 0.43, -Math.cos(i * 1.571) * 0.268], turn: [0, -i * 1.571, 0.785] }])]);
    const o = kit.gear.mesh(DRUM), dark = kit.blob(0.95); o.position.set(x, F, z); o.rotation.y = rnd(0, 6); dark.position.set(x, F + 0.011, z); scene.add(o); kit.shadows.cast(o); const lo = new V3(x, F + 0.12, z), hi = new V3(x, F + 0.74, z);
    const e = { type: 'adv', drum: true, size: 0.4, name: 'Drum', d: { hp: 22, r: 0.3, dmg: 0, pts: 50 }, hp: 22, max: 22, m: { g: new THREE.Group(), v: STUB }, shade: { position: new V3(), material: { dispose() {} }, removeFromParent() {} }, nodes: [], t: 0, stun: 0, charge: 0, cd: 0, hitT: 0, r: Math.hypot(x, z), az: Math.atan2(x, -z), pos: new V3(x, F + 0.45, z), hue: 0xffc070, brain() {}, x, z, o, dark };
    e.free = () => { o.removeFromParent(); o.material.dispose(); dark.removeFromParent(); dark.material.dispose(); drums.splice(drums.indexOf(e), 1); S.foes = S.foes.filter((f) => f !== e); }; e.at_ = () => e.pos.clone(); e.ray = (a, d, more) => touches(a, d, lo, hi, 0.28 + more); e.take = (n) => (kit.sound.play('clank', e.pos, { volume: 0.6 }), n);
    e.dies = () => { S.kills--; e.free(); later(0.04, () => { g.blast(e.pos, 2.7, 150, 'explosion', 'grenade'); dust(e.pos, 3, 0x3a2a20); S.shake = 0.35; for (const p of [...last.allies]) if (Math.hypot(p.x - x, p.z - z) < 2) p.body.jolt(1, 1); }); }; drums.push(e); S.foes.push(e); return e;
  }
  /** Your guard. */
  function hero(c, at) { const h = kit.guards.make(c), e = add(h.body, { ally: true, hp: c.hp, dmg: 0, speed: c.speed, kind: 'hero', stuff: 'human', hero: h, fighter: c, name: c.name, two: h.two, reach: h.reach * c.size, size: c.size, mats: h.mats, poiseMax: 1e9, ...at }); e.dark.scale.multiplyScalar(0.8); kit.shadows.cast(h.cape.m); return e; }
  function stagger(e, s) { e.shock = Math.max(e.shock || 0, s); if (e.body.act) { e.body.act = null; e.body.turnBy = e.body.hop = e.body.flip = 0; } e.body.landed = null; free(e); if (e.state !== 'rise') { e.state = 'hold'; e.st = 0; } }
  const free = (e) => { if (e.token) { e.token = false; attackers--; } }, claim = (e, most = 2) => e.token || (attackers < most && (e.token = true, attackers++, true));
  function dies(e) {
    e.gone = true; free(e); foes.splice(foes.indexOf(e), 1); if (!helped) S.hp = Math.min(CONFIG.player.hp, S.hp + 4); const at = e.at_(); blood(e, at, 2.4); thrill(e); if (!flesh(e)) { g.burst(at, SPARK[e.stuff], 40, 4); g.burst(at, 0x6a625c, 22, 2); g.vis?.fx.impact(at, { color: SPARK[e.stuff], size: 0.7 }); }
    kit.sound.play('dying', at, { rate: 0.85 / Math.sqrt(e.body.size) }); e.body.turnBy = e.body.hop = 0; e.body.act = null; e.body.speed = 0; e.body.sit = 0; e.hold_ = false; if (!e.lie) { e.body.flip = 0; e.body.fall(); } if (e.kind === 'bomber') { const p = e.at_(); later(0.06, () => { if (on && S.mode === 'play') boom(p, 2.1, 110, 13); }); } bodies.push({ e, t: 0, y: e.lie ? e.body.o.position.y - F : e.y, v: e.lie ? null : e.toss, lie: e.lie }); g.buzz(e.big ? [60, 40, 120] : 25);
    if (bodies.length > 4) bodies[0].t = Math.max(bodies[0].t, 2.8);
    if (e.big) { S.bossE = null; S.shake = 0.5; kit.sound.play('bellow', at); for (const f of [...foes]) if (last.on) later(rnd(0.1, 0.7), () => { if (!f.gone) { f.hp = 0; g.kill(f); } }); else stagger(f, 2); if (plan) plan.list = []; strikes = Math.min(RULES.strikesMost, strikes + 1); tell(e.name + ' is down', last.on ? 'The fire under the floor sinks' : 'The others do not stop', 3); }
  }

  // ---------- blows ----------
  const far = (e) => Math.hypot(e.x, e.z);
  /** e's blow arrives. reach is measured from its middle to you. */
  function hit(e, reach, dmg, sound = 'thud', from) {
    const p = from || e.at_(); if (S.mode !== 'play' || e.gone || Math.hypot(e.x - S.side * 0.5, e.z) > reach) { kit.sound.play('whoosh', p, { volume: 0.6 }); return false; }
    if (g.shield?.block(p, dmg)) { kit.sound.play('clank', p); stagger(e, 0.9); return false; }
    kit.sound.play(sound, p, { volume: 1.1 }); g.hurt(dmg, p); return S.mode === 'play';
  }
  /** Something thrown or fired at you. The page moves it, and the shield or a good shot stops it. */
  function fire(e, from, { speed = 9, dmg = 9, look, size = 1, spin = 0, wide = 0.12, color } = {}) {
    const to = eye().add(new V3(rnd(-wide, wide), rnd(-0.18, 0.02), 0)), v = to.sub(from).normalize(), o = new THREE.Group(); o.position.copy(from).addScaledVector(v, 0.15); o.lookAt(from.clone().addScaledVector(v, 5)); let mat;
    if (look) { const w = kit.gear.weapon(look, e.fighter.a, e.fighter.b); w.o.rotation.y = Math.PI; w.o.scale.setScalar(size); mat = w.o.material; const h = new THREE.Group(); h.add(w.o); o.add(h); o.userData.spin = h; } else { const m = new THREE.Mesh(BALL, new THREE.MeshBasicMaterial({ color: 0xffffff })); m.scale.set(0.035 * size, 0.035 * size, 0.16 * size); mat = m.material; const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: color ?? 0xffa040, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, map: GLOW })); s.scale.setScalar(0.34 * size); o.add(m, s); }
    o.userData.free = () => mat.dispose(); scene.add(o); S.bolts.push({ o, v: v.multiplyScalar(speed), dmg, from: from.clone(), life: 4, spin });
  }
  const BALL = new THREE.SphereGeometry(1, 10, 8), GLOW = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), f = x.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#fff'); f.addColorStop(0.3, '#fff9'); f.addColorStop(1, '#fff0'); x.fillStyle = f; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

  // ---------- moving about ----------
  const face = (e, dt, k = 5, to) => { const want = to ?? Math.atan2(e.x, e.z), d = wrap(want - e.yaw), turn = clamp(d, -k * dt, k * dt); e.yaw = wrap(e.yaw + turn); return Math.abs(d); };
  /** Goes towards a spot. Bodies push each other apart, and nobody walks through you. */
  function go(e, x, z, speed, dt, { turn = 5, look, near = 0.75 } = {}) {
    let dx = x - e.x, dz = z - e.z; const d = Math.hypot(dx, dz); if (d < 0.03) { e.body.speed *= 0.8; return d; } dx /= d; dz /= d; for (const f of last.on ? [...foes, ...last.allies] : [...foes, ...pals]) if (f !== e && !f.gone) { const ax = e.x - f.x, az = e.z - f.z, n = Math.hypot(ax, az), r = 0.42 * (e.body.size + f.body.size); if (n < r && n > 0.01) { const w = (r - n) / r * 1.6; dx += ax / n * w; dz += az / n * w; } }
    const l = Math.hypot(dx, dz) || 1, v = Math.min(speed, d / dt); dx /= l; dz /= l; e.x += dx * v * dt; e.z += dz * v * dt; const r = far(e); if (r < near) { e.x *= near / Math.max(r, 0.01); e.z *= near / Math.max(r, 0.01); }
    e.body.speed += (v - e.body.speed) * Math.min(1, dt * 9); const f = look ?? Math.atan2(-dx, -dz); face(e, dt, turn, f); e.body.strafe = look === undefined ? 0 : wrap(Math.atan2(-dx, -dz) - e.yaw); return d;
  }
  const ring = (e, r, a) => { const h = Math.atan2(e.x, -e.z) + a; return [Math.sin(h) * r, -Math.cos(h) * r]; };
  const spot = (r, side) => { const h = heading() + (side ?? rnd(-1, 1)) * Math.min(RULES.spread, 0.35 + S.wave * 0.08); return { x: Math.sin(h) * r, z: -Math.cos(h) * r }; }; let front = 0; const heading = () => front;
  const act = (e, name, o = {}) => strike(e.body, name, o);

  // ---------- the Ash Host ----------
  /** One soldier comes. kind is a name from host.js, o changes what it is: { size, hp, name, way, big, x, z, side, weak }. */
  function soldier(kind, o = {}) {
    const h = kit.host.make(kind, { ...o, lone: o.big }), K = h.K, ranged = ['shoot', 'gun', 'bomb', 'call'].includes(K.way), k = (1 + (S.wave - 1) * 0.04) * (o.weak ? 0.6 : 1), big = o.big, at = o.x !== undefined ? { x: o.x, z: o.z } : spot(big ? 6.8 : ranged ? rnd(5.8, 7.2) : rnd(4.8, 6.8), o.side);
    const Q = SOULS[kind], e = add(h.body, { soul: Q, glow: Q.glow, trickT: rnd(2, 5), habitT: rnd(1.5, 5), hp: K.hp * k * (big ? 1 : Q.hp), speed: K.speed * Q.speed * rnd(0.94, 1.08), dmg: (last.act === 'alone' ? 0.6 : last.act === 'king' ? 0.42 : last.on ? 0.75 : Math.min(1.2, 0.46 + S.wave * 0.035)) * K.dmg * Q.dmg * (big && kind !== 'king' ? 1.4 : 1), pts: big ? 5000 : K.pts, poiseMax: K.poise * (big && kind !== 'king' ? 4.5 : 1), kind, way: K.way, stuff: 'ash', fighter: K, name: K.name, two: h.two, gun: false, shield: K.left === 'tower', core: K.core, reach: h.reach, size: h.size, mats: h.mats, worn: h, big, ...at });
    if (o.king) { e.state = 'hold'; return e; } if (!last.on && !big && !seen.has(kind)) { seen.add(kind); later(0.9, () => { if (!e.gone) tell(Q.temper, Q.about, 2.4); }); } if (kind === 'stalker') { e.state = 'appear'; e.fadeIn = 1; puffAt(e); return e; }
    e.y = -1.95 * e.size; e.riseT = big ? 3 : kind === 'brute' ? 2.2 : kind === 'axe' ? 0.9 : 1.6; openFloor(e.x, e.z, 1.5 * e.size); dust(new V3(e.x, F + 0.05, e.z), e.size > 1.3 ? 3 : 1); g.burst(new V3(e.x, F + 0.1, e.z), e.glow, e.size > 1.3 ? 50 : 22, 2.6); kit.sound.play('dirt', e.pos, { rate: e.size > 1.3 ? 0.6 : 1 }); return e;
  }
  const puffAt = (e) => { const p = new V3(e.x, F + 0.9 * e.body.size, e.z); g.burst(p, 0x4a4240, 34, 2.4); g.vis?.fx.impact(p, { color: e.glow, size: 0.8 }); kit.sound.play('poof', p); };
  const blows = (e) => { const w = e.fighter.right; return { spear: ['thrust', 'thrust', 'slash'], rifle: ['bash', 'kick'], bomb: ['punch', 'kick'], torch: ['slash', 'bash'] }[w] || (e.shield ? ['slash', 'back', 'bash'] : ['hammer', 'great'].includes(w) ? ['chop', 'slash', 'whirl'] : w === 'sword' ? ['slash', 'back', 'thrust', 'chop', 'kick'] : ['slash', 'back', 'chop', 'kick']); };
  function swing(e, name, { pace = 1, dmg = 1, after, more = 0.45 } = {}) { kit.sound.play('grunt', e.pos, { rate: rnd(0.8, 1.2) / Math.sqrt(e.size), volume: 0.6 }); return act(e, name, { two: e.two, pace: pace * (e.big ? 0.75 : 1), land: () => { hit(e, e.reach + 0.62 * e.size + more, Math.round(e.dmg * dmg), ['hammer', 'mace'].includes(e.fighter.right) ? 'thud' : 'cut', bonePos(e.body, 'handR', new V3())); if (e.big) S.shake = 0.2; }, done: after }); }
  function fighterBrain(e, dt) {
    const r = far(e), b = e.body, away = Math.atan2(e.x, e.z), close = e.reach + 0.55 * e.size, W = e.way; e.st += dt; if ((e.voice = (e.voice ?? rnd(0.5, 5)) - dt) < 0) { e.voice = rnd(4, 9); const [v, vr] = e.soul.voice; kit.sound.play(v, e.pos, { rate: vr * rnd(0.92, 1.08) / Math.sqrt(e.size), volume: 0.7, gap: 0.6 }); } e.open = !!b.act || e.shock > 0;
    if (e.state === 'intro') { b.speed *= Math.exp(-6 * dt); face(e, dt, 6); if (!b.act && e.st > 0.2) { e.state = 'hold'; e.st = 0; } return; }
    if (e.shock > 0) { b.speed *= Math.exp(-6 * dt); free(e); return; }
    if (e.y > 0 || e.leapT > 0) { e.y = Math.max(0, e.y + e.vy * dt); e.vy -= 9.8 * dt; if (e.leapT > 0) { e.leapT -= dt; e.x += e.vx * dt; e.z += e.vz * dt; } if (e.y <= 0) { e.y = 0; e.leapT = 0; kit.sound.play('thud', e.pos, { volume: 0.8 }); dust(new V3(e.x, F + 0.05, e.z), 0.9); } face(e, dt, 8); return; }
    if (b.act) { b.speed *= Math.exp(-5 * dt); face(e, dt, e.dash ? 7 : 3); if (e.dash) go(e, 0, 0, e.dash, dt, { look: away, near: close * 0.8 }); return; } e.dash = 0;
    const circle = (R, v = e.speed) => { const off = wrap(Math.atan2(e.x, -e.z) - front); if (Math.abs(off) > RULES.spread) e.side = -Math.sign(off); else if (Math.random() < dt * 0.25) e.side *= -1; const [x, z] = ring(e, R, e.side * 0.35); go(e, x, z, v, dt, { look: away, near: close * 0.8 }); };
    const ready = (e.rest -= dt) <= 0, end = (s) => () => { free(e); e.rest = s * rnd(0.8, 1.3) * (e.big ? 0.7 : 1); e.combo = 0; };
    if (e.urge > 0) { e.urge -= dt; e.rest -= dt; } const T = tricks[e.kind]; e.trickT -= dt; e.habitT -= dt;
    if (T && e.trickT <= 0 && ready && r > T.from && r < T.to * (e.big ? 1.3 : 1) && claim(e, 3)) { e.trickT = T.every * rnd(0.8, 1.3) * (e.big ? 0.7 : 1); b.speed = 0; T.go(e, end); return; } // the one thing only this kind can do
    if (e.habitT <= 0 && !e.token && r > 2.4 && e.soul.taunt) { e.habitT = rnd(5, 10); act(e, e.soul.taunt); kit.sound.play(e.soul.voice[0], e.pos, { rate: e.soul.voice[1] * 1.1 / Math.sqrt(e.size), volume: 0.8, gap: 0.4 }); return; } // and the way it mocks you
    if (W === 'brawl' || W === 'wall') { if (r > close + 0.1) go(e, ...ring(e, close, 0), e.speed, dt, { look: away, near: close * 0.8 }); else { b.speed *= 0.85; face(e, dt); if (ready && claim(e)) swing(e, W === 'wall' && Math.random() < 0.35 ? 'bash' : pick(blows(e)), { after: () => (Math.random() < 0.45 && !e.gone ? swing(e, pick(blows(e)), { after: end(1.3) }) : end(1.2)()) }); } }
    else if (W === 'duel') { if (!ready || !(r < 4) || !claim(e)) circle(Math.max(2.5, close + 0.9)); else { const m = blows(e), n = () => { e.combo = (e.combo || 0) + 1; e.dash = 4.6; swing(e, m[e.combo % m.length], { pace: 1.35, dmg: 0.8, after: () => (e.combo < 3 && !e.gone && !(e.shock > 0) ? n() : (end(1.6)(), hop(e, 1.8, 0.3))) }); }; n(); } }
    else if (W === 'sword') { // two blades, feet that never stop, and a lunge that starts further off than you think
      if (!ready || r > 4.2 || !claim(e)) { circle(Math.max(2.4, close + 0.8)); if (Math.random() < dt * 0.35) hop(e, 0, 0.34, 0.3, e.side * 1.1); } else { const m = pick([['thrust', 'back', 'slash'], ['slash', 'back'], ['slash', 'whirl']]), n = () => { const q = e.combo || 0; e.combo = q + 1; e.dash = q ? 2.6 : 5.2; swing(e, m[q % m.length], { pace: 1.4, dmg: 0.75, after: () => (e.combo < m.length && !e.gone && !(e.shock > 0) ? n() : (end(1.5)(), hop(e, 1.4, 0.3))) }); }; e.combo = 0; n(); } }
    else if (W === 'spin') { // he screams, and then he is a wheel of axes coming at you
      if (ready && r > 2.6 && claim(e)) { kit.sound.play('shriek', e.pos, { rate: 0.7, volume: 0.9 }); const n = () => { e.combo = (e.combo || 0) + 1; e.dash = 4.8; kit.sound.play('whoosh', e.pos, { rate: 0.9, volume: 0.6 }); swing(e, 'whirl', { pace: 1.5, dmg: 0.7, after: () => (e.combo < 4 && !e.gone && !(e.shock > 0) && (far(e) > close + 0.2 || e.combo < 2) ? n() : (end(1.8)(), e.shock = 1)) }); }; e.combo = 0; act(e, 'roar', { pace: 1.7, done: n }); }
      else if (r > close + 0.1) go(e, ...ring(e, close, Math.sin(e.t * 2.3 + e.side) * 0.3), e.speed, dt, { look: away, near: close * 0.8 }); else { b.speed *= 0.85; face(e, dt); if (ready && claim(e)) swing(e, pick(['chop', 'slash', 'back']), { pace: 1.3, after: end(0.7) }); } }
    else if (W === 'gun') { // steps to the side, brings the rifle up, and a thin red line finds you before the shot does
      if (r < 3) { if (ready && r < close + 0.4 && claim(e)) swing(e, 'bash', { after: end(1) }); else go(e, ...ring(e, 5, 0.2 * e.side), 2.6, dt, { look: away }); return; } circle(5.5); if (ready && claim(e, 3)) { sight(e, 1.2); act(e, 'level', { land: () => { const p = bonePos(b, 'handL', new V3()); snd.fx('ak47_shot', p, null, 0.5); last.spark(p, 0.7, 0xffc070, 0.12); fire(e, p, { speed: 21, dmg: e.dmg, size: 0.8, color: 0xffd08a, wide: 0.1 }); }, done: () => { end(1.5)(); hop(e, 0, 0.42, 0.35, (e.side *= -1) * 1.5); } }); } }
    else if (W === 'spear') { // keeps the length of the shaft between you, and jumps with it
      const near = close + 0.75; if (ready && r > near + 1 && r < 5.6 && Math.random() < 0.5 && claim(e)) { hop(e, -(r - near), 0.66, 1); kit.sound.play('grunt', e.pos, { rate: 0.9 }); swing(e, 'thrust', { pace: 0.95, more: 1.3, after: end(1.5) }); } else if (r > near + 0.35 || !ready) circle(near + 0.15); else { b.speed *= 0.85; face(e, dt); if (claim(e)) swing(e, 'thrust', { pace: 1.2, more: 1.3, dmg: 0.8, after: () => (Math.random() < 0.6 && !e.gone ? swing(e, pick(['thrust', 'slash']), { pace: 1.3, more: 1.3, dmg: 0.8, after: end(2) }) : end(1.7)()) }); } }
    else if (W === 'bomb') { // throws what he carries. Hurt him, and he brings you all of it
      if (e.state !== 'run' && e.hp < e.max * 0.5) { e.state = 'run'; e.st = 0; kit.sound.play('shriek', e.pos, { rate: 1.1 }); } if (e.state === 'run') { go(e, 0, 0, 4.1, dt, { near: 1.1, turn: 6 }); if (Math.random() < dt * 30) g.burst(e.at_(), 0xffc040, 3, 2.4); if (r < 1.55) { e.hp = 0; g.kill(e); } return; } circle(4.9); if (ready && claim(e, 3)) act(e, 'hurl', { pace: 0.9, land: () => lob(e), done: end(2) }); }
    else if (W === 'call') { // floats, and calls fire: three together, or one after the other
      circle(5); if (ready && claim(e, 3)) { const fan = Math.random() < 0.5; kit.sound.play('zap', e.pos, { rate: 0.5, volume: 0.8 }); last.ringOf(e.x, e.z, 1.2, e.glow, 0.8); act(e, 'cast', { pace: 0.8, land: () => { for (let i = 0; i < 3; i++) later(fan ? 0 : i * 0.24, () => { if (e.gone || S.mode !== 'play') return; const p = bonePos(b, 'handR', new V3()); p.y += 0.6; p.x += fan ? (i - 1) * 0.55 : 0; fire(e, p, { speed: fan ? 6 : 8, dmg: e.dmg * 0.7, size: 2.2, color: e.glow, wide: fan ? 0.1 + Math.abs(i - 1) * 0.35 : 0.12 }); kit.sound.play('zap', p, { rate: 0.9, volume: 0.6 }); }); }, done: end(2.2) }); } }
    else if (W === 'charge') { if (e.state === 'run') { go(e, 0, 0, 5.6, dt, { near: close * 0.7, turn: 2.4 }); if (r < close + 0.35) { e.state = 'hold'; swing(e, pick(['chop', 'slash', 'bash']), { pace: 1.7, dmg: 1.1, after: () => { end(2)(); e.shock = 0.9; } }); } else if (e.st > 2.5) { e.state = 'hold'; end(1)(); } } else if (ready && r > 3 && claim(e)) { kit.sound.play('roar', e.pos, { rate: 1.3 / Math.sqrt(e.size), volume: 0.7 }); act(e, 'roar', { pace: 1.5, done: () => { e.state = 'run'; e.st = 0; } }); } else circle(4.3); }
    else if (W === 'shoot') { if (r < 3.6 && ready) { hop(e, 2, 0.5, 0.5); e.rest = 0.3; return; } circle(5.4); if (ready && claim(e, 3)) { const arrow = nock(e); act(e, 'draw', { pace: e.big ? 0.9 : 0.8, land: () => { arrow.visible = false; const p = bonePos(b, 'handL', new V3()); kit.sound.play('string', p); fire(e, p, { speed: 11, dmg: e.dmg, look: 'arrow', color: e.glow }); }, done: end(1.8) }); } }
    else if (W === 'slam' || W === 'king') { // heavy, slow, and the ground feels it. The raised weapon is the moment to shoot
      const king = W === 'king', near = close + (king ? 0.7 : 0.35), low = e.hp < e.max * 0.5; if (r > near + 0.2) { go(e, ...ring(e, near, 0), e.speed, dt, { look: away, near: near * 0.8 }); if (!(ready && r > 3.4 && claim(e, 3))) return; act(e, 'cast', { two: true, pace: 0.8, land: () => { kit.sound.play('zap', e.pos, { rate: 0.6 }); for (const q of king && low ? [-1, 0, 1] : [0]) { const p = bonePos(b, 'handR', new V3()); p.x += q * 0.5; fire(e, p, { speed: 6.5, dmg: 9, size: 3, color: 0xff6a14, wide: 0.12 + Math.abs(q) * 0.3 }); } }, done: end(king ? 1.6 : 3.4) }); return; }
      b.speed *= Math.exp(-6 * dt); face(e, dt, 3); if (!ready || !claim(e, 3)) return; kit.sound.play('roar', e.pos, { rate: 0.8 / Math.sqrt(e.size), volume: 0.8 }); const m = pick(['smash', 'smash', 'slash', ...(king ? ['slash'] : ['whirl'])]);
      act(e, m, { two: true, pace: king && low ? 0.95 : 0.78, land: () => { S.shake = 0.32; if (m === 'smash') { const p = new V3(e.x * 0.45, F + 0.05, e.z * 0.45); dust(p, 2.6); g.burst(p, 0xff7a20, 40, 3.4); last.ringOf(p.x, p.z, 2.4, 0xff6a1a, 0.6); kit.sound.play('thud', p, { rate: 0.55, volume: 1.5 }); } hit(e, near + 0.75, e.dmg, m === 'smash' ? 'thud' : 'cut', bonePos(b, 'handR', new V3())); }, done: end(king && low ? 1 : 1.7) });
    }
    else if (W === 'leap') { if (ready && r < 5.6 && claim(e)) { hop(e, -(r - close), 0.62, 1.1); kit.sound.play('grunt', e.pos, { rate: 1.3 }); swing(e, pick(['chop', 'slash', 'whirl']), { pace: 1.25, after: () => { end(1.5)(); hop(e, 2.2, 0.45, 0.3, e.side * 1.6); e.side *= -1; } }); } else { circle(3.7); if (Math.random() < dt * 0.6 && r > 2.8) hop(e, 0, 0.4, 0.4, e.side * 1.5); } }
    else if (W === 'blink') { if (ready && claim(e)) { puffAt(e); e.vanish = 0.001; e.rest = 9; later(0.45, () => { if (e.gone || !on) return; const h = clamp(wrap(Math.atan2(e.x, -e.z) - front) + pick([-1, 1]) * rnd(0.5, 1.1), -RULES.spread, RULES.spread) + front; e.x = Math.sin(h) * (close + 0.15); e.z = -Math.cos(h) * (close + 0.15); e.yaw = Math.atan2(e.x, e.z); e.vanish = 0; puffAt(e); later(0.2, () => { if (e.gone || !on || e.shock > 0) return end(1)(); swing(e, pick(blows(e)), { pace: 1.1, after: () => { const [x, z] = ring(e, rnd(3.8, 4.8), rnd(-0.6, 0.6)); puffAt(e); e.x = x; e.z = z; puffAt(e); end(1.8)(); } }); }); }); } else circle(4.2); }
  }
  const tricks = createTricks({ V3, F, act, swing, hop, fire, hit, later, bonePos, dust, burst: (...a) => g.burst(...a), lob: (e) => lob(e), far, foes: () => foes, puff: puffAt, sound: (n, p, o) => kit.sound.play(n, p, o), ring: (...a) => last.ringOf(...a), spark: (...a) => last.spark(...a), shot: (p) => snd.fx('ak47_shot', p, null, 0.5), shake: (n) => { S.shake = Math.max(S.shake, n); }, alive: (e) => !e.gone && on && S.mode === 'play' && !(e.shock > 0) });
  /** The thin line of a rifle that has found you. */
  function sight(e, s) { const m = new THREE.Mesh(LINE, new THREE.MeshBasicMaterial({ color: 0xff2a14, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), a = new V3(), z = new V3(); last.show(m, s, (q, k) => { q.visible = !e.gone && !!e.body.act && k > 0.12; if (!q.visible) return; bonePos(e.body, 'handL', a); z.copy(eye()); z.y -= 0.22; z.x += 0.12; const l = a.distanceTo(z); q.position.copy(a); q.lookAt(z); q.scale.set(1, 1, l * 0.96); q.material.opacity = 0.25 + 0.6 * k; }, true); }
  const LINE = new THREE.CylinderGeometry(0.0035, 0.0035, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  /** A lit bomb, thrown high. It lands at your feet. The shield takes most of it, and distance the rest. */
  const lobs = []; function lob(e) { const o = kit.host.thing('bomb'), from = bonePos(e.body, 'handR', new V3()), k = rnd(0.7, 1.5) / far(e); scene.add(o); lobs.push({ o, from, to: new V3(e.x * k + rnd(-0.4, 0.4), F + 0.12, e.z * k), t: 0, d: 1.35, dmg: e.dmg }); kit.sound.play('whoosh', from, { rate: 0.8 }); }
  const drop = (q) => { q.o.removeFromParent(); q.o.material.dispose(); lobs.splice(lobs.indexOf(q), 1); };
  function tickLobs(dt) { for (const q of [...lobs]) { q.t += dt; const k = Math.min(1, q.t / q.d); q.o.position.lerpVectors(q.from, q.to, k); q.o.position.y += 4 * k * (1 - k) * 1.5; q.o.rotation.set(q.t * 7, 0, q.t * 4); if (Math.random() < dt * 40) g.burst(q.o.position, 0xffc040, 2, 1.4); if (q.t < q.d + 0.25) continue; const p = q.to.clone(); drop(q); boom(p, 1.7, 45, q.dmg); if (S.mode !== 'play') return; } }
  /** An enemy's bomb: hurts whoever stands near it, you too. */
  function boom(p, size, n, dmg) { byAlly(() => g.blast(p, size, n, 'explosion', 'grenade')); dust(p, 2, 0x3a2a20); S.shake = Math.max(S.shake, 0.3); if (S.mode !== 'play' || Math.hypot(p.x, p.z) > size + 0.35) return; if (g.shield?.block(p, dmg)) kit.sound.play('clank', p); else g.hurt(dmg, p); }
  /** The burning arrow on the string, while the bow is drawn. */
  function nock(e) { if (!e.arrow) { const w = kit.gear.weapon('arrow', 0x5c5652, e.glow); e.arrow = w.o; e.mats.push(w.o.material); e.body.held[0].o.add(w.o); w.o.position.set(0, 0, -0.12); } e.arrow.visible = true; return e.arrow; }

  // ---------- your guard ----------
  /** Makes the button glow for s seconds: this is the moment to press it. */
  const showPick = (v, s = 4) => { pickT = v ? s : 0; crewB.classList.toggle('call', v); };
  /** Calls Blitz. In the Last Stand the battle decides what the call means: he comes, or he does his worst. */
  function help(i = 0) {
    if (S.mode === 'pvp' || (S.mode === 'play' && !S.adventure)) { const why = S.mode === 'pvp' ? g.pvp?.summon?.(GUARDS[i].way, null) : guest?.call(); if (why) { snd.no(); g.note({ not_ready: 'Blitz is resting', one_at_a_time: 'Blitz is already here', off: 'The host has switched guards off', zombie: 'Zombies fight alone', loading: 'Blitz is on his way. Try again in a moment', out: 'You are out. Call him when you are back' }[why] || 'Not now'); } else if (why === null) { showPick(false); g.buzz([30, 30, 30]); } return; } if (!on || S.mode !== 'play' || !kit) return; if (S.last) { if (!last.call(i)) snd.no(); else showPick(false); return; } if (pals.length) { const e = pals[0]; if (e.charge_ >= 1 && foes.length && e.state !== 'down' && !(e.greet > 0) && !(e.downT > 0)) last.release(e); else snd.no(); return; } if (rests[i] > 0) return snd.no(); showPick(false); rests[i] = RULES.helpFor + RULES.helpRest;
    const c = GUARDS[i], h = g.heading(camera.quaternion) + 0.26, l = 2.7, e = hero(c, { x: Math.sin(h) * l, z: -Math.cos(h) * l }); e.state = 'down'; e.left = RULES.helpFor; e.charge_ = 0.4; e.no = i; e.hero.power = 3; e.y = 2.4; e.vy = 1; pals.push(e); g.buzz([30, 30, 30]); tell(c.name + ', ' + c.title, c.line, 2.6); kit.sound.play('gate', e.pos, { volume: 0.9, rate: 0.7 });
  }
  function palBrain(e, dt) {
    const b = e.body; if (e.state === 'down') { e.y += (e.vy -= 9.8 * dt) * dt; if (!b.act) guard.flip(e); e.yaw = Math.atan2(e.x, e.z); if (e.y <= 0) { e.y = 0; e.state = 'stand'; S.shake = 0.3; b.turnBy = b.flip = b.hop = 0; b.act = null; e.hero.proud(true); e.greet = 1.1; act(e, 'land', { pace: 0.9 }); kit.sound.play('thud', e.pos, { rate: 0.55, volume: 1.6 }); dust(new V3(e.x, F + 0.05, e.z), 2.4, 0x6a5a50); last.ringOf(e.x, e.z, 2.3, e.hero.c.glow, 0.9); for (const f of [...foes]) if (Math.hypot(f.x - e.x, f.z - e.z) < 1.8 && f.state !== 'rise') last.harm(f, 45, e); } return; }
    if (e.greet > 0) { e.greet -= dt; b.speed = 0; face(e, dt, 5, Math.atan2(e.x, e.z)); if (e.greet <= 0) e.hero.proud(false); return; } // arms folded: first he looks at you
    if (e.downT > 0) { e.downT -= dt * 2.2; b.speed = 0; b.lean += (0.62 - b.lean) * Math.min(1, dt * 5); b.sit = (b.sit || 0) + (0.42 - (b.sit || 0)) * Math.min(1, dt * 5); if (e.downT <= 0) e.hp = e.max; return; } e.shock = 0; if (b.sit > 0) { b.sit = Math.max(0, b.sit - dt * 1.2); b.lean *= Math.exp(-6 * dt); }
    e.left -= dt; e.charge_ = Math.min(1, e.charge_ + dt * 0.16); if (e.left <= 0 && guard.calm(e)) { guard.drop(e); last.spark(e.at_(), 2.6, e.hero.c.glow, 0.5); kit.sound.play('gate', e.pos, { rate: 1.3, volume: 0.6 }); pals.splice(pals.indexOf(e), 1); e.gone = true; for (const f of foes) if (f.rival === e) f.rival = null; clearAway({ e }); return; }
    if (!e.foe || e.foe.gone) { e.foe = foes.filter((f) => f.state !== 'rise' && f.state !== 'appear').sort((x, y) => Math.hypot(x.x - e.x, x.z - e.z) - Math.hypot(y.x - e.x, y.z - e.z))[0]; if (e.foe && !e.foe.big && !e.foe.rival) e.foe.rival = e; }
    if (!e.foe && !e.trick && !e.arm && !b.act) { e.hero.proud(true); e.y = 0; const h = heading() + 0.5, x = Math.sin(h) * 2.6, z = -Math.cos(h) * 2.6; if (Math.hypot(e.x - x, e.z - z) > 0.4) go(e, x, z, 1.8, dt, { near: 1.6 }); else { b.speed *= Math.exp(-6 * dt); face(e, dt, 4, Math.atan2(e.x, e.z)); } return; } /* yours to order; after a while he does it unasked */ e.ripe = e.charge_ >= 1 ? (e.ripe || 0) + dt : 0; if (e.ripe > 6 && guard.calm(e) && e.foe && e.foe.state !== 'rise') { last.release(e); return; } if (e.foe) e.hero.proud(false); guard.fight(e, e.foe, dt);
  }

  /** A jump: metres away from you (negative is closer), seconds, height, and metres to the side. */
  function hop(e, out, s, up = 0.35, side = 0) { const r = far(e) || 1, ux = e.x / r, uz = e.z / r; e.leapT = s; e.vx = (ux * out - uz * side) / s; e.vz = (uz * out + ux * side) / s; e.vy = 9.8 * s / 2; e.y = Math.max(e.y, 0.01); void up; }

  // ---------- every frame ----------
  function tickFoe(e, dt) {
    const b = e.body; e.t += dt; e.shock = Math.max(0, (e.shock || 0) - dt); if (e.stun > 0) e.shock = Math.max(e.shock, 0.1); e.poise = Math.max(0, e.poise - dt * 14);
    if (e.fadeIn > 0) { e.fadeIn = Math.max(0, e.fadeIn - dt * 2); fadeOf(e, e.fadeIn); }
    if (e.state === 'rise') { const k = clamp(e.st / e.riseT, 0, 1); e.st += dt; e.y = -1.95 * e.size * (1 - k * k * (3 - 2 * k)); b.speed = 0; b.lean = 0.35 * (1 - k); if (Math.random() < dt * 9) { const p = new V3(e.x + rnd(-0.3, 0.3), F + 0.04, e.z + rnd(-0.3, 0.3)); dust(p, 0.3); g.burst(p, e.glow, 3, 1.8); } face(e, dt, 1); clipAt(e, F); if (k >= 1) { e.state = 'walk'; e.st = 0; e.y = 0; clipAt(e, -99); if (e.big) { kit.sound.play('roar', e.pos, { rate: 0.6, volume: 1.4 }); S.shake = 0.25; } } }
    else if (e.state === 'drop') { e.y += (e.vy -= 9.8 * dt) * dt; if (e.y <= 0) { e.y = 0; kit.sound.play('thud', e.pos); dust(new V3(e.x, F + 0.05, e.z), 1.6); S.shake = Math.max(S.shake, e.big ? 0.35 : 0.08); e.state = 'intro'; e.st = 0; act(e, 'land', { done: () => act(e, 'roar') }); kit.sound.play('grunt', e.pos, { rate: 0.8 }); } }
    else if (e.state === 'appear') { e.st += dt; face(e, dt, 6); if (e.st > 0.3) { e.state = 'intro'; e.st = 0; act(e, 'roar'); kit.sound.play('grunt', e.pos, { rate: 0.75 }); } }
    else if (e.hold_) { b.speed = 0; } else if (e.kneel > 0) { e.kneel -= dt; free(e); b.speed = 0; e.y = 0; e.leapT = 0; const k = e.kneel > 0 ? 1 : 0; b.sit = k * 0.4; b.lean = k * 0.55; }
    else if (e.ally && !last.on) { palBrain(e, dt); if (e.gone) return; } else if (last.brain(e, dt)) { /* the last stand moves this one */ } else if (e.rival && !last.on) { if (e.rival.gone || e.rival.downT > 0 || e.leapT > 0) { e.rival = null; fighterBrain(e, dt); } else if (last.keeps(e)) fighterBrain(e, dt); else { free(e); last.fight(e, e.rival, dt); } } else fighterBrain(e, dt);
    if (S.mode !== 'play' || e.gone) return; const land = b.landed; b.landed = null; land?.(); if (S.mode !== 'play' || e.gone) return;
    const step = Math.floor(b.p * 2); if (step !== e.step && b.speed > 0.3) { e.step = step; if (e.big || Math.random() < 0.6) { kit.sound.play('step', e.pos, { volume: e.big ? 1.6 : 0.5, rate: 1 / Math.sqrt(e.size) }); if (e.big) S.shake = Math.max(S.shake, 0.06); } }
    const Z = e.soul?.pose; if (Z && e.kind !== 'king' && e.state !== 'rise' && !(e.kneel > 0) && !e.hold_) { const k = Math.min(1, dt * 5), idle = b.act || b.speed > 0.6 ? 0 : 1; b.sit = (b.sit || 0) + (Z.sit * e.size - (b.sit || 0)) * k; b.lean += (Z.lean + idle * 0.03 * Math.sin(e.t * Z.sway * 1.3) - b.lean) * k; if (idle) e.yaw += Math.cos(e.t * Z.sway) * Z.sway * 0.05 * dt; }
    if (e.fighter?.float) b.speed *= 0.1; b.step(dt); b.place(e.x, e.z, e.yaw + (b.turnBy || 0), F + e.y + (b.hop || 0) + (e.fighter?.float && e.state !== 'rise' ? e.fighter.float + 0.06 * Math.sin(e.t * 2.2) : 0)); b.o.visible = !(e.vanish > 0) && !(e.state === 'appear' && e.st < 0.12) && !(e.wait > 0);
    if (e.mats) for (const m of e.mats) { m.uniforms.tint.value.copy(tint); m.uniforms.flash.value = b.h.flash; } e.dark.position.set(e.x, F + 0.011, e.z); e.dark.rotation.y = e.yaw; e.dark.material.opacity = 0.42 * clamp(1 - e.y * 0.6, 0.15, 1) * (e.state === 'rise' ? 0 : 1);
    if (!e.casts) { e.casts = true; kit.shadows.cast(b.o); if (e.worn?.cape) kit.shadows.cast(e.worn.cape.m); } b.o.updateMatrixWorld(true); e.hero?.step(dt, camera.position); e.worn?.step(dt); bonePos(b, 'spine1', e.pos); e.r = far(e); e.az = Math.atan2(e.x, -e.z);
  }
  function clipAt(e, y) { e.body.u.floorY.value = y; if (e.mats) for (const m of e.mats) m.uniforms.floorY.value = y; }
  const fadeOf = (e, k) => { e.body.u.fade_.value = k; if (e.mats) for (const m of e.mats) m.uniforms.fade.value = k; };
  function clearAway(q) { const b = q.e.body; q.e.hero?.free(); q.e.worn?.free(); q.e.extra?.(); b.free(); if (q.e.mats) for (const m of q.e.mats) m.dispose(); q.e.dark.removeFromParent(); q.e.dark.material.dispose(); }
  function tickBodies(dt) {
    for (let i = bodies.length - 1; i >= 0; i--) { const q = bodies[i], e = q.e; q.t += dt; if (q.v) { e.x += q.v.x * dt; e.z += q.v.z * dt; e.yaw += q.v.x * dt * 0.8; q.y = q.y + q.v.y * dt; q.v.y -= 9.8 * dt; if (q.y <= 0) { q.y = 0; kit.sound.play('thud', e.pos, { volume: 0.7 }); dust(new V3(e.x, F + 0.05, e.z), 0.6); q.v = null; } e.body.o.position.x = e.x; e.body.o.position.z = e.z; e.dark.position.set(e.x, F + 0.011, e.z); } else if (!q.lie) q.y = q.y > 0 ? Math.max(0, q.y - dt * 4) : q.y; e.body.step(dt); e.worn?.step(dt); const sink = clamp((q.t - 2.8) / 1.7, 0, 1); if (sink > 0) { fadeOf(e, sink); if (Math.random() < dt * 22) { const p = e.body.at(pick(['chest', 'hips', 'head', 'shinL', 'shinR', 'handR']), new V3()); g.burst(p, Math.random() < 0.5 ? e.glow ?? 0xff7a20 : 0x5a524c, 5, 1.2); } } e.body.o.position.y = F + q.y; /* what is left burns away to ash */ e.dark.material.opacity = 0.42 * (1 - sink); if (sink >= 1) { clearAway(q); bodies.splice(i, 1); } }
    for (let i = holes.length - 1; i >= 0; i--) { const h = holes[i]; h.t += dt; const k = clamp(h.t * 1.8, 0, 1), out = clamp((h.t - 5) / 2, 0, 1); h.m.scale.set(h.s * k, 1, h.s * k); h.r.scale.setScalar(h.s * (0.4 + 0.6 * k) * (1 - out)); h.m.material.opacity = 1 - out; h.r.material.uniforms.tint.value.copy(tint); if (out >= 1) { for (const m of [h.m, h.r]) { m.removeFromParent(); m.material.dispose(); } holes.splice(i, 1); } }
  }

  // ---------- artillery and the launcher ----------
  /** Shells fall where you look. The first is on the spot, the others around it. */
  function strikeAt() {
    if (!on || S.mode !== 'play' || !kit || strikes < 1) return snd.no(); strikes--; g.buzz(40); const d = camera.getWorldDirection(new V3()), t = d.y < -0.08 ? Math.min(8.5, F / d.y) : 7, h = Math.atan2(d.x, -d.z); let r = clamp(t * Math.hypot(d.x, d.z), 2.2, 8.5); const x = Math.sin(h) * r, z = -Math.cos(h) * r; tell('Fire mission', 'Eight shells on the way', 1.8);
    const m = new THREE.Mesh(RINGG, new THREE.MeshBasicMaterial({ color: 0xff4a2a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })); m.position.set(x, F + 0.02, z); scene.add(m); shells.push({ ring: m, t: 0 }); snd.fx('ui_tap');
    for (let i = 0; i < 8; i++) { const a = rnd(0, TAU), q = i ? rnd(0.6, 2.4) : 0, sx = x + Math.cos(a) * q, sz = z + Math.sin(a) * q; later(0.55 + i * 0.3, () => { const s = kit.gear.mesh(SHELL ||= kit.gear.forge([[kit.gear.geo.lathe([[0, -0.3], [0.05, -0.18], [0.07, 0], [0.07, 0.2], [0.05, 0.25], [0, 0.25]], 14), 0x3e4234, { metal: 0.6 }], [kit.gear.geo.ring(0.07, 0.008, 16), 0xc89030, { at: [0, 0.1, 0], turn: [Math.PI / 2, 0, 0], metal: 0.9 }]])); scene.add(s); shells.push({ s, x: sx, z: sz, t: 0, T: 0.9 }); kit.sound.play('whistle', new V3(sx, F + 3, sz), { volume: 0.9, gap: 0.1 }); }); }
  }
  let SHELL = null; const RINGG = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);
  function tickShells(dt) {
    for (let i = shells.length - 1; i >= 0; i--) { const q = shells[i]; q.t += dt; if (q.ring) { q.ring.scale.setScalar(2.3 + Math.sin(q.t * 9) * 0.12); q.ring.rotation.y += dt; q.ring.material.opacity = 0.85 * clamp(3.6 - q.t, 0, 1); if (q.t > 3.6) { q.ring.removeFromParent(); q.ring.material.dispose(); shells.splice(i, 1); } continue; }
      const k = q.t / q.T; q.s.position.set(q.x + (1 - k) * 2.4, F + (1 - k) * 11, q.z - (1 - k) * 2); q.s.rotation.z = -0.22; if (k < 1) continue; q.s.removeFromParent(); q.s.material.dispose(); shells.splice(i, 1); const p = new V3(q.x, F + 0.25, q.z); g.blast(p, 2.1, 105, 'explosion', 'grenade'); S.shake = 0.35; dust(p, 3, 0x6a5a48); if (S.mode !== 'play') return; }
  }
  /** The page asks this before it fires. True: the shot has been taken here. */
  function trigger() {
    if (last.capture) { S.cool = 0.05; return true; } if (!on || !CONFIG.guns[S.gun]?.shell) return false; const G = CONFIG.guns[S.gun], a = S.ammo[S.gun]; S.fired++; S.cool += 1 / G.rate; a.mag--; g.gun?.fire(); S.kit.rocket = 1; g.launch('rocket'); S.kit.rocket = 0; S.shake = 0.12; S.kick.set(rnd(-0.02, 0.02), 0.05); if (!a.mag) g.startReload(); return true;
  }
  for (const [b, f] of [[crewB, () => help(0)], [artyB, strikeAt]]) { b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); f(); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(k, () => b.classList.remove('down')); }
  // one weapon button: tap it to see the others, tap one to take it
  $('slots').addEventListener('pointerdown', (e) => { if (!on) return; if (!$('slots').classList.contains('open')) { e.preventDefault(); e.stopPropagation(); $('slots').classList.add('open'); openT = 3; } else openT = 0.12; }, true);

  // ---------- the stages ----------
  /** Who comes in this wave. Eight kinds of wave, and then again, harder. The last of every eight is a lord. */
  function waveOf(n) {
    const c = Math.floor((n - 1) / 8), w = (n - 1) % 8, many = (k, x) => Array(Math.round(x * 1.5)).fill([k]), mix = (...a) => a.flat().sort(() => Math.random() - 0.5);
    if (w === 0) return { name: c ? 'They are back' : 'Swordsmen', about: c ? '' : 'Two blades each. Aim for the head', list: [...many('sword', 5 + c * 2), ...many('axe', c * 2)], cap: 3 + c };
    if (w === 1) return { name: 'Berserkers', about: 'They scream, then they spin. Shoot first', list: mix(many('axe', 4 + c), many('sword', 2 + c)), cap: 3 + c };
    if (w === 2) return { name: 'Shields and spears', about: 'Shoot the legs, or beat the shield down', list: [['shield'], ['spear'], ...mix(many('spear', 3 + c), many('shield', c), many('sword', 1))], cap: 3 + c };
    if (w === 3) return { name: 'Gunmen and archers', about: 'Shield up when a red line finds you', list: [['gun'], ['archer'], ...mix(many('gun', 2 + c), many('archer', 1 + c), many('sword', 2))], cap: 4 + c };
    if (w === 4) return { name: 'Assassins', about: 'They leap. Shoot them out of the air', list: [['stalker'], ...mix(many('stalker', 2 + c), many('sword', 2))], cap: 4 + Math.min(2, c) };
    if (w === 5) return { name: 'Bombs and fire', about: 'Shoot a bomber while he stands with his friends', list: [['bomber'], ['mage'], ...mix(many('bomber', 2 + c), many('axe', 2), many('mage', c))], cap: 4 + c };
    if (w === 6) return { name: 'The whole army', about: 'Now is the time for Blitz', list: [['captain'], ['brute'], ...mix(many('sword', 2 + c), many('axe', 1 + c), many('spear', 2), many('gun', 1 + c), many('archer', 1), many('bomber', 1), many('mage', 1), many('shield', 1), many('brute', c))], cap: 6 };
    const [kind, o] = LORDS[c % LORDS.length]; return { list: [[kind, { ...o, hp: o.hp * (1 + Math.floor(c / LORDS.length) * 0.4), big: 1.5 }]], cap: 5, boss: true, name: o.name, about: o.story };
  }
  function nextStage() {
    S.wave = ++stage; attackers = 0; for (const e of foes) if (e.token) attackers++; front = g.heading(camera.quaternion); plan = { t: 0.8, ...waveOf(stage) }; if (plan.boss || (stage - 1) % 8 === 6 || stage > 8) tell(plan.name, plan.about); snd.fx(plan.boss ? 'boss_spawn' : 'wave_start'); if (stage > 1) { S.hp = Math.min(CONFIG.player.hp, S.hp + RULES.heal); ranks.did('wave'); if (stage % 2) strikes = Math.min(RULES.strikesMost, strikes + 1); } if (stage > 1 || plan.boss) while (drums.length < 2) { const p = spot(rnd(3.4, 4.6), drums.length ? -0.8 : 0.8); drum(p.x, p.z); } if (plan.boss) kit.sound.play('bellow', new V3(0, 0, -5));
  }
  const bring = ([kind, o]) => { const e = soldier(kind, o); if (o?.big) S.bossName = o.name; return e; };
  function tickStage(dt) {
    $('wave').classList.toggle('boss', !!S.bossE);
    if (!plan) { if ((nextIn -= dt) <= 0) nextStage(); return; }
    if (plan.list.length) { if (plan.boss && !S.bossE && plan.t > 1) plan.t = 1; if ((plan.t -= dt) <= 0 && foes.length < Math.min(plan.cap, RULES.live)) { bring(plan.list.shift()); plan.t = rnd(0.7, 1.7); } return; }
    if (S.bossE) { if ((plan.t -= dt) <= 0 && foes.length < 3) { bring([pick([...seen].filter((k) => k !== 'brute' && k !== 'captain')) || 'sword']); plan.t = rnd(2.5, 4.5); } } // his army does not wait for him to finish
    else if (foes.length <= Math.min(3, 1 + Math.floor(stage / 3))) nextStage(); // it never stops: the next ones come before the last ones are down
  }

  const last = createLastStand({ THREE, $, g, S, scene, camera, V3, F, GLOW, bodies, kit: () => kit, later, say: tell, foes: () => foes, front: () => front, strikes: (n) => { strikes = n; }, bonePos, strike, blood, free, go, face, act, fire, hit, tickFoe, soldier, hero, drum, guards: GUARDS, guard: () => guard, pick: showPick, drums: () => drums.length, byAlly, slow, clearAway, dust,
    spot: (r) => spot(r), hurt: (n, p) => { if (!n || S.mode !== 'play') return; if (g.shield?.block(p, n)) kit.sound.play('clank', p); else g.hurt(n, p); } });

  const guard = createGuardFight(THREE, { S, F, g, camera, kit: () => kit, last: () => last, foes: () => foes, bonePos, blood, dust, go, face, free, later, slow, byAlly, front: () => front, say: tell, on: () => on, dim: (s) => { dimT = s; } });

  // ---------- hooks ----------
  function clean() {
    last.clean(); showPick(false); for (const q of [...lobs]) drop(q); for (const e of pals.splice(0)) { e.gone = true; clearAway({ e }); } for (const e of [...drums]) e.free(); slowT = chain = 0; if (kit) kit.shadows.on = false;
    for (const e of foes.splice(0)) { e.gone = true; clearAway({ e }); } for (const q of bodies.splice(0)) clearAway(q); for (const h of holes.splice(0)) for (const m of [h.m, h.r]) { m.removeFromParent(); m.material.dispose(); } for (const q of shells.splice(0)) { const m = q.ring || q.s; m.removeFromParent(); m.material.dispose(); }
    S.foes = S.foes.filter((e) => e.type !== 'adv'); jobs = []; attackers = 0; plan = null; card.classList.remove('on'); on = false; document.body.classList.remove('adv'); $('slots').classList.remove('open'); for (let i = 4; i < slots.length; i++) { if (S.ammo && !slots.slice(0, 4).includes(slots[i])) delete S.ammo[slots[i]]; slots[i] = null; }
  }
  let turns = 0; // counts starts, so a start that was left behind does nothing when its models arrive
  function start() {
    on = true; stage = 0; clock = 0; seen.clear(); nextIn = 1.4; rests = [0]; dimT = 0; strikes = RULES.strikes; front = g.heading(camera.quaternion); document.body.classList.add('adv'); crewB.classList.remove('call'); const mine = kit, turn = ++turns;
    if (!mine) { tell('Adventure', 'The floor is starting to move', 30); load().then(() => { if (on && turn === turns) { card.classList.remove('on'); equip(); } }).catch((e) => { console.warn('Adventure not used', e); if (on && turn === turns) { g.note('Adventure did not load. Check your connection'); later(2.5, g.end); } }); } else equip();
  }
  function equip() { SLOTS.forEach((id, i) => { slots[i] = id; const G = CONFIG.guns[id]; if (!G.melee) S.ammo[id] = { mag: G.mag, reserve: Infinity }; }); if (!SLOTS.includes(S.gun)) g.useGun('pulse'); S.kit = { rocket: 0, grenade: 0, flash: 0 }; if (S.last) last.start(); }
  /** A friend match: the same button, but the match decides who may come. Runs every frame of a match. */
  function match(dt, live, q = g.pvp?.guardsReady?.()) {
    const show = !!(q?.can && q.on && live); document.body.classList.toggle('gds', show); if (!show) { if (pickT > 0) showPick(false); return; } if (pickT > 0 && (pickT -= dt) <= 0) showPick(false);
    const rest = Math.ceil((q.wait || 0) / 1000), can = !rest && !q.up; g.set('gk0', 'm', () => crewB.style.setProperty('--k', 1));
    g.set('advc', 'm' + can, () => { crewB.classList.add('full'); crewB.classList.toggle('wait', !can); }); g.set('advn', q.up ? 1 : rest || '', (v) => { crewB.lastChild.textContent = v; crewB.lastChild.hidden = !v; });
  }
  return {
    match, unmatch() { document.body.classList.remove('gds'); if (pickT > 0) showPick(false); },
    /** How fast time runs now. dt is real time. */ slow(dt) { if (!on || slowT <= 0) return 1; slowT -= dt; return slowT < 0.15 ? slowK + (1 - slowK) * (1 - Math.max(0, slowT) / 0.15) : slowK; }, slowBy: slow, hero, get pals() { return pals; }, drum, get drums() { return drums; },
    load, clean, trigger, help, strike: strikeAt, get on() { return on; }, get foes() { return foes; }, get kit() { return kit; }, get stage() { return stage; }, set stage(n) { stage = n; }, soldier, hold(v) { nextIn = v; plan = null; }, take: (e) => take(e, 0), tell, pose: (e, n) => act(e, n), set strikes(n) { strikes = n; }, set rests(v) { rests = v; }, get rests() { return rests; }, guard, showPick,
    last, newGame() { clean(); if ($('downs')) $('downs').textContent = S.adventure ? 'Enemies down' : 'Drones down'; if (S.adventure && ex('adventure') && vis) start(); else S.adventure = S.last = false; },
    solo(dt) {
      if (!on) { if (!S.adventure) match(dt, true, guest?.state()); return; } clock += dt; if (kit) { kit.sound.ready(); } const c = g.room, k = (x) => clamp(0.42 + x * 1.5, 0.42, 1); tint.setRGB(k(c[0]), k(c[1]), k(c[2])); const real = !scene.background; g.set('advr', real, () => mood.classList.toggle('real', real)); lamp.value.copy(LIGHT.from).normalize(); if (!real) { tint.multiplyScalar(0.86); if (last.on) tint.lerp(DUSK, 0.75); } if (dimT > 0) { dimT -= dt; tint.multiplyScalar(1 - 0.45 * Math.min(1, dimT * 3)); } mood.style.backgroundColor = dimT > 0 ? `rgba(4,3,8,${(0.55 * Math.min(1, dimT * 3)).toFixed(2)})` : ''; if (chainT > 0 && (chainT -= dt) <= 0) chain = 0; burstT -= dt; if (kit) kit.launcherMat.uniforms.tint.value.copy(tint);
      for (const j of [...jobs]) if (j[0] <= clock && jobs.includes(j)) { jobs.splice(jobs.indexOf(j), 1); j[1](); if (S.mode !== 'play') return; } if ((cardT -= dt) <= 0) card.classList.remove('on'); if (openT > 0 && (openT -= dt) <= 0) $('slots').classList.remove('open');
      if (!kit || !g.guns.launcher) return; for (const b of S.bolts) if (b.spin && b.o.userData.spin) b.o.userData.spin.rotation.x -= b.spin * dt;
      for (const e of [...foes]) if (!e.gone) { tickFoe(e, dt); if (S.mode !== 'play') return; } for (const e of [...pals]) { tickFoe(e, dt); if (S.mode !== 'play') return; } if (!last.on) last.tickShows(dt); tickBodies(dt); tickShells(dt); tickLobs(dt); if (S.mode !== 'play') return; kit.shadows.on = true; for (const d of drums) d.o.material.uniforms.tint.value.copy(tint); if (S.mode !== 'play') return; if (last.on) last.tick(dt); else tickStage(dt); if (S.mode !== 'play') return; kit.shadows.draw(front);
      if (pickT > 0 && (pickT -= dt) <= 0) showPick(false); rests[0] = Math.max(0, rests[0] - dt); const p = pals[0], [fill, state] = S.last ? last.stateOf(0) : p ? [p.charge_, p.charge_ >= 1 ? 'call' : 'out'] : [1 - rests[0] / RULES.helpRest, rests[0] > 0 ? 'wait' : 'call'], any = state === 'wait' ? 0 : 1; g.set('gk0', fill.toFixed(2) + state, () => { crewB.style.setProperty('--k', clamp(fill, 0, 1)); if (pickT <= 0) crewB.classList.toggle('call', state === 'call' && (S.last || !!p)); });
      g.set('advc', any, () => { crewB.classList.add('full'); crewB.classList.toggle('wait', !any); }); g.set('advn', '', (v) => { crewB.lastChild.textContent = v; crewB.lastChild.hidden = !v; }); g.set('adva', strikes, (v) => { artyB.lastChild.textContent = v; artyB.classList.add('full'); artyB.classList.toggle('wait', !v); });
    },
    bestKey: () => (S.last ? 'lw-best-last' : S.adventure ? 'lw-best-adventure' : null), won: () => !!S.last && last.won, title: () => (S.last && last.won ? 'You held the line' : S.last ? 'The Ash King won' : S.adventure ? 'The ash won' : null), summary: () => (S.adventure && !S.last && stage ? `Wave ${stage} against the Ash Host` : null),
  };
}
