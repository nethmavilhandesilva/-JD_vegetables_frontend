import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import api from '../../api';
import { tr } from '../../i18n/language';
import SupplierLineEditModal from '../Suppliers/SupplierLineEditModal';
import ChequesPanel from './ChequesPanel';
import PrintPreviewDialog from '../PrintPreviewDialog';
import { A4BillHTML, ThermalBillHTML } from '../BillTemplates';
import { combineCustomerBillLines } from '../../utils/combineCustomerBillLines';
import { printHtml } from '../../utils/printHtml';
import { billKuliya } from '../../utils/billDate';
import { SHOP_NAME, SHOP_ADDRESS, SHOP_PHONE } from '../../config/shop';

// Accounts (bottom navigation bar)
//  - Customers: customer codes + full names from the sales table -> full bill details
//  - Suppliers: supplier codes from the sales table -> each supplier bill no and its total
//  - Workers:   simple data entry (workers table)
//  - Cheques:   customer cheques, in cheque date order (ChequesPanel.jsx)

const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
};
const money = (v) => num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kg = (v) => num(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
// Same as the customer bill: weight x price + bags x bag price + kuliya
// Kuliya via billKuliya: BOX items have no bag cost, same as the printed bills
const customerLineTotal = (r) => num(r.weight) * num(r.price_per_kg) + num(r.packs) * num(r.CustomerPackCost) + billKuliya(r);
const apiError = (err, fallback) => {
    const errors = err?.response?.data?.errors;
    if (errors) return Object.values(errors).flat().join(' ');
    return err?.response?.data?.message || fallback;
};

const emptyWorker = { name: '', phone: '', nic: '', address: '', job_role: '', daily_wage: '', joined_date: '', is_active: true, notes: '' };

const styles = `
    .accounts-modal .table thead th, .accounts-modal .table thead th * {
        --bs-table-color:#F2FAFD; --bs-table-bg:var(--bg-table-head, #114B6B);
        background-color:var(--bg-table-head, #114B6B) !important; color:#F2FAFD !important; white-space:nowrap;
    }
    .accounts-modal .pick-card { border:1px solid var(--border-strong, rgba(144,224,239,.36)); border-radius:12px; padding:28px 16px; text-align:center;
        background:var(--bg-card-subtle, #145376); color:#F2FAFD; cursor:pointer; transition:transform .1s, box-shadow .1s, background-color .1s; width:100%; }
    .accounts-modal .pick-card:hover { transform:translateY(-2px); background:#1A6893; box-shadow:0 8px 20px -4px rgba(5,25,38,.32); }
    .accounts-modal .pick-card .material-icons { font-size:48px; color:#7CE2F7; }
    .accounts-modal .pick-card * { color:inherit; }
    .accounts-modal .pick-card .text-muted, .accounts-modal .pick-card small { color:#98C7DF !important; }
    .accounts-modal .clickable { cursor:pointer; }
    .accounts-modal .clickable:hover td { background:var(--bg-table-hover, #BCE0F2) !important; }
    .accounts-modal .folder-arrow { display:inline-block; width:1.1em; font-size:.85rem; color:inherit; }
    .accounts-modal .folder-btn { border:0; background:transparent; color:inherit; font-weight:700; font-size:1.2rem; padding:0; }
    .accounts-modal tr.is-open > td { background:#BCE0F2 !important; }
    .accounts-modal tr.in-folder > td { background:#F7FCFE !important; }
    .accounts-modal tr.in-folder > td:first-child { padding-left:34px; }
    .accounts-modal tr.in-folder.is-last > td { border-bottom:2px solid #0E4766 !important; }
    .accounts-modal .rec-btn { border:1px solid #0E4766; background:#fff; color:#0E4766; border-radius:6px; font-size:.78rem; font-weight:700; padding:1px 8px; white-space:nowrap; }
    .accounts-modal .rec-btn:hover { background:#0E4766; color:#fff; }
    .accounts-modal .rec-btn.is-delete { border-color:#B91C1C; color:#B91C1C; }
    .accounts-modal .rec-btn.is-delete:hover { background:#B91C1C; color:#fff; }
    .accounts-modal .rec-btn.is-settle { border-color:#15803D; color:#15803D; }
    .accounts-modal .rec-btn.is-settle:hover { background:#15803D; color:#fff; }
    .accounts-modal .bill-card { border:1px solid var(--border-subtle, rgba(144,224,239,.22)); border-radius:10px; margin-bottom:14px; overflow:hidden; background:var(--bg-card-subtle, #145376); }
    .accounts-modal .bill-card .bill-head { background:var(--bg-header-elevated, #0E4766); color:#F2FAFD; padding:8px 12px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; font-weight:600; }
`;

// All bills of one customer (GET /accounts/customers/{code}) with what was received and what is left
function buildCustomerBills(detail) {
    const groups = new Map();
    // Records come from today's sales and the sales history; a bill number can repeat on
    // different days, so a bill is date + bill no. Today's unprinted lines are one group.
    (detail.records || []).forEach(r => {
        const key = r.bill_no ? `${r.Date || ''}|${r.bill_no}` : '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    });
    return Array.from(groups.entries())
        .map(([key, lines]) => ({
            key: key || 'unprinted',
            billNo: lines[0].bill_no ? String(lines[0].bill_no) : null,
            date: lines[0].Date || null,
            printed: !!key && lines.some(l => l.bill_printed === 'Y'),
            credit: lines.some(l => l.credit_transaction === 'Y'),
            // Every record entered as Cash on Sales Entry (is_cash from the server): fully received
            cashBill: !!lines[0].bill_no && lines.every(l => num(l.is_cash) === 1),
            lines,
            weight: lines.reduce((s, l) => s + num(l.weight), 0),
            packs: lines.reduce((s, l) => s + num(l.packs), 0),
            kuliya: lines.reduce((s, l) => s + billKuliya(l), 0),
            total: lines.reduce((s, l) => s + customerLineTotal(l), 0),
            // Settlements are saved against bill date + bill no
            settleKey: lines[0].bill_no ? `${String(lines[0].Date || '').slice(0, 10)}|${lines[0].bill_no}` : null,
        }))
        // Loans typed in by hand are bills too (settled the same way)
        .concat((detail.loans || []).map(l => ({
            key: l.bill_key, billNo: l.ref_no || tr('Loan', 'ණය'), date: l.loan_date, printed: true, credit: true,
            lines: [], weight: 0, packs: 0, kuliya: 0, total: num(l.amount), settleKey: l.bill_key,
            loan: l,
        })))
        // Customer bills made on the New Supplier Bills page (money paid with the bill counts as received)
        .concat((detail.page_bills || []).map(pb => ({
            key: pb.bill_key, billNo: pb.bill_no, date: pb.bill_date, printed: true, credit: pb.payment_type !== 'cash',
            lines: [], weight: 0, packs: 0, kuliya: 0, total: num(pb.total), settleKey: pb.bill_key,
            prepaid: num(pb.prepaid), pageBill: true,
        })))
        .map(b => {
            const settlements = b.settleKey ? (detail.settlements || []).filter(x => x.bill_key === b.settleKey) : [];
            const settledAmount = settlements.reduce((s, x) => s + num(x.amount), 0);
            // Cash bill: payments already entered for it are part of its total, not extra
            const received = b.cashBill ? Math.max(settledAmount, b.total) : settledAmount + num(b.prepaid);
            // Settled: received covers the total, or closed with a smaller amount ("fully settle")
            const closed = settlements.some(x => x.closes_bill);
            // Balance changed by hand: taken off the balance (negative = added), not money received
            const adjusted = b.cashBill ? 0 : settlements.reduce((s, x) => s + num(x.adjustment), 0);
            const fullyReceived = !!b.settleKey && b.total > 0 && (closed || received + adjusted >= b.total - 0.009);
            return { ...b, settlements, received, closed, short: fullyReceived ? Math.max(0, b.total - received) : 0, balance: fullyReceived ? 0 : b.total - received - adjusted, fullyReceived };
        })
        // Unprinted first, then newest day first, then bill number
        .sort((a, b) => (b.billNo === null) - (a.billNo === null)
            || String(b.date || '').localeCompare(String(a.date || ''))
            || (parseInt(a.billNo) || 0) - (parseInt(b.billNo) || 0));
}

export default function AccountsModal({ isOpen, onClose }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    // view: home | customers | customer | suppliers | supplier | workers | cheques
    const [view, setView] = useState('home');
    const [selectedCode, setSelectedCode] = useState(null);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const [customers, setCustomers] = useState([]);
    // Customers list: each customer is a folder; a click shows the customer's bills under the row
    const [openCodes, setOpenCodes] = useState({}); // CODE => true while open
    const [folderDetails, setFolderDetails] = useState({}); // CODE => { detail } or { error }
    const [recordEdit, setRecordEdit] = useState(null); // record being changed in a folder: { code, key, ... }
    const [savingRecord, setSavingRecord] = useState(false);
    const [customerDetail, setCustomerDetail] = useState(null);
    const [suppliers, setSuppliers] = useState([]);
    const [supplierDetail, setSupplierDetail] = useState(null);
    const [openBills, setOpenBills] = useState({});
    // Customers: Credit (still owing) / Received (every bill fully received) lists, and settling bills
    const [customerTab, setCustomerTab] = useState('credit');
    const [settleForm, setSettleForm] = useState(null); // { key, billNo, date, total, balance, amount, useCredit, received_date, note, askPartial }
    const [receiptForm, setReceiptForm] = useState(null); // received amount without a bill: { amount, received_date, note }
    const [balanceEdit, setBalanceEdit] = useState(null); // { key, value }: balance of a part paid bill being changed
    const [settleMsg, setSettleMsg] = useState({ type: '', text: '' });
    const [savingSettle, setSavingSettle] = useState(false);
    // Loan typed in by hand from the Customers list: { customer_code, ref_no, amount, loan_date }
    const today = () => new Date().toISOString().slice(0, 10);
    const emptyLoan = () => ({ customer_code: '', ref_no: '', worker_name: '', amount: '', loan_date: today() });
    const [loanForm, setLoanForm] = useState(emptyLoan);
    const [loanMsg, setLoanMsg] = useState({ type: '', text: '', code: null, key: null });
    const [savingLoan, setSavingLoan] = useState(false);
    const [pendingSettleKey, setPendingSettleKey] = useState(null); // open Settle for this bill once the customer loads
    const [editingLine, setEditingLine] = useState(null); // supplier bill record being edited
    const [editingSiblings, setEditingSiblings] = useState([]); // same item records of that bill

    const [workers, setWorkers] = useState([]);
    const [workerForm, setWorkerForm] = useState(emptyWorker);
    const [editingWorkerId, setEditingWorkerId] = useState(null);
    const [workerMsg, setWorkerMsg] = useState({ type: '', text: '' });
    const [savingWorker, setSavingWorker] = useState(false);

    const load = useCallback(async (fn) => {
        setLoading(true);
        setError('');
        try { await fn(); } catch (err) { setError(apiError(err, tr('Could not load data.', 'දත්ත ලබා ගත නොහැක.'))); } finally { setLoading(false); }
    }, []);

    useEffect(() => {
        if (isOpen) return;
        setView('home'); setSearch(''); setError(''); setOpenCodes({}); setRecordEdit(null);
        // The loan balance on the Billing screen may have changed here
        queryClient.invalidateQueries({ queryKey: ['customerBalance'] });
    }, [isOpen, queryClient]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape' && isOpen) onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    const readCustomers = async () => {
        const { data } = await api.get('/accounts/customers');
        setCustomers(data.customers || []);
    };
    const go = (next, code = null) => {
        setView(next);
        setSelectedCode(code);
        setSearch('');
        setError('');
        setOpenBills({});
        setSettleForm(null);
        setLoanMsg({ type: '', text: '', code: null, key: null });
        setRecordEdit(null);
        if (next === 'customers') {
            setFolderDetails({});
            setOpenCodes({});
            load(readCustomers);
        }
        // Worker names offered in the loan rows
        if (next === 'customers' || next === 'customer') api.get('/accounts/workers').then(r => setWorkers(r.data.workers || [])).catch(() => {});
        if (next === 'suppliers') load(async () => setSuppliers((await api.get('/accounts/suppliers')).data.suppliers || []));
        if (next === 'customer') { setCustomerDetail(null); load(async () => setCustomerDetail((await api.get(`/accounts/customers/${encodeURIComponent(code)}`)).data)); }
        if (next === 'supplier') { setSupplierDetail(null); load(async () => setSupplierDetail((await api.get(`/accounts/suppliers/${encodeURIComponent(code)}`)).data)); }
        if (next === 'workers') load(async () => setWorkers((await api.get('/accounts/workers')).data.workers || []));
    };

    const back = () => {
        if (view === 'customer') go('customers');
        else if (view === 'supplier') go('suppliers');
        else setView('home');
    };

    // ---------- customers ----------
    const filteredCustomers = useMemo(() => {
        const q = search.trim().toUpperCase();
        // A customer is in Credit while any bill is open and in Received for the settled bills (can be both)
        const inTab = customers.filter(c => (customerTab === 'received' ? !!c.received : !!c.credit));
        return q ? inTab.filter(c => String(c.customer_code ?? '').toUpperCase().includes(q) || String(c.full_name ?? '').toUpperCase().includes(q)) : inTab;
    }, [customers, search, customerTab]);
    const readFolder = async (code) => {
        try {
            const { data } = await api.get(`/accounts/customers/${encodeURIComponent(code)}`);
            setFolderDetails(d => ({ ...d, [code]: { detail: data } }));
        } catch (err) {
            setFolderDetails(d => ({ ...d, [code]: { error: apiError(err, tr('Could not load the bills.', 'බිල්පත් ලබා ගත නොහැක.')) } }));
        }
    };
    const toggleFolder = (code) => {
        const open = !openCodes[code];
        setOpenCodes(o => ({ ...o, [code]: open }));
        if (open) readFolder(code);
        else if (recordEdit?.code === code) setRecordEdit(null);
    };
    const folderBills = useMemo(() => Object.fromEntries(
        Object.entries(folderDetails).filter(([, f]) => f.detail).map(([code, f]) => [code, buildCustomerBills(f.detail)])
    ), [folderDetails]);
    const listMsg = (type, text) => setLoanMsg({ type, text, code: null, key: null });
    const refreshFolder = (code) => Promise.all([readFolder(code), readCustomers()]);

    const startRecordEdit = (code, b) => {
        setLoanMsg({ type: '', text: '', code: null, key: null });
        setRecordEdit(b.loan
            ? { code, key: b.key, loan_date: String(b.date).slice(0, 10), ref_no: b.loan.ref_no || '', worker_name: b.loan.worker_name || '', amount: String(b.loan.amount) }
            : { code, key: b.key, balance: String(Math.round(b.balance * 100) / 100) });
    };
    const changeRecord = (field) => (e) => { const { value } = e.target; setRecordEdit(r => ({ ...r, [field]: value })); };
    // Change only the balance of a bill (its sales records stay as they are)
    const postBalance = (code, b, wanted, note = null) => api.post(`/accounts/customers/${encodeURIComponent(code)}/settlements`, {
        bill_key: b.settleKey, bill_no: b.billNo, bill_date: String(b.date || '').slice(0, 10) || null, note,
        amount: 0, adjustment: Math.round((b.balance - wanted) * 100) / 100, received_date: new Date().toLocaleDateString('en-CA'), closes_bill: wanted < 0.01,
    });
    // Run one change of a record, then show the new figures
    const changeRecordOnServer = async (code, request, done, failed) => {
        setSavingRecord(true);
        try {
            await request();
            setRecordEdit(null);
            listMsg('ok', done);
            await refreshFolder(code);
        } catch (err) {
            listMsg('error', apiError(err, failed));
        } finally {
            setSavingRecord(false);
        }
    };
    const saveRecord = (b) => {
        if (!recordEdit || savingRecord) return;
        const { code } = recordEdit;
        const failed = tr('Could not save the change.', 'වෙනස සුරැකිය නොහැක.');
        if (b.loan) {
            const amount = Number(recordEdit.amount);
            if (!Number.isFinite(amount) || amount <= 0) { listMsg('error', tr('Enter the loan amount.', 'ණය මුදල ඇතුළත් කරන්න.')); return; }
            changeRecordOnServer(code, () => api.put(`/accounts/customer-loans/${b.loan.id}`, {
                loan_date: recordEdit.loan_date || String(b.date).slice(0, 10), ref_no: recordEdit.ref_no.trim() || null,
                worker_name: recordEdit.worker_name.trim() || null, amount,
            }), tr(`Loan of ${code} changed.`, `${code} හි ණය වෙනස් කරන ලදී.`), failed);
            return;
        }
        const wanted = recordEdit.balance === '' ? NaN : Number(recordEdit.balance);
        if (!Number.isFinite(wanted) || wanted < 0) { listMsg('error', tr('Enter the balance left (0 or more).', 'ඉතිරි ශේෂය ඇතුළත් කරන්න (0 හෝ වැඩි).')); return; }
        if (Math.abs(b.balance - wanted) < 0.005) { setRecordEdit(null); return; }
        changeRecordOnServer(code, () => postBalance(code, b, wanted),
            tr(`Balance of bill ${b.billNo} changed to Rs. ${money(wanted)}.`, `බිල් ${b.billNo} හි ශේෂය රු. ${money(wanted)} ලෙස වෙනස් කරන ලදී.`), failed);
    };
    const deleteRecord = (code, b) => {
        if (savingRecord) return;
        const failed = tr('Could not delete the record.', 'වාර්තාව මැකිය නොහැක.');
        if (b.loan) {
            if (!window.confirm(tr(`Delete the loan of Rs. ${money(b.total)} and its payments?`, `රු. ${money(b.total)} ණය සහ එහි ගෙවීම් මකන්නද?`))) return;
            changeRecordOnServer(code, () => api.delete(`/accounts/customer-loans/${b.loan.id}`), tr('Loan deleted.', 'ණය මකන ලදී.'), failed);
            return;
        }
        // A sales bill: only its balance is taken off. The sales records also belong to the supplier bills and reports.
        if (!window.confirm(tr(`Remove bill ${b.billNo} (Rs. ${money(b.balance)}) from the credit of ${code}? The sales records stay in the reports and supplier bills.`,
            `${code} හි ණයෙන් බිල් ${b.billNo} (රු. ${money(b.balance)}) ඉවත් කරන්නද? විකුණුම් වාර්තා, වාර්තා සහ සැපයුම්කරු බිල්පත්වල පවතී.`))) return;
        changeRecordOnServer(code, () => postBalance(code, b, 0, 'Removed from credit'),
            tr(`Bill ${b.billNo} removed from the credit of ${code}.`, `${code} හි ණයෙන් බිල් ${b.billNo} ඉවත් කරන ලදී.`), failed);
    };
    const recordKeyDown = (b) => (e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Enter') saveRecord(b);
        else setRecordEdit(null);
    };

    // One bill or loan inside an open customer folder
    const recordRow = (c, b, isLast) => {
        const code = c.customer_code;
        const edit = recordEdit && recordEdit.code === code && recordEdit.key === b.key ? recordEdit : null;
        const input = (field, props) => (
            <input className="form-control form-control-sm" value={edit[field]} disabled={savingRecord} onChange={changeRecord(field)} onKeyDown={recordKeyDown(b)} {...props} />
        );
        return (
            <tr key={`${code}-${b.key}`} className={`in-folder ${isLast ? 'is-last' : ''}`}>
                <td>
                    {edit && b.loan ? (
                        <div className="d-flex gap-1">
                            {input('ref_no', { placeholder: tr('Ref / bill no', 'යොමු / බිල් අංකය'), 'aria-label': tr('Ref / bill no', 'යොමු / බිල් අංකය') })}
                            {input('worker_name', { placeholder: tr('Worker name', 'සේවකයාගේ නම'), 'aria-label': tr('Worker name', 'සේවකයාගේ නම'), list: 'accounts-worker-names' })}
                        </div>
                    ) : (
                        <>
                            {b.lines.length > 0 ? (
                                <button type="button" className="btn btn-link p-0 fw-semibold align-baseline" onClick={() => openBill(b, code)} title={tr('Open this bill', 'මෙම බිල විවෘත කරන්න')}>
                                    {b.billNo ? `${tr('Bill', 'බිල')} ${b.billNo}` : tr('Not printed yet', 'තවම මුද්‍රණය කර නැත')}
                                </button>
                            ) : <span className="fw-semibold">{b.billNo}</span>}
                            {b.loan && <span className="badge bg-warning text-dark ms-2">{tr('Loan entry', 'ණය ඇතුළත් කිරීම')}</span>}
                            {b.loan?.worker_name && <span className="ms-2 fw-semibold">{b.loan.worker_name}</span>}
                        </>
                    )}
                </td>
                <td className="text-end small">{b.received > 0 && !b.fullyReceived ? `${tr('Received', 'ලැබුණු')} ${money(b.received)}` : ''}</td>
                <td className="text-end">{edit && b.loan
                    ? input('amount', { type: 'number', step: 'any', min: '0', autoFocus: true, className: 'form-control form-control-sm text-end', 'aria-label': tr('Amount', 'මුදල') })
                    : money(b.total)}</td>
                {customerTab === 'credit' && (
                    <td className="text-end fw-bold text-danger">{edit && !b.loan
                        ? input('balance', { type: 'number', step: 'any', min: '0', autoFocus: true, className: 'form-control form-control-sm text-end', 'aria-label': tr('Balance', 'ශේෂය') })
                        : money(b.balance)}</td>
                )}
                <td>
                    <div className="d-flex align-items-center gap-1">
                        {edit && b.loan
                            ? input('loan_date', { type: 'date', 'aria-label': tr('Date', 'දිනය') })
                            : <span className="text-nowrap me-auto">{b.date ? String(b.date).slice(0, 10) : '—'}</span>}
                        {edit ? (
                            <>
                                <button type="button" className="btn btn-sm btn-success fw-bold py-0" disabled={savingRecord} onClick={() => saveRecord(b)}>{savingRecord ? '...' : tr('Save', 'සුරකින්න')}</button>
                                <button type="button" className="rec-btn" disabled={savingRecord} aria-label={tr('Cancel', 'අවලංගු')} onClick={() => setRecordEdit(null)}>✕</button>
                            </>
                        ) : b.settleKey && (
                            <>
                                {!b.fullyReceived && <button type="button" className="rec-btn is-settle" onClick={() => { setPendingSettleKey(b.settleKey); go('customer', code); }}>{tr('Settle', 'පියවන්න')}</button>}
                                {(b.loan || !b.fullyReceived) && (
                                    <>
                                        <button type="button" className="rec-btn" disabled={savingRecord} onClick={() => startRecordEdit(code, b)}>{tr('Edit', 'සංස්කරණය')}</button>
                                        <button type="button" className="rec-btn is-delete" disabled={savingRecord} onClick={() => deleteRecord(code, b)}>{tr('Delete', 'මකන්න')}</button>
                                    </>
                                )}
                            </>
                        )}
                    </div>
                </td>
            </tr>
        );
    };
    // One customer (all months together) and, while open, the customer's bills under it
    const customerRow = (c) => {
        const code = c.customer_code;
        const received = customerTab === 'received';
        const part = received ? c.received : c.credit;
        const alsoOther = received ? !!c.credit : !!c.received;
        const open = !!openCodes[code];
        const folder = folderDetails[code];
        const bills = (folderBills[code] || []).filter(b => b.fullyReceived === received);
        const unused = num(folder?.detail?.available_credit);
        const columns = received ? 4 : 5;
        return (
            <React.Fragment key={code}>
                <tr className={`clickable ${open ? 'is-open' : ''}`} onClick={() => toggleFolder(code)}>
                    <td className="fw-bold text-primary">
                        <button type="button" className="folder-btn" aria-expanded={open} title={open ? tr('Hide the bills', 'බිල්පත් සඟවන්න') : tr('Show the bills', 'බිල්පත් පෙන්වන්න')}>
                            <span className="folder-arrow">{open ? '▾' : '▸'}</span>{code}
                        </button>
                        {alsoOther && (
                            <span className={`badge ms-2 ${received ? 'bg-danger' : 'bg-success'}`} style={{ fontSize: '0.65rem' }}>
                                {received ? tr('also has credit', 'ණයද ඇත') : tr('some bills settled', 'බිල්පත් කිහිපයක් පියවා ඇත')}
                            </span>
                        )}
                    </td>
                    <td className="text-end">{part.bills}{!received && c.unprinted_records > 0 && <span className="badge bg-warning text-dark ms-1">{tr('+ unprinted', '+ මුද්‍රණය නොකළ')}</span>}</td>
                    <td className="text-end">{money(part.total)}</td>
                    {!received && <td className={`text-end fw-bold ${num(part.balance) > 0.009 ? 'text-danger' : 'text-success'}`}>{money(part.balance)}</td>}
                    <td>
                        <div className="d-flex align-items-center gap-1">
                            <span className="me-auto">{received
                                ? (part.last_received || part.last_date || '—')
                                : (c.in_today ? <span className="badge bg-success">{tr('Today', 'අද')}</span> : (part.last_date || '—'))}</span>
                            <button type="button" className="rec-btn" title={tr('Full page of this customer: payments, print, PDF', 'මෙම පාරිභෝගිකයාගේ සම්පූර්ණ පිටුව: ගෙවීම්, මුද්‍රණය, PDF')}
                                onClick={(e) => { e.stopPropagation(); go('customer', code); }}>{tr('Open', 'විවෘත')}</button>
                        </div>
                    </td>
                </tr>
                {open && !folder && <tr className="in-folder is-last"><td colSpan={columns}>{tr('Loading...', 'පූරණය වෙමින්...')}</td></tr>}
                {open && folder?.error && <tr className="in-folder is-last"><td colSpan={columns} className="text-danger">{folder.error}</td></tr>}
                {open && bills.map((b, i) => recordRow(c, b, i === bills.length - 1 && (received || unused <= 0)))}
                {open && !received && unused > 0 && (
                    <tr className="in-folder is-last">
                        <td colSpan={3}>{tr('Received amount (not used yet)', 'ලැබුණු මුදල (තවම භාවිත නොකළ)')}</td>
                        <td className="text-end fw-bold text-success">-{money(unused)}</td>
                        <td></td>
                    </tr>
                )}
            </React.Fragment>
        );
    };
    const creditCount = useMemo(() => customers.filter(c => c.credit).length, [customers]);
    const receivedCount = useMemo(() => customers.filter(c => c.received).length, [customers]);

    const customerBills = useMemo(() => (customerDetail ? buildCustomerBills(customerDetail) : []), [customerDetail]);

    // Clicking a bill number shows the bill as it prints (same lines, same A4 / thermal choice)
    const [billView, setBillView] = useState(null); // { html, title, wide }
    const openBill = (b, code = selectedCode) => {
        const printMode = localStorage.getItem('printModeV2') || 'a4';
        const args = {
            salesData: combineCustomerBillLines(b.lines),
            billNo: b.billNo || '—',
            customerName: code,
            mobile: '',
            globalLoanAmount: 0,
            paymentType: b.cashBill ? 'N' : 'Y',
            printDate: b.date ? String(b.date).slice(0, 10) : null,
        };
        setBillView({
            html: printMode === 'thermal' ? ThermalBillHTML(args) : A4BillHTML(args),
            title: `${tr('Bill', 'බිල')} ${b.billNo || tr('(not printed yet)', '(තවම මුද්‍රණය කර නැත)')} — ${code}`,
            wide: printMode !== 'thermal',
        });
    };

    const reloadCustomer = () => load(async () => setCustomerDetail((await api.get(`/accounts/customers/${encodeURIComponent(selectedCode)}`)).data));
    const availableCredit = num(customerDetail?.available_credit);
    // Bills shown on the customer page: open ones (Credit) or settled ones (Received)
    const shownCustomerBills = useMemo(
        () => customerBills.filter(b => (customerTab === 'received' ? b.fullyReceived : !b.fullyReceived)),
        [customerBills, customerTab]
    );

    // ---- Customer statement: only this page (summary + bills table), as a print-out or a PDF ----
    const esc = (v) => String(v ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const statementBody = () => {
        const open = customerBills.reduce((s, b) => s + b.balance, 0);
        const owed = Math.max(0, open - availableCredit);
        const rows = shownCustomerBills.map(b => {
            const status = b.fullyReceived ? `Settled${b.short > 0.009 ? ` (short ${money(b.short)})` : ''}` : (b.received > 0 ? 'Part paid' : 'Credit');
            const tags = [b.cashBill && 'Cash', b.loan && 'Loan entry', b.pageBill && 'Customer bill'].filter(Boolean).join(', ');
            return `<tr><td>${esc(b.date ? String(b.date).slice(0, 10) : '-')}</td><td>${esc(b.billNo || 'Not printed yet')}${tags ? ` <small>(${esc(tags)})</small>` : ''}</td>`
                + `<td class="r">${money(b.total)}</td><td class="r">${b.received ? money(b.received) : '-'}</td><td class="r">${money(b.balance)}</td><td>${esc(status)}</td></tr>`;
        }).join('');
        const tot = shownCustomerBills.reduce((a, b) => ({ t: a.t + b.total, r: a.r + num(b.received), bal: a.bal + b.balance }), { t: 0, r: 0, bal: 0 });
        return `<style>
            .cst { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; padding: 18px 22px; font-size: 13px; }
            .cst h1 { margin: 0; font-size: 22px; text-align: center; }
            .cst .sub { text-align: center; font-size: 12px; margin: 2px 0 12px; }
            .cst h2 { font-size: 16px; margin: 0 0 10px; border-bottom: 2px solid #000; padding-bottom: 6px; display: flex; justify-content: space-between; }
            .cst .sum { display: flex; gap: 12px; margin-bottom: 12px; }
            .cst .sum div { flex: 1; border: 1px solid #000; padding: 6px 10px; }
            .cst .sum span { display: block; font-size: 11px; }
            .cst .sum b { font-size: 15px; }
            .cst table { width: 100%; border-collapse: collapse; }
            .cst th, .cst td { border: 1px solid #000 !important; padding: 5px 7px !important; text-align: left; font-weight: bold !important; color: #000 !important; background: #fff !important; font-size: 13px !important; text-transform: none !important; letter-spacing: 0 !important; font-family: Arial, Helvetica, sans-serif !important; }
            .cst th { background: #e5e5e5 !important; }
            .cst .r { text-align: right !important; }
            .cst tfoot td { background: #f2f2f2 !important; }
        </style>
        <div class="cst">
            <h1>${esc(SHOP_NAME)}</h1>
            <div class="sub">${esc(SHOP_ADDRESS)} | ${esc(SHOP_PHONE)}</div>
            <h2><span>Customer: ${esc(selectedCode)} - ${customerTab === 'received' ? 'Settled bills' : 'Credit bills'}</span><span>${new Date().toLocaleDateString('en-CA')}</span></h2>
            <div class="sum">
                <div><span>Open balance</span><b>Rs. ${money(open)}</b></div>
                <div><span>Received amount (not used yet)</span><b>Rs. ${money(availableCredit)}</b></div>
                <div><span>Still owed</span><b>Rs. ${money(owed)}</b></div>
            </div>
            <table>
                <thead><tr><th>Date</th><th>Bill No</th><th class="r">Total (Rs.)</th><th class="r">Received</th><th class="r">Balance</th><th>Status</th></tr></thead>
                <tbody>${rows || '<tr><td colspan="6" style="text-align:center">No bills</td></tr>'}</tbody>
                <tfoot><tr><td colspan="2">Total</td><td class="r">${money(tot.t)}</td><td class="r">${money(tot.r)}</td><td class="r">${money(tot.bal)}</td><td></td></tr></tfoot>
            </table>
        </div>`;
    };
    const printStatement = () => printHtml(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Customer ${esc(selectedCode)}</title>
        <style>@page { size: A4; margin: 10mm; } body { margin: 0; }</style></head><body>${statementBody()}</body></html>`);
    const [pdfBusy, setPdfBusy] = useState(false);
    const downloadStatementPdf = async () => {
        setPdfBusy(true);
        // jd-paper keeps the screen theme off this temporary page
        const holder = document.createElement('div');
        holder.className = 'jd-paper';
        holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff;';
        holder.innerHTML = statementBody();
        document.body.appendChild(holder);
        try {
            const html2pdf = (await import('html2pdf.js')).default;
            await html2pdf().set({
                margin: [8, 6, 8, 6],
                filename: `Customer_${selectedCode}_${customerTab === 'received' ? 'settled' : 'credit'}_${new Date().toISOString().slice(0, 10)}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, backgroundColor: '#ffffff' },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
                pagebreak: { mode: ['css', 'legacy'], avoid: 'tr' },
            }).from(holder.firstElementChild.nextElementSibling || holder).save();
        } finally {
            document.body.removeChild(holder);
            setPdfBusy(false);
        }
    };

    const openSettle = (b) => {
        setSettleMsg({ type: '', text: '' });
        const balance = Math.round(b.balance * 100) / 100;
        const credit = Math.min(availableCredit, balance);
        setSettleForm({
            key: b.settleKey, billNo: b.billNo, date: String(b.date || '').slice(0, 10), total: b.total, balance,
            // With a received amount: the typed amount is taken from it (prefilled with what can be
            // taken); without one, the typed amount is new cash
            useCredit: credit > 0, amount: String(Math.round((credit > 0 ? credit : balance) * 100) / 100),
            received_date: new Date().toISOString().slice(0, 10), note: '', askPartial: false,
        });
    };
    useEffect(() => {
        if (!pendingSettleKey || view !== 'customer') return;
        const b = customerBills.find(x => x.settleKey === pendingSettleKey);
        if (b) { setPendingSettleKey(null); setCustomerTab('credit'); if (!b.fullyReceived) openSettle(b); }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [customerBills, pendingSettleKey, view]);

    const saveLoan = async () => {
        if (savingLoan) return;
        const code = loanForm.customer_code.trim().toUpperCase();
        const amount = Number(loanForm.amount);
        if (!code) { setLoanMsg({ type: 'error', text: tr('Enter the customer code.', 'පාරිභෝගික කේතය ඇතුළත් කරන්න.') }); return; }
        if (!Number.isFinite(amount) || amount <= 0) { setLoanMsg({ type: 'error', text: tr('Enter the loan amount.', 'ණය මුදල ඇතුළත් කරන්න.') }); return; }
        setSavingLoan(true);
        try {
            const res = await api.post('/accounts/customer-loans', {
                customer_code: code, amount, loan_date: loanForm.loan_date || today(), ref_no: loanForm.ref_no.trim() || null,
                worker_name: loanForm.worker_name.trim() || null,
            });
            setLoanForm(emptyLoan());
            setLoanMsg({ type: 'ok', text: tr(`Loan Rs. ${money(amount)} added for ${code}.`, `${code} සඳහා රු. ${money(amount)} ණය එක් කරන ලදී.`), code, key: `loan|${res.data.id}` });
            await (openCodes[code] ? refreshFolder(code) : readCustomers());
        } catch (err) {
            setLoanMsg({ type: 'error', text: apiError(err, tr('Could not save the loan.', 'ණය සුරැකීමට නොහැකි විය.')) });
        } finally {
            setSavingLoan(false);
        }
    };
    // Inside a customer: "+ New loan" row adds a loan (a credit bill) to the selected customer
    const [custLoan, setCustLoan] = useState(emptyLoan);
    const saveCustomerLoan = async () => {
        if (savingLoan) return;
        const code = String(selectedCode || '').trim().toUpperCase();
        const amount = Number(custLoan.amount);
        if (!Number.isFinite(amount) || amount <= 0) { setSettleMsg({ type: 'error', text: tr('Enter the loan amount.', 'ණය මුදල ඇතුළත් කරන්න.') }); return; }
        setSavingLoan(true);
        try {
            await api.post('/accounts/customer-loans', {
                customer_code: code, amount, loan_date: custLoan.loan_date || today(), ref_no: custLoan.ref_no.trim() || null,
                worker_name: custLoan.worker_name.trim() || null,
            });
            setCustLoan(emptyLoan());
            setSettleMsg({ type: 'ok', text: tr(`Loan Rs. ${money(amount)} added for ${code}.`, `${code} සඳහා රු. ${money(amount)} ණය එක් කරන ලදී.`) });
            reloadCustomer();
        } catch (err) {
            setSettleMsg({ type: 'error', text: apiError(err, tr('Could not save the loan.', 'ණය සුරැකීමට නොහැකි විය.')) });
        } finally {
            setSavingLoan(false);
        }
    };
    const custLoanKeyDown = (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        saveCustomerLoan();
    };
    const loanKeyDown = (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        saveLoan();
    };

    const deleteLoan = async (l) => {
        if (!window.confirm(tr(`Delete the loan of Rs. ${money(l.amount)} and its payments?`, `රු. ${money(l.amount)} ණය සහ එහි ගෙවීම් මකන්නද?`))) return;
        try {
            await api.delete(`/accounts/customer-loans/${l.id}`);
            setSettleForm(null);
            reloadCustomer();
        } catch (err) {
            setSettleMsg({ type: 'error', text: apiError(err, tr('Could not delete the loan.', 'ණය මැකිය නොහැක.')) });
        }
    };

    // The typed amount: taken from the customer's received amount (not used yet) while the box is
    // ticked; only the part above that received amount is new cash
    const settleTyped = settleForm ? Math.max(0, Number(settleForm.amount) || 0) : 0;
    const settleCreditUsed = settleForm?.useCredit ? Math.round(Math.min(availableCredit, settleTyped) * 100) / 100 : 0;
    const settleCash = Math.round((settleTyped - settleCreditUsed) * 100) / 100;

    // Full amount = bill settled. Less than the balance = ask: fully settle with it, or partial payment.
    const saveSettlement = async (e, mode = null) => {
        e?.preventDefault();
        if (!settleForm || savingSettle) return;
        const typed = settleForm.amount === '' ? 0 : Number(settleForm.amount);
        if (!Number.isFinite(typed) || typed < 0) { setSettleMsg({ type: 'error', text: tr('Enter the amount received.', 'ලැබුණු මුදල ඇතුළත් කරන්න.') }); return; }
        if (typed > settleForm.balance + 0.009) {
            setSettleMsg({ type: 'error', text: tr(`The bill balance is only Rs. ${money(settleForm.balance)}.`, `බිල් ශේෂය රු. ${money(settleForm.balance)} පමණි.`) });
            return;
        }
        const amount = settleCash; // new cash: only the part above the received amount
        const paying = typed;
        if (paying <= 0) { setSettleMsg({ type: 'error', text: tr('Enter the amount received.', 'ලැබුණු මුදල ඇතුළත් කරන්න.') }); return; }
        const isFull = paying >= settleForm.balance - 0.009;
        const left = Math.round((settleForm.balance - paying) * 100) / 100;
        if (!isFull && !mode) { setSettleForm(f => ({ ...f, askPartial: true, newBalance: String(left) })); return; }
        // Partial payment: the balance left can be changed by hand (0 = the bill is settled)
        let adjustment = 0;
        if (mode === 'partial') {
            const wanted = settleForm.newBalance === '' ? NaN : Number(settleForm.newBalance);
            if (!Number.isFinite(wanted) || wanted < 0) { setSettleMsg({ type: 'error', text: tr('Enter the balance left (0 or more).', 'ඉතිරි ශේෂය ඇතුළත් කරන්න (0 හෝ වැඩි).') }); return; }
            adjustment = Math.round((left - wanted) * 100) / 100;
            if (wanted < 0.01) { mode = 'full'; adjustment = 0; }
        }
        setSavingSettle(true);
        try {
            await api.post(`/accounts/customers/${encodeURIComponent(selectedCode)}/settlements`, {
                bill_key: settleForm.key, bill_no: settleForm.billNo, bill_date: settleForm.date || null,
                amount, credit_used: settleCreditUsed, received_date: settleForm.received_date,
                note: settleForm.note.trim() || null,
                closes_bill: isFull || mode === 'full',
                ...(adjustment ? { adjustment } : {}),
            });
            setSettleForm(null);
            setSettleMsg({
                type: 'ok',
                text: isFull || mode === 'full'
                    ? tr('Bill settled: moved to Received.', 'බිල්පත පියවා ඇත: ලැබුණු ලැයිස්තුවට ගෙන යන ලදී.')
                    : tr('Part payment saved.', 'කොටස් ගෙවීම සුරකින ලදී.'),
            });
            reloadCustomer();
        } catch (err) {
            setSettleMsg({ type: 'error', text: apiError(err, tr('Could not save the payment.', 'ගෙවීම සුරැකීමට නොහැකි විය.')) });
        } finally {
            setSavingSettle(false);
        }
    };

    // Change the balance of a part paid bill by hand (no money received)
    const saveBalance = async (b) => {
        if (!balanceEdit || savingSettle) return;
        const wanted = balanceEdit.value === '' ? NaN : Number(balanceEdit.value);
        if (!Number.isFinite(wanted) || wanted < 0) { setSettleMsg({ type: 'error', text: tr('Enter the balance left (0 or more).', 'ඉතිරි ශේෂය ඇතුළත් කරන්න (0 හෝ වැඩි).') }); return; }
        const adjustment = Math.round((b.balance - wanted) * 100) / 100;
        if (!adjustment) { setBalanceEdit(null); return; }
        setSavingSettle(true);
        try {
            await api.post(`/accounts/customers/${encodeURIComponent(selectedCode)}/settlements`, {
                bill_key: b.settleKey, bill_no: b.billNo, bill_date: String(b.date || '').slice(0, 10) || null,
                amount: 0, adjustment, received_date: new Date().toLocaleDateString('en-CA'), closes_bill: wanted < 0.01,
            });
            setBalanceEdit(null);
            setSettleForm(null); // an open Settle form would show the old balance
            setSettleMsg({ type: 'ok', text: tr(`Balance changed to Rs. ${money(wanted)}.`, `ශේෂය රු. ${money(wanted)} ලෙස වෙනස් කරන ලදී.`) });
            reloadCustomer();
        } catch (err) {
            setSettleMsg({ type: 'error', text: apiError(err, tr('Could not change the balance.', 'ශේෂය වෙනස් කිරීමට නොහැකි විය.')) });
        } finally {
            setSavingSettle(false);
        }
    };

    // Received amount without a bill: kept for the customer and used when bills are settled
    const saveReceipt = async (e) => {
        e.preventDefault();
        if (!receiptForm || savingSettle) return;
        const amount = Number(receiptForm.amount);
        if (!Number.isFinite(amount) || amount <= 0) { setSettleMsg({ type: 'error', text: tr('Enter the amount received.', 'ලැබුණු මුදල ඇතුළත් කරන්න.') }); return; }
        setSavingSettle(true);
        try {
            await api.post(`/accounts/customers/${encodeURIComponent(selectedCode)}/settlements`, {
                bill_key: null, amount, received_date: receiptForm.received_date, note: receiptForm.note.trim() || null,
            });
            setReceiptForm(null);
            setSettleMsg({ type: 'ok', text: tr('Received amount saved. It is used first when you settle a bill.', 'ලැබුණු මුදල සුරකින ලදී. බිල්පතක් පියවන විට එය මුලින්ම භාවිත වේ.') });
            reloadCustomer();
        } catch (err) {
            setSettleMsg({ type: 'error', text: apiError(err, tr('Could not save the amount.', 'මුදල සුරැකීමට නොහැකි විය.')) });
        } finally {
            setSavingSettle(false);
        }
    };

    const deleteSettlement = async (x) => {
        if (!window.confirm(num(x.amount) > 0
            ? tr(`Remove the payment of Rs. ${money(x.amount)}?`, `රු. ${money(x.amount)} ගෙවීම ඉවත් කරන්නද?`)
            : tr('Remove this balance change?', 'මෙම ශේෂ වෙනස ඉවත් කරන්නද?'))) return;
        try {
            await api.delete(`/accounts/customer-settlements/${x.id}`);
            reloadCustomer();
        } catch (err) {
            setSettleMsg({ type: 'error', text: apiError(err, tr('Could not remove the payment.', 'ගෙවීම ඉවත් කළ නොහැක.')) });
        }
    };

    // ---------- suppliers ----------
    const filteredSuppliers = useMemo(() => {
        const q = search.trim().toUpperCase();
        return q ? suppliers.filter(s => String(s.supplier_code ?? '').toUpperCase().includes(q) || String(s.full_name ?? '').toUpperCase().includes(q)) : suppliers;
    }, [suppliers, search]);

    // ---------- workers ----------
    const saveWorker = async (e) => {
        e.preventDefault();
        if (!workerForm.name.trim()) { setWorkerMsg({ type: 'error', text: tr('Enter the worker name.', 'සේවකයාගේ නම ඇතුළත් කරන්න.') }); return; }
        setSavingWorker(true);
        setWorkerMsg({ type: '', text: '' });
        const payload = {
            ...workerForm,
            name: workerForm.name.trim(),
            daily_wage: workerForm.daily_wage === '' ? 0 : num(workerForm.daily_wage),
            joined_date: workerForm.joined_date || null,
        };
        try {
            if (editingWorkerId) {
                const res = await api.put(`/accounts/workers/${editingWorkerId}`, payload);
                setWorkers(prev => prev.map(w => (w.id === editingWorkerId ? res.data : w)));
                setWorkerMsg({ type: 'success', text: tr('Worker updated.', 'සේවකයා යාවත්කාලීන විය.') });
            } else {
                const res = await api.post('/accounts/workers', payload);
                setWorkers(prev => [...prev, res.data]);
                setWorkerMsg({ type: 'success', text: tr('Worker added.', 'සේවකයා එක් කළා.') });
            }
            setWorkerForm(emptyWorker);
            setEditingWorkerId(null);
        } catch (err) {
            setWorkerMsg({ type: 'error', text: apiError(err, tr('Could not save the worker.', 'සේවකයා සුරැකිය නොහැක.')) });
        } finally {
            setSavingWorker(false);
        }
    };

    const editWorker = (w) => {
        setEditingWorkerId(w.id);
        setWorkerForm({
            name: w.name || '', phone: w.phone || '', nic: w.nic || '', address: w.address || '', job_role: w.job_role || '',
            daily_wage: num(w.daily_wage) ? String(w.daily_wage) : '', joined_date: w.joined_date || '', is_active: !!w.is_active, notes: w.notes || '',
        });
        setWorkerMsg({ type: '', text: '' });
    };

    const deleteWorker = async (w) => {
        if (!window.confirm(tr(`Delete worker ${w.name}?`, `සේවක ${w.name} මකන්නද?`))) return;
        try {
            await api.delete(`/accounts/workers/${w.id}`);
            setWorkers(prev => prev.filter(x => x.id !== w.id));
            if (editingWorkerId === w.id) { setEditingWorkerId(null); setWorkerForm(emptyWorker); }
        } catch (err) {
            setWorkerMsg({ type: 'error', text: apiError(err, tr('Could not delete the worker.', 'සේවකයා මැකිය නොහැක.')) });
        }
    };

    if (!isOpen) return null;

    const titles = {
        home: tr('Accounts', 'ගිණුම්'),
        customers: tr('Customers', 'පාරිභෝගිකයින්'),
        customer: `${tr('Customer', 'පාරිභෝගික')}: ${selectedCode}`,
        suppliers: tr('Suppliers', 'සැපයුම්කරුවන්'),
        supplier: `${tr('Supplier', 'සැපයුම්කරු')}: ${selectedCode}`,
        workers: tr('Workers', 'සේවකයින්'),
        cheques: tr('Cheques', 'චෙක්පත්'),
    };

    const searchBox = (placeholder) => (
        <input type="text" className="form-control mb-3" placeholder={placeholder} value={search}
            onChange={(e) => setSearch(e.target.value)} autoFocus
            onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                // Keep Enter inside the modal so page/browser handlers behind it don't react
                e.preventDefault();
                e.stopPropagation();
                if (!search.trim()) return;
                if (view === 'customers' && filteredCustomers.length > 0) go('customer', filteredCustomers[0].customer_code);
                if (view === 'suppliers' && filteredSuppliers.length > 0) go('supplier', filteredSuppliers[0].supplier_code);
            }} />
    );

    return (
        <div className="modal show d-block accounts-modal" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1055 }} role="dialog" aria-modal="true">
            <style>{styles}</style>
            <SupplierLineEditModal record={editingLine} sameItemRecords={editingSiblings} onClose={() => setEditingLine(null)}
                onSaved={() => load(async () => setSupplierDetail((await api.get(`/accounts/suppliers/${encodeURIComponent(selectedCode)}`)).data))} />
            {billView && (
                <PrintPreviewDialog html={billView.html} title={billView.title} wide={billView.wide}
                    onPrint={() => { printHtml(billView.html); setBillView(null); }}
                    onCancel={() => setBillView(null)} />
            )}
            <div className="modal-dialog modal-xl modal-dialog-scrollable">
                <div className="modal-content" style={{ background: '#f4f6f9' }}>
                    <div className="modal-header" style={{ background: '#1b5e20', color: '#fff' }}>
                        {view !== 'home' && (
                            <button type="button" className="btn btn-sm btn-light me-2" onClick={back}>← {tr('Back', 'ආපසු')}</button>
                        )}
                        <h5 className="modal-title mb-0">{titles[view]}</h5>
                        <button type="button" className="btn-close btn-close-white ms-auto" onClick={onClose} aria-label="Close" />
                    </div>

                    <div className="modal-body">
                        {error && <div className="alert alert-danger py-2">{error}</div>}
                        {loading && <div className="text-center text-muted py-3">{tr('Loading...', 'පූරණය වෙමින්...')}</div>}

                        {/* ---------- HOME: four options ---------- */}
                        {view === 'home' && (
                            <div className="row g-3 py-3">
                                {[
                                    ['customers', 'groups', tr('Customers', 'පාරිභෝගිකයින්'), tr('Bill details of every customer', 'සෑම පාරිභෝගිකයෙකුගේම බිල්පත් විස්තර')],
                                    ['suppliers', 'local_shipping', tr('Suppliers', 'සැපයුම්කරුවන්'), tr('Bill numbers and totals', 'බිල් අංක සහ එකතු')],
                                    ['workers', 'badge', tr('Workers', 'සේවකයින්'), tr('Add and manage workers', 'සේවකයින් එක් කිරීම සහ කළමනාකරණය')],
                                    ['cheques', 'payments', tr('Cheques', 'චෙක්පත්'), tr('Enter and view cheques', 'චෙක්පත් ඇතුළත් කිරීම සහ බැලීම')],
                                ].map(([key, icon, label, sub]) => (
                                    <div className="col-12 col-sm-6 col-lg-3" key={key}>
                                        <button type="button" className="pick-card" onClick={() => go(key)}>
                                            <i className="material-icons">{icon}</i>
                                            <div className="fs-4 fw-bold mt-2" style={{ color: '#1b5e20' }}>{label}</div>
                                            <div className="text-muted small">{sub}</div>
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* ---------- CUSTOMERS list ---------- */}
                        {view === 'customers' && !loading && (
                            <>
                                <div className="btn-group mb-2" role="group">
                                    <button type="button" className={`btn btn-sm fw-bold ${customerTab === 'credit' ? 'btn-danger' : 'btn-outline-danger'}`} onClick={() => setCustomerTab('credit')}>
                                        {tr('Credit', 'ණය')} ({creditCount})
                                    </button>
                                    <button type="button" className={`btn btn-sm fw-bold ${customerTab === 'received' ? 'btn-success' : 'btn-outline-success'}`} onClick={() => setCustomerTab('received')}>
                                        {tr('Received', 'ලැබුණු')} ({receivedCount})
                                    </button>
                                </div>
                                {searchBox(tr('Search customer code or name...', 'පාරිභෝගික කේතය හෝ නම සොයන්න...'))}
                                {loanMsg.text && (
                                    <div className={`alert alert-${loanMsg.type === 'error' ? 'danger' : 'success'} py-2 d-flex align-items-center gap-2`}>
                                        <span>{loanMsg.text}</span>
                                        {loanMsg.code && (
                                            <button type="button" className="btn btn-sm btn-success fw-bold ms-auto"
                                                onClick={() => { setPendingSettleKey(loanMsg.key); go('customer', loanMsg.code); }}>
                                                {tr('Settle now', 'දැන් පියවන්න')}
                                            </button>
                                        )}
                                    </div>
                                )}
                                <datalist id="accounts-worker-names">
                                    {workers.map(w => <option key={w.id} value={w.name} />)}
                                </datalist>
                                <datalist id="accounts-customer-codes">
                                    {customers.map(c => <option key={c.customer_code} value={c.customer_code}>{c.full_name || ''}</option>)}
                                </datalist>
                                <div className="table-responsive">
                                    <table className="table table-sm table-bordered table-hover align-middle bg-white mb-0">
                                        <thead><tr>
                                            <th>{tr('Customer Code', 'පාරිභෝගික කේතය')}</th>
                                            <th className="text-end">{customerTab === 'received' ? tr('Settled bills', 'පියවූ බිල්පත්') : tr('Open bills', 'ණය බිල්පත්')}</th>
                                            <th className="text-end">{tr('Total (Rs.)', 'එකතුව (රු.)')}</th>
                                            {customerTab === 'credit' && <th className="text-end">{tr('Balance', 'ශේෂය')}</th>}
                                            <th>{customerTab === 'received' ? tr('Last received', 'අවසන් ලැබීම') : tr('Last sale', 'අවසන් විකිණීම')}</th>
                                        </tr></thead>
                                        <tbody>
                                            {customerTab === 'credit' && (
                                                <tr style={{ background: '#fff8e1' }}>
                                                    <td>
                                                        <div className="d-flex gap-1">
                                                            <input className="form-control form-control-sm fw-bold" list="accounts-customer-codes"
                                                                placeholder={tr('+ New loan: customer code', '+ නව ණය: පාරිභෝගික කේතය')}
                                                                value={loanForm.customer_code} onKeyDown={loanKeyDown}
                                                                onChange={e => setLoanForm(f => ({ ...f, customer_code: e.target.value.toUpperCase() }))} />
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <input className="form-control form-control-sm text-end" placeholder={tr('Ref / bill no', 'යොමු / බිල් අංකය')}
                                                            value={loanForm.ref_no} onKeyDown={loanKeyDown} onChange={e => setLoanForm(f => ({ ...f, ref_no: e.target.value }))} />
                                                    </td>
                                                    <td>
                                                        <input type="number" step="any" min="0" className="form-control form-control-sm text-end" placeholder={tr('Amount', 'මුදල')}
                                                            value={loanForm.amount} onKeyDown={loanKeyDown} onChange={e => setLoanForm(f => ({ ...f, amount: e.target.value }))} />
                                                    </td>
                                                    <td>
                                                        <input className="form-control form-control-sm" list="accounts-worker-names" placeholder={tr('Worker name', 'සේවකයාගේ නම')} aria-label={tr('Worker name', 'සේවකයාගේ නම')}
                                                            value={loanForm.worker_name} onKeyDown={loanKeyDown} onChange={e => setLoanForm(f => ({ ...f, worker_name: e.target.value }))} />
                                                    </td>
                                                    <td>
                                                        <div className="d-flex gap-1">
                                                            <input type="date" className="form-control form-control-sm" value={loanForm.loan_date} onKeyDown={loanKeyDown}
                                                                onChange={e => setLoanForm(f => ({ ...f, loan_date: e.target.value }))} />
                                                            <button type="button" className="btn btn-sm btn-success fw-bold text-nowrap" disabled={savingLoan} onClick={saveLoan}>
                                                                {savingLoan ? '...' : tr('Add', 'එක් කරන්න')}
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                            {filteredCustomers.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-3">{customerTab === 'received' ? tr('No settled bills yet.', 'තවම පියවූ බිල්පත් නැත.') : tr('No customers with credit.', 'ණය ඇති පාරිභෝගිකයින් නැත.')}</td></tr>}
                                            {filteredCustomers.map(customerRow)}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}

                        {/* ---------- CUSTOMER bills (open or settled) ---------- */}
                        {view === 'customer' && customerDetail && !loading && (
                            <>
                                <datalist id="accounts-worker-names">
                                    {workers.map(w => <option key={w.id} value={w.name} />)}
                                </datalist>
                                <div className="bg-white rounded p-3 mb-3 d-flex flex-wrap align-items-center gap-4">
                                    <div><div className="small text-muted">{tr('Customer Code', 'පාරිභෝගික කේතය')}</div><div className="fw-bold fs-5">{selectedCode}</div></div>
                                    <div className="btn-group" role="group">
                                        <button type="button" className={`btn btn-sm fw-bold ${customerTab === 'credit' ? 'btn-danger' : 'btn-outline-danger'}`} onClick={() => setCustomerTab('credit')}>
                                            {tr('Credit bills', 'ණය බිල්පත්')} ({customerBills.filter(b => !b.fullyReceived).length})
                                        </button>
                                        <button type="button" className={`btn btn-sm fw-bold ${customerTab === 'received' ? 'btn-success' : 'btn-outline-success'}`} onClick={() => setCustomerTab('received')}>
                                            {tr('Settled bills', 'පියවූ බිල්පත්')} ({customerBills.filter(b => b.fullyReceived).length})
                                        </button>
                                    </div>
                                    <div className="ms-auto text-end"><div className="small text-muted">{tr('Open balance', 'ණය ශේෂය')}</div><div className="fw-bold fs-5 text-danger">Rs. {money(customerBills.reduce((s, b) => s + b.balance, 0))}</div></div>
                                    <div className="text-end">
                                        <div className="small text-muted">{tr('Received amount (not used yet)', 'ලැබුණු මුදල (තවම භාවිත නොකළ)')}</div>
                                        <div className="fw-bold fs-5 text-success">Rs. {money(availableCredit)}</div>
                                    </div>
                                    <div className="text-end"><div className="small text-muted">{tr('Still owed', 'තවම ගෙවිය යුතු')}</div><div className="fw-bold fs-4 text-danger">Rs. {money(Math.max(0, customerBills.reduce((s, b) => s + b.balance, 0) - availableCredit))}</div></div>
                                    <button type="button" className="btn btn-sm btn-outline-success fw-bold"
                                        onClick={() => { setSettleMsg({ type: '', text: '' }); setReceiptForm({ amount: '', received_date: new Date().toISOString().slice(0, 10), note: '' }); }}>
                                        + {tr('Enter received amount', 'ලැබුණු මුදල ඇතුළත් කරන්න')}
                                    </button>
                                    {/* this page only: summary + the bills table */}
                                    <button type="button" className="btn btn-sm btn-outline-light fw-bold" onClick={printStatement}>
                                        🖨️ {tr('Print', 'මුද්‍රණය')}
                                    </button>
                                    <button type="button" className="btn btn-sm btn-outline-light fw-bold" onClick={downloadStatementPdf} disabled={pdfBusy}>
                                        📄 {pdfBusy ? '...' : tr('PDF', 'PDF')}
                                    </button>
                                </div>

                                {receiptForm && (
                                    <form className="d-flex flex-wrap align-items-end gap-2 p-2 mb-3 rounded" style={{ background: '#e8f5e9' }} onSubmit={saveReceipt}>
                                        <div>
                                            <label className="small fw-bold d-block">{tr('Received date', 'ලැබුණු දිනය')}</label>
                                            <input type="date" className="form-control form-control-sm" required value={receiptForm.received_date} onChange={e => setReceiptForm(f => ({ ...f, received_date: e.target.value }))} />
                                        </div>
                                        <div>
                                            <label className="small fw-bold d-block">{tr('Amount received', 'ලැබුණු මුදල')}</label>
                                            <input type="number" step="any" min="0" className="form-control form-control-sm" required autoFocus value={receiptForm.amount} onChange={e => setReceiptForm(f => ({ ...f, amount: e.target.value }))} />
                                        </div>
                                        <div style={{ flex: '1 1 160px' }}>
                                            <label className="small fw-bold d-block">{tr('Note', 'සටහන')}</label>
                                            <input className="form-control form-control-sm" value={receiptForm.note} onChange={e => setReceiptForm(f => ({ ...f, note: e.target.value }))} placeholder={tr('Optional (cash / cheque no)', 'විකල්ප (මුදල් / චෙක් අංකය)')} />
                                        </div>
                                        <button type="submit" className="btn btn-sm btn-success fw-bold" disabled={savingSettle}>{savingSettle ? '...' : tr('Save', 'සුරකින්න')}</button>
                                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => setReceiptForm(null)}>{tr('Cancel', 'අවලංගු')}</button>
                                        <div className="w-100 small text-muted">{tr('This amount is kept for the customer and deducted first when you settle a bill.', 'මෙම මුදල පාරිභෝගිකයා සඳහා තබා බිල්පතක් පියවන විට මුලින්ම අඩු කෙරේ.')}</div>
                                    </form>
                                )}

                                {settleMsg.text && <div className={`alert alert-${settleMsg.type === 'error' ? 'danger' : 'success'} py-2`}>{settleMsg.text}</div>}

                                {/* received amounts entered without a bill */}
                                {(customerDetail.settlements || []).some(x => !x.bill_key) && (
                                    <div className="small mb-2">
                                        <b>{tr('Received amounts', 'ලැබුණු මුදල්')}:</b>{' '}
                                        {(customerDetail.settlements || []).filter(x => !x.bill_key).map(x => (
                                            <span key={x.id} className="badge bg-light text-dark border me-1">
                                                {String(x.received_date).slice(0, 10)} · Rs. {money(x.amount)}{x.note ? ` · ${x.note}` : ''}
                                                <button type="button" className="btn btn-link btn-sm text-danger p-0 ms-1" style={{ fontSize: '0.75rem' }} onClick={() => deleteSettlement(x)}>✕</button>
                                            </span>
                                        ))}
                                    </div>
                                )}

                                <div className="table-responsive">
                                    <table className="table table-sm table-bordered align-middle bg-white mb-0">
                                        <thead><tr>
                                            <th>{tr('Date', 'දිනය')}</th>
                                            <th>{tr('Bill No', 'බිල් අංකය')}</th>
                                            <th className="text-end">{tr('Total (Rs.)', 'එකතුව (රු.)')}</th>
                                            <th className="text-end">{tr('Received', 'ලැබුණු')}</th>
                                            <th className="text-end">{tr('Balance', 'ශේෂය')}</th>
                                            <th>{tr('Status', 'තත්ත්වය')}</th>
                                            <th></th>
                                        </tr></thead>
                                        <tbody>
                                            {customerTab === 'credit' && (
                                                <tr style={{ background: '#fff8e1' }}>
                                                    <td>
                                                        <input type="date" className="form-control form-control-sm" value={custLoan.loan_date} onKeyDown={custLoanKeyDown}
                                                            onChange={e => setCustLoan(f => ({ ...f, loan_date: e.target.value }))} />
                                                    </td>
                                                    <td>
                                                        <input className="form-control form-control-sm fw-bold" placeholder={tr('+ New loan: ref / bill no', '+ නව ණය: යොමු / බිල් අංකය')}
                                                            value={custLoan.ref_no} onKeyDown={custLoanKeyDown} onChange={e => setCustLoan(f => ({ ...f, ref_no: e.target.value }))} />
                                                    </td>
                                                    <td>
                                                        <input type="number" step="any" min="0" className="form-control form-control-sm text-end" placeholder={tr('Amount', 'මුදල')}
                                                            value={custLoan.amount} onKeyDown={custLoanKeyDown} onChange={e => setCustLoan(f => ({ ...f, amount: e.target.value }))} />
                                                    </td>
                                                    <td>
                                                        <input className="form-control form-control-sm" list="accounts-worker-names" placeholder={tr('Worker name', 'සේවකයාගේ නම')} aria-label={tr('Worker name', 'සේවකයාගේ නම')}
                                                            value={custLoan.worker_name} onKeyDown={custLoanKeyDown} onChange={e => setCustLoan(f => ({ ...f, worker_name: e.target.value }))} />
                                                    </td>
                                                    <td className="text-end fw-bold text-danger">{custLoan.amount ? money(custLoan.amount) : ''}</td>
                                                    <td></td>
                                                    <td>
                                                        <button type="button" className="btn btn-sm btn-success fw-bold text-nowrap" disabled={savingLoan} onClick={saveCustomerLoan}>
                                                            {savingLoan ? '...' : tr('Add', 'එක් කරන්න')}
                                                        </button>
                                                    </td>
                                                </tr>
                                            )}
                                            {shownCustomerBills.length === 0 && <tr><td colSpan={7} className="text-center text-muted py-3">{customerTab === 'received' ? tr('No settled bills.', 'පියවූ බිල්පත් නැත.') : tr('No open bills.', 'ණය බිල්පත් නැත.')}</td></tr>}
                                            {shownCustomerBills.map(b => (
                                                <React.Fragment key={b.key}>
                                                    <tr style={b.fullyReceived ? { background: '#f0fdf4' } : undefined}>
                                                        <td className="text-nowrap">{b.date ? String(b.date).slice(0, 10) : '—'}</td>
                                                        <td>
                                                            {b.lines.length > 0 ? (
                                                                <button type="button" className="btn btn-link p-0 fw-semibold align-baseline" onClick={() => openBill(b)}
                                                                    title={tr('Open this bill', 'මෙම බිල විවෘත කරන්න')}>
                                                                    {b.billNo || tr('Not printed yet', 'තවම මුද්‍රණය කර නැත')}
                                                                </button>
                                                            ) : (b.billNo || <span className="text-muted">{tr('Not printed yet', 'තවම මුද්‍රණය කර නැත')}</span>)}
                                                            {b.cashBill && <span className="badge bg-success ms-2">{tr('Cash', 'මුදල්')}</span>}
                                                            {b.loan && <span className="badge bg-warning text-dark ms-2">{tr('Loan entry', 'ණය ඇතුළත් කිරීම')}</span>}
                                                            {b.loan?.worker_name && <span className="ms-2 fw-semibold">{b.loan.worker_name}</span>}
                                                            {b.pageBill && <span className="badge bg-info text-dark ms-2">{tr('Customer bill', 'පාරිභෝගික බිල')}{b.prepaid > 0 ? ` · ${tr('paid with bill', 'බිල සමඟ ගෙවූ')} ${money(b.prepaid)}` : ''}</span>}
                                                        </td>
                                                        <td className="text-end fw-semibold">{money(b.total)}</td>
                                                        <td className="text-end text-success">{b.received ? money(b.received) : '—'}</td>
                                                        <td className={`text-end fw-bold ${b.balance > 0.009 ? 'text-danger' : 'text-success'}`}>
                                                            {balanceEdit && balanceEdit.key === b.settleKey ? (
                                                                <span className="d-inline-flex gap-1 align-items-center">
                                                                    <input type="number" step="any" min="0" autoFocus className="form-control form-control-sm text-end" style={{ width: 130 }}
                                                                        aria-label={tr('Balance', 'ශේෂය')} value={balanceEdit.value} disabled={savingSettle}
                                                                        onChange={e => setBalanceEdit(v => ({ ...v, value: e.target.value }))}
                                                                        onKeyDown={e => {
                                                                            if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); saveBalance(b); }
                                                                            if (e.key === 'Escape') { e.stopPropagation(); setBalanceEdit(null); }
                                                                        }} />
                                                                    <button type="button" className="btn btn-sm btn-success py-0 fw-bold" disabled={savingSettle} onClick={() => saveBalance(b)}>{tr('Save', 'සුරකින්න')}</button>
                                                                    <button type="button" className="btn btn-sm btn-secondary py-0" disabled={savingSettle} onClick={() => setBalanceEdit(null)}>✕</button>
                                                                </span>
                                                            ) : (
                                                                <>
                                                                    {money(b.balance)}
                                                                    {b.settleKey && !b.fullyReceived && b.settlements.length > 0 && (
                                                                        <button type="button" className="btn btn-sm btn-link p-0 ms-2" title={tr('Change the balance', 'ශේෂය වෙනස් කරන්න')}
                                                                            aria-label={tr('Change the balance', 'ශේෂය වෙනස් කරන්න')}
                                                                            onClick={() => setBalanceEdit({ key: b.settleKey, value: String(Math.round(b.balance * 100) / 100) })}>✎</button>
                                                                    )}
                                                                </>
                                                            )}
                                                        </td>
                                                        <td>
                                                            {b.fullyReceived
                                                                ? <span className="badge bg-success">{tr('Settled', 'පියවා ඇත')}{b.short > 0.009 ? ` (${tr('short', 'අඩු')} ${money(b.short)})` : ''}</span>
                                                                : b.received > 0
                                                                    ? <span className="badge bg-warning text-dark">{tr('Part paid', 'කොටසක් ගෙවූ')}</span>
                                                                    : <span className="badge bg-danger">{tr('Credit', 'ණය')}</span>}
                                                        </td>
                                                        <td className="text-end">
                                                            {b.settleKey && !b.fullyReceived && (
                                                                <button type="button" className="btn btn-sm btn-success py-0" onClick={() => openSettle(b)}>
                                                                    {tr('Settle', 'පියවන්න')}
                                                                </button>
                                                            )}
                                                            {b.loan && (
                                                                <button type="button" className="btn btn-sm btn-link text-danger p-0 ms-2" title={tr('Delete this loan', 'මෙම ණය මකන්න')} onClick={() => deleteLoan(b.loan)}>✕</button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    {settleForm?.key === b.settleKey && b.settleKey && (
                                                        <tr style={{ background: '#e8f5e9' }}>
                                                            <td colSpan={7}>
                                                                <form className="d-flex flex-wrap align-items-end gap-2" onSubmit={(e) => saveSettlement(e)}>
                                                                    <div className="w-100 small">
                                                                        {tr('Bill balance', 'බිල් ශේෂය')}: <b>Rs. {money(settleForm.balance)}</b>
                                                                        {availableCredit > 0 && (
                                                                            <label className="ms-3" style={{ cursor: 'pointer' }}>
                                                                                <input type="checkbox" className="form-check-input me-1" checked={settleForm.useCredit}
                                                                                    onChange={e => {
                                                                                        const use = e.target.checked;
                                                                                        // Ticked: prefill what can be taken from the received amount; unticked: the balance as new cash
                                                                                        const fill = use ? Math.min(availableCredit, settleForm.balance) : settleForm.balance;
                                                                                        setSettleForm(f => ({ ...f, useCredit: use, askPartial: false, amount: String(Math.round(fill * 100) / 100) }));
                                                                                    }} />
                                                                                {tr('Take it from the received amount', 'ලැබුණු මුදලෙන් අඩු කරන්න')} (<b className="text-success">Rs. {money(availableCredit)}</b>)
                                                                            </label>
                                                                        )}
                                                                    </div>
                                                                    <div>
                                                                        <label className="small fw-bold d-block">{tr('Received date', 'ලැබුණු දිනය')}</label>
                                                                        <input type="date" className="form-control form-control-sm" required value={settleForm.received_date} onChange={e => setSettleForm(f => ({ ...f, received_date: e.target.value }))} />
                                                                    </div>
                                                                    <div>
                                                                        <label className="small fw-bold d-block">{settleForm.useCredit ? tr('Amount (from received amount)', 'මුදල (ලැබුණු මුදලෙන්)') : tr('Amount received', 'ලැබුණු මුදල')}</label>
                                                                        <input type="number" step="any" min="0" className="form-control form-control-sm" autoFocus value={settleForm.amount} onChange={e => setSettleForm(f => ({ ...f, amount: e.target.value, askPartial: false }))} />
                                                                    </div>
                                                                    {settleForm.useCredit && (
                                                                        // Live: what is taken from the received amount, any new cash, and what is left
                                                                        <div className="small align-self-center" aria-live="polite">
                                                                            {tr('From received', 'ලැබුණු මුදලෙන්')}: <b className="text-success">Rs. {money(settleCreditUsed)}</b>
                                                                            {settleCash > 0 && <> · {tr('New cash', 'නව මුදල්')}: <b>Rs. {money(settleCash)}</b></>}
                                                                            <br />{tr('Received amount left', 'ඉතිරි ලැබුණු මුදල')}: <b>Rs. {money(Math.max(0, availableCredit - settleCreditUsed))}</b>
                                                                            {' · '}{tr('Bill balance left', 'ඉතිරි බිල් ශේෂය')}: <b className="text-danger">Rs. {money(Math.max(0, settleForm.balance - settleTyped))}</b>
                                                                        </div>
                                                                    )}
                                                                    <div style={{ flex: '1 1 160px' }}>
                                                                        <label className="small fw-bold d-block">{tr('Note', 'සටහන')}</label>
                                                                        <input className="form-control form-control-sm" value={settleForm.note} onChange={e => setSettleForm(f => ({ ...f, note: e.target.value }))} placeholder={tr('Optional (cash / cheque no)', 'විකල්ප (මුදල් / චෙක් අංකය)')} />
                                                                    </div>
                                                                    {!settleForm.askPartial && <button type="submit" className="btn btn-sm btn-success fw-bold" disabled={savingSettle}>{savingSettle ? '...' : tr('Save', 'සුරකින්න')}</button>}
                                                                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => setSettleForm(null)}>{tr('Cancel', 'අවලංගු')}</button>
                                                                    {settleForm.askPartial && (
                                                                        <div className="w-100 p-2 rounded border border-warning" style={{ background: '#fffbeb' }}>
                                                                            <div className="fw-bold mb-2">
                                                                                {tr(`Rs. ${money(settleTyped)} is less than the bill balance Rs. ${money(settleForm.balance)}. Do you want to fully settle this bill with this amount, or settle it partially?`,
                                                                                    `රු. ${money(settleTyped)} බිල් ශේෂය රු. ${money(settleForm.balance)} ට වඩා අඩුයි. මෙම මුදලින් බිල්පත සම්පූර්ණයෙන් පියවන්නද, නැතහොත් කොටසක් පියවන්නද?`)}
                                                                            </div>
                                                                            <div className="d-flex flex-wrap gap-2 align-items-center">
                                                                                <button type="button" className="btn btn-sm btn-success fw-bold" disabled={savingSettle} onClick={(e) => saveSettlement(e, 'full')}>
                                                                                    ✓ {tr('Fully settle (move to Received)', 'සම්පූර්ණයෙන් පියවන්න (ලැබුණු වෙත)')}
                                                                                </button>
                                                                                <button type="button" className="btn btn-sm btn-warning fw-bold" disabled={savingSettle} onClick={(e) => saveSettlement(e, 'partial')}>
                                                                                    {tr('Partial payment (keep as credit)', 'කොටස් ගෙවීම (ණය ලෙස තබන්න)')}
                                                                                </button>
                                                                                <label className="small fw-bold mb-0 ms-2" htmlFor="settle-new-balance">{tr('Balance left', 'ඉතිරි ශේෂය')}: Rs.</label>
                                                                                <input id="settle-new-balance" type="number" step="any" min="0" className="form-control form-control-sm text-end" style={{ width: 140 }}
                                                                                    title={tr('Change it if the correct balance is different', 'නිවැරදි ශේෂය වෙනස් නම් මෙය වෙනස් කරන්න')}
                                                                                    value={settleForm.newBalance} disabled={savingSettle} onChange={e => setSettleForm(f => ({ ...f, newBalance: e.target.value }))}
                                                                                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveSettlement(e, 'partial'); } }} />
                                                                            </div>
                                                                        </div>
                                                                    )}
                                                                </form>
                                                            </td>
                                                        </tr>
                                                    )}
                                                    {b.settlements.map(x => (
                                                        <tr key={`set-${x.id}`} className="small" style={{ background: '#f9fbe7' }}>
                                                            <td colSpan={3} className="ps-4 text-muted">
                                                                ↳ {num(x.amount) > 0 ? tr('Received on', 'ලැබුණු දිනය') : tr('Balance changed on', 'ශේෂය වෙනස් කළ දිනය')} {String(x.received_date).slice(0, 10)}
                                                                {num(x.adjustment) !== 0 ? ` · ${tr('balance', 'ශේෂය')} ${num(x.adjustment) > 0 ? '−' : '+'}${money(Math.abs(num(x.adjustment)))}` : ''}
                                                                {x.from_credit ? ` · ${tr('from received amount', 'ලැබුණු මුදලෙන්')}` : ''}
                                                                {x.note && !x.from_credit ? ` · ${x.note}` : ''}
                                                                {x.closes_bill ? ` · ${tr('bill closed', 'බිල්පත වසා ඇත')}` : ''}
                                                            </td>
                                                            <td className="text-end text-success">{num(x.amount) > 0 ? money(x.amount) : '—'}</td>
                                                            <td colSpan={2}></td>
                                                            <td className="text-end">
                                                                <button type="button" className="btn btn-sm btn-link text-danger p-0" title={tr('Remove this payment', 'මෙම ගෙවීම ඉවත් කරන්න')} onClick={() => deleteSettlement(x)}>✕</button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </React.Fragment>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}

                        {/* ---------- SUPPLIERS list ---------- */}
                        {view === 'suppliers' && !loading && (
                            <>
                                <div className="d-flex justify-content-end mb-2">
                                    <button type="button" className="btn btn-success fw-bold" onClick={() => { onClose(); navigate('/supplier-manual-loans'); }}>
                                        + {tr('Supplier Loans', 'සැපයුම්කරු ණය')}
                                    </button>
                                </div>
                                {searchBox(tr('Search supplier code or name...', 'සැපයුම්කරු කේතය හෝ නම සොයන්න...'))}
                                <div className="table-responsive">
                                    <table className="table table-sm table-bordered table-hover align-middle bg-white mb-0">
                                        <thead><tr>
                                            <th>{tr('Supplier Code', 'සැපයුම්කරු කේතය')}</th>
                                            <th>{tr('Name', 'නම')}</th>
                                            <th className="text-end">{tr('Bills', 'බිල්පත්')}</th>
                                            <th className="text-end">{tr('Records', 'වාර්තා')}</th>
                                            <th className="text-end">{tr('Total (Rs.)', 'එකතුව (රු.)')}</th>
                                            <th className="text-end">{tr('Bag Cost', 'මලු වියදම')}</th>
                                            <th className="text-end">{tr('Advance', 'අත්තිකාරම්')}</th>
                                            <th className="text-end">{tr('Hire', 'කුලී')}</th>
                                            <th className="text-end">{tr('Net (Rs.)', 'ශුද්ධ (රු.)')}</th>
                                            <th>{tr('Last sale', 'අවසන් විකිණීම')}</th>
                                        </tr></thead>
                                        <tbody>
                                            {filteredSuppliers.length === 0 && <tr><td colSpan={10} className="text-center text-muted py-3">{tr('No suppliers in sales or sales history.', 'විකුණුම් හෝ විකුණුම් ඉතිහාසයේ සැපයුම්කරුවන් නැත.')}</td></tr>}
                                            {filteredSuppliers.map(s => (
                                                <tr key={s.supplier_code} className="clickable" onClick={() => go('supplier', s.supplier_code)}>
                                                    <td className="fw-bold text-primary">{s.supplier_code}</td>
                                                    <td>{s.full_name || <span className="text-muted">—</span>}</td>
                                                    <td className="text-end">{s.bills}</td>
                                                    <td className="text-end">{s.records}</td>
                                                    <td className="text-end">{money(s.total)}</td>
                                                    <td className="text-end text-success">{num(s.bag_cost) ? `+${money(s.bag_cost)}` : '—'}</td>
                                                    <td className="text-end text-danger">{num(s.advance) ? `-${money(s.advance)}` : '—'}</td>
                                                    <td className="text-end text-danger">{num(s.hire) ? `-${money(s.hire)}` : '—'}</td>
                                                    <td className="text-end fw-bold">{money(s.net ?? s.total)}</td>
                                                    <td>{s.in_today ? <span className="badge bg-success">{tr('Today', 'අද')}</span> : (s.last_date || '—')}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}

                        {/* ---------- SUPPLIER bills ---------- */}
                        {view === 'supplier' && supplierDetail && !loading && (
                            <>
                                <div className="bg-white rounded p-3 mb-3 d-flex flex-wrap gap-4">
                                    <div><div className="small text-muted">{tr('Supplier Code', 'සැපයුම්කරු කේතය')}</div><div className="fw-bold fs-5">{selectedCode}</div></div>
                                    <div><div className="small text-muted">{tr('Name', 'නම')}</div><div className="fw-bold fs-5">{supplierDetail.supplier?.name || '—'}</div></div>
                                    <div className="ms-auto text-end"><div className="small text-muted">{tr('Total', 'එකතුව')}</div><div className="fw-bold fs-5">Rs. {money((supplierDetail.bills || []).reduce((s, b) => s + num(b.total), 0))}</div></div>
                                    <div className="text-end"><div className="small text-muted">{tr('Bag Cost', 'මලු වියදම')}</div><div className="fw-bold fs-5 text-success">+{money((supplierDetail.bills || []).reduce((s, b) => s + num(b.bag_cost), 0))}</div></div>
                                    <div className="text-end"><div className="small text-muted">{tr('Advance + Hire', 'අත්තිකාරම් + කුලී')}</div><div className="fw-bold fs-5 text-danger">-{money((supplierDetail.bills || []).reduce((s, b) => s + num(b.advance) + num(b.hire), 0))}</div></div>
                                    <div className="text-end"><div className="small text-muted">{tr('Net Total', 'ශුද්ධ එකතුව')}</div><div className="fw-bold fs-4 text-success">Rs. {money((supplierDetail.bills || []).reduce((s, b) => s + num(b.net ?? b.total), 0))}</div></div>
                                </div>
                                <div className="table-responsive">
                                    <table className="table table-sm table-bordered align-middle bg-white mb-0">
                                        <thead><tr>
                                            <th>{tr('Date', 'දිනය')}</th>
                                            <th>{tr('Bill No', 'බිල් අංකය')}</th>
                                            <th>{tr('Status', 'තත්ත්වය')}</th>
                                            <th className="text-end">{tr('Records', 'වාර්තා')}</th>
                                            <th className="text-end">{tr('Bags', 'මලු')}</th>
                                            <th className="text-end">{tr('Weight (kg)', 'බර (kg)')}</th>
                                            <th className="text-end">{tr('Bill Total (Rs.)', 'බිල් එකතුව (රු.)')}</th>
                                            <th className="text-end">{tr('Bag Cost', 'මලු වියදම')}</th>
                                            <th className="text-end">{tr('Advance', 'අත්තිකාරම්')}</th>
                                            <th className="text-end">{tr('Hire', 'කුලී')}</th>
                                            <th className="text-end">{tr('Net (Rs.)', 'ශුද්ධ (රු.)')}</th>
                                        </tr></thead>
                                        <tbody>
                                            {(supplierDetail.bills || []).length === 0 && <tr><td colSpan={11} className="text-center text-muted py-3">{tr('No records.', 'වාර්තා නොමැත.')}</td></tr>}
                                            {(supplierDetail.bills || []).map(b => {
                                                const key = b.bill_no || 'unprinted';
                                                const isOpenRow = !!openBills[key];
                                                return (
                                                    <React.Fragment key={key}>
                                                        <tr className="clickable" onClick={() => setOpenBills(prev => ({ ...prev, [key]: !prev[key] }))} title={tr('Click to see the lines', 'පේළි බැලීමට ක්ලික් කරන්න')}>
                                                            <td className="text-nowrap">{b.date ? String(b.date).slice(0, 10) : '—'}</td>
                                                            <td className="fw-bold">{isOpenRow ? '▾' : '▸'} {b.bill_no || tr('Not printed yet', 'තවම මුද්‍රණය කර නැත')}</td>
                                                            <td><span className={`badge ${b.printed ? 'bg-success' : 'bg-warning text-dark'}`}>{b.printed ? tr('Printed', 'මුද්‍රිත') : tr('Unprinted', 'මුද්‍රණය නොකළ')}</span></td>
                                                            <td className="text-end">{b.records}</td>
                                                            <td className="text-end">{b.packs}</td>
                                                            <td className="text-end">{kg(b.weight)}</td>
                                                            <td className="text-end">{money(b.total)}</td>
                                                            <td className="text-end text-success">{num(b.bag_cost) ? `+${money(b.bag_cost)}` : '—'}</td>
                                                            <td className="text-end text-danger">{num(b.advance) ? `-${money(b.advance)}` : '—'}</td>
                                                            <td className="text-end text-danger">{num(b.hire) ? `-${money(b.hire)}` : '—'}</td>
                                                            <td className="text-end fw-bold">{money(b.net ?? b.total)}</td>
                                                        </tr>
                                                        {isOpenRow && (
                                                            <tr><td colSpan={11} className="p-0">
                                                                <table className="table table-sm mb-0" style={{ background: '#f9fbe7' }}>
                                                                    <tbody>
                                                                        {b.lines.map(l => (
                                                                            <tr key={`${l.source || ''}-${l.id}`}>
                                                                                <td className="ps-4 text-nowrap">{l.Date ? String(l.Date).slice(0, 10) : '—'}</td>
                                                                                <td>{l.item_name}</td>
                                                                                <td>{tr('Customer', 'පාරිභෝගික')}: {l.customer_code}</td>
                                                                                <td className="text-end">{kg(l.SupplierWeight ?? l.weight)} kg</td>
                                                                                <td className="text-end">× {money(l.SupplierPricePerKg)}</td>
                                                                                <td className="text-end">{num(l.packs)} {tr('bags', 'මලු')}</td>
                                                                                <td className="text-end fw-semibold">{money(l.SupplierTotal)}</td>
                                                                                <td className="text-end" style={{ width: 50 }}>
                                                                                    <button type="button" className="btn btn-sm btn-outline-primary py-0" title={tr('Edit supplier weight / price', 'සැපයුම්කරු බර / මිල සංස්කරණය')}
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            const itemKey = (r) => String(r.item_code || r.item_name || '').toUpperCase();
                                                                                            setEditingSiblings(b.lines.filter((r) => itemKey(r) === itemKey(l)));
                                                                                            setEditingLine(l);
                                                                                        }}>✏️</button>
                                                                                </td>
                                                                            </tr>
                                                                        ))}
                                                                    </tbody>
                                                                </table>
                                                            </td></tr>
                                                        )}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}

                        {/* ---------- CHEQUES ---------- */}
                        {view === 'cheques' && <ChequesPanel />}

                        {/* ---------- WORKERS ---------- */}
                        {view === 'workers' && (
                            <div className="row g-3">
                                <div className="col-12 col-lg-5">
                                    <form className="bg-white rounded p-3" onSubmit={saveWorker}>
                                        <h6 className="fw-bold mb-3" style={{ color: '#1b5e20' }}>
                                            {editingWorkerId ? tr('Edit worker', 'සේවකයා සංස්කරණය') : tr('Add a worker', 'සේවකයෙකු එක් කරන්න')}
                                        </h6>
                                        {workerMsg.text && <div className={`alert py-2 ${workerMsg.type === 'success' ? 'alert-success' : 'alert-danger'}`}>{workerMsg.text}</div>}
                                        <div className="row g-2">
                                            <div className="col-12"><label className="form-label small mb-1">{tr('Name', 'නම')} *</label>
                                                <input className="form-control form-control-sm" maxLength={255} value={workerForm.name} onChange={e => setWorkerForm({ ...workerForm, name: e.target.value })} autoFocus /></div>
                                            <div className="col-6"><label className="form-label small mb-1">{tr('Phone', 'දුරකථන')}</label>
                                                <input className="form-control form-control-sm" maxLength={20} value={workerForm.phone} onChange={e => setWorkerForm({ ...workerForm, phone: e.target.value })} /></div>
                                            <div className="col-6"><label className="form-label small mb-1">{tr('NIC', 'හැඳුනුම්පත')}</label>
                                                <input className="form-control form-control-sm" maxLength={20} value={workerForm.nic} onChange={e => setWorkerForm({ ...workerForm, nic: e.target.value })} /></div>
                                            <div className="col-6"><label className="form-label small mb-1">{tr('Job / Role', 'රැකියාව')}</label>
                                                <input className="form-control form-control-sm" maxLength={100} value={workerForm.job_role} onChange={e => setWorkerForm({ ...workerForm, job_role: e.target.value })} placeholder={tr('e.g. Loader', 'උදා: පැටවීම්')} /></div>
                                            <div className="col-6"><label className="form-label small mb-1">{tr('Daily wage (Rs.)', 'දෛනික වැටුප (රු.)')}</label>
                                                <input type="number" min="0" step="any" className="form-control form-control-sm" value={workerForm.daily_wage} onChange={e => setWorkerForm({ ...workerForm, daily_wage: e.target.value })} /></div>
                                            <div className="col-6"><label className="form-label small mb-1">{tr('Joined date', 'බැඳුණු දිනය')}</label>
                                                <input type="date" className="form-control form-control-sm" value={workerForm.joined_date} onChange={e => setWorkerForm({ ...workerForm, joined_date: e.target.value })} /></div>
                                            <div className="col-6 d-flex align-items-end">
                                                <div className="form-check mb-1">
                                                    <input id="workerActive" type="checkbox" className="form-check-input" checked={workerForm.is_active} onChange={e => setWorkerForm({ ...workerForm, is_active: e.target.checked })} />
                                                    <label htmlFor="workerActive" className="form-check-label small">{tr('Active', 'සක්‍රිය')}</label>
                                                </div>
                                            </div>
                                            <div className="col-12"><label className="form-label small mb-1">{tr('Address', 'ලිපිනය')}</label>
                                                <input className="form-control form-control-sm" maxLength={500} value={workerForm.address} onChange={e => setWorkerForm({ ...workerForm, address: e.target.value })} /></div>
                                            <div className="col-12"><label className="form-label small mb-1">{tr('Notes', 'සටහන්')}</label>
                                                <textarea className="form-control form-control-sm" rows={2} maxLength={2000} value={workerForm.notes} onChange={e => setWorkerForm({ ...workerForm, notes: e.target.value })} /></div>
                                        </div>
                                        <div className="d-flex gap-2 justify-content-end mt-3">
                                            {editingWorkerId && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { setEditingWorkerId(null); setWorkerForm(emptyWorker); setWorkerMsg({ type: '', text: '' }); }}>{tr('Cancel', 'අවලංගු')}</button>}
                                            <button type="submit" className="btn btn-sm btn-success fw-bold" disabled={savingWorker}>
                                                {savingWorker ? tr('Saving...', 'සුරකිමින්...') : editingWorkerId ? tr('Update Worker', 'සේවකයා යාවත්කාලීන') : tr('Add Worker', 'සේවකයා එක් කරන්න')}
                                            </button>
                                        </div>
                                    </form>
                                </div>
                                <div className="col-12 col-lg-7">
                                    <div className="table-responsive">
                                        <table className="table table-sm table-bordered align-middle bg-white mb-0">
                                            <thead><tr>
                                                <th>{tr('Name', 'නම')}</th><th>{tr('Phone', 'දුරකථන')}</th><th>{tr('Role', 'රැකියාව')}</th>
                                                <th className="text-end">{tr('Daily wage', 'දෛනික වැටුප')}</th><th>{tr('Status', 'තත්ත්වය')}</th><th></th>
                                            </tr></thead>
                                            <tbody>
                                                {!loading && workers.length === 0 && <tr><td colSpan={6} className="text-center text-muted py-3">{tr('No workers yet. Add one on the left.', 'තවම සේවකයින් නැත. වම් පසින් එක් කරන්න.')}</td></tr>}
                                                {workers.map(w => (
                                                    <tr key={w.id} className={editingWorkerId === w.id ? 'table-warning' : ''}>
                                                        <td className="fw-semibold">{w.name}{w.nic && <div className="small text-muted">{w.nic}</div>}</td>
                                                        <td>{w.phone || '—'}</td>
                                                        <td>{w.job_role || '—'}</td>
                                                        <td className="text-end">{money(w.daily_wage)}</td>
                                                        <td><span className={`badge ${w.is_active ? 'bg-success' : 'bg-secondary'}`}>{w.is_active ? tr('Active', 'සක්‍රිය') : tr('Inactive', 'අක්‍රිය')}</span></td>
                                                        <td className="text-nowrap">
                                                            <button type="button" className="btn btn-link btn-sm p-0 me-2" onClick={() => editWorker(w)} title={tr('Edit', 'සංස්කරණය')}><i className="material-icons" style={{ fontSize: 18 }}>edit</i></button>
                                                            <button type="button" className="btn btn-link btn-sm p-0 text-danger" onClick={() => deleteWorker(w)} title={tr('Delete', 'මකන්න')}><i className="material-icons" style={{ fontSize: 18 }}>delete</i></button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
