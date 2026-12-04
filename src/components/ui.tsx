import type { InputHTMLAttributes } from 'react';

/** Ползунок в духе shadcn Slider: обычный input[type=range], закрашенная часть — через CSS-переменную. */
export function Range({ style, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const min = +(p.min ?? 0), max = +(p.max ?? 100), v = +(p.value ?? min);
  const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
  return <input type="range" {...p} className={'range' + (p.className ? ' ' + p.className : '')} style={{ ...style, ['--p' as string]: pct + '%' }} />;
}
