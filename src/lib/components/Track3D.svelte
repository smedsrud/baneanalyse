<script lang="ts">
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
  import type { TrackConfig } from '../track';
  import { TrackGeometry, defaultParams, patch } from '../track3d';
  import { lateralToOffset } from '../line';
  import { wattRgb, type TrailPoint, type PowerMarks } from '../wattColor';

  let { config, meters, active = true, watt = null, cadence = null, hr = null, lateral = 0, trail = [], marks = null, wattMax = 1000, fill = false }: {
    config: TrackConfig; meters: number; active?: boolean; watt?: number | null; lateral?: number;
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
  } = $props();

  let host: HTMLDivElement;
  let follow = $state(false);
  /** Rød strek, m fra svart langs dekket (UCI-standard, ikke målt i Asker). */
  const RED_M = 0.65;
  /** Vis kameraets posisjon og mål (midlertidig, for å finne en god standardvinkel). */
  const showCam = true;
  let camText = $state('');

  // Oppdateres fra props, leses i render-løkka
  let curMeters = 0;
  let curActive = true;
  let curLateral = 0;
  $effect(() => { curMeters = meters; curActive = active; curLateral = lateral; });
  let curWatt: number | null = null;
  $effect(() => { curWatt = watt; });
  let curTrail: TrailPoint[] = [], curMarks: PowerMarks | null = null, curMax = 1000, trailDirty = true, marksDirty = true;
  $effect(() => { curTrail = trail; curMax = wattMax; trailDirty = true; });
  $effect(() => { curMarks = marks; marksDirty = true; });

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
    const cross = (m: number, w: number, c: THREE.Color, s0 = -tg.p.inner, s1?: (d: number) => number) => {
      const d = tg.dFromMeters(m);
      scene.add(new THREE.Mesh(
        patch((dd, u) => tg.point(dd, s0 + u * ((s1 ?? tg.width.bind(tg))(dd) - s0), 0.03), d - w / 2, d + w / 2, 1, 8),
        mat(c),
      ));
    };
    cross(0, 0.35, col('--track-white', '#ffffff'));
    for (const m of config.pursuit) cross(m, 0.08, col('--track-red', '#d22b2b'));
    cross(100, 0.08, col('--track-line', '#111111'));
    // Svart midtfelt i start/mål-streken
    {
      const d = tg.dFromMeters(0);
      scene.add(new THREE.Mesh(
        patch((dd, u) => tg.point(dd, -tg.p.inner + u * (tg.width(dd) + tg.p.inner), 0.035), d - 0.05, d + 0.05, 1, 8),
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
    let drawnWatt: string | null = null, drawnBar = -1;
    const drawFloor = () => {
      const txt = curWatt === null ? '–' : String(Math.round(curWatt));
      const bar = curWatt === null ? 0 : Math.round(Math.max(0, Math.min(1, curWatt / curMax)) * 100);
      if (txt === drawnWatt && bar === drawnBar) return;
      drawnWatt = txt; drawnBar = bar;
      const W = floorCanvas.width, H = floorCanvas.height;
      fctx.clearRect(0, 0, W, H);
      fctx.fillStyle = inkCss;
      fctx.globalAlpha = 0.82;
      fctx.textAlign = 'center';
      fctx.textBaseline = 'alphabetic';
      fctx.font = "italic 800 290px system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
      fctx.fillText(txt, W / 2, 300);
      fctx.font = "italic 700 64px system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
      fctx.letterSpacing = '18px';
      fctx.fillText('WATT', W / 2 + 9, 470);
      fctx.letterSpacing = '0px';
      // Tre striper (som logoen), lengde etter watt i forhold til øktas høyeste
      const bw = 760, x0 = (W - bw) / 2;
      fctx.globalAlpha = 0.18;
      fctx.fillRect(x0, 336, bw, 54);
      fctx.globalAlpha = 0.9;
      stripeCss.forEach((c, i) => { fctx.fillStyle = c; fctx.fillRect(x0, 336 + i * 18, (bw * bar) / 100, 18); });
      fctx.globalAlpha = 1;
      floorTex.needsUpdate = true;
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
        if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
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
    const rebuildMarks = () => {
      clear(marksGroup);
      const m = curMarks;
      if (!m) return;
      if (m.best5) marksGroup.add(ribbon(along(m.best5.m0, m.best5.m1, -0.45), 0.3, col('--marker-5', '#6a4ce2'), 0.05));
      if (m.best10) marksGroup.add(ribbon(along(m.best10.m0, m.best10.m1, 0.95), 0.3, col('--marker-10', '#00b894'), 0.05));
      if (m.peak) {
        const d = tg.dFromMeters(m.peak.m);
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshStandardMaterial({ color: col('--marker-star', '#191919'), emissive: col('--marker-star', '#191919'), emissiveIntensity: 0.3 }));
        st.position.copy(tg.point(d, 0, 0.7));
        marksGroup.add(st);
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
      // Høy skjerm (portrett): se banen fra langsiden, litt på skrå, så langsidene går oppover og banen fyller høyden
      if (camera.aspect < 0.9) camera.position.set(80, 62, 0);
      // Bred og lav skjerm (telefon liggende): nærmere, banen er bred nok til å fylle bredden
      else if (fill && camera.aspect > 1.4 && host.clientHeight < 500) camera.position.set(0, 42, 54);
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
      floor.rotation.set(-Math.PI / 2, 0, 0);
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
      const d = tg.dFromMeters(curMeters);
      const t = tg.tangent(d), n = tg.surfaceNormal(d);
      const side = new THREE.Vector3().crossVectors(t, n).normalize();
      basis.makeBasis(t, n, side);
      rider.quaternion.setFromRotationMatrix(basis);
      const off = lateralToOffset(curLateral, tg.blue(d), tg.width(d));
      const s = curLateral < 0 ? off : Math.max(0.25, off);
      rider.position.copy(tg.point(d, s));
      for (const m of riderMats) m.color.copy(curActive ? riderColor : new THREE.Color('#999999'));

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
      if (showCam && (raf & 7) === 0) {
        const c = camera.position, t = controls.target, f = (v: number) => v.toFixed(1);
        camText = `x ${f(c.x)} y ${f(c.y)} z ${f(c.z)} · mål ${f(t.x)} ${f(t.y)} ${f(t.z)}`;
      }
      renderer.render(scene, camera);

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
  {#if showCam}<div class="camtxt">{camText}</div>{/if}
  {#if follow}
    <!-- HUD i rytterkameraet: watt stort foran rytteren, kadens og puls mindre under -->
    <div class="hud" aria-live="off">
      <div class="hw"><b>{watt === null ? '–' : Math.round(watt)}</b><span>W</span></div>
      <div class="hsub">
        <div><b>{cadence === null ? '–' : Math.round(cadence)}</b><span>rpm</span></div>
        <div><b>{hr === null ? '–' : Math.round(hr)}</b><span>bpm</span></div>
      </div>
    </div>
  {/if}
  <div class="tools">
    <button onclick={toggleFollow} class:on={follow} aria-pressed={follow}>Rytterkamera</button>
    <button onclick={() => resetView()}>Oversikt</button>
  </div>
  {#if !fill}<p class="help">{follow ? "Kameraet sitter på styret og følger linja du kjørte. Trykk Oversikt for å gå ut." : "Dra for å rotere, scroll for zoom, høyreklikk og dra for å flytte."}</p>{/if}
</div>

<style>
  .wrap { position: relative; }
  .wrap.fill, .wrap.fill .canvas { height: 100%; }
  .wrap.fill .canvas { border-radius: 0; }
  .canvas { width: 100%; border-radius: 8px; overflow: hidden; touch-action: none; }
  .canvas :global(canvas) { display: block; }
  .hud { position: absolute; left: 50%; bottom: 16%; transform: translateX(-50%); z-index: 2; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 2px;
    color: #fff; text-shadow: 0 2px 10px rgb(0 0 0 / 0.7), 0 0 2px rgb(0 0 0 / 0.8); font-variant-numeric: tabular-nums; }
  .hud b { font-weight: 800; font-style: italic; letter-spacing: -0.01em; }
  .hud span { font-size: 12px; font-weight: 600; opacity: 0.85; margin-left: 3px; }
  .hw b { font-size: clamp(44px, 12vmin, 88px); line-height: 1; }
  .hw span { font-size: 16px; }
  .hsub { display: flex; gap: 18px; }
  .hsub b { font-size: clamp(20px, 5vmin, 34px); }
  .camtxt { position: absolute; left: 10px; top: 48px; z-index: 3; padding: 4px 8px; border-radius: 6px; background: rgb(0 0 0 / 0.7); color: #fff; font: 11px ui-monospace, monospace; user-select: all; white-space: nowrap; }
  .tools { position: absolute; top: 10px; right: 10px; display: flex; gap: 6px; }
  .tools button.on { border-color: var(--series-1); box-shadow: inset 0 0 0 1px var(--series-1); }
  .help { margin: 4px 0 0; font-size: 12px; color: var(--text-secondary); }
</style>
