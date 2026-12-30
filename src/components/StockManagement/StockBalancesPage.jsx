import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';

// Stock Balances (bottom bar, next to Stock Management).
// The supplier + item rows of Stock Management with stock left over (Balance = BP − SP above 0),
// to manage the balance that is sold in other shops. A balance can be split between shops
// (e.g. 4: 2 to one shop, 2 to another): each part has a quantity, the shop, the bill received
// (date + amount) and a status (Pending / Paid). Saved for the period shown (today, or that From - To range).

const short = (v) => (Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const round2 = (v) => Math.round(v * 100) / 100;
const rowKey = (r) => `${r.supplier_code}|${r.item_code}`;
// Typed in a line: once one of these is filled a new line is saved
const TEXT_FIELDS = ['shop_name', 'bill_received_date', 'bill_received_amount'];
const STATUSES = ['pending', 'paid'];
const statusLabel = (v) => (v === 'paid' ? tr('Paid', 'ගෙවා ඇත') : tr('Pending', 'අපේක්ෂිත'));
const apiError = (err) => {
    const errors = err?.response?.data?.errors;
    if (errors) return Object.values(errors).flat().join(' ');
    return err?.response?.data?.message || tr('Something went wrong. Please try again.', 'දෝෂයක් සිදු විය. නැවත උත්සාහ කරන්න.');
};
const label = (f) => ({
    quantity: tr('Quantity', 'ප්‍රමාණය'),
    shop_name: tr('Shop Name', 'කඩයේ නම'),
    bill_received_date: tr('Bill Received Date', 'බිල්පත ලැබූ දිනය'),
    bill_received_amount: tr('Bill Received Amount', 'බිල්පත ලැබූ මුදල'),
    status: tr('Status', 'තත්ත්වය'),
}[f]);

// A part as typed (all text). id = null: not saved yet.
let tempSeq = 0;
const partFrom = (a) => ({
    id: a.id, tmp: `p${a.id}`, quantity: a.quantity == null ? '' : String(a.quantity), shop_name: a.shop_name ?? '',
    bill_received_date: a.bill_received_date ?? '', bill_received_amount: a.bill_received_amount == null ? '' : String(a.bill_received_amount),
    status: a.status === 'paid' ? 'paid' : 'pending',
});
const newPart = (quantity) => ({ id: null, tmp: `n${++tempSeq}`, quantity: quantity > 0 ? String(round2(quantity)) : '', shop_name: '', bill_received_date: '', bill_received_amount: '', status: 'pending' });
const numOrNull = (v) => (String(v ?? '').trim() === '' ? null : round2(Number(v)));
const clean = (p) => ({
    quantity: numOrNull(p.quantity),
    shop_name: String(p.shop_name ?? '').trim(),
    bill_received_date: p.bill_received_date || null,
    bill_received_amount: numOrNull(p.bill_received_amount),
    status: p.status === 'paid' ? 'paid' : 'pending',
});

const styles = `
    body:has(.stock-bal) { display:block !important; }
    body:has(.stock-bal) #root, body:has(.stock-bal) .layout-main { width:100% !important; max-width:none !important; }
    .stock-bal { width:100%; max-width:1500px; margin:0 auto; text-align:left; padding-bottom:70px; }
    .stock-bal .sb-card { background:var(--bg-card, #175E85); border:1px solid var(--border-subtle, rgba(144,224,239,.22)); border-radius:14px; padding:16px; margin-bottom:16px; box-shadow:var(--shadow-card); color:var(--text-primary, #F2FAFD); }
    .stock-bal .sb-label { display:block; font-size:10px; font-weight:600; text-transform:uppercase; letter-spacing:.08em; color:var(--text-secondary, #CBE6F4); margin-bottom:5px; }
    .stock-bal table { width:100%; border-collapse:collapse; }
    .stock-bal thead th { background:var(--bg-table-head, #114B6B) !important; color:var(--text-primary, #F2FAFD) !important; font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:.06em; padding:10px; white-space:nowrap; }
    .stock-bal tbody td { color:#0A2E44 !important; font-weight:700; padding:6px 10px; border-bottom:1px solid rgba(17,75,107,.12); vertical-align:middle; background:var(--bg-table-row-odd, #DCEFF8); }
    .stock-bal tbody.sb-alt td { background:var(--bg-table-row-even, #CEE6F3); }
    .stock-bal tbody tr.sb-first td { border-top:2px solid #7FB3CC; }
    .stock-bal tfoot td { font-weight:800; padding:9px 10px; background:var(--bg-table-head, #114B6B); color:var(--text-primary, #F2FAFD); }
    .stock-bal th + th, .stock-bal td + td { border-left:1px solid rgba(17,75,107,.15); }
    .stock-bal .num { text-align:right; font-family:'JetBrains Mono', ui-monospace, monospace; white-space:nowrap; }
    .stock-bal .sb-in { width:100%; min-width:120px; height:32px; border-radius:8px; border:1px solid #9CC9DD; background:#fff !important; color:#08273A !important; font-weight:700; padding:0 8px; }
    .stock-bal .sb-in.sb-qty { min-width:80px; width:90px; text-align:right; font-family:'JetBrains Mono', ui-monospace, monospace; }
    .stock-bal .sb-in:focus { outline:none; border-color:#0096C7; box-shadow:0 0 0 3px rgba(0,150,199,.3); }
    .stock-bal .sb-in.sb-saved { border-color:#15803D; box-shadow:0 0 0 2px rgba(21,128,61,.25); }
    .stock-bal .sb-in.sb-draft { border-style:dashed; }
    .stock-bal .sb-item { font-size:12px; font-weight:600; color:#2F5C75 !important; margin-left:6px; }
    .stock-bal .sb-left { display:block; font-size:11px; font-weight:800; margin-top:3px; white-space:nowrap; }
    .stock-bal .sb-left.ok { color:#15803D !important; }
    .stock-bal .sb-left.open { color:#B45309 !important; }
    .stock-bal .sb-left.over { color:#C0392B !important; }
    .stock-bal .sb-x { border:0; background:transparent; color:#C0392B; font-weight:800; font-size:16px; line-height:1; padding:4px 6px; border-radius:6px; }
    .stock-bal .sb-x:hover { background:rgba(192,57,43,.12); }
    .stock-bal .sb-addpart { margin-top:6px; font-size:11px; font-weight:800; padding:2px 8px; }
    .stock-bal .sb-table { padding:0; overflow-x:auto; }
    .stock-bal .sb-bill { display:flex; gap:8px; }
    .stock-bal .sb-bill > div { flex:1 1 0; min-width:0; }
    .stock-bal .sb-mini { display:block; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; color:#2F5C75 !important; margin-bottom:2px; }
    .stock-bal .sb-in.sb-date { min-width:140px; }
    .stock-bal .sb-in.sb-amt { min-width:100px; text-align:right; font-family:'JetBrains Mono', ui-monospace, monospace; }
    .stock-bal .sb-in.sb-status { min-width:110px; cursor:pointer; }
    .stock-bal .sb-in.sb-st-pending { background:#FFF4D6 !important; color:#7A4B00 !important; border-color:#E0B84D; }
    .stock-bal .sb-in.sb-st-paid { background:#D8F3E3 !important; color:#0B4F2E !important; border-color:#6CC59A; }
`;

export default function StockBalancesPage() {
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [period, setPeriod] = useState(null); // { from, to, range }
    const [rows, setRows] = useState([]);
    const [canSave, setCanSave] = useState(true);
    const [canSaveBill, setCanSaveBill] = useState(true); // bill received + status columns imported
    const [parts, setParts] = useState({}); // row key -> [part as typed]
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(null); // part tmp id while saving / deleting
    const [savedTmp, setSavedTmp] = useState(null); // flashes green after a save
    const [msg, setMsg] = useState(null); // { ok, text }
    const [search, setSearch] = useState('');
    const lastSaved = useRef({}); // part tmp -> JSON of the values sent (no double save on Enter + leaving the box)

    const load = useCallback(async (range) => {
        setLoading(true);
        setMsg(null);
        try {
            const { data } = await api.get('/stock-balances', { params: range ? { from: range.from, to: range.to } : {} });
            const list = data.rows || [];
            setRows(list);
            setCanSave(data.can_save !== false);
            setCanSaveBill(data.can_save_bill !== false);
            setPeriod({ from: data.from, to: data.to, range: data.range });
            // No part saved yet: one line ready with the whole balance
            setParts(Object.fromEntries(list.map(r => {
                const saved = (r.allocations || []).map(partFrom);
                return [rowKey(r), saved.length ? saved : [newPart(r.quantity)]];
            })));
            lastSaved.current = {};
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

    // Given so far: saved lines, and new lines once something is typed in them (not the ready, empty line)
    const counts = (p) => p.id || TEXT_FIELDS.some(f => String(p[f] ?? '').trim()) || p.status === 'paid';
    const typedTotal = (k) => round2((parts[k] || []).filter(counts).reduce((s, p) => s + (Number(p.quantity) || 0), 0));

    const shown = useMemo(() => {
        const q = search.trim().toUpperCase();
        if (!q) return rows;
        return rows.filter(r => [r.supplier_code, r.item_code, r.item_name, ...(parts[rowKey(r)] || []).flatMap(p => [p.shop_name, p.bill_received_date, p.bill_received_amount, statusLabel(p.status)])]
            .some(v => String(v ?? '').toUpperCase().includes(q)));
    }, [rows, search, parts]);
    const totalBalance = useMemo(() => shown.reduce((s, r) => s + (Number(r.quantity) || 0), 0), [shown]);
    const totalBills = useMemo(() => shown.reduce((s, r) => s + (parts[rowKey(r)] || []).reduce((t, p) => t + (Number(p.bill_received_amount) || 0), 0), 0), [shown, parts]);

    const setField = (k, tmp, field, value) => setParts(prev => ({
        ...prev, [k]: prev[k].map(p => (p.tmp === tmp ? { ...p, [field]: value } : p)),
    }));
    const replacePart = (k, tmp, next) => setParts(prev => ({ ...prev, [k]: prev[k].map(p => (p.tmp === tmp ? next : p)) }));

    // Saves one part (Enter or leaving the box). A new line is saved once something is typed in it.
    const savePart = async (r, part) => {
        const k = rowKey(r);
        const values = clean(part);
        if (values.quantity !== null && !(values.quantity > 0)) { setMsg({ ok: false, text: tr('Enter a quantity above 0.', '0 ට වැඩි ප්‍රමාණයක් ඇතුළත් කරන්න.') }); return; }
        if (values.bill_received_amount !== null && !(values.bill_received_amount >= 0)) { setMsg({ ok: false, text: tr('Enter a valid bill amount.', 'නිවැරදි බිල්පත් මුදලක් ඇතුළත් කරන්න.') }); return; }
        const savedPart = part.id ? (r.allocations || []).find(a => a.id === part.id) : null;
        const sig = JSON.stringify(values);
        if (part.id) {
            const before = JSON.stringify(clean(partFrom(savedPart || {})));
            if (sig === before || lastSaved.current[part.tmp] === sig) return;
        } else {
            if (!counts(part)) return; // only the prefilled quantity: nothing to save yet
            if (lastSaved.current[part.tmp] === sig) return;
        }
        if (!canSave) {
            setMsg({ ok: false, text: tr('Import database/sql/2026_12_29_stock_balance_allocations.sql first.', 'පළමුව database/sql/2026_12_29_stock_balance_allocations.sql ආයාත කරන්න.') });
            return;
        }
        const hasBill = values.bill_received_date || values.bill_received_amount !== null || values.status === 'paid';
        if (!canSaveBill && hasBill) {
            setMsg({ ok: false, text: tr('To save Bill Received and Status, import database/sql/2026_12_30_stock_balance_allocations_bill_status.sql first.', 'බිල්පත ලැබීම සහ තත්ත්වය සුරැකීමට පළමුව database/sql/2026_12_30_stock_balance_allocations_bill_status.sql ආයාත කරන්න.') });
            return;
        }
        // Without the new columns only quantity and shop are sent
        const body0 = canSaveBill ? values : { quantity: values.quantity, shop_name: values.shop_name };
        lastSaved.current[part.tmp] = sig;
        setBusy(part.tmp);
        setMsg(null);
        try {
            let data;
            if (part.id) {
                ({ data } = await api.put(`/stock-balances/allocations/${part.id}`, body0));
            } else {
                const body = { supplier_code: r.supplier_code, item_code: r.item_code, ...body0 };
                if (period?.range) { body.from = period.from; body.to = period.to; }
                ({ data } = await api.post('/stock-balances/allocations', body));
            }
            // Keep what is typed on screen; remember the saved values on the row
            setRows(list => list.map(x => (rowKey(x) === k
                ? { ...x, allocations: [...(x.allocations || []).filter(a => a.id !== data.id), data] }
                : x)));
            if (!part.id) replacePart(k, part.tmp, { ...part, id: data.id });
            setSavedTmp(part.tmp);
            setTimeout(() => setSavedTmp(s => (s === part.tmp ? null : s)), 1200);
        } catch (err) {
            delete lastSaved.current[part.tmp]; // can be tried again
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setBusy(b => (b === part.tmp ? null : b));
        }
    };

    // + Shop: another line for the same balance, with what is left
    const addPart = (r) => {
        const k = rowKey(r);
        setParts(prev => ({ ...prev, [k]: [...(prev[k] || []), newPart(round2((Number(r.quantity) || 0) - typedTotal(k)))] }));
    };

    const removePart = async (r, part) => {
        const k = rowKey(r);
        const keepOne = (list) => (list.length ? list : [newPart(r.quantity)]);
        if (!part.id) {
            setParts(prev => ({ ...prev, [k]: keepOne(prev[k].filter(p => p.tmp !== part.tmp)) }));
            return;
        }
        const who = part.shop_name || tr('this shop', 'මෙම කඩය');
        if (!window.confirm(tr(`Remove ${short(part.quantity)} for ${who}?`, `${who} සඳහා ${short(part.quantity)} ඉවත් කරන්නද?`))) return;
        setBusy(part.tmp);
        try {
            await api.delete(`/stock-balances/allocations/${part.id}`);
            setRows(list => list.map(x => (rowKey(x) === k ? { ...x, allocations: (x.allocations || []).filter(a => a.id !== part.id) } : x)));
            setParts(prev => ({ ...prev, [k]: keepOne(prev[k].filter(p => p.tmp !== part.tmp)) }));
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setBusy(null);
        }
    };

    // Enter: save and move to the next box
    const onKey = (e, r, part) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        savePart(r, part);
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
                    <div className="ms-auto" style={{ fontSize: 12, color: '#98C7DF', maxWidth: 520 }}>
                        {tr('Balance = the Balance on Stock Management (BP − SP), only where stock is left. Split it between shops with + Shop (e.g. 2 to one shop, 2 to another). Enter or leaving a box saves it.',
                            'ශේෂය = තොග කළමනාකරණයේ ශේෂය (BP − SP), තොග ඉතිරි ඇති ඒවා පමණි. + කඩය මගින් එය කඩ අතර බෙදන්න (උදා: 2 එක් කඩයකට, 2 තවත් කඩයකට). Enter හෝ කොටුවෙන් ඉවත් වීම සුරකියි.')}
                    </div>
                </div>
                {canSave && !canSaveBill && <div className="alert alert-warning py-2 mt-3 mb-0">{tr('To save Bill Received and Status, import database/sql/2026_12_30_stock_balance_allocations_bill_status.sql first.', 'බිල්පත ලැබීම සහ තත්ත්වය සුරැකීමට පළමුව database/sql/2026_12_30_stock_balance_allocations_bill_status.sql ආයාත කරන්න.')}</div>}
                {!canSave && <div className="alert alert-warning py-2 mt-3 mb-0">{tr('To save the shops, import database/sql/2026_12_29_stock_balance_allocations.sql first.', 'කඩ සුරැකීමට පළමුව database/sql/2026_12_29_stock_balance_allocations.sql ආයාත කරන්න.')}</div>}
                {msg && <div className={`alert alert-${msg.ok ? 'success' : 'danger'} py-2 mt-3 mb-0`}>{msg.text}</div>}
            </div>

            <div className="sb-card sb-table">
                <table>
                    <thead>
                        <tr>
                            <th>{tr('Supplier Code', 'සැපයුම්කරු කේතය')}</th>
                            <th>{tr('Item Code', 'අයිතම කේතය')}</th>
                            <th className="num">{tr('Balance', 'ශේෂය')}</th>
                            <th className="num">{tr('Quantity', 'ප්‍රමාණය')}</th>
                            <th>{tr('Shop Name', 'කඩයේ නම')}</th>
                            <th>{tr('Bill Received', 'බිල්පත ලැබීම')}</th>
                            <th>{tr('Status', 'තත්ත්වය')}</th>
                            <th aria-label={tr('Remove', 'ඉවත් කරන්න')}></th>
                        </tr>
                    </thead>
                    {loading && <tbody><tr><td colSpan={8} className="text-center py-4">{tr('Loading...', 'පූරණය වෙමින්...')}</td></tr></tbody>}
                    {!loading && shown.length === 0 && (
                        <tbody><tr><td colSpan={8} className="text-center py-4">{tr('No stock balances for this period.', 'මෙම කාලය සඳහා තොග ශේෂ නැත.')}</td></tr></tbody>
                    )}
                    {!loading && shown.map((r, ri) => {
                        const k = rowKey(r);
                        const list = parts[k] || [];
                        const left = round2((Number(r.quantity) || 0) - typedTotal(k));
                        return (
                            <tbody key={k} className={ri % 2 ? 'sb-alt' : ''}>
                                {list.map((p, pi) => (
                                    <tr key={p.tmp} className={pi === 0 ? 'sb-first' : ''}>
                                        {pi === 0 && (
                                            <>
                                                <td rowSpan={list.length}>{r.supplier_code}</td>
                                                <td rowSpan={list.length}>{r.item_code}{r.item_name && <span className="sb-item">{r.item_name}</span>}</td>
                                                <td rowSpan={list.length} className="num">
                                                    {short(r.quantity)}
                                                    <span className={`sb-left ${left < -0.004 ? 'over' : left > 0.004 ? 'open' : 'ok'}`}>
                                                        {left < -0.004
                                                            ? tr(`${short(-left)} too many`, `${short(-left)} වැඩියි`)
                                                            : left > 0.004 ? tr(`${short(left)} left`, `${short(left)} ඉතිරි`) : tr('✓ all given', '✓ සියල්ල දී ඇත')}
                                                    </span>
                                                    <button type="button" className="btn btn-primary sb-addpart" onClick={() => addPart(r)}
                                                        title={tr('Give part of this balance to another shop', 'මෙම ශේෂයෙන් කොටසක් තවත් කඩයකට')}>
                                                        + {tr('Shop', 'කඩය')}
                                                    </button>
                                                </td>
                                            </>
                                        )}
                                        <td className="num">
                                            <input className={`sb-in sb-qty${!p.id ? ' sb-draft' : ''}${savedTmp === p.tmp ? ' sb-saved' : ''}`}
                                                type="number" step="any" min="0" autoComplete="off"
                                                aria-label={`${label('quantity')} ${r.supplier_code} ${r.item_code} ${pi + 1}`}
                                                value={p.quantity}
                                                onChange={e => setField(k, p.tmp, 'quantity', e.target.value)}
                                                onKeyDown={e => onKey(e, r, p)}
                                                onBlur={() => savePart(r, p)} />
                                        </td>
                                        <td>
                                            <input className={`sb-in${!p.id ? ' sb-draft' : ''}${savedTmp === p.tmp ? ' sb-saved' : ''}`}
                                                type="text" maxLength={150} autoComplete="off"
                                                aria-label={`${label('shop_name')} ${r.supplier_code} ${r.item_code} ${pi + 1}`}
                                                value={p.shop_name}
                                                onChange={e => setField(k, p.tmp, 'shop_name', e.target.value)}
                                                onKeyDown={e => onKey(e, r, p)}
                                                onBlur={() => savePart(r, p)} />
                                        </td>
                                        <td>
                                            <div className="sb-bill">
                                                <div>
                                                    <span className="sb-mini">{tr('Date', 'දිනය')}</span>
                                                    <input className={`sb-in${!p.id ? ' sb-draft' : ''}${savedTmp === p.tmp ? ' sb-saved' : ''} sb-date`}
                                                        type="date"
                                                        aria-label={`${label('bill_received_date')} ${r.supplier_code} ${r.item_code} ${pi + 1}`}
                                                        value={p.bill_received_date}
                                                        onChange={e => setField(k, p.tmp, 'bill_received_date', e.target.value)}
                                                        onKeyDown={e => onKey(e, r, p)}
                                                        onBlur={() => savePart(r, p)} />
                                                </div>
                                                <div>
                                                    <span className="sb-mini">{tr('Amount', 'මුදල')}</span>
                                                    <input className={`sb-in${!p.id ? ' sb-draft' : ''}${savedTmp === p.tmp ? ' sb-saved' : ''} sb-amt`}
                                                        type="number" step="0.01" min="0" autoComplete="off" placeholder="0.00"
                                                        aria-label={`${label('bill_received_amount')} ${r.supplier_code} ${r.item_code} ${pi + 1}`}
                                                        value={p.bill_received_amount}
                                                        onChange={e => setField(k, p.tmp, 'bill_received_amount', e.target.value)}
                                                        onKeyDown={e => onKey(e, r, p)}
                                                        onBlur={() => savePart(r, p)} />
                                                </div>
                                            </div>
                                        </td>
                                        <td>
                                            <select className={`sb-in${!p.id ? ' sb-draft' : ''}${savedTmp === p.tmp ? ' sb-saved' : ''} sb-status sb-st-${p.status}`}
                                                aria-label={`${label('status')} ${r.supplier_code} ${r.item_code} ${pi + 1}`}
                                                value={p.status}
                                                onKeyDown={e => onKey(e, r, p)}
                                                onChange={e => {
                                                    const next = { ...p, status: e.target.value };
                                                    replacePart(k, p.tmp, next);
                                                    savePart(r, next);
                                                }}>
                                                {STATUSES.map(v => <option key={v} value={v}>{statusLabel(v)}</option>)}
                                            </select>
                                        </td>
                                        <td className="text-center">
                                            {busy === p.tmp
                                                ? <span className="sb-item">…</span>
                                                : (p.id || list.length > 1) && (
                                                    <button type="button" className="sb-x" onClick={() => removePart(r, p)} title={tr('Remove this shop line', 'මෙම කඩ පේළිය ඉවත් කරන්න')} aria-label={tr('Remove', 'ඉවත් කරන්න')}>✕</button>
                                                )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        );
                    })}
                    {!loading && shown.length > 0 && (
                        <tfoot>
                            <tr>
                                <td colSpan={2}>{tr('Total', 'එකතුව')} ({shown.length})</td>
                                <td className="num">{short(totalBalance)}</td>
                                <td className="num">{short(shown.reduce((s, r) => s + typedTotal(rowKey(r)), 0))}</td>
                                <td></td>
                                <td className="num">{tr('Rs.', 'රු.')} {totalBills.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                <td colSpan={2}></td>
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>
        </div>
    );
}
