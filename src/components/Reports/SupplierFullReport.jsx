import React, { useState, useEffect, useMemo, useCallback } from 'react';
import api from "../../api";
import { useNavigate } from 'react-router-dom';
import { STORAGE_URL } from '../../config/paths';
import { tr } from '../../i18n/language';
import SupplierReportDialog from '../Suppliers/SupplierReportDialog';

const SupplierReport = () => {
    const navigate = useNavigate();

    // --- Standard States ---
    const [summary, setSummary] = useState({ printed: [], unprinted: [] });
    const [isLoading, setIsLoading] = useState(true);
    const [loanSummary, setLoanSummary] = useState([]);
    const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0, target: null });
    const [selectedLoanRecord, setSelectedLoanRecord] = useState(null);
    const [billSize, setBillSize] = useState('3mm');
    const [printedSearchTerm, setPrintedSearchTerm] = useState('');
    const [unprintedSearchTerm, setUnprintedSearchTerm] = useState('');
    const [phoneNo, setPhoneNo] = useState('');
    const [phoneStatus, setPhoneStatus] = useState(''); 
    const [payingAmount, setPayingAmount] = useState('');
    const [loanStatus, setLoanStatus] = useState(''); 
    const [profilePic, setProfilePic] = useState(null);
    const [isImageModalOpen, setIsImageModalOpen] = useState(false);
    const [selectedSupplier, setSelectedSupplier] = useState(null);
    const [selectedBillNo, setSelectedBillNo] = useState(null);
    const [isUnprintedBill, setIsUnprintedBill] = useState(false);
    const [supplierDetails, setSupplierDetails] = useState([]);
    const [isDetailsLoading, setIsDetailsLoading] = useState(false);
    const [advanceAmount, setAdvanceAmount] = useState(0);
    const [editingRecord, setEditingRecord] = useState(null);

    // 🚀 FARMER REPORT STATES
    const [isFarmerModalOpen, setIsFarmerModalOpen] = useState(false);

    // --- Data Fetching ---
    const fetchSummary = useCallback(async () => {
        setIsLoading(true);
        try {
            const response = await api.get('/suppliers/supplierloans');
            if (response.data) setSummary({ printed: response.data.printed || [], unprinted: response.data.unprinted || [] });
        } catch (error) { console.error(error); } finally { setIsLoading(false); }
    }, []);

    const fetchLoanSummary = useCallback(async () => {
        try {
            const response = await api.get('/suppliers/loan-summary');
            if (response.data.success) setLoanSummary(response.data.data);
        } catch (error) { console.error(error); }
    }, []);

    useEffect(() => {
        fetchSummary();
        fetchLoanSummary();
    }, [fetchSummary, fetchLoanSummary]);

    // --- Right Click/Delete ---
    const handleContextMenu = (e, loan) => {
        e.preventDefault();
        setContextMenu({ visible: true, x: e.pageX, y: e.pageY, target: loan });
    };
    const closeContextMenu = () => setContextMenu({ ...contextMenu, visible: false });
    const handleDeleteRecord = async () => {
        const loan = contextMenu.target;
        if (!loan) return;
        if (window.confirm(tr('Are you sure you want to delete?', 'මකා දැමීමට ඔබට විශ්වාසද?'))) {
            try {
                await api.post('/suppliers/delete-loan-record', { code: loan.supplier_code, bill_no: loan.supplier_bill_no });
                fetchLoanSummary(); fetchSummary();
            } catch (error) { alert("Error"); } finally { closeContextMenu(); }
        }
    };

    const handleUnprintedBillClick = async (code, bill) => {
        setSelectedSupplier(code); setSelectedBillNo(bill); setIsUnprintedBill(true);
        setIsDetailsLoading(true);
        try {
            const response = await api.get(`/suppliers/${code}/unprinted-details2`);
            setSupplierDetails(response.data);
            const loanRes = await api.get(`/supplier-loan/search?code=${code}&bill_no=${bill || ''}`);
            if (loanRes.data) { setSelectedLoanRecord(loanRes.data); setPayingAmount(loanRes.data.loan_amount); }
            const supRes = await api.get(`/suppliers/search-by-code/${code}`);
            if (supRes.data) { setAdvanceAmount(supRes.data.advance_amount); setProfilePic(supRes.data.profile_pic); }
        } catch (e) { console.error(e); } finally { setIsDetailsLoading(false); }
    };

    const handlePrintedBillClick = async (code, bill) => {
        setSelectedSupplier(code); setSelectedBillNo(bill); setIsUnprintedBill(false);
        setIsDetailsLoading(true);
        try {
            const response = await api.get(`/suppliers/bill/${bill}/details`);
            setSupplierDetails(response.data);
            const loanRes = await api.get(`/supplier-loan/search?code=${code}&bill_no=${bill}`);
            if (loanRes.data) setSelectedLoanRecord(loanRes.data);
            const supRes = await api.get(`/suppliers/search-by-code/${code}`);
            if (supRes.data) { setAdvanceAmount(supRes.data.advance_amount); setProfilePic(supRes.data.profile_pic); }
        } catch (e) { console.error(e); } finally { setIsDetailsLoading(false); }
    };

    const formatDecimal = (val) => (parseFloat(val) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const getRowStyle = (i) => ({ backgroundColor: i % 2 === 0 ? '#f8f9fa' : '#ffffff' });
    const goToSalesEntry = () => navigate('/sales');

    const filteredPrintedItems = summary.printed.filter(item => item.supplier_code.toLowerCase().includes(printedSearchTerm.toLowerCase()));

    return (
        <>
            {contextMenu.visible && (
                <div style={{ position: 'absolute', top: contextMenu.y, left: contextMenu.x, backgroundColor: 'white', border: '1px solid #ccc', borderRadius: '4px', zIndex: 11000, boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}>
                    <button onClick={handleDeleteRecord} style={{ padding: '12px 20px', color: '#e74a3b', border: 'none', background: 'none', cursor: 'pointer', fontWeight: 'bold' }}>🗑️ Delete Transaction</button>
                </div>
            )}

            <nav className="sr-nav" style={navBarStyle}>
                <h1 style={{ color: 'white', fontSize: '1.5rem', margin: 0 }}>{tr('Supplier Report', 'සැපයුම්කරු වාර්තාව')}</h1>
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    <button 
                        style={farmerReportNavBtn} 
                        onClick={() => setIsFarmerModalOpen(true)}
                    >
                        {tr('📊 Farmer Report', '📊 ගොවි වාර්තාව')}
                    </button>
                    <button style={navBtnPink} onClick={() => navigate('/supplier-loan-report')}>{tr('Farmer Loans', 'ගොවි ණය')}</button>
                    <button style={navBtnCyan} onClick={() => setBillSize(billSize === '3mm' ? '4mm' : '3mm')}>{tr('Bill:', 'බිල්පත:')} {billSize}</button>
                    <button style={navBtnGreen} onClick={goToSalesEntry}>{tr('Home', 'මුල් පිටුව')}</button>
                </div>
            </nav>

            <div className="sr-container" style={reportContainerStyle}>
                <div className="sr-sections" style={sectionsContainerStyle}>
                    <div className="sr-side" style={printedContainerStyle}>
                        <div className="sr-side-section" style={printedSectionStyle}>
                            <h2 style={sectionHeader}>{tr('Printed', 'මුද්‍රණය කළ')}</h2>
                            <input type="text" placeholder={tr('🔍 Search...', '🔍 සෙවීම...')} value={printedSearchTerm} onChange={(e) => setPrintedSearchTerm(e.target.value)} style={searchBarStyle} />
                            <div style={listContainerStyle}>
                                {filteredPrintedItems.map((item, i) => (
                                    <button key={i} onClick={() => handlePrintedBillClick(item.supplier_code, item.supplier_bill_no)} style={printedBtn}>{item.supplier_code}-{item.supplier_bill_no}</button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="sr-center" style={centerPanelContainerStyle}>
                        <div style={mainDetailsPanel}>
                            <div style={headerStyle}>
                                <h2 style={{ color: 'white' }}>{tr('Bill Details:', 'බිල්පත් විස්තර:')} {selectedBillNo || '...'}</h2>
                                {profilePic && <img src={`${STORAGE_URL}/${profilePic}`} style={profilePicStyle} alt="S" />}
                            </div>
                            <table style={dataTable}>
                                <thead><tr style={{ backgroundColor: '#4e73df', color: 'white' }}><th>{tr('Bill', 'බිල්')}</th><th>{tr('Customer', 'ගනුදෙ')}</th><th>{tr('Item', 'අයිතමය')}</th><th>{tr('Weight', 'බර')}</th><th>{tr('Total', 'එකතුව')}</th></tr></thead>
                                {supplierDetails.length > 0 ? (
                                    <tbody>{supplierDetails.map((r, i) => <tr key={i} style={getRowStyle(i)}><td>{r.bill_no}</td><td>{r.customer_code}</td><td>{r.item_name}</td><td>{r.weight}</td><td>{r.SupplierTotal}</td></tr>)}</tbody>
                                ) : (<tbody><tr><td colSpan="5" style={{ textAlign: 'center', padding: '20px', color: '#888' }}>Select a record to view details</td></tr></tbody>)}
                            </table>
                            {selectedLoanRecord && (
                                <div style={loanSummaryBox}>
                                    <div><span style={{ fontSize: '0.8rem', opacity: 0.8 }}>{tr('Paid Amount', 'ගෙවූ මුදල')}</span><h3 style={{ margin: 0, color: '#1cc88a' }}>{tr('Rs.', 'රු.')} {formatDecimal(selectedLoanRecord.loan_amount)}</h3></div>
                                    <div><span style={{ fontSize: '0.8rem', opacity: 0.8 }}>{tr('Remaining Balance', 'ඉතිරි ශේෂය')}</span><h3 style={{ margin: 0, color: '#e74a3b' }}>{tr('Rs.', 'රු.')} {formatDecimal(selectedLoanRecord.total_amount)}</h3></div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="sr-side" style={unprintedContainerStyle}>
                        <div className="sr-side-section" style={unprintedSectionStyle}>
                            <h2 style={sectionHeader}>{tr('Loans Taken', 'ණය ලබාගත්')}</h2>
                            <div style={listContainerStyle}>
                                {loanSummary.map((loan, index) => (
                                    <button key={index} onClick={() => handleUnprintedBillClick(loan.supplier_code, loan.supplier_bill_no)} onContextMenu={(e) => handleContextMenu(e, loan)} style={unprintedBtn}>
                                        <strong>{loan.supplier_code}</strong><br/><small>{tr('Bill:', 'බිල්:')} {loan.supplier_bill_no}</small>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <SupplierReportDialog isOpen={isFarmerModalOpen} onClose={() => setIsFarmerModalOpen(false)} />
        </>
    );
};

// --- STANDARD STYLES ---
const navBarStyle = { backgroundColor: '#343a40', padding: '15px 50px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1000 };
const farmerReportNavBtn = { padding: '10px 20px', fontWeight: 'bold', backgroundColor: '#6f42c1', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', boxShadow: '0 4px 10px rgba(111, 66, 193, 0.3)' };
const navBtnPink = { padding: '8px 15px', fontWeight: 'bold', backgroundColor: '#e83e8c', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' };
const navBtnCyan = { padding: '8px 15px', fontWeight: 'bold', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' };
const navBtnGreen = { padding: '10px 20px', fontWeight: 'bold', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' };
const reportContainerStyle = { minHeight: '100vh', padding: '110px 50px 50px 50px', backgroundColor: 'var(--jd-panel)' };
const sectionsContainerStyle = { display: 'flex', justifyContent: 'space-between', gap: '20px' };
const printedContainerStyle = { width: '220px', border: '2px solid black', borderRadius: '12px', overflow: 'hidden' };
const unprintedContainerStyle = { width: '220px', border: '2px solid black', borderRadius: '12px', overflow: 'hidden' };
const centerPanelContainerStyle = { flex: '3', minWidth: '700px' };
const printedSectionStyle = { backgroundColor: 'var(--jd-panel)', height: 'calc(100vh - 250px)', padding: '10px' };
const unprintedSectionStyle = { backgroundColor: 'var(--jd-panel)', height: 'calc(100vh - 250px)', padding: '10px' };
const sectionHeader = { textAlign: 'center', color: 'white', borderBottom: '1px solid white', paddingBottom: '10px' };
const searchBarStyle = { width: '100%', padding: '10px', borderRadius: '6px', marginBottom: '10px', border: 'none' };
const listContainerStyle = { display: 'flex', flexDirection: 'column', gap: '5px', overflowY: 'auto', height: '85%' };
const printedBtn = { padding: '8px 10px', backgroundColor: 'rgba(0, 150, 199, 0.30)', color: '#F2FAFD', border: '1.5px solid #000', borderRadius: '10px', cursor: 'pointer', width: '100%', textAlign: 'left', fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: '12.5px', fontWeight: 700 };
const unprintedBtn = { padding: '8px 10px', backgroundColor: 'rgba(0, 150, 199, 0.30)', color: '#F2FAFD', border: '1.5px solid #000', borderRadius: '10px', cursor: 'pointer', textAlign: 'left', width: '100%', fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: '12.5px', fontWeight: 700 };
const mainDetailsPanel = { backgroundColor: '#091d3d', padding: '30px', borderRadius: '16px', minHeight: '600px', boxShadow: '0 15px 30px rgba(0,0,0,0.3)' };
const headerStyle = { display: 'flex', justifyContent: 'space-between', marginBottom: '20px' };
const dataTable = { width: '100%', borderCollapse: 'collapse', backgroundColor: 'white' };
const loanSummaryBox = { marginTop: '30px', display: 'flex', justifyContent: 'space-around', backgroundColor: '#0d2347', padding: '20px', borderRadius: '12px', border: '1px solid #17a2b8', color: 'white' };
const profilePicStyle = { width: '60px', height: '60px', borderRadius: '50%', border: '2px solid white' };

export default SupplierReport;