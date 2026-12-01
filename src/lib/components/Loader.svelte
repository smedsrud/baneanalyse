<script lang="ts">
  import logo from '../../assets/logo.jpg';
  /** progress 0..1 */
  let { progress, label, sub = '' }: { progress: number; label: string; sub?: string } = $props();
  const R = 52, C = 2 * Math.PI * R;
</script>

<div class="loader" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress * 100)} aria-label={label}>
  <img src={logo} alt="" width="1100" height="271" />
  <svg viewBox="0 0 128 128" width="150" height="150" aria-hidden="true">
    <circle cx="64" cy="64" r="43" class="bg" />
    <circle cx="64" cy="64" r={R} class="red" stroke-dasharray="{C * progress} {C}" />
    <circle cx="64" cy="64" r={R - 9} class="yellow" stroke-dasharray="{2 * Math.PI * (R - 9) * progress} {C}" />
    <circle cx="64" cy="64" r={R - 18} class="cyan" stroke-dasharray="{2 * Math.PI * (R - 18) * progress} {C}" />
    <text x="64" y="70" text-anchor="middle">{Math.round(progress * 100)} %</text>
  </svg>
  <p class="label">{label}…</p>
  <p class="sub">{sub}</p>
</div>

<style>
  .loader { min-height: 100svh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: var(--brand-ink); color: var(--brand-cream); padding: 16px; box-sizing: border-box; }
  img { width: min(300px, 70%); height: auto; margin-bottom: 26px; }
  circle { fill: none; stroke-width: 6; stroke-linecap: round; transform: rotate(-90deg); transform-origin: 64px 64px; }
  .bg { stroke: #262626; stroke-width: 24; }
  .red { stroke: var(--brand-red); }
  .yellow { stroke: var(--brand-yellow); }
  .cyan { stroke: var(--brand-cyan); }
  text { fill: var(--brand-cream); font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .label { margin: 8px 0 0; font-size: 20px; font-weight: 700; font-style: italic; letter-spacing: 0.04em; text-transform: uppercase; }
  .sub { margin: 0; min-height: 1.4em; font-size: 13px; opacity: 0.7; text-align: center; }
</style>
