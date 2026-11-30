import React, { useEffect, useMemo, useState } from 'react';
import Select from 'react-select';
import api from '../../api';
import { STORAGE_URL } from '../../config/paths';
import { tr } from '../../i18n/language';
import './SupplierReportDialog.css';

// Supplier Report (Farmer Report button): type or pick a supplier code, then the full report.
// Bills and net amounts are the same as Accounts > Suppliers (today's sales + sales history).

const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
};
const money = (v) => num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (v) => num(v).toLocaleString('en-US', { maximumFractionDigits: 3 });
const rs = (v) => `${num(v) < 0 ? '-' : ''}${tr('Rs.', 'රු.')} ${money(Math.abs(num(v)))}`;
const minus = (v) => (num(v) ? `-${money(v)}` : '—');
const day = (v) => (v ? String(v).slice(0, 10) : '—');
const sum = (rows, key) => rows.reduce((s, r) => s + num(r[key]), 0);
const lineWeight = (l) => num(l.SupplierWeight ?? l.weight);

const TOP_ITEMS = 8;

const selectStyles = {
    control: (base, state) => ({
        ...base, minHeight: 48, borderRadius: 10, backgroundColor: '#fff',
        borderColor: state.isFocused ? '#1b7a3d' : '#b9c8be',
        boxShadow: state.isFocused ? '0 0 0 3px rgba(27,122,61,.2)' : 'none',
        '&:hover': { borderColor: '#1b7a3d' },
    }),
    input: (base) => ({ ...base, color: '#17271d', textTransform: 'uppercase' }),
    singleValue: (base) => ({ ...base, color: '#17271d', fontWeight: 700 }),
    placeholder: (base) => ({ ...base, color: '#56675c' }),
    menuPortal: (base) => ({ ...base, zIndex: 12500 }),
    menu: (base) => ({ ...base, backgroundColor: '#fff', textAlign: 'left' }),
    option: (base, state) => ({
        ...base, cursor: 'pointer',
        color: state.isSelected ? '#fff' : '#17271d',
        backgroundColor: state.isSelected ? '#1b7a3d' : state.isFocused ? '#e2f1e7' : '#fff',
    }),
};

/** Suppliers matching what was typed: exact code first, then codes starting with it, then the rest. */
const matchSuppliers = (options, typed) => {
    const q = typed.trim().toUpperCase();
    if (!q) return options;
    const rank = (o) => {
        if (o.value === q) return 0;
        if (o.value.startsWith(q)) return 1;
        if (o.value.includes(q)) return 2;
        return o.name.toUpperCase().includes(q) ? 3 : 4;
    };
    return options.map((o) => [rank(o), o]).filter(([r]) => r < 4).sort((a, b) => a[0] - b[0]).map(([, o]) => o);
};

/** Table with a header, an empty message and an optional totals row. columns: [label, right aligned] */
function ReportTable({ columns, rows, empty, children, footer }) {
    if (rows.length === 0) return <div className="srd-empty">{empty}</div>;
    return (
        <div className="srd-table-wrap">
            <table className="srd-table">
                <thead><tr>{columns.map(([label, right]) => <th key={label} className={right ? 'r' : ''}>{label}</th>)}</tr></thead>
                <tbody>{children}</tbody>
                {footer && <tfoot><tr>{footer}</tr></tfoot>}
            </table>
        </div>
    );
}

function BillsTab({ bills, lines }) {
    const [open, setOpen] = useState(null);
    return (
        <ReportTable rows={bills} empty={tr('No sales for this supplier yet.', 'මෙම සැපයුම්කරු සඳහා තවම විකුණුම් නැත.')}
            columns={[
                [tr('Bill No', 'බිල් අංකය')], [tr('Date', 'දිනය')], [tr('Status', 'තත්ත්වය')],
                [tr('Bags', 'මලු'), true], [tr('Weight (kg)', 'බර (kg)'), true], [tr('Bill Total', 'බිල් එකතුව'), true],
                [tr('Bag Cost', 'මලු වියදම'), true], [tr('Advance', 'අත්තිකාරම්'), true], [tr('Hire', 'කුලී'), true], [tr('Net (Rs.)', 'ශුද්ධ (රු.)'), true],
            ]}
            footer={<>
                <td colSpan={3}>{tr('Total', 'එකතුව')}</td>
                <td className="r">{qty(sum(bills, 'packs'))}</td><td className="r">{qty(sum(bills, 'weight'))}</td>
                <td className="r">{money(sum(bills, 'total'))}</td><td className="r">{money(sum(bills, 'bag_cost'))}</td>
                <td className="r minus">{minus(sum(bills, 'advance'))}</td><td className="r minus">{minus(sum(bills, 'hire'))}</td>
                <td className="r">{money(sum(bills, 'net'))}</td>
            </>}>
            {bills.map((b) => {
                const key = String(b.bill_no ?? '');
                const isOpen = open === key;
                return (
                    <React.Fragment key={key}>
                        <tr>
                            <td>
                                <button type="button" className="srd-open" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                                    {isOpen ? '▾' : '▸'} {b.bill_no || tr('Not printed yet', 'තවම මුද්‍රණය කර නැත')}
                                </button>
                            </td>
                            <td>{day(b.date)}</td>
                            <td><span className={`srd-badge ${b.printed ? '' : 'wait'}`}>{b.printed ? tr('Printed', 'මුද්‍රිත') : tr('Unprinted', 'මුද්‍රණය නොකළ')}</span></td>
                            <td className="r">{qty(b.packs)}</td><td className="r">{qty(b.weight)}</td><td className="r">{money(b.total)}</td>
                            <td className="r">{money(b.bag_cost)}</td><td className="r minus">{minus(b.advance)}</td><td className="r minus">{minus(b.hire)}</td>
                            <td className="r"><b>{money(b.net)}</b></td>
                        </tr>
                        {isOpen && (
                            <tr className="lines"><td colSpan={10}>
                                <table className="srd-table">
                                    <thead><tr>
                                        <th>{tr('Date', 'දිනය')}</th><th>{tr('Item', 'අයිතමය')}</th><th>{tr('Customer', 'පාරිභෝගික')}</th>
                                        <th className="r">{tr('Bags', 'මලු')}</th><th className="r">{tr('Weight (kg)', 'බර (kg)')}</th>
                                        <th className="r">{tr('Price', 'මිල')}</th><th className="r">{tr('Total', 'එකතුව')}</th>
                                    </tr></thead>
                                    <tbody>
                                        {lines.filter((l) => String(l.supplier_bill_no || '') === key).map((l) => (
                                            <tr key={`${l.source}-${l.id}`}>
                                                <td>{day(l.Date)}</td><td><b>{l.item_name || l.item_code}</b></td><td>{l.customer_code}</td>
                                                <td className="r">{qty(l.packs)}</td><td className="r">{qty(lineWeight(l))}</td>
                                                <td className="r">{money(l.SupplierPricePerKg)}</td><td className="r">{money(l.SupplierTotal)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </td></tr>
                        )}
                    </React.Fragment>
                );
            })}
        </ReportTable>
    );
}

function ItemsTab({ items }) {
    const total = sum(items, 'value');
    return (
        <ReportTable rows={items} empty={tr('No items yet.', 'තවම අයිතම නැත.')}
            columns={[
                [tr('Item', 'අයිතමය')], [tr('Records', 'වාර්තා'), true], [tr('Bags', 'මලු'), true], [tr('Weight (kg)', 'බර (kg)'), true],
                [tr('Average price / kg', 'සාමාන්‍ය මිල / kg'), true], [tr('Value (Rs.)', 'අගය (රු.)'), true], [tr('Share', 'කොටස'), true],
            ]}
            footer={<>
                <td>{tr('Total', 'එකතුව')}</td><td className="r">{qty(sum(items, 'records'))}</td><td className="r">{qty(sum(items, 'packs'))}</td>
                <td className="r">{qty(sum(items, 'weight'))}</td><td></td><td className="r">{money(total)}</td><td></td>
            </>}>
            {items.map((i) => (
                <tr key={i.name}>
                    <td><b>{i.name}</b></td><td className="r">{i.records}</td><td className="r">{qty(i.packs)}</td><td className="r">{qty(i.weight)}</td>
                    <td className="r">{i.weight ? money(i.value / i.weight) : '—'}</td><td className="r">{money(i.value)}</td>
                    <td className="r">{total ? ((i.value / total) * 100).toFixed(1) : '0.0'}%</td>
                </tr>
            ))}
        </ReportTable>
    );
}

function PaymentsTab({ payments }) {
    return (
        <ReportTable rows={payments} empty={tr('No payments saved for this supplier.', 'මෙම සැපයුම්කරු සඳහා ගෙවීම් නැත.')}
            columns={[
                [tr('Date', 'දිනය')], [tr('Bill No', 'බිල් අංකය')], [tr('Method', 'ක්‍රමය')], [tr('Details', 'විස්තර')],
                [tr('Paid (Rs.)', 'ගෙවූ (රු.)'), true], [tr('Remaining (Rs.)', 'ඉතිරි (රු.)'), true],
            ]}
            footer={<><td colSpan={4}>{tr('Total', 'එකතුව')}</td><td className="r">{money(sum(payments, 'loan_amount'))}</td><td className="r">{money(sum(payments, 'total_amount'))}</td></>}>
            {payments.map((p) => (
                <tr key={p.id}>
                    <td>{day(p.created_at)}</td><td><b>{p.bill_no || '—'}</b></td><td>{p.type || '—'}</td>
                    <td className="wrap">{[p.bank_name, p.cheque_no, p.realized_date && day(p.realized_date), p.notes].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="r">{money(p.loan_amount)}</td><td className="r">{money(p.total_amount)}</td>
                </tr>
            ))}
        </ReportTable>
    );
}

function LoansTab({ farmerLoans, manualLoans }) {
    if (farmerLoans.length + manualLoans.length === 0) {
        return <div className="srd-empty">{tr('No loans for this supplier.', 'මෙම සැපයුම්කරු සඳහා ණය නැත.')}</div>;
    }
    return (
        <>
            {farmerLoans.length > 0 && <>
                <h2 className="srd-pad">{tr('Give / Take Loans', 'ණය දීම/ගැනීම')}</h2>
                <ReportTable rows={farmerLoans} columns={[
                    [tr('Date', 'දිනය')], [tr('Type', 'වර්ගය')], [tr('Bill No', 'බිල් අංකය')], [tr('Description', 'විස්තරය')],
                    [tr('Method', 'ක්‍රමය')], [tr('Amount (Rs.)', 'මුදල (රු.)'), true],
                ]}>
                    {farmerLoans.map((l) => (
                        <tr key={l.id}>
                            <td>{day(l.date)}</td>
                            <td><span className={`srd-badge ${l.given ? 'out' : ''}`}>{l.given ? tr('Loan given', 'දුන් ණය') : tr('Paid back', 'ආපසු ගෙවූ')}</span></td>
                            <td>{l.bill_no || '—'}</td><td className="wrap">{l.description || '—'}</td>
                            <td>{[l.method, l.bank, l.cheque_no].filter(Boolean).join(' · ') || '—'}</td>
                            <td className="r"><b>{money(l.amount)}</b></td>
                        </tr>
                    ))}
                </ReportTable>
            </>}
            {manualLoans.length > 0 && <>
                <h2 className="srd-pad">{tr('Supplier Loans', 'සැපයුම්කරු ණය')}</h2>
                <ReportTable rows={manualLoans} columns={[
                    [tr('Date', 'දිනය')], [tr('Bill No', 'බිල් අංකය')], [tr('Status', 'තත්ත්වය')],
                    [tr('Loan (Rs.)', 'ණය (රු.)'), true], [tr('Received (Rs.)', 'ලැබුණු (රු.)'), true], [tr('Balance (Rs.)', 'ශේෂය (රු.)'), true],
                ]}>
                    {manualLoans.map((l) => (
                        <tr key={l.id}>
                            <td>{day(l.date)}</td><td>{l.bill_no || '—'}</td>
                            <td><span className={`srd-badge ${l.settled ? '' : 'wait'}`}>{l.settled ? tr('Settled', 'පියවූ') : tr('To settle', 'පියවීමට ඇති')}</span></td>
                            <td className="r">{money(l.amount)}</td><td className="r">{money(l.received)}</td><td className="r"><b>{money(l.balance)}</b></td>
                        </tr>
                    ))}
                </ReportTable>
            </>}
        </>
    );
}

function NewBillsTab({ bills }) {
    return (
        <ReportTable rows={bills} empty={tr('No New Supplier Bills.', 'නව සැපයුම්කරු බිල්පත් නැත.')}
            columns={[
                [tr('Bill No', 'බිල් අංකය')], [tr('Date', 'දිනය')], [tr('Status', 'තත්ත්වය')], [tr('Type', 'වර්ගය')], [tr('Weight (kg)', 'බර (kg)'), true],
                [tr('Gross', 'දළ එකතුව'), true], [tr('Commission', 'කොමිස්'), true], [tr('Deductions', 'අඩු කිරීම්'), true],
                [tr('Bag Cost', 'මලු වියදම'), true], [tr('Total (Rs.)', 'එකතුව (රු.)'), true], [tr('Paid (Rs.)', 'ගෙවූ (රු.)'), true],
            ]}
            footer={<>
                <td colSpan={4}>{tr('Total', 'එකතුව')}</td><td className="r">{qty(sum(bills, 'weight'))}</td><td className="r">{money(sum(bills, 'gross'))}</td>
                <td className="r minus">{minus(sum(bills, 'commission'))}</td><td className="r minus">{minus(sum(bills, 'deductions'))}</td>
                <td className="r">{money(sum(bills, 'bag_cost'))}</td><td className="r">{money(sum(bills, 'total'))}</td><td className="r">{money(sum(bills, 'paid'))}</td>
            </>}>
            {bills.map((b) => (
                <tr key={b.key}>
                    <td><b>{b.bill_no || '—'}</b></td><td>{day(b.date)}</td>
                    <td><span className={`srd-badge ${b.printed ? '' : 'wait'}`}>{b.printed ? tr('Printed', 'මුද්‍රිත') : tr('Unprinted', 'මුද්‍රණය නොකළ')}</span></td>
                    <td>{b.payment_type === 'cash' ? tr('Cash', 'මුදල්') : tr('Credit', 'ණය')}</td>
                    <td className="r">{qty(b.weight)}</td><td className="r">{money(b.gross)}</td>
                    <td className="r minus">{minus(b.commission)}</td><td className="r minus">{minus(b.deductions)}</td>
                    <td className="r">{money(b.bag_cost)}</td><td className="r"><b>{money(b.total)}</b></td><td className="r">{money(b.paid)}</td>
                </tr>
            ))}
        </ReportTable>
    );
}

function Report({ data, onBack, onClose }) {
    const { profile, bills, sales, loans: payments, new_bills: newBills, farmer_loans: farmerLoans, manual_loans: manualLoans } = data;
    const [tab, setTab] = useState(bills.length === 0 && newBills.length > 0 ? 'new' : 'bills');
    const [photoFailed, setPhotoFailed] = useState(false);

    // Unprinted first, then the newest bill
    const sortedBills = useMemo(() => [...bills].sort((a, b) => (a.bill_no !== null) - (b.bill_no !== null)
        || String(b.date || '').localeCompare(String(a.date || ''))), [bills]);

    const items = useMemo(() => {
        const map = new Map();
        sales.forEach((l) => {
            const name = l.item_name || l.item_code || '—';
            const i = map.get(name) || { name, records: 0, packs: 0, weight: 0, value: 0 };
            i.records += 1;
            i.packs += num(l.packs);
            i.weight += lineWeight(l);
            i.value += num(l.SupplierTotal);
            map.set(name, i);
        });
        return [...map.values()].sort((a, b) => b.value - a.value);
    }, [sales]);

    const total = sum(bills, 'total');
    const topItems = items.filter((i) => i.value > 0).slice(0, TOP_ITEMS);
    const given = sum(farmerLoans.filter((l) => l.given), 'amount');
    const repaid = sum(farmerLoans.filter((l) => !l.given), 'amount');
    const photo = profile.profile_pic && !photoFailed
        ? (profile.profile_pic.startsWith('http') ? profile.profile_pic : `${STORAGE_URL}/${profile.profile_pic}`)
        : null;

    const tabs = [
        ['bills', tr('Bills', 'බිල්පත්'), bills.length],
        ['items', tr('Items', 'අයිතම'), items.length],
        ['payments', tr('Payments', 'ගෙවීම්'), payments.length],
        ['loans', tr('Loans', 'ණය'), farmerLoans.length + manualLoans.length],
        ['new', tr('New Supplier Bills', 'නව සැපයුම්කරු බිල්පත්'), newBills.length],
    ];

    return (
        <div className="srd-report" role="dialog" aria-modal="true" aria-label={tr('Supplier Report', 'සැපයුම්කරු වාර්තාව')}>
            <header className="srd-head">
                <div className="srd-wrap">
                    {photo
                        ? <img className="srd-avatar" src={photo} alt={profile.name} onError={() => setPhotoFailed(true)} />
                        : <div className="srd-avatar" aria-hidden="true">{profile.code.slice(0, 2)}</div>}
                    <div className="srd-who">
                        <h1>{profile.name || profile.code}</h1>
                        <div className="srd-facts">
                            <span>{tr('Supplier Code', 'සැපයුම්කරු කේතය')}: <b>{profile.code}</b></span>
                            {profile.telephone_no && <span>{tr('Phone', 'දුරකථනය')}: <b>{profile.telephone_no}</b></span>}
                            {profile.address && <span>{tr('Address', 'ලිපිනය')}: <b>{profile.address}</b></span>}
                            {sales.length > 0 && <span>{tr('Last sale', 'අවසන් විකිණීම')}: <b>{day(sales[0].Date)}</b></span>}
                        </div>
                    </div>
                    <div className="srd-head-actions">
                        <button type="button" className="srd-btn" onClick={onBack}>{tr('Change supplier', 'සැපයුම්කරු වෙනස් කරන්න')}</button>
                        <button type="button" className="srd-btn" onClick={onClose}>✕ {tr('Close', 'වසන්න')}</button>
                    </div>
                </div>
            </header>

            <main className="srd-wrap srd-body">
                <section className="srd-card srd-sums">
                    <div className="srd-sum">
                        <span>{tr('Bill total', 'බිල් එකතුව')}</span><strong>{rs(total)}</strong>
                        <small>{qty(sum(bills, 'weight'))} kg · {qty(sum(bills, 'packs'))} {tr('bags', 'මලු')}</small>
                    </div>
                    <div className="srd-sum">
                        <span>{tr('Bag cost added', 'එකතු කළ මලු වියදම')}</span><strong>{rs(sum(bills, 'bag_cost'))}</strong>
                        <small>{tr('No bag cost for BOX items', 'BOX අයිතම සඳහා මලු වියදම නැත')}</small>
                    </div>
                    <div className="srd-sum">
                        <span>{tr('Advance + hire taken off', 'අඩු කළ අත්තිකාරම් + කුලී')}</span><strong>{rs(-(sum(bills, 'advance') + sum(bills, 'hire')))}</strong>
                        <small>{tr('Advance', 'අත්තිකාරම්')} {money(sum(bills, 'advance'))} · {tr('Hire', 'කුලී')} {money(sum(bills, 'hire'))}</small>
                    </div>
                    <div className="srd-sum net">
                        <span>{tr('Net total', 'ශුද්ධ එකතුව')}</span><strong>{rs(sum(bills, 'net'))}</strong>
                        <small>{tr('Before payments and loans', 'ගෙවීම් සහ ණය වලට පෙර')}</small>
                    </div>
                </section>

                <div className="srd-grid">
                    <section className="srd-card srd-pad">
                        <h2>{tr('Value by item (Rs.)', 'අයිතම අනුව අගය (රු.)')}</h2>
                        <p className="srd-sub">
                            {items.length > topItems.length && topItems.length === TOP_ITEMS
                                ? tr(`Top ${TOP_ITEMS} of ${items.length} items. The Items tab lists them all.`, `අයිතම ${items.length} න් ඉහළම ${TOP_ITEMS}. සියල්ල "අයිතම" තුළ ඇත.`)
                                : tr('Everything this supplier brought.', 'මෙම සැපයුම්කරු ගෙනා සියල්ල.')}
                        </p>
                        {topItems.length === 0 && <div className="srd-empty">{tr('No sales for this supplier yet.', 'මෙම සැපයුම්කරු සඳහා තවම විකුණුම් නැත.')}</div>}
                        {topItems.map((i) => (
                            <div className="srd-bar" key={i.name} tabIndex={0} aria-label={`${i.name}: ${rs(i.value)}, ${qty(i.weight)} kg`}>
                                <span className="srd-bar-name">{i.name}</span>
                                <div className="srd-bar-track">
                                    <div className="srd-bar-fill" style={{ width: `${(i.value / topItems[0].value) * 100}%` }} />
                                    <span className="srd-bar-value">{money(i.value)}</span>
                                </div>
                                <span className="srd-tip">
                                    <b>{i.name}</b> · {qty(i.weight)} kg · {qty(i.packs)} {tr('bags', 'මලු')} · {((i.value / total) * 100).toFixed(1)}%
                                </span>
                            </div>
                        ))}
                    </section>

                    <section className="srd-card srd-pad">
                        <h2>{tr('Advance, payments and loans', 'අත්තිකාරම්, ගෙවීම් සහ ණය')}</h2>
                        <dl className="srd-list">
                            <div><dt>{tr('Current advance', 'පවතින අත්තිකාරම්')}</dt><dd>{rs(profile.advance_amount)}</dd></div>
                            <div><dt>{tr('Current hire', 'පවතින කුලී')}</dt><dd>{rs(profile.hire_amount)}</dd></div>
                            <div><dt>{tr('Payments saved', 'සුරැකි ගෙවීම්')}</dt><dd>{rs(sum(payments, 'loan_amount'))}</dd></div>
                            <div><dt>{tr('Give / Take Loans: given', 'ණය දීම/ගැනීම: දුන්')}</dt><dd>{rs(given)}</dd></div>
                            <div><dt>{tr('Give / Take Loans: paid back', 'ණය දීම/ගැනීම: ආපසු ගෙවූ')}</dt><dd>{rs(repaid)}</dd></div>
                            <div><dt>{tr('Supplier Loans: balance', 'සැපයුම්කරු ණය: ශේෂය')}</dt><dd>{rs(sum(manualLoans, 'balance'))}</dd></div>
                        </dl>
                    </section>
                </div>

                <section className="srd-card">
                    <div className="srd-tabs" role="tablist">
                        {tabs.map(([id, label, count]) => (
                            <button type="button" key={id} role="tab" aria-selected={tab === id} className="srd-tab" onClick={() => setTab(id)}>
                                {label} ({count})
                            </button>
                        ))}
                    </div>
                    <div role="tabpanel">
                        {tab === 'bills' && <BillsTab bills={sortedBills} lines={sales} />}
                        {tab === 'items' && <ItemsTab items={items} />}
                        {tab === 'payments' && <PaymentsTab payments={payments} />}
                        {tab === 'loans' && <LoansTab farmerLoans={farmerLoans} manualLoans={manualLoans} />}
                        {tab === 'new' && <NewBillsTab bills={newBills} />}
                    </div>
                </section>
            </main>
        </div>
    );
}

export default function SupplierReportDialog({ isOpen, onClose }) {
    const [options, setOptions] = useState([]);
    const [loadingCodes, setLoadingCodes] = useState(false);
    const [selected, setSelected] = useState(null);
    const [typed, setTyped] = useState('');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Fresh list each time it opens
    useEffect(() => {
        if (!isOpen) return undefined;
        let cancelled = false;
        setSelected(null);
        setTyped('');
        setData(null);
        setError('');
        setLoadingCodes(true);
        api.get('/suppliers/all-codes')
            .then(({ data: list }) => {
                if (cancelled) return;
                setOptions(list.map((s) => {
                    const value = String(s.code).trim().toUpperCase();
                    const name = s.name && s.name.trim().toUpperCase() !== value ? s.name.trim() : '';
                    return { value, name, label: name ? `${value} - ${name}` : value };
                }));
            })
            .catch(() => { if (!cancelled) setError(tr('Could not load the suppliers.', 'සැපයුම්කරුවන් ලබාගත නොහැකි විය.')); })
            .finally(() => { if (!cancelled) setLoadingCodes(false); });
        return () => { cancelled = true; };
    }, [isOpen]);

    const shown = useMemo(() => matchSuppliers(options, typed), [options, typed]);

    if (!isOpen) return null;
    if (data) return <Report data={data} onBack={() => { setData(null); setSelected(null); }} onClose={onClose} />;

    const viewReport = async (e) => {
        e.preventDefault();
        if (!selected || loading) return;
        setLoading(true);
        setError('');
        try {
            const res = await api.get('/suppliers/full-report', { params: { code: selected.value } });
            setData(res.data);
        } catch (err) {
            setError(err.response?.data?.message || tr('Failed to fetch the report.', 'වාර්තාව ලබාගැනීම අසාර්ථක විය.'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="srd-overlay" role="dialog" aria-modal="true" aria-labelledby="srd-title">
            <form className="srd-picker" onSubmit={viewReport}>
                <h2 id="srd-title">{tr('Supplier Report', 'සැපයුම්කරු වාර්තාව')}</h2>
                <p>{tr('Type the supplier code or name, or pick one from the list', 'සැපයුම්කරු කේතය හෝ නම ටයිප් කරන්න, නැතහොත් ලැයිස්තුවෙන් තෝරන්න')}</p>
                <Select
                    autoFocus
                    isClearable
                    aria-label={tr('Supplier code', 'සැපයුම්කරු කේතය')}
                    options={shown}
                    filterOption={null}
                    value={selected}
                    onChange={(option) => { setSelected(option); setError(''); }}
                    inputValue={typed}
                    onInputChange={setTyped}
                    isLoading={loadingCodes}
                    placeholder={tr('Type a supplier code...', 'සැපයුම්කරු කේතය ටයිප් කරන්න...')}
                    noOptionsMessage={() => tr('No supplier found', 'සැපයුම්කරුවෙකු හමු නොවීය')}
                    loadingMessage={() => tr('Loading...', 'පූරණය වෙමින්...')}
                    styles={selectStyles}
                    menuPortalTarget={document.body}
                    menuPosition="fixed"
                />
                {error && <div className="srd-error" role="alert">{error}</div>}
                <div className="srd-actions">
                    <button type="submit" className="srd-btn primary" disabled={!selected || loading}>
                        {loading ? tr('Loading...', 'පූරණය වෙමින්...') : tr('View Report', 'වාර්තාව බලන්න')}
                    </button>
                    <button type="button" className="srd-btn" onClick={onClose}>{tr('Close', 'වසන්න')}</button>
                </div>
            </form>
        </div>
    );
}
