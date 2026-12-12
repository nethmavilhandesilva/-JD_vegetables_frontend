import React, { useState, useEffect, useCallback, useRef } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';
import { billDate } from '../../utils/billDate';
import { printHtml } from '../../utils/printHtml';

// Today's Bag Cost (Master Files): the day's total bag cost (kuliya), and the worker records (date,
// name, amount; table kuliya_workers). Each record is saved, changed and deleted on its own.

const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
};
const money = (v) => num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const apiError = (err) => {
    const errors = err?.response?.data?.errors;
    if (errors) return [...new Set(Object.values(errors).flat())].join(' ');
    return err?.response?.data?.message || tr('Something went wrong. Please try again.', 'දෝෂයක් සිදු විය. නැවත උත්සාහ කරන්න.');
};

const TodaysKuliyaModal = ({ isOpen, onClose }) => {
    const [loading, setLoading] = useState(false);
    const [total, setTotal] = useState(0);
    const [recordCount, setRecordCount] = useState(0);
    const [date, setDate] = useState(''); // working date
    const [todayWorkers, setTodayWorkers] = useState([]); // the working date's records (for the print)
    const [month, setMonth] = useState(''); // YYYY-MM of the records shown
    const [records, setRecords] = useState([]);
    const [names, setNames] = useState([]);
    const [form, setForm] = useState({ date: '', name: '', salary: '' }); // new record
    const [edit, setEdit] = useState(null); // record being changed: { id, date, name, salary }
    const [saving, setSaving] = useState(false);
    const [msg, setMsg] = useState(null); // { ok, text }
    const nameRef = useRef(null);

    const readRecords = useCallback(async (m) => {
        const { data } = await api.get('/kuliya-workers', { params: m ? { month: m } : {} });
        setDate(data.date || '');
        setTodayWorkers(data.workers || []);
        setMonth(data.month || '');
        setRecords(data.records || []);
        setNames(data.names || []);
        return data;
    }, []);

    const load = useCallback(async () => {
        setLoading(true);
        setMsg(null);
        setEdit(null);
        try {
            const [kuliya, saved] = await Promise.all([
                api.get('/sales/todays-kuliya'),
                readRecords().catch((err) => ({ error: err })),
            ]);
            setTotal(num(kuliya.data?.total));
            setRecordCount(kuliya.data?.record_count || 0);
            if (saved.error) setMsg({ ok: false, text: apiError(saved.error) });
            else setForm((f) => ({ ...f, date: saved.date || '' }));
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setLoading(false);
        }
    }, [readRecords]);

    useEffect(() => { if (isOpen) load(); }, [isOpen, load]);

    const problem = (r) => {
        if (!r.date) return tr('Enter the date.', 'දිනය ඇතුළත් කරන්න.');
        if (!r.name.trim()) return tr('Enter the worker name.', 'සේවකයාගේ නම ඇතුළත් කරන්න.');
        if (r.salary === '' || !(Number(r.salary) >= 0)) return tr('Enter the amount.', 'මුදල ඇතුළත් කරන්න.');
        return null;
    };
    const body = (r) => ({ date: r.date, name: r.name.trim(), salary: Number(r.salary) });
    // Run one change, then show the records of month `m`
    const run = async (request, m, text) => {
        setSaving(true);
        setMsg(null);
        try {
            await request();
            setEdit(null);
            setMsg({ ok: true, text });
            await readRecords(m);
            return true;
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
            return false;
        } finally {
            setSaving(false);
        }
    };
    const add = async () => {
        if (saving) return;
        const bad = problem(form);
        if (bad) { setMsg({ ok: false, text: bad }); return; }
        if (await run(() => api.post('/kuliya-workers', body(form)), form.date.slice(0, 7), tr('Record added.', 'වාර්තාව එක් කරන ලදී.'))) {
            setForm((f) => ({ ...f, name: '', salary: '' }));
            nameRef.current?.focus();
        }
    };
    const saveEdit = () => {
        if (saving || !edit) return;
        const bad = problem(edit);
        if (bad) { setMsg({ ok: false, text: bad }); return; }
        run(() => api.put(`/kuliya-workers/${edit.id}`, body(edit)), edit.date.slice(0, 7), tr('Record changed.', 'වාර්තාව වෙනස් කරන ලදී.'));
    };
    const remove = (r) => {
        if (saving || !window.confirm(tr(`Delete ${r.name}, Rs. ${money(r.salary)} (${billDate(r.date)})?`, `${r.name}, රු. ${money(r.salary)} (${billDate(r.date)}) මකන්නද?`))) return;
        run(() => api.delete(`/kuliya-workers/${r.id}`), month, tr('Record deleted.', 'වාර්තාව මකන ලදී.'));
    };
    const showMonth = async (m) => {
        if (!m) return;
        setEdit(null);
        setMsg(null);
        try { await readRecords(m); } catch (err) { setMsg({ ok: false, text: apiError(err) }); }
    };

    const handleClose = () => {
        const typed = form.name.trim() || form.salary !== '' || edit;
        if (typed && !window.confirm(tr('The record you typed is not saved. Close anyway?', 'ඔබ ඇතුළත් කළ වාර්තාව සුරැකී නැත. කෙසේ හෝ වසන්නද?'))) return;
        setForm({ date: '', name: '', salary: '' });
        onClose();
    };

    const print = () => {
        const rows = todayWorkers.map((w, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(w.name)}</td><td class="r">${money(w.salary)}</td></tr>`).join('');
        printHtml(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Today's Bag Cost - ${billDate(date || undefined)}</title>
<style>
  body { font-family: Arial, sans-serif; padding: 24px; color: #000; }
  .box { max-width: 480px; margin: 0 auto; text-align: center; }
  h1 { font-size: 22px; margin: 0 0 4px; } .date { color: #444; margin-bottom: 14px; }
  .amount { font-size: 36px; font-weight: bold; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; text-align: left; }
  th, td { border: 1px solid #000; padding: 6px 8px; } th { background: #eee; } .r { text-align: right; }
  tfoot td { font-weight: bold; } .small { font-size: 12px; color: #444; margin-top: 12px; }
</style></head><body><div class="box">
  <h1>${tr("Today's Bag Cost", 'අද දින මලු වියදම')}</h1>
  <div class="date">${billDate(date || undefined)}</div>
  <div class="amount">${tr('Rs.', 'රු.')} ${money(total)}</div>
  <div>${tr('Total Bag Cost', 'මුළු මලු වියදම')} · ${tr('Transactions', 'ගනුදෙනු')}: ${recordCount}</div>
  ${todayWorkers.length ? `<table><thead><tr><th>#</th><th>${tr('Worker', 'සේවකයා')}</th><th class="r">${tr('Amount (Rs.)', 'මුදල (රු.)')}</th></tr></thead>
  <tbody>${rows}</tbody></table>` : ''}
</div></body></html>`);
    };

    if (!isOpen) return null;

    // Date, name and amount boxes: the new record row and a record being changed
    const fields = (r, setR, onEnter, isNew) => {
        const props = (key) => ({
            className: 'form-control form-control-sm', style: { fontWeight: 'bold' }, value: r[key], disabled: saving,
            onChange: (e) => { const { value } = e.target; setR((x) => ({ ...x, [key]: value })); },
            onKeyDown: (e) => {
                if (e.key === 'Enter') { e.preventDefault(); onEnter(); }
                if (e.key === 'Escape' && !isNew) { e.stopPropagation(); setEdit(null); }
            },
        });
        return (
            <>
                <td><input type="date" aria-label={tr('Date', 'දිනය')} {...props('date')} /></td>
                <td><input ref={isNew ? nameRef : null} autoFocus={!isNew} list="bag-cost-names" maxLength={100} autoComplete="off" placeholder={tr('Worker name', 'සේවකයාගේ නම')} aria-label={tr('Worker name', 'සේවකයාගේ නම')} {...props('name')} /></td>
                <td><input type="number" min="0" step="0.01" placeholder="0.00" aria-label={tr('Amount', 'මුදල')} {...props('salary')} className="form-control form-control-sm text-end" /></td>
            </>
        );
    };
    const shownTotal = records.reduce((t, r) => t + num(r.salary), 0);
    return (
        <div className="modal show d-block" tabIndex="-1" role="dialog" aria-modal="true" aria-labelledby="bag-cost-title" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1050 }}>
            <div className="modal-dialog modal-dialog-scrollable" role="document" style={{ marginTop: '70px', maxWidth: '720px' }}>
                <div className="modal-content">
                    <div className="modal-header" style={{ backgroundColor: 'var(--jd-bar)', color: 'white', padding: '15px' }}>
                        <h5 className="modal-title" id="bag-cost-title" style={{ fontWeight: 'bold' }}>
                            <i className="material-icons align-middle me-2" style={{ fontSize: '24px' }}>account_balance_wallet</i>
                            {tr("Today's Bag Cost", 'අද දින මලු වියදම')}
                        </h5>
                        <button type="button" className="btn-close btn-close-white" onClick={handleClose} aria-label={tr('Close', 'වසන්න')}></button>
                    </div>

                    <div className="modal-body" style={{ padding: '24px' }}>
                        {loading ? (
                            <div className="text-center py-4">
                                <div className="spinner-border text-success" role="status"><span className="visually-hidden">Loading...</span></div>
                                <p className="mt-3">{tr('Loading...', 'පූරණය වෙමින්...')}</p>
                            </div>
                        ) : (
                            <>
                                <div className="text-center mb-3">
                                    <div className="text-muted small">
                                        <i className="material-icons align-middle me-1" style={{ fontSize: '16px' }}>calendar_today</i>
                                        {billDate(date || undefined)}
                                    </div>
                                    <div className="fw-bold text-success" style={{ fontSize: '42px', lineHeight: 1.2 }}>{tr('Rs.', 'රු.')} {money(total)}</div>
                                    <div className="text-muted small">
                                        {tr('Total Bag Cost', 'මුළු මලු වියදම')} · {tr('Transactions', 'ගනුදෙනු')}: {recordCount}
                                    </div>
                                </div>

                                <div className="d-flex justify-content-between align-items-center mb-2">
                                    <h6 className="fw-bold mb-0">{tr('Workers', 'සේවකයින්')} ({records.length})</h6>
                                    <input type="month" className="form-control form-control-sm" style={{ width: 180 }} value={month} disabled={saving}
                                        aria-label={tr('Month of the records shown', 'පෙන්වන වාර්තාවල මාසය')} title={tr('Month of the records shown', 'පෙන්වන වාර්තාවල මාසය')}
                                        onChange={(e) => showMonth(e.target.value)} />
                                </div>
                                <datalist id="bag-cost-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
                                <div className="table-responsive">
                                    <table className="table table-sm align-middle mb-2">
                                        <thead><tr>
                                            <th style={{ width: 155 }}>{tr('Date', 'දිනය')}</th>
                                            <th>{tr('Worker Name', 'සේවකයාගේ නම')}</th>
                                            <th className="text-end" style={{ width: 140 }}>{tr('Amount (Rs.)', 'මුදල (රු.)')}</th>
                                            <th style={{ width: 140 }}></th>
                                        </tr></thead>
                                        <tbody>
                                            <tr>
                                                {fields(form, setForm, add, true)}
                                                <td className="text-end"><button type="button" className="btn btn-sm btn-success fw-bold" disabled={saving} onClick={add}>{tr('Add', 'එක් කරන්න')}</button></td>
                                            </tr>
                                            {records.map((r) => (edit?.id === r.id ? (
                                                <tr key={r.id}>
                                                    {fields(edit, setEdit, saveEdit, false)}
                                                    <td className="text-end text-nowrap">
                                                        <button type="button" className="btn btn-sm btn-success fw-bold me-1" disabled={saving} onClick={saveEdit}>{tr('Save', 'සුරකින්න')}</button>
                                                        <button type="button" className="btn btn-sm btn-link p-0" style={{ color: '#0E4766' }} disabled={saving} onClick={() => setEdit(null)}>{tr('Cancel', 'අවලංගු')}</button>
                                                    </td>
                                                </tr>
                                            ) : (
                                                <tr key={r.id}>
                                                    <td className="text-nowrap">{billDate(r.date)}</td>
                                                    <td className="fw-bold">{r.name}</td>
                                                    <td className="text-end fw-bold">{money(r.salary)}</td>
                                                    <td className="text-end text-nowrap">
                                                        <button type="button" className="btn btn-sm btn-link p-0 fw-bold me-3" style={{ color: '#0E4766' }} disabled={saving}
                                                            onClick={() => { setMsg(null); setEdit({ id: r.id, date: r.date, name: r.name, salary: String(r.salary) }); }}>{tr('Edit', 'සංස්කරණය')}</button>
                                                        <button type="button" className="btn btn-sm btn-link text-danger p-0 fw-bold" disabled={saving} onClick={() => remove(r)}>{tr('Delete', 'මකන්න')}</button>
                                                    </td>
                                                </tr>
                                            )))}
                                            {records.length === 0 && <tr><td colSpan={4} className="text-center text-muted py-3">{tr('No records in this month.', 'මෙම මාසයේ වාර්තා නැත.')}</td></tr>}
                                        </tbody>
                                        {records.length > 0 && (
                                            <tfoot><tr>
                                                <td colSpan={2} className="fw-bold">{tr('Total', 'එකතුව')}</td>
                                                <td className="text-end fw-bold">{money(shownTotal)}</td>
                                                <td></td>
                                            </tr></tfoot>
                                        )}
                                    </table>
                                </div>

                                {msg && <div role="alert" className={`alert alert-${msg.ok ? 'success' : 'danger'} py-2 mt-3 mb-0`}>{msg.text}</div>}
                                {recordCount === 0 && (
                                    <div className="alert alert-info text-center mt-3 mb-0 small">{tr('No transactions with bag cost today', 'අද දින මලු වියදම සහිත ගනුදෙනු නොමැත')}</div>
                                )}
                            </>
                        )}
                    </div>

                    <div className="modal-footer" style={{ justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary" onClick={handleClose}>{tr('Close', 'වසන්න')}</button>
                        <button type="button" className="btn btn-primary" onClick={print} disabled={loading}>
                            <i className="material-icons align-middle me-1">print</i>{tr('Print', 'මුද්‍රණය')}
                        </button>
                        <button type="button" className="btn btn-outline-success" onClick={load} disabled={loading}>
                            <i className="material-icons align-middle me-1">refresh</i>{tr('Refresh', 'නැවත පූරණය')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TodaysKuliyaModal;
