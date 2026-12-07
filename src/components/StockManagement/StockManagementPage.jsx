import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';

// Stock Management (bottom bar).
// Per supplier and item: weight and packs sold, the goods bought from the supplier (typed by hand),
// the difference (bought - sold), and a note on what is done with the remaining balance.
//  - no date range: today's sales
//  - date range:    sales history between the two dates
// Typed values are saved for the period shown (today, or that exact From - To range).

const qty = (v) => (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (v) => Math.round(v * 100) / 100;
const apiError = (err) => {
    const errors = err?.response?.data?.errors;
    if (errors) return Object.values(errors).flat().join(' ');
    return err?.response?.data?.message || tr('Something went wrong. Please try again.', 'දෝෂයක් සිදු විය. නැවත උත්සාහ කරන්න.');
};
const rowKey = (r) => `${r.supplier_code}|${r.item_code}`;
// '' -> null, otherwise a number (the inputs keep what was typed as text)
const toNum = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

const styles = `
    body:has(.stock-mgmt) { display:block !important; }
    body:has(.stock-mgmt) #root, body:has(.stock-mgmt) .layout-main { width:100% !important; max-width:none !important; }
    .stock-mgmt { width:100%; max-width:1400px; margin:0 auto; text-align:left; padding-bottom:70px; }
    .stock-mgmt .sm-card { background:var(--bg-card, #175E85); border:1px solid var(--border-subtle, rgba(144,224,239,.22)); border-radius:14px; padding:16px; margin-bottom:16px; box-shadow:var(--shadow-card); color:#F2FAFD; }
    .stock-mgmt .sm-label { display:block; font-size:10px; font-weight:600; text-transform:uppercase; letter-spacing:.08em; color:#CBE6F4; margin-bottom:5px; }
    .stock-mgmt table { width:100%; border-collapse:collapse; }
    .stock-mgmt thead th { background:var(--bg-table-head, #114B6B) !important; color:#F2FAFD !important; font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:.06em; padding:10px 10px; white-space:nowrap; position:sticky; top:0; z-index:1; }
    .stock-mgmt tbody td { color:#0A2E44 !important; font-weight:700; padding:7px 10px; border-bottom:1px solid rgba(17,75,107,.12); vertical-align:middle; }
    .stock-mgmt tbody tr:nth-child(odd) td { background:#DCEFF8; }
    .stock-mgmt tbody tr:nth-child(even) td { background:#CEE6F3; }
    .stock-mgmt tbody tr.sm-sup td { background:#0E4766 !important; color:#F2FAFD !important; font-size:13px; letter-spacing:.03em; }
    .stock-mgmt .num { text-align:right; font-family:'JetBrains Mono', ui-monospace, monospace; white-space:nowrap; }
    .stock-mgmt .sm-in { width:100px; height:32px; text-align:right; border-radius:8px; border:1px solid #9CC9DD; background:#fff !important; color:#08273A !important; font-family:'JetBrains Mono', ui-monospace, monospace; font-weight:700; padding:0 8px; }
    .stock-mgmt .sm-in:focus { outline:none; border-color:#0096C7; box-shadow:0 0 0 3px rgba(0,150,199,.3); }
    .stock-mgmt .sm-diff { border:0; background:transparent; font:inherit; font-family:'JetBrains Mono', ui-monospace, monospace; font-weight:700; cursor:pointer; padding:3px 8px; border-radius:6px; text-decoration:underline dotted; text-underline-offset:3px; }
    .stock-mgmt .sm-diff:hover { background:rgba(0,150,199,.15); }
    .stock-mgmt .sm-pos { color:#B45309 !important; }
    .stock-mgmt .sm-neg { color:#C0392B !important; }
    .stock-mgmt .sm-zero { color:#15803D !important; }
    .stock-mgmt .sm-note { font-size:12px; font-weight:600; color:#28526B !important; max-width:260px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer; }
    .stock-mgmt .sm-saving { font-size:11px; color:#466E85; }
    .stock-mgmt .sm-charges { display:flex; flex-wrap:wrap; gap:14px; justify-content:flex-end; }
    .stock-mgmt .sm-charge { display:inline-flex; align-items:center; gap:6px; white-space:nowrap; }
    .stock-mgmt .sm-charge-label { font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:.06em; color:#CBE6F4; }
    .stock-mgmt .sm-charge-now { font-family:'JetBrains Mono', ui-monospace, monospace; color:#7CE2F7; font-weight:700; }
    .stock-mgmt .sm-charge-in { width:90px; height:28px; }
    .stock-mgmt .sm-add .form-control { background:#DCEFF8 !important; color:#08273A !important; font-weight:700; }
    .stock-mgmt .sm-manual { font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; color:#02689C; margin-left:6px; }
    .sm-modal-back { position:fixed; inset:0; background:rgba(5,25,38,.6); display:flex; align-items:center; justify-content:center; z-index:1100; }
    .sm-modal { background:#175E85; color:#F2FAFD; border:1px solid rgba(144,224,239,.36); border-radius:14px; width:min(520px, 94vw); padding:18px; box-shadow:0 20px 40px rgba(0,0,0,.4); }
    .sm-modal textarea { width:100%; min-height:120px; border-radius:10px; border:1px solid transparent; background:#DCEFF8; color:#08273A; padding:10px; font-weight:600; }
    .sm-modal textarea:focus { outline:none; border-color:#0096C7; box-shadow:0 0 0 3px rgba(0,150,199,.3); }
`;

export default function StockManagementPage() {
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [period, setPeriod] = useState(null); // what the server used: { from, to, range }
    const [rows, setRows] = useState([]);
    const [edits, setEdits] = useState({}); // key -> { bought_weight, bought_packs } as typed
    const [loading, setLoading] = useState(true);
    const [savingKey, setSavingKey] = useState(null);
    const [msg, setMsg] = useState(null); // { ok, text }
    const [supplier, setSupplier] = useState('');
    const [search, setSearch] = useState('');
    const [note, setNote] = useState(null); // { row, text } while the description box is open
    // Advance / hire per supplier: the same amounts as the Supplier Report's Advance / Hire Entry,
    // saved on the supplier and deducted on the supplier's next printed bill
    const [charges, setCharges] = useState({}); // code -> { advance, hire } | { missing: true }
    const [chargeInput, setChargeInput] = useState({}); // code -> { advance, hire } as typed
    const [chargeSaving, setChargeSaving] = useState(null); // `${code}|advance` while saving
    // New record typed by hand (a supplier + item for this period, even with no sales)
    const emptyNew = { supplier_code: '', item_code: '', bought_packs: '', description: '' };
    const [newRec, setNewRec] = useState(emptyNew);
    const [adding, setAdding] = useState(false);
    const [itemList, setItemList] = useState([]); // [{ no, type }]
    const [supplierList, setSupplierList] = useState([]); // ['SK', ...]

    useEffect(() => {
        api.get('/items').then(({ data }) => setItemList(Array.isArray(data) ? data : [])).catch(() => {});
        api.get('/suppliers').then(({ data }) => setSupplierList((Array.isArray(data) ? data : [])
            .map(s => String(s.code || s.supplier_code || '').trim().toUpperCase()).filter(Boolean))).catch(() => {});
    }, []);

    const load = useCallback(async (range) => {
        setLoading(true);
        setMsg(null);
        try {
            const params = range ? { from: range.from, to: range.to } : {};
            const { data } = await api.get('/stock-management', { params });
            setRows(data.rows || []);
            setPeriod({ from: data.from, to: data.to, range: data.range });
            setEdits({});
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(null); }, [load]);

    // Current advance / hire of every supplier in the table
    const supplierCodes = useMemo(() => [...new Set(rows.map(r => r.supplier_code))].sort(), [rows]);
    // Read again only when the list of suppliers changes (not after each bought-packs save)
    const codesKey = supplierCodes.join('|');
    useEffect(() => {
        let cancelled = false;
        (codesKey ? codesKey.split('|') : []).forEach(code => {
            api.get(`/suppliers/search-by-code/${encodeURIComponent(code)}`)
                .then(({ data }) => {
                    if (cancelled) return;
                    setCharges(c => ({ ...c, [code]: data ? { advance: Number(data.advance_amount) || 0, hire: Number(data.hire_amount) || 0 } : { missing: true } }));
                })
                .catch(() => { if (!cancelled) setCharges(c => ({ ...c, [code]: { missing: true } })); });
        });
        return () => { cancelled = true; };
    }, [codesKey]);

    const saveCharge = async (code, kind) => {
        const raw = chargeInput[code]?.[kind];
        if (raw === undefined || raw === '') return;
        const amount = Number(raw);
        if (!Number.isFinite(amount) || amount < 0) {
            setMsg({ ok: false, text: tr('Enter a valid amount (0 or more).', 'වලංගු මුදලක් ඇතුළත් කරන්න (0 හෝ වැඩි).') });
            return;
        }
        setChargeSaving(`${code}|${kind}`);
        setMsg(null);
        try {
            const { data } = kind === 'advance'
                ? await api.post('/suppliers/advance', { code, advance_amount: amount })
                : await api.post('/suppliers/hire', { code, hire_amount: amount });
            const saved = Number(kind === 'advance' ? data?.data?.advance_amount : data?.data?.hire_amount);
            setCharges(c => ({ ...c, [code]: { ...c[code], missing: false, [kind]: Number.isFinite(saved) ? saved : amount } }));
            setChargeInput(ci => ({ ...ci, [code]: { ...ci[code], [kind]: '' } }));
            setMsg({ ok: true, text: kind === 'advance'
                ? tr(`Advance for ${code} saved. It is deducted on ${code}'s next printed bill.`, `${code} අත්තිකාරම් සුරකින ලදී. ඊළඟ මුද්‍රිත බිලෙන් අඩු කෙරේ.`)
                : tr(`Hire for ${code} saved. It is deducted on ${code}'s next printed bill.`, `${code} කුලී සුරකින ලදී. ඊළඟ මුද්‍රිත බිලෙන් අඩු කෙරේ.`) });
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setChargeSaving(null);
        }
    };
    const chargeBox = (code, kind, label) => {
        const current = charges[code];
        return (
            <span className="sm-charge">
                <span className="sm-charge-label">{label}</span>
                <span className="sm-charge-now">{current && !current.missing ? `Rs. ${qty(current[kind])}` : current?.missing ? '—' : '...'}</span>
                <input className="sm-in sm-charge-in" type="number" step="any" min="0" placeholder={tr('New', 'නව')}
                    aria-label={`${label} ${code}`} value={chargeInput[code]?.[kind] ?? ''}
                    onChange={e => setChargeInput(ci => ({ ...ci, [code]: { ...ci[code], [kind]: e.target.value } }))}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveCharge(code, kind); } }} />
                <button type="button" className="btn btn-sm btn-success fw-bold py-0" disabled={chargeSaving !== null || !(chargeInput[code]?.[kind] ?? '')}
                    onClick={() => saveCharge(code, kind)}>
                    {chargeSaving === `${code}|${kind}` ? '...' : tr('Save', 'සුරකින්න')}
                </button>
            </span>
        );
    };

    // "A1 - Beans" or "A1" -> item code
    const itemCodeOf = (text) => {
        const t = text.trim();
        const exact = itemList.find(i => String(i.no).toUpperCase() === t.toUpperCase() || `${i.no} - ${i.type}`.toUpperCase() === t.toUpperCase());
        return exact ? String(exact.no) : t.split(' - ')[0].trim();
    };
    const addRecord = async (e) => {
        e.preventDefault();
        const supplierCode = newRec.supplier_code.trim().toUpperCase();
        const itemCode = itemCodeOf(newRec.item_code);
        if (!supplierCode || !itemCode) {
            setMsg({ ok: false, text: tr('Enter the supplier code and the item.', 'සැපයුම්කරු කේතය සහ අයිතමය ඇතුළත් කරන්න.') });
            return;
        }
        const packs = toNum(newRec.bought_packs);
        if (packs !== null && (Number.isNaN(packs) || packs < 0)) {
            setMsg({ ok: false, text: tr('Enter a number of 0 or more.', '0 හෝ වැඩි අංකයක් ඇතුළත් කරන්න.') });
            return;
        }
        const existing = rows.find(r => r.supplier_code === supplierCode && String(r.item_code).toUpperCase() === itemCode.toUpperCase());
        setAdding(true);
        setMsg(null);
        try {
            await api.put('/stock-management', {
                from: period?.range ? period.from : null,
                to: period?.range ? period.to : null,
                supplier_code: supplierCode,
                item_code: existing ? existing.item_code : itemCode,
                bought_weight: existing ? existing.bought_weight : null,
                bought_packs: packs === null ? (existing ? existing.bought_packs : null) : round2(packs),
                description: newRec.description.trim() || (existing ? existing.description : null) || null,
            });
            setNewRec(emptyNew);
            await load(period?.range ? { from: period.from, to: period.to } : null);
            setMsg({ ok: true, text: tr(`Record for ${supplierCode} · ${itemCode} saved.`, `${supplierCode} · ${itemCode} වාර්තාව සුරකින ලදී.`) });
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setAdding(false);
        }
    };
    const removeRecord = async (row) => {
        if (!window.confirm(tr(`Remove the record ${row.supplier_code} · ${row.item_name || row.item_code}?`, `${row.supplier_code} · ${row.item_name || row.item_code} ඉවත් කරන්නද?`))) return;
        setSavingKey(rowKey(row));
        try {
            await api.put('/stock-management', {
                from: period?.range ? period.from : null,
                to: period?.range ? period.to : null,
                supplier_code: row.supplier_code, item_code: row.item_code, delete: true,
            });
            setRows(rs => rs.filter(r => rowKey(r) !== rowKey(row)));
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setSavingKey(null);
        }
    };

    const showRange = (e) => {
        e.preventDefault();
        if (!from || !to) { setMsg({ ok: false, text: tr('Choose both From and To dates.', 'ආරම්භ සහ අවසාන දින දෙකම තෝරන්න.') }); return; }
        load({ from, to });
    };
    const showToday = () => { setFrom(''); setTo(''); load(null); };

    // Saves one row (all its typed values) for the period shown
    const saveRow = async (row, changes) => {
        const next = { ...row, ...changes };
        const key = rowKey(row);
        setSavingKey(key);
        try {
            await api.put('/stock-management', {
                from: period?.range ? period.from : null,
                to: period?.range ? period.to : null,
                supplier_code: row.supplier_code,
                item_code: row.item_code,
                bought_weight: next.bought_weight,
                bought_packs: next.bought_packs,
                description: next.description || null,
            });
            setRows(rs => rs.map(r => (rowKey(r) === key ? next : r)));
            setEdits(es => { const c = { ...es }; delete c[key]; return c; });
            return true;
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
            return false;
        } finally {
            setSavingKey(null);
        }
    };

    const typed = (row, field) => {
        const e = edits[rowKey(row)];
        if (e && field in e) return e[field];
        return row[field] === null || row[field] === undefined ? '' : String(row[field]);
    };
    const setTyped = (row, field, value) => setEdits(es => ({ ...es, [rowKey(row)]: { ...es[rowKey(row)], [field]: value } }));
    // Save when leaving the box (or Enter), only if the value changed
    const commit = (row, field) => {
        const e = edits[rowKey(row)];
        if (!e || !(field in e)) return;
        const value = toNum(e[field]);
        if (value !== null && (Number.isNaN(value) || value < 0)) {
            setMsg({ ok: false, text: tr('Enter a number of 0 or more.', '0 හෝ වැඩි අංකයක් ඇතුළත් කරන්න.') });
            return;
        }
        if (value === row[field]) { setEdits(es => { const c = { ...es }; delete c[rowKey(row)]; return c; }); return; }
        saveRow(row, { [field]: value === null ? null : round2(value) });
    };
    const enterToSave = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } };

    const suppliers = supplierCodes;
    const shown = useMemo(() => {
        const q = search.trim().toUpperCase();
        return rows.filter(r => (!supplier || r.supplier_code === supplier)
            && (!q || `${r.supplier_code} ${r.item_code} ${r.item_name || ''}`.toUpperCase().includes(q)));
    }, [rows, supplier, search]);
    // Grouped by supplier, in order
    const groups = useMemo(() => {
        const m = new Map();
        shown.forEach(r => { if (!m.has(r.supplier_code)) m.set(r.supplier_code, []); m.get(r.supplier_code).push(r); });
        return [...m.entries()];
    }, [shown]);

    const diffOf = (bought, sold) => (bought === null || bought === undefined ? null : round2(bought - sold));
    const diffClass = (d) => (d === null ? '' : d > 0.009 ? 'sm-pos' : d < -0.009 ? 'sm-neg' : 'sm-zero');
    const diffCell = (row, d, unit) => (
        d === null ? <span style={{ color: '#466E85' }}>—</span> : (
            <button type="button" className={`sm-diff ${diffClass(d)}`} onClick={() => setNote({ row, text: row.description || '' })}
                title={tr('Click to write what will be done with the balance', 'ශේෂය සමඟ කරන දේ ලිවීමට ක්ලික් කරන්න')}>
                {d > 0 ? '+' : ''}{qty(d)}{unit}
            </button>
        )
    );

    const saveNote = async () => {
        if (await saveRow(note.row, { description: note.text.trim() || null })) setNote(null);
    };

    const periodText = period
        ? (period.range ? `${period.from} → ${period.to} (${tr('sales history', 'විකුණුම් ඉතිහාසය')})` : `${period.from} (${tr("today's sales", 'අද විකුණුම්')})`)
        : '';

    return (
        <div className="stock-mgmt">
            <style>{styles}</style>

            <div className="sm-card">
                <div className="d-flex flex-wrap align-items-end gap-3">
                    <div>
                        <h4 className="mb-1" style={{ color: '#F2FAFD', fontWeight: 700 }}>{tr('Stock Management', 'තොග කළමනාකරණය')}</h4>
                        <div style={{ fontSize: 13, color: '#98C7DF' }}>{periodText}</div>
                    </div>
                    <form className="d-flex flex-wrap align-items-end gap-2 ms-auto" onSubmit={showRange}>
                        <div>
                            <label className="sm-label" htmlFor="sm-from">{tr('From', 'සිට')}</label>
                            <input id="sm-from" type="date" className="form-control form-control-sm" value={from} onChange={e => setFrom(e.target.value)} />
                        </div>
                        <div>
                            <label className="sm-label" htmlFor="sm-to">{tr('To', 'දක්වා')}</label>
                            <input id="sm-to" type="date" className="form-control form-control-sm" value={to} onChange={e => setTo(e.target.value)} />
                        </div>
                        <button type="submit" className="btn btn-sm btn-primary fw-bold">{tr('Show', 'පෙන්වන්න')}</button>
                        <button type="button" className="btn btn-sm btn-outline-light fw-bold" onClick={showToday}>{tr('Today', 'අද')}</button>
                    </form>
                </div>
                <div className="d-flex flex-wrap align-items-end gap-2 mt-3">
                    <div>
                        <label className="sm-label" htmlFor="sm-sup">{tr('Supplier', 'සැපයුම්කරු')}</label>
                        <select id="sm-sup" className="form-select form-select-sm" style={{ minWidth: 180 }} value={supplier} onChange={e => setSupplier(e.target.value)}>
                            <option value="">{tr('All suppliers', 'සියලු සැපයුම්කරුවන්')} ({suppliers.length})</option>
                            {suppliers.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                    </div>
                    <div style={{ flex: '1 1 220px', maxWidth: 320 }}>
                        <label className="sm-label" htmlFor="sm-q">{tr('Search', 'සොයන්න')}</label>
                        <input id="sm-q" className="form-control form-control-sm" placeholder={tr('Supplier / item code / item name', 'සැපයුම්කරු / අයිතම කේතය / නම')}
                            value={search} onChange={e => setSearch(e.target.value)} />
                    </div>
                    <div className="ms-auto" style={{ fontSize: 12, color: '#98C7DF', maxWidth: 420 }}>
                        {tr('Type the packs bought, then press Enter. Difference = bought − sold. Click a difference to write what will be done with the balance.',
                            'මිලදී ගත් මලු ගණන ටයිප් කර Enter ඔබන්න. වෙනස = මිලදී ගත් − විකුණූ. ශේෂය සමඟ කරන දේ ලිවීමට වෙනස ක්ලික් කරන්න.')}
                    </div>
                </div>
                <form className="sm-add d-flex flex-wrap align-items-end gap-2 mt-3 pt-3" style={{ borderTop: '1px solid rgba(144,224,239,.22)' }} onSubmit={addRecord}>
                    <div style={{ fontWeight: 700, color: '#F2FAFD', alignSelf: 'center', marginRight: 6 }}>{tr('Add record', 'වාර්තාවක් එක් කරන්න')}</div>
                    <div>
                        <label className="sm-label" htmlFor="sm-new-sup">{tr('Supplier Code', 'සැපයුම්කරු කේතය')}</label>
                        <input id="sm-new-sup" className="form-control form-control-sm" list="sm-sup-list" style={{ width: 130, textTransform: 'uppercase' }}
                            value={newRec.supplier_code} onChange={e => setNewRec(n => ({ ...n, supplier_code: e.target.value.toUpperCase() }))} />
                        <datalist id="sm-sup-list">{[...new Set([...supplierCodes, ...supplierList])].map(c => <option key={c} value={c} />)}</datalist>
                    </div>
                    <div>
                        <label className="sm-label" htmlFor="sm-new-item">{tr('Item', 'අයිතමය')}</label>
                        <input id="sm-new-item" className="form-control form-control-sm" list="sm-item-list" style={{ width: 200 }} placeholder={tr('Code or name', 'කේතය හෝ නම')}
                            value={newRec.item_code} onChange={e => setNewRec(n => ({ ...n, item_code: e.target.value }))} />
                        <datalist id="sm-item-list">{itemList.map(i => <option key={i.no} value={`${i.no} - ${i.type}`} />)}</datalist>
                    </div>
                    <div>
                        <label className="sm-label" htmlFor="sm-new-packs">{tr('Bought Packs', 'මිලදී ගත් මලු')}</label>
                        <input id="sm-new-packs" className="form-control form-control-sm" type="number" step="any" min="0" style={{ width: 110 }}
                            value={newRec.bought_packs} onChange={e => setNewRec(n => ({ ...n, bought_packs: e.target.value }))} />
                    </div>
                    <div style={{ flex: '1 1 220px' }}>
                        <label className="sm-label" htmlFor="sm-new-desc">{tr('Description', 'විස්තරය')}</label>
                        <input id="sm-new-desc" className="form-control form-control-sm" maxLength={2000}
                            value={newRec.description} onChange={e => setNewRec(n => ({ ...n, description: e.target.value }))} />
                    </div>
                    <button type="submit" className="btn btn-sm btn-success fw-bold" disabled={adding || loading}>{adding ? '...' : tr('+ Add', '+ එක් කරන්න')}</button>
                </form>
                {msg && <div className={`alert alert-${msg.ok ? 'success' : 'danger'} py-2 mt-3 mb-0`}>{msg.text}</div>}
            </div>

            <div className="sm-card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ maxHeight: 'calc(100vh - 330px)', overflow: 'auto' }}>
                    <table>
                        <thead>
                            <tr>
                                <th>{tr('Item Name', 'අයිතම නම')}</th>
                                <th className="num">{tr('Sold (kg)', 'විකුණූ (kg)')}</th>
                                <th className="num">{tr('Sold Packs', 'විකුණූ මලු')}</th>
                                <th className="num">{tr('Bought Packs', 'මිලදී ගත් මලු')}</th>
                                <th className="num">{tr('Difference', 'වෙනස')}</th>
                                <th>{tr('Description', 'විස්තරය')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading && <tr><td colSpan={6} className="text-center py-4">{tr('Loading...', 'පූරණය වෙමින්...')}</td></tr>}
                            {!loading && groups.length === 0 && (
                                <tr><td colSpan={6} className="text-center py-4">{tr('No sales or records for this period.', 'මෙම කාලය සඳහා විකුණුම් හෝ වාර්තා නැත.')}</td></tr>
                            )}
                            {!loading && groups.map(([sup, items]) => {
                                const soldW = items.reduce((s, r) => s + r.sold_weight, 0);
                                const soldP = items.reduce((s, r) => s + r.sold_packs, 0);
                                return (
                                    <React.Fragment key={sup}>
                                        <tr className="sm-sup">
                                            <td>{tr('Supplier', 'සැපයුම්කරු')}: {sup} <span style={{ fontWeight: 500, color: '#98C7DF' }}>({items.length} {tr('items', 'අයිතම')})</span></td>
                                            <td className="num">{qty(soldW)}</td>
                                            <td className="num">{qty(soldP)}</td>
                                            <td colSpan={3}>
                                                <div className="sm-charges">
                                                    {chargeBox(sup, 'advance', tr('Advance', 'අත්තිකාරම්'))}
                                                    {chargeBox(sup, 'hire', tr('Hire', 'කුලී'))}
                                                </div>
                                            </td>
                                        </tr>
                                        {items.map(r => {
                                            const k = rowKey(r);
                                            const dP = diffOf(r.bought_packs, r.sold_packs);
                                            return (
                                                <tr key={k}>
                                                    <td>
                                                        {r.item_name || r.item_code}
                                                        {r.manual && <>
                                                            <span className="sm-manual">{tr('added', 'එක් කළ')}</span>
                                                            <button type="button" className="btn btn-link btn-sm p-0 ms-2 fw-bold" style={{ color: '#C0392B', textDecoration: 'none' }}
                                                                title={tr('Remove this record', 'මෙම වාර්තාව ඉවත් කරන්න')} disabled={savingKey !== null} onClick={() => removeRecord(r)}>✕</button>
                                                        </>}
                                                    </td>
                                                    <td className="num">{qty(r.sold_weight)}</td>
                                                    <td className="num">{qty(r.sold_packs)}</td>
                                                    <td className="num">
                                                        <input className="sm-in" type="number" step="any" min="0" placeholder="0" aria-label={`${tr('Bought Packs', 'මිලදී ගත් මලු')} ${sup} ${r.item_code}`}
                                                            value={typed(r, 'bought_packs')} onChange={e => setTyped(r, 'bought_packs', e.target.value)}
                                                            onBlur={() => commit(r, 'bought_packs')} onKeyDown={enterToSave} />
                                                    </td>
                                                    <td className="num">{diffCell(r, dP, '')}</td>
                                                    <td>
                                                        {savingKey === k ? <span className="sm-saving">{tr('Saving...', 'සුරකිමින්...')}</span>
                                                            : r.description
                                                                ? <div className="sm-note" title={r.description} onClick={() => setNote({ row: r, text: r.description })}>{r.description}</div>
                                                                : dP !== null && (
                                                                    <button type="button" className="btn btn-link btn-sm p-0 fw-semibold" style={{ color: '#02689C' }} onClick={() => setNote({ row: r, text: '' })}>
                                                                        + {tr('Add description', 'විස්තරයක් එක් කරන්න')}
                                                                    </button>
                                                                )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            {note && (
                <div className="sm-modal-back" onClick={() => setNote(null)}>
                    <div className="sm-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
                        <h5 style={{ color: '#F2FAFD', fontWeight: 700, marginBottom: 4 }}>{tr('Remaining balance', 'ඉතිරි ශේෂය')}</h5>
                        <div style={{ fontSize: 13, color: '#CBE6F4', marginBottom: 12 }}>
                            {note.row.supplier_code} · {note.row.item_code} {note.row.item_name ? `(${note.row.item_name})` : ''}
                            {diffOf(note.row.bought_packs, note.row.sold_packs) !== null && <> · {tr('Difference', 'වෙනස')}: <b>{qty(diffOf(note.row.bought_packs, note.row.sold_packs))} {tr('packs', 'මලු')}</b></>}
                        </div>
                        <label className="sm-label" htmlFor="sm-note" style={{ display: 'block', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.08em', color: '#CBE6F4', marginBottom: 5 }}>
                            {tr('Description', 'විස්තරය')}
                        </label>
                        <textarea id="sm-note" autoFocus maxLength={2000} value={note.text} onChange={e => setNote(n => ({ ...n, text: e.target.value }))}
                            placeholder={tr('e.g. Return to supplier tomorrow / sell at lower price / damaged', 'උදා: හෙට සැපයුම්කරුට ආපසු / අඩු මිලට විකුණන්න / හානි වූ')} />
                        <div className="d-flex justify-content-end gap-2 mt-3">
                            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setNote(null)}>{tr('Cancel', 'අවලංගු')}</button>
                            <button type="button" className="btn btn-sm btn-primary fw-bold" disabled={savingKey !== null} onClick={saveNote}>
                                {savingKey !== null ? '...' : tr('Save', 'සුරකින්න')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
