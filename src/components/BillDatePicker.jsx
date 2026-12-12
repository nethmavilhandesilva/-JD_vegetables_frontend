import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import api from '../api';
import { tr } from '../i18n/language';

// Date filter of Billing and Supplier Bills: pick an earlier day. Days that still have unprinted
// bills have a small red dot (the browser's own calendar cannot mark single days).
//  - type: 'customer' (Billing) or 'supplier' (Supplier Bills)
//  - unprinted: the day shown has unprinted bills now, so the field has the dot too

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return iso(d); };
const WIDTH = 284;

const styles = `
    .bdp-field { display:inline-flex; align-items:center; gap:10px; height:38px; padding:0 12px; border-radius:10px; border:1px solid rgba(144,224,239,.36); background:#DCEFF8; color:#08273A; font-weight:700; font-size:14px; white-space:nowrap; cursor:pointer; }
    .bdp-field.is-picked { background:#FEF3C7; border-color:#F59E0B; }
    .bdp-field.has-dot::before { content:''; width:8px; height:8px; border-radius:50%; background:#D92D20; flex:none; }
    .bdp-pop { position:fixed; z-index:2000; width:${WIDTH}px; padding:12px; border-radius:14px; background:#fff; color:#0A2E44; border:1px solid #B8D5E3; box-shadow:0 16px 40px rgba(5,25,38,.4); }
    .bdp-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; font-weight:700; font-size:15px; }
    .bdp-pop .bdp-nav { position:relative; width:34px; height:32px; border:0; border-radius:8px; background:#E6F2F8; color:#0A2E44; font-size:18px; line-height:1; cursor:pointer; }
    .bdp-pop .bdp-nav:disabled { opacity:.35; cursor:default; }
    .bdp-dot { position:absolute; top:3px; right:3px; width:8px; height:8px; border-radius:50%; background:#D92D20; }
    .bdp-grid { display:grid; grid-template-columns:repeat(7, 1fr); gap:3px; }
    .bdp-dow { text-align:center; font-size:11px; font-weight:600; color:#5B7483; padding:3px 0; }
    .bdp-pop .bdp-day { position:relative; height:34px; border:2px solid transparent; border-radius:8px; background:transparent; color:#0A2E44; font-size:14px; font-weight:600; cursor:pointer; padding:0; }
    .bdp-pop .bdp-day:hover:not(:disabled) { background:#D6EAF4; }
    .bdp-pop .bdp-day:disabled { color:#A9BAC4; cursor:default; }
    .bdp-pop .bdp-day.has-dot::after { content:''; position:absolute; left:50%; bottom:1px; width:6px; height:6px; margin-left:-3px; border-radius:50%; background:#D92D20; }
    .bdp-pop .bdp-day.is-sel { border-color:#0E4766; }
    .bdp-foot { display:flex; align-items:center; gap:7px; margin-top:9px; font-size:12px; color:#3F5C6C; }
    .bdp-key { width:8px; height:8px; border-radius:50%; background:#D92D20; flex:none; }
`;

export default function BillDatePicker({ value, onChange, type, unprinted = false, id, title, tabIndex }) {
    const [open, setOpen] = useState(false);
    const [month, setMonth] = useState(''); // 'YYYY-MM' shown
    const [dates, setDates] = useState(null); // { 'YYYY-MM-DD': number of unprinted bills }
    const [failed, setFailed] = useState(false);
    const [pos, setPos] = useState({ top: 0, left: 0 });
    const fieldRef = useRef(null);
    const popRef = useRef(null);
    const max = yesterday();

    const toggle = () => {
        if (open) { setOpen(false); return; }
        setMonth((value || max).slice(0, 7));
        setOpen(true);
    };

    // Read again every time it opens, so days printed meanwhile lose their dot
    useEffect(() => {
        if (!open) return undefined;
        let cancelled = false;
        setFailed(false);
        api.get('/sales/unprinted-dates', { params: { type } })
            .then(({ data }) => { if (!cancelled) setDates(Object.fromEntries((data.dates || []).map(d => [d.date, d.bills]))); })
            .catch(() => { if (!cancelled) { setDates(null); setFailed(true); } });
        return () => { cancelled = true; };
    }, [open, type]);

    useLayoutEffect(() => {
        if (!open) return undefined;
        const place = () => {
            const f = fieldRef.current?.getBoundingClientRect();
            if (!f) return;
            const height = popRef.current?.offsetHeight || 330;
            setPos({
                left: Math.max(8, Math.min(f.left, window.innerWidth - WIDTH - 8)),
                top: f.bottom + 6 + height > window.innerHeight ? Math.max(8, f.top - height - 6) : f.bottom + 6,
            });
        };
        place();
        const outside = (e) => { if (!popRef.current?.contains(e.target) && !fieldRef.current?.contains(e.target)) setOpen(false); };
        const escape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
        document.addEventListener('mousedown', outside);
        document.addEventListener('keydown', escape, true);
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
            document.removeEventListener('mousedown', outside);
            document.removeEventListener('keydown', escape, true);
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
        };
    }, [open, month]);

    const [y, m] = (month || max.slice(0, 7)).split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const move = (by) => setMonth(iso(new Date(y, m - 1 + by, 1)).slice(0, 7));
    const red = Object.keys(dates || {});
    const monthName = `${tr(first.toLocaleDateString('en-US', { month: 'long' }), ['ජනවාරි', 'පෙබරවාරි', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝස්තු', 'සැප්තැම්බර්', 'ඔක්තෝබර්', 'නොවැම්බර්', 'දෙසැම්බර්'][m - 1])} ${y}`;

    return (
        <>
            <style>{styles}</style>
            <button ref={fieldRef} id={id} type="button" tabIndex={tabIndex} title={title} aria-haspopup="dialog" aria-expanded={open} onClick={toggle}
                className={`bdp-field ${value ? `is-picked ${unprinted ? 'has-dot' : ''}` : ''}`}>
                {value ? value.split('-').reverse().join('/') : 'dd/mm/yyyy'}
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="12" rx="1.5" /><path d="M1.5 6h13M5 1v3M11 1v3" /></svg>
            </button>
            {open && createPortal(
                <div ref={popRef} className="bdp-pop" role="dialog" aria-label={tr('Choose a date', 'දිනයක් තෝරන්න')} style={pos}>
                    <div className="bdp-head">
                        <button type="button" className="bdp-nav" onClick={() => move(-1)} aria-label={tr('Previous month', 'පෙර මාසය')}>
                            ‹{red.some(d => d.slice(0, 7) < month) && <span className="bdp-dot" title={tr('Earlier months have unprinted bills', 'පෙර මාසවල මුද්‍රණය නොකළ බිල්පත් ඇත')} />}
                        </button>
                        <span>{monthName}</span>
                        <button type="button" className="bdp-nav" onClick={() => move(1)} disabled={month >= max.slice(0, 7)} aria-label={tr('Next month', 'ඊළඟ මාසය')}>
                            ›{red.some(d => d.slice(0, 7) > month && d <= max) && <span className="bdp-dot" title={tr('Later months have unprinted bills', 'පසු මාසවල මුද්‍රණය නොකළ බිල්පත් ඇත')} />}
                        </button>
                    </div>
                    <div className="bdp-grid">
                        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => <div key={d} className="bdp-dow">{d}</div>)}
                        {Array.from({ length: first.getDay() }, (_, i) => <span key={`e${i}`} />)}
                        {Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
                            const date = `${y}-${pad(m)}-${pad(i + 1)}`;
                            const bills = dates?.[date] || 0;
                            const note = bills ? tr(`${bills} unprinted`, `මුද්‍රණය නොකළ ${bills}`) : undefined;
                            return (
                                <button key={date} type="button" disabled={date > max} title={note} aria-label={note ? `${date}, ${note}` : date}
                                    className={`bdp-day ${bills ? 'has-dot' : ''} ${date === value ? 'is-sel' : ''}`}
                                    onClick={() => { setOpen(false); onChange(date); }}>
                                    {i + 1}
                                </button>
                            );
                        })}
                    </div>
                    <div className="bdp-foot">
                        {failed ? tr('Could not check for unprinted bills.', 'මුද්‍රණය නොකළ බිල්පත් පරීක්ෂා කළ නොහැක.')
                            : <><span className="bdp-key" />{tr('Has unprinted bills', 'මුද්‍රණය නොකළ බිල්පත් ඇත')}{dates === null ? ' ...' : ''}</>}
                    </div>
                </div>, document.body)}
        </>
    );
}
