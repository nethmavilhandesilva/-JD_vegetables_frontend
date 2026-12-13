// Normal / bright (sunlight) colour theme for the whole system.
//
// The normal theme is the default. The choice is saved on the device and put on
// <html data-theme="bright">; all colours are in theme.css and themeBright.css.

import { useSyncExternalStore } from 'react';
import { tr } from '../i18n/language';

const STORAGE_KEY = 'appTheme';
const listeners = new Set();

const clean = (mode) => (mode === 'bright' ? 'bright' : 'normal');

const readSaved = () => {
    try {
        return clean(localStorage.getItem(STORAGE_KEY));
    } catch {
        return 'normal';
    }
};

const show = (mode) => {
    if (mode === 'bright') document.documentElement.dataset.theme = 'bright';
    else delete document.documentElement.dataset.theme;
};

let currentTheme = readSaved();
show(currentTheme); // before the first page is drawn, so it never flashes the other theme

const apply = (mode) => {
    if (mode === currentTheme) return;
    currentTheme = mode;
    show(mode);
    listeners.forEach((fn) => fn());
};

export const getTheme = () => currentTheme;

export const setTheme = (mode) => {
    const next = clean(mode);
    try {
        localStorage.setItem(STORAGE_KEY, next);
    } catch {
        /* ignore storage errors */
    }
    apply(next);
};

// Other open tabs of the system follow the change
window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY || e.key === null) apply(readSaved());
});

const subscribe = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};

export const useTheme = () => useSyncExternalStore(subscribe, getTheme, getTheme);

export const ThemeToggle = ({ style, className = '' }) => {
    const theme = useTheme();
    const btn = (mode, icon, label) => (
        <button
            type="button"
            onClick={() => setTheme(mode)}
            className={`btn btn-sm theme-btn ${theme === mode ? 'btn-light' : 'btn-outline-light'}`}
            style={{ fontWeight: 'bold' }}
            aria-pressed={theme === mode}
            aria-label={label}
            title={label}
        >
            <span aria-hidden="true">{icon}</span>
        </button>
    );
    return (
        <div className={`btn-group ${className}`} role="group" aria-label={tr('Screen colours', 'තිරයේ වර්ණ')} style={style}>
            {btn('normal', '🌙', tr('Normal colours', 'සාමාන්‍ය වර්ණ'))}
            {btn('bright', '☀️', tr('Bright colours for sunlight', 'හිරු එළියට දීප්තිමත් වර්ණ'))}
        </div>
    );
};
