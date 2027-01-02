import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';

// Accounts > Cheques. Two pages, both in cheque date order (from the server):
//  - Cheques: cheques whose status is not chosen yet; green when the cheque date is today or
//    earlier. Choosing a status (get cash / deposit to bank / given to) moves it to the Cheque List.
//  - Cheque List: cheques with a status. A deposited or given cheque is clicked to mark it credited or
//    returned; a given cheque keeps the person's name, so it shows both tags (Given to: X + Credited).
//  Cheques: oldest cheque date first (next to cash on top). Cheque List: latest cheque date first.
// The customer code opens the cheque in the form to change its details or delete it.
// Statuses (payment_option): cash, bank (deposited), given (+ given_to name), credited, returned.

const money = (v) => (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Local calendar day (toISOString would give yesterday before 5:30 am in Sri Lanka)
const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const emptyCheque = () => ({ customer_code: '', received_date: today(), cheque_date: '', amount: '' });
const apiError = (err) => {
    const errors = err?.response?.data?.errors;
    if (errors) return Object.values(errors).flat().join(' ');
    return err?.response?.data?.message || tr('Something went wrong. Please try again.', 'දෝෂයක් සිදු විය. නැවත උත්සාහ කරන්න.');
};

const statusText = (status) => ({
    cash: tr('Get cash', 'මුදල් ලබා ගැනීම'),
    bank: tr('Deposited to bank', 'බැංකුවේ තැන්පත් කළා'),
    given: tr('Given to', 'ලබා දුන්නා'),
    credited: tr('Credited', 'බැර විය'),
    returned: tr('Returned', 'ආපසු පැමිණියා'),
}[status] || tr('Not chosen', 'තෝරා නැත'));
// Cheque due (cheque date today or earlier): the whole row green, white text
const dueStyles = `
    .table tbody tr.chq-due > td { background-color: #2E8B57 !important; color: #fff !important; box-shadow: none !important; border-color: rgba(255,255,255,.25) !important; }
    .table tbody tr.chq-due > td .btn-link { color: #fff !important; }
    .badge.chq-given { background-color: #B7EBD0 !important; color: #0B4F2E !important; border: 1px solid #6CC59A; }
`;
const statusBadge = { cash: 'bg-success', bank: 'bg-primary', given: 'chq-given', credited: 'bg-success', returned: 'bg-danger' };

/** The status dropdown on the Cheques page. "Given to" asks for the person's name, then Credited or Returned. */
function StatusPicker({ cheque, onSave }) {
    const [askName, setAskName] = useState(false);
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const nameRef = useRef(null);
    const label = tr(`for the cheque of ${cheque.customer_code}, ${cheque.cheque_date}`, `${cheque.customer_code}, ${cheque.cheque_date} චෙක්පත සඳහා`);

    const save = async (changes) => {
        setSaving(true);
        const ok = await onSave(cheque, changes);
        if (!ok) setSaving(false); // on success the row moves to the Cheque List
    };
    const creditedRef = useRef(null);
    // Given to <name>, then credited / returned: the Cheque List shows both tags
    const saveName = (status) => {
        if (!name.trim()) { nameRef.current?.focus(); return; }
        save({ payment_option: status, given_to: name.trim() });
    };

    if (askName) {
        return (
            <div className="d-flex flex-wrap align-items-center gap-1">
                <input ref={nameRef} autoFocus className="form-control form-control-sm" style={{ maxWidth: 220 }} maxLength={255} autoComplete="off"
                    placeholder={tr('Given to (name)', 'ලබා දුන් අයගේ නම')} aria-label={`${tr('Given to (name)', 'ලබා දුන් අයගේ නම')} ${label}`}
                    value={name} disabled={saving} onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                        // Enter: on to the Credited / Returned buttons
                        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (name.trim()) creditedRef.current?.focus(); }
                        if (e.key === 'Escape') { e.stopPropagation(); setAskName(false); }
                    }} />
                <button ref={creditedRef} type="button" className="btn btn-sm btn-success fw-bold" disabled={saving}
                    onKeyDown={(e) => e.stopPropagation()} onClick={() => saveName('credited')}>✓ {statusText('credited')}</button>
                <button type="button" className="btn btn-sm btn-danger fw-bold" disabled={saving}
                    onKeyDown={(e) => e.stopPropagation()} onClick={() => saveName('returned')}>↩ {statusText('returned')}</button>
                <button type="button" className="btn btn-sm btn-outline-secondary" disabled={saving} onClick={() => setAskName(false)}>{tr('Cancel', 'අවලංගු')}</button>
            </div>
        );
    }
    return (
        <select className="form-select form-select-sm fw-semibold text-muted" style={{ maxWidth: 260 }} value="" disabled={saving}
            aria-label={`${tr('Status', 'තත්ත්වය')} ${label}`}
            onChange={(e) => {
                const value = e.target.value;
                if (value === 'given') { setName(''); setAskName(true); } else if (value) save({ payment_option: value });
            }}>
            <option value="">{statusText(null)}</option>
            <option value="cash">{statusText('cash')}</option>
            <option value="bank">{tr('Deposit to bank', 'බැංකුවේ තැන්පත් කිරීම')}</option>
            <option value="given">{statusText('given')}</option>
        </select>
    );
}

export default function ChequesPanel() {
    const [cheques, setCheques] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState(emptyCheque);
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    const [msg, setMsg] = useState(null); // form message { ok, text }
    const [listMsg, setListMsg] = useState(null); // status message { ok, text }
    const [page, setPage] = useState('pending'); // pending (Cheques) | list (Cheque List)
    const [actionsFor, setActionsFor] = useState(null); // Cheque List row showing its options
    const codeRef = useRef(null);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get('/accounts/cheques');
            setCheques(data.cheques || []);
            setCustomers(data.customers || []);
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    // Cheques: oldest cheque date first (then the first entered); Cheque List: latest cheque date first
    const byChequeDateAsc = (a, b) => String(a.cheque_date || '').localeCompare(String(b.cheque_date || '')) || (a.id || 0) - (b.id || 0);
    const byChequeDateDesc = (a, b) => String(b.cheque_date || '').localeCompare(String(a.cheque_date || '')) || (b.id || 0) - (a.id || 0);
    const pending = useMemo(() => cheques.filter((c) => !c.payment_option).sort(byChequeDateAsc), [cheques]);
    const listed = useMemo(() => cheques.filter((c) => c.payment_option).sort(byChequeDateDesc), [cheques]);
    const sumAmounts = (list) => list.reduce((t, c) => t + (Number(c.amount) || 0), 0);
    const pendingTotal = useMemo(() => sumAmounts(pending), [pending]);
    const listedTotal = useMemo(() => sumAmounts(listed), [listed]);

    const clearForm = () => {
        setForm(emptyCheque());
        setEditingId(null);
        codeRef.current?.focus();
    };

    // Saves or deletes from the form, then clears it and reads the list again
    const run = async (request, okText) => {
        if (saving) return;
        setSaving(true);
        setMsg(null);
        try {
            await request();
            setMsg({ ok: true, text: okText });
            clearForm();
            await load();
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setSaving(false);
        }
    };

    const save = (e) => {
        e.preventDefault();
        const payload = { ...form, customer_code: form.customer_code.trim().toUpperCase(), amount: Number(form.amount) };
        if (editingId) run(() => api.put(`/accounts/cheques/${editingId}`, payload), tr('Cheque updated.', 'චෙක්පත යාවත්කාලීන කරන ලදී.'));
        else run(() => api.post('/accounts/cheques', payload), tr('Cheque added.', 'චෙක්පත එක් කරන ලදී.'));
    };

    const edit = (c) => {
        setMsg(null);
        setEditingId(c.id);
        setForm({ customer_code: c.customer_code, received_date: c.received_date, cheque_date: c.cheque_date, amount: String(c.amount) });
        codeRef.current?.focus(); // also scrolls up to the form
    };

    const remove = () => {
        if (!window.confirm(tr(`Delete the cheque of ${form.customer_code}?`, `${form.customer_code} ගේ චෙක්පත මකන්නද?`))) return;
        run(() => api.delete(`/accounts/cheques/${editingId}`), tr('Cheque deleted.', 'චෙක්පත මකා දමන ලදී.'));
    };

    // Status change from either page. Returns true when saved.
    const setStatus = async (cheque, changes, okText) => {
        setListMsg(null);
        try {
            const { data } = await api.patch(`/accounts/cheques/${cheque.id}/status`, changes);
            setCheques((list) => list.map((x) => (x.id === data.id ? data : x)));
            setActionsFor(null);
            setListMsg({ ok: true, text: okText });
            return true;
        } catch (err) {
            setListMsg({ ok: false, text: apiError(err) });
            return false;
        }
    };
    const moveToList = (cheque, changes) => setStatus(cheque, changes,
        tr(`${cheque.customer_code} (${cheque.cheque_date}): ${statusText(changes.payment_option)}. Moved to the Cheque List.`,
            `${cheque.customer_code} (${cheque.cheque_date}): ${statusText(changes.payment_option)}. චෙක්පත් ලැයිස්තුවට ගෙන යන ලදී.`));

    const field = (key) => ({ value: form[key], required: true, onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) });
    const codeCell = (c) => (
        <td>
            <button type="button" className="btn btn-link p-0 fw-bold" disabled={saving} onClick={() => edit(c)}
                title={tr('Change or delete this cheque', 'මෙම චෙක්පත වෙනස් කරන්න හෝ මකන්න')}>{c.customer_code}</button>
        </td>
    );
    const head = (
        <thead><tr>
            <th>{tr('Customer Code', 'පාරිභෝගික කේතය')}</th>
            <th>{tr('Received Date', 'ලැබුණු දිනය')}</th>
            <th>{tr('Cheque Date', 'චෙක්පත් දිනය')}</th>
            <th className="text-end">{tr('Amount (Rs.)', 'මුදල (රු.)')}</th>
            <th>{tr('Status', 'තත්ත්වය')}</th>
        </tr></thead>
    );
    const emptyRow = (text) => (
        <tr><td colSpan={5} className="text-center text-muted py-3">{loading ? tr('Loading...', 'පූරණය වෙමින්...') : text}</td></tr>
    );
    const due = today();

    return (
        <>
            <style>{dueStyles}</style>
            {/* Enter saves here; it must not reach the key handlers of the page behind */}
            <form className="bg-white rounded p-3 mb-3" onSubmit={save} onKeyDown={(e) => { if (e.key === 'Enter') e.stopPropagation(); }}>
                <h6 className="fw-bold mb-3" style={{ color: '#1b5e20' }}>
                    {editingId ? tr('Edit cheque', 'චෙක්පත සංස්කරණය') : tr('Add a cheque', 'චෙක්පතක් එක් කරන්න')}
                </h6>
                <div className="row g-3">
                    <div className="col-12 col-sm-6 col-lg-3">
                        <label className="form-label fw-semibold mb-1" htmlFor="chq-code">{tr('Customer Code', 'පාරිභෝගික කේතය')}</label>
                        <input id="chq-code" ref={codeRef} autoFocus autoComplete="off" list="chq-codes" maxLength={50} className="form-control text-uppercase" {...field('customer_code')} />
                        <datalist id="chq-codes">
                            {customers.map((c) => <option key={c.short_name} value={c.short_name}>{c.name || ''}</option>)}
                        </datalist>
                    </div>
                    <div className="col-12 col-sm-6 col-lg-3">
                        <label className="form-label fw-semibold mb-1" htmlFor="chq-received">{tr('Received Date', 'ලැබුණු දිනය')}</label>
                        <input id="chq-received" type="date" className="form-control" {...field('received_date')} />
                    </div>
                    <div className="col-12 col-sm-6 col-lg-3">
                        <label className="form-label fw-semibold mb-1" htmlFor="chq-date">{tr('Cheque Date', 'චෙක්පත් දිනය')}</label>
                        <input id="chq-date" type="date" className="form-control" {...field('cheque_date')} />
                    </div>
                    <div className="col-12 col-sm-6 col-lg-3">
                        <label className="form-label fw-semibold mb-1" htmlFor="chq-amount">{tr('Amount (Rs.)', 'මුදල (රු.)')}</label>
                        <input id="chq-amount" type="number" min="0.01" step="0.01" className="form-control text-end" {...field('amount')} />
                    </div>
                </div>
                {msg && <div role="alert" className={`alert alert-${msg.ok ? 'success' : 'danger'} py-2 mt-3 mb-0`}>{msg.text}</div>}
                <div className="d-flex flex-wrap gap-2 justify-content-end mt-3">
                    {editingId && (
                        <>
                            <button type="button" className="btn btn-outline-danger me-auto" disabled={saving} onClick={remove}>{tr('Delete', 'මකන්න')}</button>
                            <button type="button" className="btn btn-outline-secondary" disabled={saving} onClick={() => { setMsg(null); clearForm(); }}>{tr('Cancel', 'අවලංගු')}</button>
                        </>
                    )}
                    <button type="submit" className="btn btn-success fw-bold" disabled={saving}>
                        {saving ? tr('Saving...', 'සුරකිමින්...') : editingId ? tr('Update Cheque', 'චෙක්පත යාවත්කාලීන කරන්න') : tr('Add Cheque', 'චෙක්පත එක් කරන්න')}
                    </button>
                </div>
            </form>

            <div className="d-flex flex-wrap align-items-end justify-content-between gap-2 mb-2">
            <div className="btn-group" role="group" aria-label={tr('Cheque pages', 'චෙක්පත් පිටු')}>
                <button type="button" className={`btn fw-bold ${page === 'pending' ? 'btn-success' : 'btn-outline-success'}`} aria-pressed={page === 'pending'}
                    onClick={() => { setPage('pending'); setListMsg(null); }}>
                    {tr('Cheques', 'චෙක්පත්')} ({pending.length})
                </button>
                <button type="button" className={`btn fw-bold ${page === 'list' ? 'btn-success' : 'btn-outline-success'}`} aria-pressed={page === 'list'}
                    onClick={() => { setPage('list'); setListMsg(null); setActionsFor(null); }}>
                    {tr('Cheque List', 'චෙක්පත් ලැයිස්තුව')} ({listed.length})
                </button>
            </div>
            {/* Total of the Amount column of the table shown below */}
            <div className="bg-white rounded border border-success px-3 py-2 fw-bold fs-5" style={{ color: '#1b5e20' }} data-testid="cheques-total">
                {page === 'pending' ? tr('Cheques Total', 'චෙක්පත් එකතුව') : tr('Cheque List Total', 'චෙක්පත් ලැයිස්තු එකතුව')}:{' '}
                <span className="text-dark">Rs. {money(page === 'pending' ? pendingTotal : listedTotal)}</span>
            </div>
            </div>
            {listMsg && <div role="status" className={`alert alert-${listMsg.ok ? 'success' : 'danger'} py-2`}>{listMsg.text}</div>}

            <div className="table-responsive">
                <table className="table table-sm table-bordered align-middle bg-white mb-0">
                    {head}
                    {page === 'pending' ? (
                        <tbody>
                            {(loading || pending.length === 0) && emptyRow(tr('No cheques waiting. Add one above.', 'බලාපොරොත්තුවෙන් චෙක්පත් නැත. ඉහළින් එකක් එක් කරන්න.'))}
                            {pending.map((c) => (
                                // Green: the cheque date is today or earlier (can be cashed / deposited now)
                                <tr key={c.id} className={editingId === c.id ? 'table-warning' : (c.cheque_date <= due ? 'chq-due' : '')}>
                                    {codeCell(c)}
                                    <td className="text-nowrap">{c.received_date}</td>
                                    <td className="text-nowrap fw-semibold">{c.cheque_date}</td>
                                    <td className="text-end">{money(c.amount)}</td>
                                    <td><StatusPicker cheque={c} onSave={moveToList} /></td>
                                </tr>
                            ))}
                        </tbody>
                    ) : (
                        <tbody>
                            {(loading || listed.length === 0) && emptyRow(tr('No cheques in the list yet.', 'ලැයිස්තුවේ තවම චෙක්පත් නැත.'))}
                            {listed.map((c) => (
                                <React.Fragment key={c.id}>
                                    <tr className={editingId === c.id ? 'table-warning' : ''}>
                                        {codeCell(c)}
                                        <td className="text-nowrap">{c.received_date}</td>
                                        <td className="text-nowrap fw-semibold">{c.cheque_date}</td>
                                        <td className="text-end">{money(c.amount)}</td>
                                        <td>
                                            {['credited', 'returned'].includes(c.payment_option) && c.given_to ? (
                                                // Given to someone, then credited / returned: both tags (credited / returned first)
                                                <button type="button" className="btn btn-sm p-0 border-0 d-inline-flex align-items-center gap-1"
                                                    aria-expanded={actionsFor === c.id} onClick={() => setActionsFor(actionsFor === c.id ? null : c.id)}
                                                    title={tr('Options', 'විකල්ප')}>
                                                    <span className={`badge fs-6 ${statusBadge[c.payment_option]}`}>{statusText(c.payment_option)} ▾</span>
                                                    <span className="badge fs-6 chq-given">{statusText('given')}: {c.given_to}</span>
                                                </button>
                                            ) : (
                                            <button type="button" className={`btn btn-sm badge border-0 fs-6 ${statusBadge[c.payment_option] || 'bg-secondary'}`}
                                                aria-expanded={actionsFor === c.id} onClick={() => setActionsFor(actionsFor === c.id ? null : c.id)}
                                                title={['bank', 'given'].includes(c.payment_option) ? tr('Mark credited or returned', 'බැර වූ හෝ ආපසු පැමිණි ලෙස සලකුණු කරන්න') : tr('Options', 'විකල්ප')}>
                                                {statusText(c.payment_option)}{c.payment_option === 'given' && c.given_to ? `: ${c.given_to}` : ''} ▾
                                            </button>
                                            )}
                                        </td>
                                    </tr>
                                    {actionsFor === c.id && (
                                        <tr><td colSpan={5} style={{ background: '#e8f5e9' }}>
                                            <div className="d-flex flex-wrap align-items-center gap-2">
                                                {['bank', 'given'].includes(c.payment_option) && <>
                                                    <span className="fw-semibold me-1">
                                                        {c.payment_option === 'given'
                                                            ? tr(`This cheque given to ${c.given_to || ''} was:`, `${c.given_to || ''} හට දුන් මෙම චෙක්පත:`)
                                                            : tr('This deposited cheque was:', 'මෙම තැන්පත් කළ චෙක්පත:')}
                                                    </span>
                                                    <button type="button" className="btn btn-sm btn-success fw-bold"
                                                        onClick={() => setStatus(c, { payment_option: 'credited' }, tr(`${c.customer_code} (${c.cheque_date}): Credited.`, `${c.customer_code} (${c.cheque_date}): බැර විය.`))}>
                                                        ✓ {statusText('credited')}
                                                    </button>
                                                    <button type="button" className="btn btn-sm btn-danger fw-bold"
                                                        onClick={() => setStatus(c, { payment_option: 'returned' }, tr(`${c.customer_code} (${c.cheque_date}): Returned.`, `${c.customer_code} (${c.cheque_date}): ආපසු පැමිණියා.`))}>
                                                        ↩ {statusText('returned')}
                                                    </button>
                                                </>}
                                                {['credited', 'returned'].includes(c.payment_option) && (c.given_to ? (
                                                    <button type="button" className="btn btn-sm btn-outline-primary"
                                                        onClick={() => setStatus(c, { payment_option: 'given', given_to: c.given_to }, tr(`${c.customer_code} (${c.cheque_date}): back to Given to ${c.given_to}.`, `${c.customer_code} (${c.cheque_date}): නැවත ${c.given_to} හට දුන් ලෙස.`))}>
                                                        {tr(`Undo: back to Given to ${c.given_to}`, `අහෝසි කරන්න: නැවත ${c.given_to} හට දුන් ලෙස`)}
                                                    </button>
                                                ) : (
                                                    <button type="button" className="btn btn-sm btn-outline-primary"
                                                        onClick={() => setStatus(c, { payment_option: 'bank' }, tr(`${c.customer_code} (${c.cheque_date}): back to Deposited to bank.`, `${c.customer_code} (${c.cheque_date}): නැවත තැන්පත් කළ ලෙස.`))}>
                                                        {tr('Undo: back to Deposited', 'අහෝසි කරන්න: නැවත තැන්පත් කළ ලෙස')}
                                                    </button>
                                                ))}
                                                <button type="button" className="btn btn-sm btn-outline-secondary"
                                                    onClick={() => setStatus(c, { payment_option: null }, tr(`${c.customer_code} (${c.cheque_date}): moved back to Cheques.`, `${c.customer_code} (${c.cheque_date}): නැවත චෙක්පත් වෙත ගෙන යන ලදී.`))}>
                                                    {tr('Move back to Cheques', 'නැවත චෙක්පත් වෙත')}
                                                </button>
                                                <button type="button" className="btn btn-sm btn-link" onClick={() => setActionsFor(null)}>{tr('Close', 'වසන්න')}</button>
                                            </div>
                                        </td></tr>
                                    )}
                                </React.Fragment>
                            ))}
                        </tbody>
                    )}
                </table>
            </div>
            <div className="small text-muted mt-2">
                {page === 'pending'
                    ? tr('Green row: the cheque date is today or earlier. Choosing a status moves the cheque to the Cheque List.', 'කොළ පේළිය: චෙක්පත් දිනය අද හෝ ඊට පෙර. තත්ත්වයක් තේරූ විට චෙක්පත ලැයිස්තුවට යයි.')
                    : tr('Click a status to change it; a deposited or given cheque can be marked Credited or Returned.', 'තත්ත්වය වෙනස් කිරීමට එය ක්ලික් කරන්න; තැන්පත් කළ හෝ දුන් චෙක්පතක් බැර වූ හෝ ආපසු පැමිණි ලෙස සලකුණු කළ හැක.')}
                {' '}{tr('Click a customer code to change or delete the cheque.', 'චෙක්පත වෙනස් කිරීමට හෝ මැකීමට පාරිභෝගික කේතය ක්ලික් කරන්න.')}
            </div>
        </>
    );
}
