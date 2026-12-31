type Child = Node | string | null | undefined | false;
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'dataset'>> & {
  class?: string;
  aria?: Record<string, string>;
};

/** Tiny element builder: h('button', { onclick }, 'Label'). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Props<K> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const { class: className, aria, ...rest } = props;
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(aria ?? {})) node.setAttribute(`aria-${k}`, v);
  Object.assign(node, rest);
  node.append(...children.filter((c): c is Node | string => !!c));
  return node;
}

/** Writes text only when it changed, so idle readouts cost nothing. */
export function text(node: Node, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

export const percent = (v: number) => `${Math.round(v * 100)}%`;

export function duration(seconds: number): string {
  const s = Math.floor(seconds), m = Math.floor(s / 60);
  if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export const cssColor = ([r, g, b]: [number, number, number]) =>
  `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;

export function download(name: string, blob: Blob) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
