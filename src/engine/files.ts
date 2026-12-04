import { setState } from '../store';

/** Скачать файл и оставить постоянную ссылку в панели «Готовые файлы» (Safari иногда не стартует загрузку сам). */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setState(s => ({ files: [{ name, url, size: blob.size }, ...s.files], filesHidden: false }));
}
