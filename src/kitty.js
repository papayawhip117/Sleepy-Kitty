// The one kitty. Cut at 2x like the furniture: one art pixel = one pixel of the 2x room buffer.
// Sheet rows (see public/art/kitty.json): sleep 4, blink 5, stretch 5, walk 6 (faces right), held 4 (top-anchored).
// Position (x, y) is where her feet touch the ground, in 480x270 room units.
const HEART = [[-1, 0], [1, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1], [-1, 2], [0, 2], [1, 2], [0, 3]];   // 5x4 pixel heart
export function createKitty(img, meta, K, world) {
  let [cw, ch] = meta.cell;                                                   // the sheet in use; setSheet() swaps the coat
  const k = { x: 250, y: 252, face: 1, state: 'idle', t: 0, anim: 0, perch: null, hearts: [], vy: 0, held: null, dest: null, next: 3 };
  const rand = (a, b) => a + Math.random() * (b - a);

  function set(state, dur) { k.state = state; k.t = 0; k.dur = dur; k.anim = 0; }
  const P = world.perches;                                                    // { bed, sill }: spot, zone (drop area), spotMin/Max
  const perchAt = (x, y) => Object.keys(P).find((n) => x > P[n].zone[0] && x < P[n].zone[2] && y > P[n].zone[1] && y < P[n].zone[3]);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const floorY = (x, y) => clamp(y, x > world.floor.bedX ? world.floor.yFront : world.floor.y0, world.floor.y1);
  // Where a drop lands: only the bed, the window sill or the floor. Over a perch's zone (judged by the pointer) she lands
  // on that perch; anywhere else (desk, wall, mid-air) she goes to whichever allowed spot is nearest her feet.
  function landing(px, py) {
    const pn = perchAt(px, py);
    if (pn) return { x: clamp(px, P[pn].spotMin, P[pn].spotMax), y: P[pn].spot.y, perch: pn };
    const feet = py + 40, fx = clamp(px, world.floor.x0, world.floor.x1);
    const spots = [{ x: fx, y: floorY(fx, feet), perch: null }, ...Object.keys(P).map((n) => ({ x: clamp(px, P[n].spotMin, P[n].spotMax), y: P[n].spot.y, perch: n }))];
    return spots.reduce((a, b) => (Math.hypot(b.x - px, b.y - feet) < Math.hypot(a.x - px, a.y - feet) ? b : a));
  }
  // a floor spot to take off from (or land on) for a perch spot at x: a little out from the furniture, never under it
  function floorNear(name, x) {
    if (name === 'bed') return { x: world.floor.bedX - 4, y: world.floor.yFront + 1 };
    const fx = clamp(x + (x < 250 ? 32 : -32), world.floor.x0 + 6, world.floor.bedX - 8);
    return { x: fx, y: floorY(fx, world.floor.y0 + 7) };
  }
  function think(night) {
    const r = Math.random();
    if (k.perch) { if (r < 0.5 - night * 0.35) hop(null); else set('sleep', rand(25, 60)); return; }
    const toBed = 0.2 + night * 0.4, toSill = 0.14 * (1 - night * 0.7), sleepFloor = 0.1 + night * 0.1;
    if (r < toBed + toSill) {                                                // walk to just below a perch, then jump up onto it
      const name = r < toBed ? 'bed' : 'sill', sx = rand(P[name].spotMin + 4, P[name].spotMax - 4);
      k.dest = { ...floorNear(name, sx), then: name, spotX: sx }; set('walk', 99);
    }
    else if (r < toBed + toSill + sleepFloor) set('sleep', rand(15, 40));
    else if (r < toBed + toSill + sleepFloor + 0.4) { const x = rand(world.floor.x0 + 10, world.floor.x1 - 10); k.dest = { x, y: rand(x > world.floor.bedX ? world.floor.yFront : world.floor.y0, world.floor.y1) }; set('walk', 99); }
    else if (r < 0.93) set('stretch', 1.4);
    else set('idle', rand(3, 7));
  }
  // Jump up onto a perch (name) or down off it to the floor (null). Built only from existing frames: a crouch
  // (the play-bow stretch frame), the airborne stride (a walk frame) along an arc, and the crouch again to land.
  function hop(name, spotX, opts = {}) {
    const from = k.perch;
    const to = name ? { x: spotX ?? P[name].spot.x, y: P[name].spot.y } : floorNear(from, k.x);
    const up = to.y < k.y, rise = Math.abs(to.y - k.y);
    const dur = opts.dur ?? (0.42 + Math.min(0.3, rise / 180));
    const lift = opts.lift ?? (up ? 14 + rise * 0.3 : 10);              // up: clear the edge with a little to spare; down: a small hop out
    k.hop = { x0: k.x, y0: k.y, x1: to.x, y1: to.y, t: 0, crouch: opts.crouch ?? 0.18, dur, land: 0.14, perch: name, lift };
    k.perch = null; k.face = to.x >= k.x ? 1 : -1;
    set('hop', 99);
  }
  const hopPhase = (h) => (h.t < h.crouch ? 'crouch' : h.t < h.crouch + h.dur ? 'air' : 'land');
  const hopP = (h) => Math.min(1, Math.max(0, (h.t - h.crouch) / h.dur));
  function update(dt, night) {
    k.t += dt; k.clock = (k.clock || 0) + dt;
    if (k.clock >= (k.nextBlink ?? 2.5)) { k.blinkStart = k.clock; k.nextBlink = k.clock + (Math.random() < 0.2 ? rand(0.35, 0.6) : rand(2.2, 6.5)); }   // irregular blinks, sometimes a quick double
    for (const h of k.hearts) { h.t += dt; }
    k.hearts = k.hearts.filter((h) => h.t < 1.4);
    if (k.state === 'held') return;
    if (k.state === 'fall') {
      k.vy += 420 * dt; k.y += k.vy * dt;
      const ground = k.fallTo;
      k.x += (k.fallX - k.x) * Math.min(1, dt * 10);                       // drift onto the chosen spot while falling
      if (k.y >= ground) { k.x = k.fallX; k.y = ground; k.perch = k.landPerch || null; set(k.perch ? 'sleep' : 'idle', k.perch ? rand(20, 40) : 2.5); }
      return;
    }
    if (k.state === 'hop') {
      const h = k.hop; h.t += dt; const p = hopP(h);
      k.x = h.x0 + (h.x1 - h.x0) * p; k.y = h.y0 + (h.y1 - h.y0) * p - Math.sin(p * Math.PI) * h.lift;
      if (h.t >= h.crouch + h.dur + h.land) { k.perch = h.perch; k.x = h.x1; k.y = h.y1; set(k.perch ? 'sleep' : 'idle', k.perch ? rand(25, 60) : 1.5); }
      return;
    }
    if (k.state === 'walk') {
      const d = k.dest, dx = d.x - k.x, dy = d.y - k.y, dist = Math.hypot(dx, dy), sp = 22 * dt;
      if (dist <= sp) { k.x = d.x; k.y = d.y; if (d.then) hop(d.then, d.spotX); else set('idle', rand(2, 5)); }
      else { k.x += dx / dist * sp; k.y += dy / dist * sp * 0.8; if (Math.abs(dx) > 1) k.face = dx > 0 ? 1 : -1; }
      return;
    }
    if (k.dur !== undefined && k.t >= k.dur) think(night);
  }

  // which sheet cell to draw
  function cell() {
    switch (k.state) {
      case 'walk': return ['walk', Math.floor(k.t * 9) % meta.rows.walk.frames];
      case 'sleep': return ['sleep', (k.t % 9) > 8 ? 3 : [0, 1, 2, 1][Math.floor(k.t / 1.1) % 4]];
      case 'stretch': return ['stretch', Math.min(4, Math.floor(k.t / (k.dur / 5)))];
      case 'happy': return ['blink', [1, 2, 2, 1, 0][Math.min(4, Math.floor(k.t / 0.25))]];
      case 'hop': return hopPhase(k.hop) === 'air' ? ['walk', 0] : ['stretch', 2, true];   // crouch / land use the play-bow frame
      case 'fall': return ['walk', 0];
      case 'held': return ['held', Math.floor(k.t * 3) % 4];
      default: { const bt = (k.clock || 0) - (k.blinkStart ?? -9); return ['blink', bt < 0.07 ? 1 : bt < 0.17 ? 2 : bt < 0.24 ? 1 : 0]; }   // idle: eyes open, an irregular blink
    }
  }
  function rect() {                                                           // current frame bounds in room units
    const [row, f] = cell(), [w, h] = meta.rows[row].sizes[f], top = meta.rows[row].anchor === 'top';
    const px = k.state === 'held' ? k.held.x : k.x, py = k.state === 'held' ? k.held.y : k.y;
    return top ? { x: px - w / 2 / K, y: py, w: w / K, h: h / K } : { x: px - w / 2 / K, y: py - h / K, w: w / K, h: h / K };
  }
  function draw(b) {
    const [row, f0, facesLeft] = cell(), m = meta.rows[row], f = Math.min(f0, m.frames - 1), sx = f * cw, sy = m.row * ch;
    const flip = row === 'held' ? false : facesLeft || (row === 'walk' && m.faces === 'left') ? k.face > 0 : k.face < 0;   // the play-bow frame (and walk frames of some coats) face left
    const px = k.state === 'held' ? k.held.x : k.x, py = k.state === 'held' ? k.held.y : k.y;
    // soft contact shadow on the ground (hard-edged steps), not when held or in the air
    if (k.state !== 'held') {
      const gy = k.state === 'hop' ? (hopP(k.hop) < 0.5 ? k.hop.y0 : k.hop.y1) : k.state === 'fall' ? k.fallTo : k.y, w = (m.sizes[f][0] / K) * 0.7;   // the shadow stays on the surface she left, then the one she lands on
      b.fillStyle = 'rgba(70,36,80,0.22)';
      b.fillRect(px - w / 2, gy - 1, w, 1.5); b.fillStyle = 'rgba(70,36,80,0.14)'; b.fillRect(px - w / 2 + 2, gy + 0.5, w - 4, 1.5);
    }
    b.save();
    const dw = cw / K, dh = ch / K, dx = px - dw / 2, dy = m.anchor === 'top' ? py : py - dh;
    if (flip) { b.translate(px, 0); b.scale(-1, 1); b.translate(-px, 0); }
    b.drawImage(img, sx, sy, cw, ch, dx, dy, dw, dh);
    b.restore();
    for (const h of k.hearts) {                                              // little pixel hearts rising from her head
      const hy = h.y - h.t * 14, a = 1 - h.t / 1.4; b.fillStyle = `rgba(232,106,124,${a})`;
      for (const [ox, oy] of HEART) b.fillRect(Math.round((h.x + ox) * K) / K, Math.round((hy + oy) * K) / K, 1 / K, 1 / K);
    }
  }
  // pointer interaction (room units)
  function hit(x, y) { const r = rect(); return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
  function down(x, y) {
    // remember where she belongs, so a tap leaves her exactly there (mid-jump or mid-fall: where she was headed)
    const home = k.state === 'hop' ? { x: k.hop.x1, y: k.hop.y1, perch: k.hop.perch } : k.state === 'fall' ? { x: k.fallX, y: k.fallTo, perch: k.landPerch || null } : { x: k.x, y: k.y, perch: k.perch };
    k.held = { x, y: y - 6, dx: x, dy: y, moved: false, t0: performance.now(), home }; k.state = 'held'; k.t = 0; k.perch = null;
  }
  function move(x, y) { if (k.state !== 'held') return; if (Math.hypot(x - k.held.dx, y - k.held.dy) > 3) k.held.moved = true; k.held.x = x; k.held.y = y - 6; k.face = 1; }
  function up(night) {
    if (k.state !== 'held') return;
    const h = k.held;
    if (!h.moved) {                                                          // a tap: she is happy, and stays right where she was
      k.x = h.home.x; k.y = h.home.y; k.perch = h.home.perch; k.held = null; set('happy', 1.25); const r = rect();
      k.hearts.push({ x: k.x, y: r.y - 4, t: 0 }); return;
    }
    const to = landing(h.x, h.y + 6);                                        // only the bed, the sill or the floor
    k.x = h.x; k.y = h.y + 40; k.held = null;                                // her feet hang ~40 units below the scruff point
    if (to.y < k.y) { hop(to.perch, to.x, { crouch: 0, lift: 8 + (k.y - to.y) * 0.4, dur: 0.4 }); if (!to.perch) { k.hop.x1 = to.x; k.hop.y1 = to.y; } return; }   // let go below it: she springs up onto it
    k.fallX = to.x; k.fallTo = to.y; k.landPerch = to.perch;                 // otherwise she drops onto it
    k.vy = 0; set('fall', 99);
  }
  function setSheet(newImg, newMeta) { img = newImg; meta = newMeta; [cw, ch] = meta.cell; }
  set('idle', 3);
  return { k, update, draw, hit, down, move, up, setSheet };
}
