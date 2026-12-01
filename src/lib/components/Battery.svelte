<script lang="ts">
  /**
   * Batteriet (anaerob reserve, W′) som et batteri som tappes over terskel og lades under.
   * Seksjonene i den tomme delen viser hvor mye hver runde tok, i det pågående draget.
   */
  let { size, level, drainW = null, sections = [], title = '' }: {
    /** Batteriets størrelse (kJ). */
    size: number;
    /** Nivå nå (kJ). */
    level: number | null;
    /** Watt over terskel nå (negativ = lader). */
    drainW?: number | null;
    /** Tapping per runde: nivå (kJ) ved start/mål og slutt av runden. */
    sections?: { label: string; from: number; to: number }[];
    /** Overskrift over batteriet, f.eks. "Deg" eller "Ideell innsats". */
    title?: string;
  } = $props();

  const pct = (kj: number) => Math.max(0, Math.min(100, (kj / size) * 100));
  const p = $derived(level === null ? null : pct(level));
  const tone = $derived(p === null ? '' : p > 50 ? 'ok' : p > 25 ? 'mid' : 'low');
  const draining = $derived(drainW !== null && drainW > 20);
  const charging = $derived(drainW !== null && drainW < -20 && p !== null && p < 99);
  // Raskere strømning jo hardere det tappes
  const dur = $derived(drainW && drainW > 0 ? Math.max(0.25, Math.min(2, 300 / drainW)) : 2);
</script>

<div class="bat" aria-label="{title ? `${title}: ` : ''}W′ {p === null ? 'ukjent' : `${Math.round(p)} %`}">
  <span class="ttl">{title || 'W′'}</span>
  <div class="body" style:--dur="{dur}s">
    {#each sections as s}
      {#if s.from - s.to > 0.05}
        <div class="sec" style:left="{pct(s.to)}%" style:width="{pct(s.from) - pct(s.to)}%" title="{s.label}: {(s.from - s.to).toFixed(1)} kJ">
          {#if pct(s.from) - pct(s.to) >= 6}<span>{s.label}</span>{/if}
        </div>
      {/if}
    {/each}
    {#if p !== null}
      <div class="fill {tone}" class:drain={draining} class:charge={charging} style:width="{p}%">
        {#if draining}<i class="spark a"></i><i class="spark b"></i><i class="spark c"></i>{/if}
      </div>
    {/if}
  </div>
  <div class="txt">
    <b>{p === null ? '–' : Math.round(p)}<small>%</small></b>
    <span>{level === null ? '–' : level.toFixed(1)} kJ</span>
    <span class="rate" class:dr={draining} class:ch={charging}>{draining ? `−${Math.round(drainW!)} W` : charging ? 'henter inn' : ' '}</span>
  </div>
</div>

<style>
  /* Liggende batteri: fylles fra venstre, polen til høyre */
  .bat { display: grid; grid-template-columns: 56px minmax(0, 1fr) auto; align-items: center; gap: 10px; }
  .body { position: relative; height: 26px; margin-right: 5px; border: 2px solid var(--text-secondary); border-radius: 6px; background: var(--surface-1); }
  .body::before { content: ''; position: absolute; right: -2px; top: 50%; width: 4px; height: 12px; transform: translate(100%, -50%); background: var(--text-secondary); border-radius: 0 2px 2px 0; }
  .fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; background: var(--status-good); transition: width 0.12s linear, background-color 0.4s; overflow: visible; }
  .fill.mid { background: var(--status-warn); }
  .fill.low { background: var(--status-critical); }
  /* Tapping: striper som strømmer mot venstre, og gnister som forlater enden */
  .fill.drain::after { content: ''; position: absolute; inset: 0; border-radius: 3px;
    background: repeating-linear-gradient(90deg, transparent 0 6px, rgba(255, 255, 255, 0.28) 6px 9px);
    animation: flow var(--dur) linear infinite; }
  .fill.drain { box-shadow: 2px 0 8px 1px color-mix(in srgb, var(--status-critical) 60%, transparent); }
  .fill.charge::after { content: ''; position: absolute; inset: 0; border-radius: 3px; background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.3));
    animation: pulse 1.6s ease-in-out infinite; }
  .spark { position: absolute; right: 0; width: 4px; height: 4px; border-radius: 50%; background: var(--status-warn); opacity: 0;
    animation: spark var(--dur) ease-out infinite; }
  .spark.a { top: 20%; }
  .spark.b { top: 50%; animation-delay: calc(var(--dur) * 0.33); }
  .spark.c { top: 75%; animation-delay: calc(var(--dur) * 0.66); }
  @keyframes flow { from { background-position: 18px 0; } to { background-position: 0 0; } }
  @keyframes spark { 0% { transform: translateX(0); opacity: 1; } 100% { transform: translateX(22px); opacity: 0; } }
  @keyframes pulse { 0%, 100% { opacity: 0.2; } 50% { opacity: 0.8; } }
  /* Seksjoner: det hver runde tok, i den tomme delen */
  .sec { position: absolute; top: 2px; bottom: 2px; border-left: 1px dashed var(--text-secondary); background: color-mix(in srgb, var(--status-warn) 18%, transparent);
    display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .sec:nth-child(even) { background: color-mix(in srgb, var(--status-warn) 30%, transparent); }
  .sec span { font-size: 10px; color: var(--text-primary); font-variant-numeric: tabular-nums; }
  .ttl { font-size: 12px; font-weight: 600; color: var(--text-secondary); }
  .txt { display: grid; grid-template-columns: 44px 52px 62px; align-items: baseline; gap: 4px; font-variant-numeric: tabular-nums; }
  .txt b { font-size: 17px; text-align: right; }
  .txt small { font-size: 11px; font-weight: 400; color: var(--text-secondary); }
  .txt span { font-size: 12px; color: var(--text-secondary); white-space: nowrap; }
  .rate.dr { color: var(--status-critical); font-weight: 600; }
  .rate.ch { color: var(--status-good); }
  @media (max-width: 480px) {
    .bat { grid-template-columns: 48px minmax(0, 1fr) auto; gap: 6px; }
    .txt { grid-template-columns: 40px 58px; }
    .txt span:not(.rate) { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .fill, .fill.drain::after, .fill.charge::after, .spark { animation: none; transition: none; }
  }
</style>
