import { setTheme, useStore } from '../store';
import { IMoon, ISun } from './icons';

export function ThemeToggle() {
  const theme = useStore(s => s.theme);
  const next = theme === 'dark' ? 'light' : 'dark';
  const label = next === 'light' ? 'Светлая тема' : 'Тёмная тема';
  return (
    <button className="theme-btn" onClick={() => setTheme(next)} aria-label={label} title={label}>
      {theme === 'dark' ? <ISun /> : <IMoon />}
    </button>
  );
}
