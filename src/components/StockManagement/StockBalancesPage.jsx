import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';

// Stock Balances (bottom bar, next to Stock Management).
// The supplier + item rows of Stock Management with stock left over (Balance = BP − SP above 0),
// to manage the balance that is sold in another shop: Shop Name, Bill Received Name and
// Supplier Gave are typed here and saved for the period shown (today, or that From - To range).

const short = (v) => (Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const rowKey = (r) => `${r.supplier_code}|${r.item_code}`;
const FIELDS = ['shop_name', 'bill_received_name', 'supplier_gave'];
const apiError = (err) => {
    const errors = err?.response?.data?.errors;
    if (errors) return Object.values(errors).flat().join(' ');
    return err?.response?.data?.message || tr('Something went wrong. Please try again.', 'දෝෂයක් සිදු විය. නැවත උත්සාහ කරන්න.');
};

const styles = `
    body:has(.stock-bal) { display:block !important; }
    body:has(.stock-bal) #root, body:has(.stock-bal) .layout-main { width:100% !important; max-width:none !important; }
    .stock-bal { width:100%; max-width:1400px; margin:0 auto; text-align:left; padding-bottom:70px; }
    .stock-bal .sb-card { background:var(--bg-card, #175E85); border:1px solid var(--border-subtle, rgba(144,224,239,.22)); border-radius:14px; padding:16px; margin-bottom:16px; box-shadow:var(--shadow-card); color:var(--text-primary, #F2FAFD); }
    .stock-bal .sb-label { display:block; font-size:10px; font-weight:600; text-transform:uppercase; letter-spacing:.08em; color:var(--text-secondary, #CBE6F4); margin-bottom:5px; }
    .stock-bal table { width:100%; border-collapse:collapse; }
    .stock-bal thead th { background:var(--bg-table-head, #114B6B) !important; color:var(--text-primary, #F2FAFD) !important; font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:.06em; padding:10px; white-space:nowrap; }
    .stock-bal tbody td { color:#0A2E44 !important; font-weight:700; padding:7px 10px; border-bottom:1px solid rgba(17,75,107,.12); vertical-align:middle; background:var(--bg-table-row-odd, #DCEFF8); }
    .stock-bal tbody tr:nth-child(even) td { background:var(--bg-table-row-even, #CEE6F3); }
    .stock-bal tfoot td { font-weight:800; padding:9px 10px; background:var(--bg-table-head, #114B6B); color:var(--text-primary, #F2FAFD); }
    .stock-bal th + th, .stock-bal td + td { border-left:1px solid rgba(17,75,107,.15); }
    .stock-bal .num { text-align:right; font-family:'JetBrains Mono', ui-monospace, monospace; white-space:nowrap; }
    .stock-bal .sb-in { width:100%; min-width:130px; height:32px; border-radius:8px; border:1px solid #9CC9DD; background:#fff !important; color:#08273A !important; font-weight:700; padding:0 8px; }
    .stock-bal .sb-in:focus { outline:none; border-color:#0096C7; box-shadow:0 0 0 3px rgba(0,150,199,.3); }
    .stock-bal .sb-in.sb-saved { border-color:#15803D; box-shadow:0 0 0 2px rgba(21,128,61,.25); }
    .stock-bal .sb-item { font-size:12px; font-weight:600; color:#2F5C75 !important; margin-left:6px; }
    .stock-bal .sb-table { padding:0; overflow-x:auto; }
`;

export default function StockBalancesPage() {
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [period, setPeriod] = useState(null); // { from, to, range }
    const [rows, setRows] = useState([]);
    const [canSave, setCanSave] = useState(true);
    const [inputs, setInputs] = useState({}); // key -> { shop_name, bill_received_name, supplier_gave } as typed
    const [loading, setLoading] = useState(true);
    const [savingKey, setSavingKey] = useState(null);
    const [savedKey, setSavedKey] = useState(null); // flashes green after a save
    const [msg, setMsg] = useState(null); // { ok, text }
    const [search, setSearch] = useState('');
    const rangeRef = useRef(null);
    const saving = useRef({}); // key -> JSON of the values being / last saved (no double save on Enter + leaving the box)

    const load = useCallback(async (range) => {
        rangeRef.current = range;
        setLoading(true);
        setMsg(null);
        try {
            const { data } = await api.get('/stock-balances', { params: range ? { from: range.from, to: range.to } : {} });
            const list = data.rows || [];
            setRows(list);
            setCanSave(data.can_save !== false);
            setPeriod({ from: data.from, to: data.to, range: data.range });
            setInputs(Object.fromEntries(list.map(r => [rowKey(r), Object.fromEntries(FIELDS.map(f => [f, r[f] ?? '']))])));
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => { load(null); }, [load]);

    const showRange = (e) => {
        e.preventDefault();
        if (!from || !to) { setMsg({ ok: false, text: tr('Choose both From and To dates.', 'සිට සහ දක්වා දින දෙකම තෝරන්න.') }); return; }
        load({ from, to });
    };
    const showToday = () => { setFrom(''); setTo(''); load(null); };

    const shown = useMemo(() => {
        const q = search.trim().toUpperCase();
        if (!q) return rows;
        return rows.filter(r => [r.supplier_code, r.item_code, r.item_name, ...FIELDS.map(f => inputs[rowKey(r)]?.[f])]
            .some(v => String(v ?? '').toUpperCase().includes(q)));
    }, [rows, search, inputs]);
    const totalQty = useMemo(() => shown.reduce((s, r) => s + (Number(r.quantity) || 0), 0), [shown]);

    const setField = (k, field, value) => setInputs(prev => ({ ...prev, [k]: { ...prev[k], [field]: value } }));

    // Saves the three fields of a row when one of them changed (Enter or leaving the box)
    const saveRow = async (r) => {
        const k = rowKey(r);
        const typed = inputs[k] || {};
        const values = Object.fromEntries(FIELDS.map(f => [f, String(typed[f] ?? '').trim()]));
        const changed = FIELDS.some(f => values[f] !== String(r[f] ?? '').trim());
        const sig = JSON.stringify(values);
        if (!changed || saving.current[k] === sig) return;
        if (!canSave) {
            setMsg({ ok: false, text: tr('Import database/sql/2026_12_29_stock_balances_shop_columns.sql first.', 'පළමුව database/sql/2026_12_29_stock_balances_shop_columns.sql ආයාත කරන්න.') });
            return;
        }
        saving.current[k] = sig;
        setSavingKey(k);
        setMsg(null);
        try {
            const body = { supplier_code: r.supplier_code, item_code: r.item_code, ...values };
            if (period?.range) { body.from = period.from; body.to = period.to; }
            await api.put('/stock-balances', body);
            setRows(list => list.map(x => (rowKey(x) === k ? { ...x, ...Object.fromEntries(FIELDS.map(f => [f, values[f] || null])) } : x)));
            setSavedKey(k);
            setTimeout(() => setSavedKey(s => (s === k ? null : s)), 1200);
        } catch (err) {
            delete saving.current[k]; // can be tried again
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setSavingKey(s => (s === k ? null : s));
        }
    };

    // Enter: save and move to the next box (along the row, then the next row)
    const onKey = (e, r) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        saveRow(r);
        const boxes = Array.from(document.querySelectorAll('.stock-bal .sb-in'));
        const next = boxes[boxes.indexOf(e.target) + 1];
        if (next) next.focus();
    };

    const periodText = period
        ? (period.range ? `${period.from} → ${period.to}` : `${period.from} (${tr("today's sales", 'අද විකුණුම්')})`)
        : '';

    return (
        <div className="stock-bal">
            <style>{styles}</style>
            <div className="sb-card">
                <div className="d-flex flex-wrap align-items-start gap-3">
                    <div>
                        <h4 className="mb-1" style={{ color: 'var(--text-primary, #F2FAFD)', fontWeight: 700 }}>{tr('Stock Balances', 'තොග ශේෂ')}</h4>
                        <div style={{ fontSize: 13, color: '#98C7DF' }}>{periodText}</div>
                    </div>
                    <form className="d-flex flex-wrap align-items-end gap-2 ms-auto" onSubmit={showRange}>
                        <div>
                            <label className="sb-label" htmlFor="sb-from">{tr('From', 'සිට')}</label>
                            <input id="sb-from" type="date" className="form-control form-control-sm" value={from} onChange={e => setFrom(e.target.value)} />
                        </div>
                        <div>
                            <label className="sb-label" htmlFor="sb-to">{tr('To', 'දක්වා')}</label>
                            <input id="sb-to" type="date" className="form-control form-control-sm" value={to} onChange={e => setTo(e.target.value)} />
                        </div>
                        <button type="submit" className="btn btn-sm btn-primary fw-bold">{tr('Show', 'පෙන්වන්න')}</button>
                        <button type="button" className="btn btn-sm btn-outline-light fw-bold" onClick={showToday}>{tr('Today', 'අද')}</button>
                    </form>
                </div>
                <div className="d-flex flex-wrap align-items-end gap-2 mt-3">
                    <div style={{ flex: '1 1 220px', maxWidth: 320 }}>
                        <label className="sb-label" htmlFor="sb-q">{tr('Search', 'සොයන්න')}</label>
                        <input id="sb-q" className="form-control form-control-sm" placeholder={tr('Supplier / item / shop / name', 'සැපයුම්කරු / අයිතමය / කඩය / නම')}
                            value={search} onChange={e => setSearch(e.target.value)} />
                    </div>
                    <div className="ms-auto" style={{ fontSize: 12, color: '#98C7DF', maxWidth: 460 }}>
                        {tr('Quantity = the Balance on Stock Management (BP − SP), only where stock is left. Type the shop, who received the bill and what the supplier gave; Enter or leaving the box saves it.',
                            'ප්‍රමාණය = තොග කළමනාකරණයේ ශේෂය (BP − SP), තොග ඉතිරි ඇති ඒවා පමණි. කඩය, බිල්පත ලැබූ අය සහ සැපයුම්කරු දුන් දේ ටයිප් කරන්න; Enter හෝ කොටුවෙන් ඉවත් වීම සුරකියි.')}
                    </div>
                </div>
                {!canSave && <div className="alert alert-warning py-2 mt-3 mb-0">{tr('To save Shop Name, Bill Received Name and Supplier Gave, import database/sql/2026_12_29_stock_balances_shop_columns.sql first.', 'කඩයේ නම, බිල්පත ලැබූ නම සහ සැපයුම්කරු දුන් දේ සුරැකීමට පළමුව database/sql/2026_12_29_stock_balances_shop_columns.sql ආයාත කරන්න.')}</div>}
                {msg && <div className={`alert alert-${msg.ok ? 'success' : 'danger'} py-2 mt-3 mb-0`}>{msg.text}</div>}
            </div>

            <div className="sb-card sb-table">
                <table>
                    <thead>
                        <tr>
                            <th>{tr('Supplier Code', 'සැපයුම්කරු කේතය')}</th>
                            <th>{tr('Item Code', 'අයිතම කේතය')}</th>
                            <th className="num">{tr('Quantity', 'ප්‍රමාණය')}</th>
                            <th>{tr('Shop Name', 'කඩයේ නම')}</th>
                            <th>{tr('Bill Received Name', 'බිල්පත ලැබූ නම')}</th>
                            <th>{tr('Supplier Gave', 'සැපයුම්කරු දුන්')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading && <tr><td colSpan={6} className="text-center py-4">{tr('Loading...', 'පූරණය වෙමින්...')}</td></tr>}
                        {!loading && shown.length === 0 && (
                            <tr><td colSpan={6} className="text-center py-4">{tr('No stock balances for this period.', 'මෙම කාලය සඳහා තොග ශේෂ නැත.')}</td></tr>
                        )}
                        {!loading && shown.map(r => {
                            const k = rowKey(r);
                            return (
                                <tr key={k}>
                                    <td>{r.supplier_code}</td>
                                    <td>{r.item_code}{r.item_name && <span className="sb-item">{r.item_name}</span>}</td>
                                    <td className="num">{short(r.quantity)}{savingKey === k && <span className="sb-item">…</span>}</td>
                                    {FIELDS.map(f => (
                                        <td key={f}>
                                            <input className={`sb-in${savedKey === k ? ' sb-saved' : ''}`} maxLength={150} autoComplete="off"
                                                aria-label={`${{ shop_name: tr('Shop Name', 'කඩයේ නම'), bill_received_name: tr('Bill Received Name', 'බිල්පත ලැබූ නම'), supplier_gave: tr('Supplier Gave', 'සැපයුම්කරු දුන්') }[f]} ${r.supplier_code} ${r.item_code}`}
                                                value={inputs[k]?.[f] ?? ''}
                                                onChange={e => setField(k, f, e.target.value)}
                                                onKeyDown={e => onKey(e, r)}
                                                onBlur={() => saveRow(r)} />
                                        </td>
                                    ))}
                                </tr>
                            );
                        })}
                    </tbody>
                    {!loading && shown.length > 0 && (
                        <tfoot>
                            <tr>
                                <td colSpan={2}>{tr('Total', 'එකතුව')} ({shown.length})</td>
                                <td className="num">{short(totalQty)}</td>
                                <td colSpan={3}></td>
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>
        </div>
    );
}
