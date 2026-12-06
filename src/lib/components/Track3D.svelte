<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import * as THREE from 'three';
  import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
  import type { TrackConfig } from '../track';
  import { TrackGeometry, defaultParams, patch } from '../track3d';
  import { lateralToOffset } from '../line';
  import { wattRgb, type TrailPoint, type PowerMarks } from '../wattColor';

  let { config, meters, active = true, watt = null, cadence = null, hr = null, time = 0, timer = null, timerDone = false, delta = null, remain = null, ghost = null, lateral = 0, trail = [], marks = null, wattMax = 1000, fill = false, pin = null, onpin, pins = [], pinLats = [], onpins, onghost, minimal = false, extra }: {
    config: TrackConfig; meters: number; active?: boolean; watt?: number | null; lateral?: number;
    /** Et sted i banen (meter etter start/mål) som noe skal pekes på; posisjonen på skjermen sendes til onpin. */
    pin?: number | null;
    onpin?: (p: { x: number; y: number } | null) => void;
    /** Flere steder (meter etter start/mål); posisjonene på skjermen sendes samlet til onpins. */
    pins?: number[];
    /** Høyden i banen for hvert sted (samme mål som lateral); uten den: litt over blå strek. */
    pinLats?: number[];
    onpins?: (ps: ({ x: number; y: number } | null)[]) => void;
    /** Hvor spøkelset står på skjermen (til merkelappen «Ideell» med strek). */
    onghost?: (p: { x: number; y: number } | null) => void;
    /** Bare banen og kameraknappene (fokusmodus). */
    minimal?: boolean;
    /** Flere knapper i samme rad, til høyre for Oversikt (2D/3D og «I banen» i avspilleren). */
    extra?: Snippet;
    /** Spor bak rytteren, farget etter watt. */
    trail?: TrailPoint[];
    /** Beste 5 s og 10 s og toppwatt for en F200. */
    marks?: PowerMarks | null;
    wattMax?: number;
    /** Fyll hele høyden til forelderen (avspilleren i fullskjerm). */
    fill?: boolean;
    /** Kadens (rpm) og puls (bpm) nå, til HUD-en i rytterkameraet. */
    cadence?: number | null;
    hr?: number | null;
    /** Tidspunkt i bolken (for blinking i beste 5 s og 10 s). */
    time?: number;
    /** F200: tid gjennom 200m (s) og tid tapt mot ideell innsats (s), vist på gulvet. */
    timer?: number | null;
    /** 200m er ferdig: vis sluttiden med tusendeler. */
    timerDone?: boolean;
    /** Meter igjen til mål i et tempoløp. */
    remain?: number | null;
    delta?: number | null;
    /** Spøkelsesrytteren (din ideelle F200): meter etter start/mål og høyde i banen. */
    ghost?: { meters: number; lateral: number } | null;
  } = $props();

  let host: HTMLDivElement;
  let follow = $state(false);
  /** Rød strek, m fra svart langs dekket (UCI-standard, ikke målt i Asker). */
  const RED_M = 0.65;

  // Oppdateres fra props, leses i render-løkka
  let curMeters = 0;
  let curActive = true;
  let curLateral = 0;
  $effect(() => { curMeters = meters; curActive = active; curLateral = lateral; });
  let curWatt: number | null = null, curTime = 0, curTimer: number | null = null, curDelta: number | null = null;
  let curGhost: { meters: number; lateral: number } | null = null, curDone = false;
  $effect(() => { curWatt = watt; curTime = time; curTimer = timer; curDelta = delta; curGhost = ghost; curDone = timerDone; });
  let curTrail: TrailPoint[] = [], curMarks: PowerMarks | null = null, curMax = 1000, trailDirty = true, marksDirty = true;
  $effect(() => { curTrail = trail; curMax = wattMax; trailDirty = true; });
  $effect(() => { curMarks = marks; marksDirty = true; });
  let curPin: number | null = null, curOnPin: typeof onpin = undefined, lastPin = '', curOnGhost: typeof onghost = undefined, lastGhost = '';
  $effect(() => { curOnGhost = onghost; lastGhost = ''; });
  $effect(() => { curPin = pin; curOnPin = onpin; lastPin = ''; });
  let curPins: number[] = [], curPinLats: number[] = [], curOnPins: typeof onpins = undefined, lastPins = '';
  $effect(() => { curPins = pins; curPinLats = pinLats; curOnPins = onpins; lastPins = ''; });

  let resetView = () => {};

  onMount(() => {
    const css = getComputedStyle(document.documentElement);
    const col = (name: string, fb: string) => new THREE.Color(css.getPropertyValue(name).trim() || fb);

    const tg = new TrackGeometry(config, defaultParams(config));
    const L = config.length;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = col('--surface-2', '#f5f5f4');
    scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(-30, 60, 40);
    scene.add(sun);

    const mat = (c: THREE.Color, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, side: THREE.DoubleSide, ...extra });

    const N = 720;
    // Infield
    const infield = new THREE.Mesh(
      patch((d, u) => tg.point(d, -tg.p.inner - u * (tg.R - tg.p.inner - 0.5), -0.02), 0, L, N, 1),
      mat(col('--surface-1', '#ffffff')),
    );
    scene.add(infield);
    // Côte d'azur og banedekke
    scene.add(new THREE.Mesh(patch((d, u) => tg.point(d, -tg.p.inner * (1 - u)), 0, L, N, 1), mat(col('--track-azur', '#7fb3e6'))));
    scene.add(new THREE.Mesh(patch((d, u) => tg.point(d, u * tg.width(d)), 0, L, N, 4), mat(col('--track-surface', '#d9c7a5'))));
    // Sikkerhetssone innenfor côte d'azur
    scene.add(new THREE.Mesh(
      patch((d, u) => tg.point(d, -tg.p.inner - 0.6 - u * 4, -0.01), 0, L, N, 1),
      mat(col('--track-safety', '#9aa3ad')),
    ));
    // Vant langs ytterkanten
    scene.add(new THREE.Mesh(
      patch((d, u) => { const p = tg.point(d, tg.width(d)); p.y += u * 1.1; return p; }, 0, L, N, 1),
      mat(col('--grid-strong', '#d0d0d0'), { transparent: true, opacity: 0.55 }),
    ));

    // Streker langs banen
    const line = (sAt: (d: number) => number, w: number, c: THREE.Color) =>
      scene.add(new THREE.Mesh(patch((d, u) => tg.point(d, sAt(d) + (u - 0.5) * w, 0.02), 0, L, N, 1), mat(c)));
    line(() => 0, 0.14, col('--track-line', '#111111'));
    // Rød strek (sprinterstreken): UCI 85 cm fra innerkanten, svart 20 cm, altså ca 0,65 m over svart
    line(() => RED_M, 0.12, col('--track-red', '#d22b2b'));
    line((d) => tg.blue(d), 0.14, col('--track-blue', '#1d5fd1'));

    // Tverrstreker (meter etter start/mål)
    // Tverrstreker går fra svart strek til vantet, ikke over côte d'azur
    const cross = (m: number, w: number, c: THREE.Color, s0 = 0, s1?: (d: number) => number) => {
      const d = tg.dFromMeters(m);
      scene.add(new THREE.Mesh(
        patch((dd, u) => tg.point(dd, s0 + u * ((s1 ?? tg.width.bind(tg))(dd) - s0), 0.04), d - w / 2, d + w / 2, 1, 16),
        mat(c),
      ));
    };
    // Start/mål: 72 cm bred hvit strek fra svart strek til vantet, med svart midtfelt
    cross(0, 0.72, col('--track-white', '#ffffff'));
    for (const m of config.pursuit) cross(m, 0.08, col('--track-red', '#d22b2b'));
    cross(100, 0.08, col('--track-line', '#111111'));
    // Svart midtfelt i start/mål-streken
    {
      const d = tg.dFromMeters(0);
      scene.add(new THREE.Mesh(
        patch((dd, u) => tg.point(dd, u * tg.width(dd), 0.05), d - 0.04, d + 0.04, 1, 16),
        mat(col('--track-line', '#111111')),
      ));
    }

    // Watt malt på gulvet midt i banen: tekstur på et plan som ligger på infield, leses fra hovedsiden
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 1024; floorCanvas.height = 512;
    const fctx = floorCanvas.getContext('2d')!;
    const floorTex = new THREE.CanvasTexture(floorCanvas);
    floorTex.colorSpace = THREE.SRGBColorSpace;
    floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const inkCss = css.getPropertyValue('--text-primary').trim() || '#191919';
    const stripeCss = ['--brand-red', '--brand-yellow', '--brand-cyan'].map((n, i) => css.getPropertyValue(n).trim() || ['#f2333a', '#f7c22b', '#1fc2ef'][i]);
    const halfZ = tg.R - tg.p.inner - 4.6 - 0.8; // innenfor sikkerhetssonen
    const floorH = 2 * halfZ, floorW = Math.min(config.straight + tg.R, floorH * 2);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(floorW, floorW / 2),
      new THREE.MeshStandardMaterial({ map: floorTex, transparent: true, roughness: 0.95, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.005, 0);
    scene.add(floor);
    let drawnKey = '', floorFlipped = false;
    const font = (px: number, w = 800) => `italic ${w} ${px}px system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif`;
    const drawFloor = () => {
      const txt = curWatt === null ? '–' : String(Math.round(curWatt));
      const bar = curWatt === null ? 0 : Math.round(Math.max(0, Math.min(1, curWatt / curMax)) * 100);
      const key = `${txt}|${bar}`;
      if (key === drawnKey) return;
      drawnKey = key;
      const W = floorCanvas.width, H = floorCanvas.height;
      fctx.clearRect(0, 0, W, H);
      fctx.fillStyle = inkCss;
      fctx.globalAlpha = 0.82;
      fctx.textAlign = 'center';
      fctx.textBaseline = 'alphabetic';
      const bw = 760, x0 = (W - bw) / 2;
      const stripes = (y: number, h: number) => {
        fctx.globalAlpha = 0.18; fctx.fillStyle = inkCss; fctx.fillRect(x0, y, bw, h);
        fctx.globalAlpha = 0.9;
        stripeCss.forEach((c, i) => { fctx.fillStyle = c; fctx.fillRect(x0, y + (i * h) / 3, (bw * bar) / 100, h / 3); });
        fctx.globalAlpha = 0.82; fctx.fillStyle = inkCss;
      };
      fctx.font = font(290);
      fctx.fillText(txt, W / 2, 300);
      stripes(336, 54);
      fctx.font = font(64, 700);
      fctx.letterSpacing = '18px';
      fctx.fillText('WATT', W / 2 + 9, 470);
      fctx.letterSpacing = '0px';
      fctx.globalAlpha = 1;
      floorTex.needsUpdate = true;
    };

    // F200-tid og tapt tid malt i sikkerhetssonen på langsiden nærmest kameraet
    const zoneCanvas = document.createElement('canvas');
    zoneCanvas.width = 1024; zoneCanvas.height = 160;
    const zctx = zoneCanvas.getContext('2d')!;
    const zoneTex = new THREE.CanvasTexture(zoneCanvas);
    zoneTex.colorSpace = THREE.SRGBColorSpace;
    zoneTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const zoneMid = tg.p.inner + 0.6 + 2; // midt i sikkerhetssonen, m innenfor svart
    const zone = new THREE.Mesh(
      new THREE.PlaneGeometry(22, 22 * (160 / 1024)),
      new THREE.MeshStandardMaterial({ map: zoneTex, transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    );
    zone.visible = false;
    scene.add(zone);
    let zoneKey = '';
    const drawZone = () => {
      if (curTimer === null || follow) { zone.visible = false; zoneKey = ''; return; }
      // Hundredeler mens det går, tusendeler (som tidtakingen) når 200m er ferdig
      const tm = curTimer.toFixed(curDone ? 3 : 2);
      const dl = curDelta === null ? '' : `${curDelta >= 0 ? '+' : '−'}${Math.abs(curDelta).toFixed(2)}`;
      const key = `${tm}|${dl}`;
      zone.visible = true;
      if (key === zoneKey) return;
      zoneKey = key;
      const W = zoneCanvas.width, H = zoneCanvas.height;
      zctx.clearRect(0, 0, W, H);
      zctx.font = font(124);
      zctx.textBaseline = 'middle';
      zctx.globalAlpha = 0.9;
      zctx.fillStyle = inkCss;
      zctx.textAlign = dl ? 'right' : 'center';
      zctx.fillText(tm, dl ? W / 2 - 30 : W / 2, H / 2 + 6);
      if (dl) {
        zctx.textAlign = 'left';
        zctx.fillStyle = curDelta! > 0.005 ? (css.getPropertyValue('--brand-red').trim() || '#f2333a') : inkCss;
        zctx.fillText(dl, W / 2 + 30, H / 2 + 6);
      }
      zctx.globalAlpha = 1;
      zoneTex.needsUpdate = true;
    };

    // Spor (farget etter watt) og F200-merker, bygges på nytt når dataene endres
    const offAt = (d: number, lat: number) => lateralToOffset(lat, tg.blue(d), tg.width(d));
    /** Bånd langs banen: punkter (d, senter s), bredde w langs dekket, farger per punkt. */
    const ribbon = (pts: { d: number; s: number }[], w: number, colors: [number, number, number][] | THREE.Color, lift: number) => {
      const pos: number[] = [], cols: number[] = [], idx: number[] = [];
      pts.forEach((q, i) => {
        const a = tg.point(q.d, q.s - w / 2, lift), b = tg.point(q.d, q.s + w / 2, lift);
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
        const c = colors instanceof THREE.Color ? [colors.r, colors.g, colors.b] : colors[i].map((x) => x / 255);
        cols.push(...c, ...c);
        if (i > 0) { const k = 2 * i; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      g.setIndex(idx);
      return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    };
    const clear = (grp: THREE.Group) => {
      for (const o of [...grp.children]) {
        grp.remove(o);
        if (o instanceof THREE.Mesh) { o.geometry.dispose(); const mt = o.material as THREE.MeshBasicMaterial; mt.map?.dispose(); mt.dispose(); }
      }
    };
    const trailGroup = new THREE.Group(), marksGroup = new THREE.Group();
    scene.add(trailGroup, marksGroup);
    const rebuildTrail = () => {
      clear(trailGroup);
      if (curTrail.length < 2) return;
      const pts = curTrail.map((q) => { const d = tg.dFromMeters(q.m); const o = offAt(d, q.lat); return { d, s: q.lat < 0 ? o : Math.max(0.25, o) }; });
      trailGroup.add(ribbon(pts, 0.55, curTrail.map((q) => wattRgb(q.w, curMax)), 0.06));
    };
    const along = (m0: number, m1: number, s: number) => {
      const n = Math.max(2, Math.ceil(Math.abs(m1 - m0) / 1));
      return Array.from({ length: n + 1 }, (_, i) => ({ d: tg.dFromMeters(m0 + ((m1 - m0) * i) / n), s }));
    };
    /** Flate på banedekket mellom d0 og d1 og fra s0(d) til s1(d), med uv (u langs banen, v på tvers). */
    const surface = (d0: number, d1: number, s0: (d: number) => number, s1: (d: number) => number, lift: number, nd: number, ns = 2, flipU = false, flipV = false) => {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i <= nd; i++) {
        const d = d0 + ((d1 - d0) * i) / nd;
        for (let j = 0; j <= ns; j++) {
          const sv = s0(d) + ((s1(d) - s0(d)) * j) / ns;
          const q = tg.point(d, sv, lift);
          pos.push(q.x, q.y, q.z);
          uv.push(flipU ? 1 - i / nd : i / nd, flipV ? 1 - j / ns : j / ns);
        }
      }
      const row = ns + 1;
      for (let i = 0; i < nd; i++) for (let j = 0; j < ns; j++) { const a = i * row + j, b = a + row; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return g;
    };
    const canvasTex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      draw(cv.getContext('2d')!);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return t;
    };
    const flat = (map: THREE.Texture | null, color?: THREE.Color, opacity = 1) =>
      new THREE.MeshBasicMaterial({ map, color: color ?? 0xffffff, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const yellow = css.getPropertyValue('--brand-yellow').trim() || '#f7c22b';
    const red = css.getPropertyValue('--brand-red').trim() || '#f2333a';
    /** Skravering: diagonale striper som gjentas langs flaten (én stripe per ca 0,5 m). */
    const hatchTex = (color: string) => {
      const t = canvasTex(64, 64, (c) => {
        c.strokeStyle = color; c.lineWidth = 13; c.lineCap = 'square';
        for (let k = -64; k <= 128; k += 32) { c.beginPath(); c.moveTo(k, 64); c.lineTo(k + 64, 0); c.stroke(); }
      });
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    };
    /** Tekst malt på banen. */
    const labelTex = (text: string, left = false) => canvasTex(512, 128, (c) => {
      c.font = "italic 800 84px system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
      c.textAlign = left ? 'left' : 'center'; c.textBaseline = 'middle';
      const x = left ? 14 : 256;
      c.lineWidth = 10; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.strokeText(text, x, 68);
      c.fillStyle = '#ffffff'; c.fillText(text, x, 68);
    });
    /** Lyn for toppwatt. */
    const boltTex = () => canvasTex(256, 256, (c) => {
      c.beginPath();
      c.moveTo(150, 8); c.lineTo(52, 140); c.lineTo(118, 140); c.lineTo(92, 248); c.lineTo(206, 100); c.lineTo(138, 100); c.lineTo(176, 8); c.closePath();
      c.lineJoin = 'round'; c.lineWidth = 12; c.strokeStyle = '#111'; c.stroke();
      c.fillStyle = yellow; c.fill();
    });
    /** Dobbel pil for toppfart (cyan), pekende i kjøreretningen. */
    const cyan = css.getPropertyValue('--brand-cyan').trim() || '#1fc2ef';
    const chevTex = () => canvasTex(256, 256, (c) => {
      for (const x0 of [40, 120]) {
        c.beginPath(); c.moveTo(x0, 40); c.lineTo(x0 + 80, 128); c.lineTo(x0, 216); c.lineTo(x0 + 38, 216); c.lineTo(x0 + 118, 128); c.lineTo(x0 + 38, 40); c.closePath();
        c.lineJoin = 'round'; c.lineWidth = 12; c.strokeStyle = '#111'; c.stroke(); c.fillStyle = cyan; c.fill();
      }
    });
    /** Ikon malt over blå strek ved d, med tekst rett ved siden av (på den siden som leses først). */
    const iconWithLabel = (d: number, tex: THREE.Texture, text: string, flipU: boolean) => {
      marksGroup.add(new THREE.Mesh(surface(d - 1.6, d + 1.6, (dd) => tg.blue(dd) + 0.2, (dd) => tg.blue(dd) + 2.6, 0.08, 4, 2, flipU), flat(tex)));
      const a0 = d + 1.1, len = 8.5;
      const fr = tg.frame(a0 + len / 2), toCam = { x: camera.position.x - fr.x, z: camera.position.z - fr.z };
      const outside = fr.nx * toCam.x + fr.nz * toCam.z > 0;
      const sa = (dd: number) => tg.blue(dd) + 0.3, sb = (dd: number) => tg.blue(dd) + 2.4;
      const span: [number, number] = outside ? [a0, a0 + len] : [d - 1.1 - len, d - 1.1];
      marksGroup.add(new THREE.Mesh(surface(span[0], span[1], sa, sb, 0.07, 8, 1, !outside, outside), flat(labelTex(text, true))));
    };
    const lo = (d: number) => 0.18, hi = (d: number) => tg.blue(d) - 0.15;
    /** Tekst over blå strek ved meter m, rad 0 eller 1 (så to tekster ikke dekker hverandre). */
    const label = (m: number, text: string, row: number) => {
      const d = tg.dFromMeters(m), len = 6.4;
      const a = (dd: number) => tg.blue(dd) + 0.2 + row * 1.3, b = (dd: number) => a(dd) + 1.25;
      // Teksten snus så den leses rett vei fra kameraet: står kameraet utenfor denne delen av banen, roteres den 180°
      const fr = tg.frame(d - len / 2), toCam = { x: camera.position.x - fr.x, z: camera.position.z - fr.z };
      const outside = fr.nx * toCam.x + fr.nz * toCam.z > 0;
      marksGroup.add(new THREE.Mesh(surface(d - len, d, a, b, 0.07, 8, 1, !outside, outside), flat(labelTex(text))));
    };
    /** Materialene for 5 s og 10 s, så de kan blinke når syklisten er i dem. */
    let mat5: THREE.MeshBasicMaterial | null = null, mat10: THREE.MeshBasicMaterial | null = null, matF: THREE.MeshBasicMaterial | null = null;
    const rebuildMarks = () => {
      clear(marksGroup);
      mat5 = mat10 = matF = null;
      const m = curMarks;
      if (!m) return;
      // Nøkkelfunn: hele dekket over blå strek, lyser når syklisten er der
      if (m.focus) {
        const d0 = tg.dFromMeters(m.focus.m0), d1 = tg.dFromMeters(m.focus.m1);
        matF = flat(null, new THREE.Color(m.focus.good ? yellow : '#ffffff'), 0.45);
        marksGroup.add(new THREE.Mesh(surface(d0, d1, (dd) => tg.blue(dd) + 0.1, (dd) => tg.width(dd) - 0.15, 0.045, Math.max(4, Math.ceil(d1 - d0))), matF));
      }
      // Beste 5 s: rød, gjennomsiktig flate over sprinterfeltet (svart til blå)
      if (m.best5) {
        const d0 = tg.dFromMeters(m.best5.m0), d1 = tg.dFromMeters(m.best5.m1);
        mat5 = flat(null, new THREE.Color(red), 0.38);
        marksGroup.add(new THREE.Mesh(surface(d0, d1, lo, hi, 0.05, Math.max(4, Math.ceil(d1 - d0))), mat5));
        label(m.best5.m0 + 6.4, `5 s · ${Math.round(m.best5.w)} W`, 1);
      }
      // Beste 10 s: gul skravering over det samme feltet
      if (m.best10) {
        const d0 = tg.dFromMeters(m.best10.m0), d1 = tg.dFromMeters(m.best10.m1);
        const t = hatchTex(yellow);
        t.repeat.set(Math.max(1, (d1 - d0) / 0.9), 3);
        mat10 = flat(t);
        marksGroup.add(new THREE.Mesh(surface(d0, d1, lo, hi, 0.06, Math.max(4, Math.ceil(d1 - d0))), mat10));
        label(m.best10.m0 + 6.4, `10 s · ${Math.round(m.best10.w)} W`, 0);
      }
      // Toppfart: dobbel pil i kjøreretningen, med farten ved siden av
      if (m.top) iconWithLabel(tg.dFromMeters(m.top.m), chevTex(), `${m.top.kmh.toFixed(1).replace('.', ',')} km/t`, false);
      // Toppwatt: lyn malt i banen, med watt over blå strek
      if (m.peak) {
        const d = tg.dFromMeters(m.peak.m);
        // Over blå strek, så det synes
        marksGroup.add(new THREE.Mesh(surface(d - 1.6, d + 1.6, (dd) => tg.blue(dd) + 0.2, (dd) => tg.blue(dd) + 2.6, 0.08, 4, 2, true), flat(boltTex())));
        // Toppwatt rett ved siden av lynet, like høyt som lynet og større enn de andre tekstene
        {
          const a0 = d + 1.1, len = 8.5;
          const fr = tg.frame(a0 + len / 2), toCam = { x: camera.position.x - fr.x, z: camera.position.z - fr.z };
          const outside = fr.nx * toCam.x + fr.nz * toCam.z > 0;
          const sa = (dd: number) => tg.blue(dd) + 0.3, sb = (dd: number) => tg.blue(dd) + 2.4;
          // Lynet ligger på den siden av teksten som leses først
          const span: [number, number] = outside ? [a0, a0 + len] : [d - 1.1 - len, d - 1.1];
          marksGroup.add(new THREE.Mesh(surface(span[0], span[1], sa, sb, 0.07, 8, 1, !outside, outside), flat(labelTex(`${Math.round(m.peak.w)} W`, true))));
        }
      }
    };

    // Rytter: sykkel + kropp, står vinkelrett på dekket. x = fremover, y = opp fra dekket.
    const RIDER_SCALE = 1.8; // større enn virkelig, så den synes i oversikten
    const rider = new THREE.Group();
    const riderColor = col('--series-1', '#b8338f');
    const riderMat = mat(riderColor.clone());
    const frameMat = mat(new THREE.Color('#ffffff'), { roughness: 0.35 });
    const wheelMat = mat(new THREE.Color('#222222'), { roughness: 0.5 });
    const up = new THREE.Vector3(0, 1, 0);
    /** Rør/lem mellom to punkter. */
    const limb = (a: [number, number, number], b: [number, number, number], r: number, m: THREE.Material) => {
      const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
      const dir = vb.clone().sub(va);
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, dir.length()), 4, 10), m);
      mesh.position.copy(va.clone().add(vb).multiplyScalar(0.5));
      mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      rider.add(mesh);
    };
    // Hjul (dype felger)
    for (const x of [-0.5, 0.5]) {
      const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.025, 8, 32), wheelMat);
      tyre.position.set(x, 0.34, 0);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.03, 32, 1, true), wheelMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(x, 0.34, 0);
      rider.add(tyre, rim);
    }
    // Hvit ramme: sete, styre, krank
    const seat: [number, number, number] = [-0.2, 0.88, 0], head: [number, number, number] = [0.38, 0.84, 0];
    const bb: [number, number, number] = [-0.02, 0.3, 0], rearHub: [number, number, number] = [-0.5, 0.34, 0], frontHub: [number, number, number] = [0.5, 0.34, 0];
    limb(seat, head, 0.025, frameMat);
    limb(seat, bb, 0.03, frameMat);
    limb(head, bb, 0.035, frameMat);
    limb(bb, rearHub, 0.02, frameMat);
    limb(seat, rearHub, 0.018, frameMat);
    limb(head, frontHub, 0.022, frameMat);
    limb(head, [0.5, 0.78, 0], 0.02, frameMat); // stem/styre
    // Rytter i sprintposisjon
    const hip: [number, number, number] = [-0.2, 0.98, 0], shoulder: [number, number, number] = [0.32, 1.22, 0];
    limb(hip, shoulder, 0.17, riderMat);
    limb(hip, [0.08, 0.62, 0.1], 0.08, riderMat); // lår
    limb([0.08, 0.62, 0.1], [-0.02, 0.3, 0.12], 0.06, riderMat); // legg
    limb(shoulder, [0.5, 0.8, 0.12], 0.05, riderMat); // arm
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), riderMat);
    helmet.position.set(0.5, 1.36, 0);
    rider.add(helmet);
    rider.scale.setScalar(RIDER_SCALE);
    scene.add(rider);
    // Spøkelsesrytteren: samme figur, kremhvit og halvgjennomsiktig
    const cream = new THREE.Color(css.getPropertyValue('--brand-cream').trim() || '#efe5d3');
    const ghostMat = new THREE.MeshStandardMaterial({ color: cream, emissive: cream, emissiveIntensity: 0.35, transparent: true, opacity: 0.5, depthWrite: false });
    const ghostRider = rider.clone(true);
    ghostRider.traverse((o) => { if (o instanceof THREE.Mesh) o.material = ghostMat; });
    ghostRider.visible = false;
    scene.add(ghostRider);
    const riderMats = [riderMat as THREE.MeshStandardMaterial];

    // Kamera
    const camera = new THREE.PerspectiveCamera(45, 2, 0.5, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 4;
    controls.maxDistance = 250;
    resetView = () => {
      follow = false;
      marksDirty = true; // teksten på banen snus etter kameraets nye plass
      // Mobil på høykant: din valgte vinkel
      if (camera.aspect < 0.9) { camera.position.set(54.5, 76.1, 77.9); controls.target.set(2.6, 0.9, -2.5); controls.update(); return; }
      // Bred og lav skjerm (telefon liggende): samme vinkel som stående telefon, men nærmere (banen fyller bredden)
      else if (fill && camera.aspect > 1.4 && host.clientHeight < 500) { camera.position.set(40, 55, 55.4); controls.target.set(2.6, 0.9, -2.5); controls.update(); return; }
      // Desktop og nettbrett: din valgte vinkel (fra hjørnet), flyttet litt så banen ligger litt til venstre i bildet
      else { camera.position.set(35.7, 42.4, 50.8); controls.target.set(2.6, 0, -1.6); controls.update(); return; }
      controls.target.set(0, 0, 0);
      controls.update();
    };
    resetView();

    const resize = () => {
      const w = host.clientWidth, h = fill ? Math.max(120, host.clientHeight) : Math.round(w * 0.6);
      renderer.setSize(w, h);
      const kind = (a: number) => (a < 0.9 ? 0 : a > 1.4 ? 2 : 1), wasKind = kind(camera.aspect);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // Snudd telefon: start oversikten på nytt i riktig retning
      if (fill && wasKind !== kind(camera.aspect) && !follow) resetView();
      // Wattallet ligger langs langsidene og fyller infield, også når banen står på høykant
      floor.scale.setScalar(camera.aspect < 0.9 ? 1.15 : 1);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    const basis = new THREE.Matrix4();
    let wasFollow = false;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (trailDirty) { rebuildTrail(); trailDirty = false; }
      if (marksDirty) { rebuildMarks(); marksDirty = false; }
      drawFloor();
      // Alt på gulvet leses fra kameraets side: står kameraet på motsatt side av banen (bak), snus det 180°
      const camSide = camera.position.z - controls.target.z;
      if (!floorFlipped && camSide < -3) { floorFlipped = true; marksDirty = true; }
      else if (floorFlipped && camSide > 3) { floorFlipped = false; marksDirty = true; }
      floor.rotation.set(-Math.PI / 2, 0, floorFlipped ? Math.PI : 0);
      drawZone();
      zone.rotation.set(-Math.PI / 2, 0, floorFlipped ? Math.PI : 0);
      zone.position.set(0, 0.01, (floorFlipped ? -1 : 1) * (tg.R - zoneMid));
      // Blink i beste 5 s og 10 s mens syklisten kjører dem
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 110);
      if (matF) { const on = curMarks?.focus && curTime >= curMarks.focus.t0 && curTime <= curMarks.focus.t1; matF.opacity = on ? 0.3 + 0.55 * pulse : 0.4; }
      if (mat5) { const on = curMarks?.best5 && curTime >= curMarks.best5.t0 && curTime <= curMarks.best5.t1; mat5.opacity = on ? 0.25 + 0.5 * pulse : 0.38; }
      if (mat10) { const on = curMarks?.best10 && curTime >= curMarks.best10.t0 && curTime <= curMarks.best10.t1; mat10.opacity = on ? 0.35 + 0.65 * pulse : 1; }
      const d = tg.dFromMeters(curMeters);
      const t = tg.tangent(d), n = tg.surfaceNormal(d);
      const side = new THREE.Vector3().crossVectors(t, n).normalize();
      basis.makeBasis(t, n, side);
      rider.quaternion.setFromRotationMatrix(basis);
      const off = lateralToOffset(curLateral, tg.blue(d), tg.width(d));
      const s = curLateral < 0 ? off : Math.max(0.25, off);
      rider.position.copy(tg.point(d, s));
      for (const m of riderMats) m.color.copy(curActive ? riderColor : new THREE.Color('#999999'));
      if (curGhost) {
        const gd = tg.dFromMeters(curGhost.meters);
        const gt = tg.tangent(gd), gn = tg.surfaceNormal(gd);
        basis.makeBasis(gt, gn, new THREE.Vector3().crossVectors(gt, gn).normalize());
        ghostRider.quaternion.setFromRotationMatrix(basis);
        ghostRider.position.copy(tg.point(gd, Math.max(0.25, lateralToOffset(curGhost.lateral, tg.blue(gd), tg.width(gd)))));
        ghostRider.visible = true;
      } else ghostRider.visible = false;

      floor.visible = !follow;
      if (follow) {
        // Rytterkamera: på styret, i retningen rytteren kjører, og vippet med doseringen
        rider.visible = false;
        controls.enabled = false;
        const eye = tg.point(d + 0.6, s, 1.05);
        const ahead = tg.point(d + 14, s, 0.6);
        camera.up.copy(n);
        if (!wasFollow) camera.position.copy(eye); else camera.position.lerp(eye, 0.6);
        camera.lookAt(ahead);
        if (camera.fov !== 70) { camera.fov = 70; camera.near = 0.05; camera.updateProjectionMatrix(); }
      } else {
        if (wasFollow) {
          rider.visible = true;
          controls.enabled = true;
          camera.up.set(0, 1, 0);
          camera.fov = 45; camera.near = 0.5; camera.updateProjectionMatrix();
          resetView();
        }
        controls.update();
      }
      wasFollow = follow;
      renderer.render(scene, camera);
      // Hvor spøkelset står på skjermen (litt over sykkelen), til merkelappen
      if (curOnGhost) {
        let out: { x: number; y: number } | null = null;
        if (ghostRider.visible && !follow) {
          const v = ghostRider.position.clone().add(new THREE.Vector3(0, 1.3, 0)).project(camera);
          if (v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1) out = { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight };
        }
        const key = out ? `${Math.round(out.x)},${Math.round(out.y)}` : '-';
        if (key !== lastGhost) { lastGhost = key; curOnGhost(out); }
      }
      // Hvor stedet i banen havner på skjermen (på dekket litt over blå strek)
      if (curOnPin) {
        let out: { x: number; y: number } | null = null;
        if (curPin !== null) {
          const pd = tg.dFromMeters(curPin);
          const v = tg.point(pd, tg.blue(pd) + 0.8, 0.1).project(camera);
          if (v.z < 1 && Math.abs(v.x) < 4 && Math.abs(v.y) < 4) out = { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight };
        }
        const key = out ? `${Math.round(out.x)},${Math.round(out.y)}` : '-';
        if (key !== lastPin) { lastPin = key; curOnPin(out); }
      }
      if (curOnPins) {
        const outs = curPins.map((m, i) => {
          const pd = tg.dFromMeters(m), lat = curPinLats[i];
          const v = tg.point(pd, lat != null ? lateralToOffset(lat, tg.blue(pd), tg.width(pd)) : tg.blue(pd) + 0.8, 0.1).project(camera);
          return v.z < 1 && Math.abs(v.x) < 4 && Math.abs(v.y) < 4 ? { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight } : null;
        });
        const key = outs.map((o) => (o ? `${Math.round(o.x)},${Math.round(o.y)}` : '-')).join(';');
        if (key !== lastPins) { lastPins = key; curOnPins(outs); }
      }

    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      });
      renderer.domElement.remove();
    };
  });

  function toggleFollow() {
    follow = !follow;
  }
</script>

<div class="wrap" class:fill>
  <div class="canvas" bind:this={host}></div>
  {#if follow}
    <!-- Visir med HUD: toning, mørke kanter, refleks, og tallene projisert svakt buet på glasset -->
    <div class="visor" aria-hidden="true"><i class="glare"></i><i class="edge"></i></div>
    <div class="hudwrap" aria-live="off">
      {#if timer !== null}
        <div class="htop">
          <b>{timer.toFixed(timerDone ? 3 : 2)}</b>
          {#if delta !== null}<b class="hd" class:behind={delta > 0.005}>{delta >= 0 ? '+' : '−'}{Math.abs(delta).toFixed(2)}</b>{/if}
          {#if remain !== null}<b class="hd">{remain} m</b>{/if}
        </div>
      {/if}
      <div class="hud">
        <div class="hw"><b>{watt === null ? '–' : Math.round(watt)}</b><span>W</span></div>
        <div class="hsub">
          <div><b>{cadence === null ? '–' : Math.round(cadence)}</b><span>rpm</span></div>
          <div><b>{hr === null ? '–' : Math.round(hr)}</b><span>bpm</span></div>
        </div>
      </div>
    </div>
  {/if}
  {#if !follow && remain !== null && timer !== null}
    <div class="ttbox" aria-live="off"><b>{timer.toFixed(timerDone ? 2 : 1)}</b><b>{remain} m</b></div>
  {/if}
  <div class="tools" class:left={fill} class:top={minimal}>
    <button onclick={toggleFollow} class:on={follow} aria-pressed={follow}>Rytterkamera</button>
    <button onclick={() => resetView()}>Oversikt</button>
    {#if extra}{@render extra()}{/if}
  </div>
  {#if !fill}<p class="help">{follow ? "Kameraet sitter på styret og følger linja du kjørte. Trykk Oversikt for å gå ut." : "Dra for å rotere, scroll for zoom, høyreklikk og dra for å flytte."}</p>{/if}
</div>

<style>
  .wrap { position: relative; }
  .wrap.fill, .wrap.fill .canvas { height: 100%; }
  .wrap.fill .canvas { border-radius: 0; }
  .canvas { width: 100%; border-radius: 8px; overflow: hidden; touch-action: none; }
  .canvas :global(canvas) { display: block; }
  /* Visiret: svak toning, mørke avrundede kanter, kant øverst og en skrå refleks */
  .visor { position: absolute; inset: 0; z-index: 2; pointer-events: none; border-radius: 8px; overflow: hidden;
    background:
      radial-gradient(ellipse 85% 75% at 50% 58%, transparent 55%, rgb(0 0 0 / 0.55) 100%),
      linear-gradient(180deg, rgb(40 70 90 / 0.18), rgb(20 30 40 / 0.08)); }
  .visor .edge { position: absolute; left: -10%; right: -10%; top: -62%; height: 70%; border-radius: 0 0 50% 50%;
    background: rgb(0 0 0 / 0.78); box-shadow: 0 6px 18px rgb(0 0 0 / 0.5), inset 0 -2px 0 rgb(255 255 255 / 0.12); }
  .visor .glare { position: absolute; top: -20%; left: 18%; width: 22%; height: 140%; transform: rotate(24deg);
    background: linear-gradient(90deg, transparent, rgb(255 255 255 / 0.07), transparent); }
  /* HUD projisert på visiret: svakt buet i perspektiv, med glød */
  .hudwrap { position: absolute; inset: 0; z-index: 3; pointer-events: none; perspective: 700px; }
  .hud, .htop { position: absolute; left: 50%; display: flex; flex-direction: column; align-items: center; gap: 2px;
    color: #e9fbff; text-shadow: 0 0 10px rgb(120 220 255 / 0.55), 0 0 2px rgb(0 0 0 / 0.8); font-variant-numeric: tabular-nums; opacity: 0.92; }
  .hud { bottom: 14%; transform: translateX(-50%) rotateX(14deg); }
  .htop { top: 13%; flex-direction: row; gap: 18px; align-items: baseline; transform: translateX(-50%) rotateX(-12deg); }
  .hud b, .htop b { font-weight: 800; font-style: italic; letter-spacing: -0.01em; }
  .hud span { font-size: 12px; font-weight: 600; opacity: 0.85; margin-left: 3px; }
  .hw b { font-size: clamp(44px, 12vmin, 88px); line-height: 1; }
  .hw span { font-size: 16px; }
  .hsub { display: flex; gap: 18px; }
  .hsub b { font-size: clamp(20px, 5vmin, 34px); }
  .htop b { font-size: clamp(22px, 6vmin, 40px); }
  .htop .hd { font-size: clamp(18px, 4.6vmin, 30px); }
  .htop .hd.behind { color: #ff8a8a; text-shadow: 0 0 10px rgb(255 80 80 / 0.55), 0 0 2px rgb(0 0 0 / 0.8); }
  .ttbox { position: absolute; z-index: 3; left: 50%; bottom: 14px; transform: translateX(-50%); display: flex; gap: 16px; padding: 6px 14px; border-radius: 10px;
    background: color-mix(in srgb, var(--surface-1) 82%, transparent); border: 1px solid var(--grid-strong); font-variant-numeric: tabular-nums; pointer-events: none; }
  .ttbox b { font-size: 20px; font-weight: 800; font-style: italic; }
  .tools { position: absolute; z-index: 4; top: 10px; right: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  /* I avspilleren: oppe til venstre, med 2D/3D og «I banen» i samme rad */
  .tools.left { right: 10px; left: 10px; top: 10px; }
  .tools button.on { border-color: var(--series-1); box-shadow: inset 0 0 0 1px var(--series-1); }
  .help { margin: 4px 0 0; font-size: 12px; color: var(--text-secondary); }
</style>
