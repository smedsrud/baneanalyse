import { toCanvas } from 'html-to-image';

/** Adressen som står i vannmerket. */
export const SITE = 'smedsrud.github.io/baneanalyse';
const STRIPES = ['#f2333a', '#f7c22b', '#1fc2ef'];

/** Elementer med denne klassen (knapper og lignende) tas ikke med i bilder og PDF. */
const keep = (n: HTMLElement) => !(n.classList && n.classList.contains('noexp'));

function bg(el: HTMLElement): string {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor;
    if (c && c !== 'transparent' && !c.startsWith('rgba(0, 0, 0, 0)')) return c;
  }
  return getComputedStyle(document.body).backgroundColor || '#ffffff';
}

/** SVG-egenskaper som må skrives inn på elementene, ellers mister grafene farger og streker i bildet. */
const SVG_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-size', 'font-weight', 'font-family', 'font-style', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'visibility', 'display', 'mix-blend-mode', 'paint-order'];

/** Elementet som bilde (2× oppløsning). SVG-stilene legges midlertidig inn på elementene og fjernes etterpå. */
async function snap(el: HTMLElement): Promise<HTMLCanvasElement> {
  const saved: [Element, string | null][] = [];
  for (const n of el.querySelectorAll('svg *')) {
    const cs = getComputedStyle(n);
    saved.push([n, n.getAttribute('style')]);
    (n as SVGElement).style.cssText += ';' + SVG_PROPS.map((k) => `${k}:${cs.getPropertyValue(k)}`).join(';');
  }
  document.body.classList.add('exporting');
  try {
    // Litt ekstra høyde: tekst kan brytes litt annerledes i bildet enn på skjermen
    return await toCanvas(el, { pixelRatio: 2, backgroundColor: bg(el), filter: keep as (n: HTMLElement) => boolean, height: el.offsetHeight + 24 });
  } finally {
    document.body.classList.remove('exporting');
    for (const [n, st] of saved) { if (st === null) n.removeAttribute('style'); else n.setAttribute('style', st); }
  }
}

/** Vannmerke nederst, som en egen stripe: logoens farger, navnet og adressen. */
function watermark(src: HTMLCanvasElement, title: string): HTMLCanvasElement {
  const s = Math.max(1, src.width / 900);
  const pad = Math.round(16 * s), barH = Math.round(44 * s), stripe = Math.round(4 * s);
  const c = document.createElement('canvas');
  c.width = src.width + pad * 2;
  c.height = src.height + pad * 2 + barH;
  const g = c.getContext('2d')!;
  g.fillStyle = '#111111';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, pad, pad);
  const y = src.height + pad * 2;
  // Fargestripene fra logoen
  STRIPES.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, y + (i * stripe) / 3, c.width, stripe / 3 + 1); });
  g.textBaseline = 'middle';
  const mid = y + stripe + (barH - stripe) / 2;
  g.fillStyle = '#efe5d3';
  g.font = `italic 800 ${Math.round(16 * s)}px system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif`;
  g.fillText('TRACK PERFORMANCE', pad, mid);
  const w0 = g.measureText('TRACK PERFORMANCE').width;
  g.font = `500 ${Math.round(13 * s)}px system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif`;
  g.fillStyle = 'rgba(239,229,211,0.7)';
  g.fillText(SITE, pad + w0 + 14 * s, mid);
  if (title) {
    g.textAlign = 'right';
    g.fillText(title, c.width - pad, mid);
  }
  return c;
}

const blobOf = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Kunne ikke lage bilde'))), 'image/png'));

/** Del fila med telefonens delemeny, ellers last den ned. Gir tilbake hva som skjedde. */
export async function deliver(blob: Blob, name: string, share: boolean): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = new File([blob], name, { type: blob.type });
  if (share && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; }
    catch (e) { if ((e as DOMException).name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'saved';
}

/** En graf (eller annen del) som PNG med vannmerke. */
export async function pngOf(el: HTMLElement, title: string): Promise<Blob> {
  return blobOf(watermark(await snap(el), title));
}

/** Deler av rapporten som PDF (A4), med vannmerke nederst på hver side. Lange deler brytes over flere sider. */
export async function pdfOf(els: HTMLElement[], title: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const W = 210, H = 297, M = 10, foot = 10, usable = H - M * 2 - foot;
  let y = M, first = true;
  // Sidefarge som rapporten (mørk eller lys), så delene ikke står som klosser på hvitt
  const rgb = (bg(els[0] ?? document.body).match(/\d+/g) ?? ['255', '255', '255']).slice(0, 3).map(Number);
  const dark = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11 < 128;
  const paint = () => { doc.setFillColor(rgb[0], rgb[1], rgb[2]); doc.rect(0, 0, W, H, 'F'); };
  paint();
  const footer = () => {
    const n = doc.getNumberOfPages();
    doc.setFillColor(242, 51, 58); doc.rect(0, H - foot - 1.2, W, 0.4, 'F');
    doc.setFillColor(247, 194, 43); doc.rect(0, H - foot - 0.8, W, 0.4, 'F');
    doc.setFillColor(31, 194, 239); doc.rect(0, H - foot - 0.4, W, 0.4, 'F');
    doc.setFont('helvetica', 'bolditalic'); doc.setFontSize(9); if (dark) doc.setTextColor(239, 229, 211); else doc.setTextColor(30, 30, 30);
    doc.text('TRACK PERFORMANCE', M, H - foot / 2 + 1);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(140, 140, 140);
    doc.text(SITE, M + 40, H - foot / 2 + 1);
    doc.text(`${title} · side ${n}`, W - M, H - foot / 2 + 1, { align: 'right' });
  };
  for (const el of els) {
    const c = await snap(el);
    const mmPerPx = (W - M * 2) / c.width;
    const h = c.height * mmPerPx;
    // Start på ny side hvis delen ikke får plass og ikke er større enn en hel side
    if (!first && y + Math.min(h, usable) > M + usable) { footer(); doc.addPage(); paint(); y = M; }
    first = false;
    // Skjær delen i sidehøye biter
    let done = 0;
    while (done < c.height) {
      const room = (M + usable - y) / mmPerPx;
      const take = Math.min(c.height - done, Math.floor(room));
      const part = document.createElement('canvas');
      part.width = c.width; part.height = take;
      part.getContext('2d')!.drawImage(c, 0, done, c.width, take, 0, 0, c.width, take);
      doc.addImage(part.toDataURL('image/jpeg', 0.82), 'JPEG', M, y, W - M * 2, take * mmPerPx);
      done += take;
      y += take * mmPerPx + 4;
      if (done < c.height) { footer(); doc.addPage(); paint(); y = M; }
    }
  }
  footer();
  return doc.output('blob');
}

/** Filnavn uten tegn som skaper trøbbel. */
export const fileName = (s: string) => s.replace(/[^\p{L}\p{N}\-_. ]+/gu, '').trim().replace(/\s+/g, '-');
