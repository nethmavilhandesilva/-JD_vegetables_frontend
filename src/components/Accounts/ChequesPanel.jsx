import React, { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';

// Accounts > Cheques: enter customer cheques (customer, dates, amount); the table below is in cheque
// date order (from the server). "Cash or Bank" and "Given To" are filled in later, in the table.
// The customer code in the table opens that cheque in the form to change or delete it.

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

/** "Cash or Bank" and "Given To" of one cheque, changed in the table and saved straight away. */
function StatusCells({ cheque, optionLabels, onSaved, onError }) {
    const [name, setName] = useState(cheque.given_to || '');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    useEffect(() => { setName(cheque.given_to || ''); }, [cheque.given_to]);

    const save = async (changes) => {
        setSaving(true);
        setSaved(false);
        try {
            const { data } = await api.patch(`/accounts/cheques/${cheque.id}/status`, changes);
            onSaved(data);
            setSaved(true);
        } catch (err) {
            setName(cheque.given_to || '');
            onError(err);
        } finally {
            setSaving(false);
        }
    };
    const saveName = () => {
        if (name.trim() !== (cheque.given_to || '')) save({ given_to: name.trim() });
    };
    const label = tr(`for the cheque of ${cheque.customer_code}, ${cheque.cheque_date}`, `${cheque.customer_code}, ${cheque.cheque_date} චෙක්පත සඳහා`);

    return (
        <>
            <td>
                <select className={`form-select form-select-sm fw-semibold ${cheque.payment_option === 'cash' ? 'text-success' : cheque.payment_option === 'bank' ? 'text-primary' : 'text-muted'}`}
                    value={cheque.payment_option || ''} disabled={saving} aria-label={`${tr('Cash or Bank', 'මුදල් හෝ බැංකුව')} ${label}`}
                    onChange={(e) => save({ payment_option: e.target.value || null })}>
                    <option value="">{tr('Not chosen', 'තෝරා නැත')}</option>
                    {Object.entries(optionLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                </select>
            </td>
            <td>
                <div className="d-flex align-items-center gap-1">
                    <input className="form-control form-control-sm" maxLength={255} autoComplete="off" value={name} disabled={saving}
                        aria-label={`${tr('Given To', 'ලබා දුන් අය')} ${label}`} placeholder={tr('Name', 'නම')}
                        onChange={(e) => { setName(e.target.value); setSaved(false); }}
                        onBlur={saveName}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); }
                            if (e.key === 'Escape') { e.stopPropagation(); setName(cheque.given_to || ''); }
                        }} />
                    <span className="text-success fw-bold" style={{ width: 16 }} aria-live="polite">{saving ? '…' : saved ? '✓' : ''}</span>
                </div>
            </td>
        </>
    );
}

export default function ChequesPanel() {
    const [cheques, setCheques] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState(emptyCheque);
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    const [msg, setMsg] = useState(null); // { ok, text }
    const codeRef = useRef(null);

    const optionLabels = {
        cash: tr('Get cash', 'මුදල් ලබා ගැනීම'),
        bank: tr('Deposit in bank', 'බැංකුවේ තැන්පත් කිරීම'),
    };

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

    const clearForm = () => {
        setForm(emptyCheque());
        setEditingId(null);
        codeRef.current?.focus();
    };

    // Saves or deletes, then clears the form and reads the list again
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
        setForm({
            customer_code: c.customer_code, received_date: c.received_date, cheque_date: c.cheque_date,
            amount: String(c.amount),
        });
        codeRef.current?.focus(); // also scrolls up to the form
    };

    const remove = () => {
        if (!window.confirm(tr(`Delete the cheque of ${form.customer_code}?`, `${form.customer_code} ගේ චෙක්පත මකන්නද?`))) return;
        run(() => api.delete(`/accounts/cheques/${editingId}`), tr('Cheque deleted.', 'චෙක්පත මකා දමන ලදී.'));
    };

    const field = (key) => ({ value: form[key], required: true, onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) });

    return (
        <>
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

            <div className="table-responsive">
                <table className="table table-sm table-bordered align-middle bg-white mb-0">
                    <thead><tr>
                        <th>{tr('Customer Code', 'පාරිභෝගික කේතය')}</th>
                        <th>{tr('Received Date', 'ලැබුණු දිනය')}</th>
                        <th>{tr('Cheque Date', 'චෙක්පත් දිනය')}</th>
                        <th className="text-end">{tr('Amount (Rs.)', 'මුදල (රු.)')}</th>
                        <th>{tr('Cash or Bank', 'මුදල් හෝ බැංකුව')}</th>
                        <th>{tr('Given To', 'ලබා දුන් අය')}</th>
                    </tr></thead>
                    <tbody>
                        {(loading || cheques.length === 0) && (
                            <tr><td colSpan={6} className="text-center text-muted py-3">
                                {loading ? tr('Loading...', 'පූරණය වෙමින්...') : tr('No cheques yet. Add one above.', 'තවම චෙක්පත් නැත. ඉහළින් එකක් එක් කරන්න.')}
                            </td></tr>
                        )}
                        {cheques.map((c) => (
                            <tr key={c.id} className={editingId === c.id ? 'table-warning' : ''}>
                                <td>
                                    <button type="button" className="btn btn-link p-0 fw-bold" disabled={saving} onClick={() => edit(c)}
                                        title={tr('Edit or delete this cheque', 'මෙම චෙක්පත සංස්කරණය කරන්න හෝ මකන්න')}>{c.customer_code}</button>
                                </td>
                                <td className="text-nowrap">{c.received_date}</td>
                                <td className="text-nowrap fw-semibold">{c.cheque_date}</td>
                                <td className="text-end">{money(c.amount)}</td>
                                <StatusCells cheque={c} optionLabels={optionLabels}
                                    onSaved={(updated) => setCheques((list) => list.map((x) => (x.id === updated.id ? updated : x)))}
                                    onError={(err) => setMsg({ ok: false, text: apiError(err) })} />
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {cheques.length > 0 && (
                <div className="small text-muted mt-2">{tr('Choose Cash or Bank and type the name in the table; they are saved straight away. Click a customer code to change or delete the cheque.', 'මුදල් හෝ බැංකුව තෝරා නම වගුවේ ටයිප් කරන්න; ඒවා වහාම සුරැකේ. චෙක්පත වෙනස් කිරීමට හෝ මැකීමට පාරිභෝගික කේතය ක්ලික් කරන්න.')}</div>
            )}
        </>
    );
}
