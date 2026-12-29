import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ItemReportModal from '../Itemrepo/ItemReportModal';
import WeightReportModal from '../WeightReport/WeightReportModal';
import GrnSaleReportModal from '../GrnSale/ReportModal';
import GrnReportModal from '../GrnReport/GrnReportModal';
import SalesAdjustmentReportModal from '../SalesAdjustmentReport/SalesAdjustmentReportModal';
import GrnSalesOverviewReport from '../GrnSalesOverview/GrnSalesOverviewReport';
import GrnSalesOverviewReport2 from '../GrnSalesOverview/GrnSalesOverviewReport2';
import SalesReportModal from '../SalesReport/SalesReportModal';
import DayProcessModal from '../Modals/DayProcessModal';
import TodaysKuliyaModal from '../Kuliya/TodaysKuliyaModal';
import AccountsModal from '../Accounts/AccountsModal';
import { SHOP_NAME } from '../../config/shop';
import { APP_BASE } from '../../config/paths';
import { tr, LanguageToggle } from '../../i18n/language';
import { ThemeToggle } from '../../theme/themeMode';
import { setWorkingDate } from '../../utils/billDate';
import { useQuery } from '@tanstack/react-query';
import { settingsQuery } from '../../queries/salesEntryQueries';

const Layout = ({ children, billSize, handleBillSizeChange, printMode, setPrintMode }) => {
    const location = useLocation();
    const navigate = useNavigate();

    // Get base URL dynamically
    const getBaseUrl = () => `${window.location.origin}${APP_BASE}`;

    const BASE_URL = getBaseUrl();

    // Check if current page should hide the navbar (Supplier Report pages)
    const hideNavbarRoutes = [
        '/supplierreport',
        '/suppliers/printed-report',
        '/supplier-finalreport'
    ];
    const shouldHideNavbar = hideNavbarRoutes.includes(location.pathname);
    const isSalesEntryPage = location.pathname === '/sales' || location.pathname === '/sales-entry';

    // === Modal States ===
    const [isItemReportModalOpen, setIsItemReportModalOpen] = useState(false);
    const [isWeightReportModalOpen, setIsWeightReportModalOpen] = useState(false);
    const [isGrnSaleReportModalOpen, setIsGrnSaleReportModalOpen] = useState(false);
    const [isSalesAdjustmentReportModalOpen, setIsSalesAdjustmentReportModalOpen] = useState(false);
    const [isGrnSalesOverviewReportOpen, setIsGrnSalesOverviewReportOpen] = useState(false);
    const [isGrnSalesOverviewReport2Open, setIsGrnSalesOverviewReport2Open] = useState(false);
    const [isSalesReportModalOpen, setIsSalesReportModalOpen] = useState(false);
    const [isGrnReportModalOpen, setIsGrnReportModalOpen] = useState(false);
    const [isDayProcessModalOpen, setIsDayProcessModalOpen] = useState(false);
    const [isTodaysKuliyaModalOpen, setIsTodaysKuliyaModalOpen] = useState(false);
    const [isAccountsModalOpen, setIsAccountsModalOpen] = useState(false);

    // === Mobile nav collapse ===
    const [isNavOpen, setIsNavOpen] = useState(false);
    useEffect(() => { setIsNavOpen(false); }, [location.pathname]);

    // === User & Settings State ===
    const [user, setUser] = useState(null);
    const [settingValue, setSettingValue] = useState('');

    // === Bottom Password States ===
    const [bottomPassword, setBottomPassword] = useState('');
    const [isBottomUnlocked, setIsBottomUnlocked] = useState(true);

    // === Local Print Mode State with localStorage persistence ===
    const [localPrintMode, setLocalPrintMode] = useState(() => {
        // Try to get saved print mode from localStorage
        const savedPrintMode = localStorage.getItem('printModeV2');
        // Return saved value if exists, otherwise default to A4
        return savedPrintMode || 'a4';
    });

    useEffect(() => {
        // 1. Handle User Session
        const storedUser = localStorage.getItem('user');
        if (storedUser) {
            setUser(JSON.parse(storedUser));
        } else {
            // Redirect to hosted system login
            window.location.href = `${BASE_URL}/login`;
        }

    }, [BASE_URL]);

    // 2. Working date (the red date): shared, cached query instead of a request on every page
    const { data: workingDate } = useQuery(settingsQuery);
    useEffect(() => {
        if (workingDate === undefined) return;
        setSettingValue(workingDate);
        setWorkingDate(workingDate); // the date printed on bills
    }, [workingDate]);

    // Sync local print mode with parent component if setPrintMode is provided
    useEffect(() => {
        if (setPrintMode && typeof setPrintMode === 'function') {
            setPrintMode(localPrintMode);
        }
    }, [localPrintMode, setPrintMode]);

    const handleLogout = () => {
        localStorage.removeItem('user');
        localStorage.removeItem('token');
        // Redirect to hosted system login
        window.location.href = `${BASE_URL}/login`;
    };

    // === Modal Handlers ===
    const openItemReportModal = () => setIsItemReportModalOpen(true);
    const closeItemReportModal = () => setIsItemReportModalOpen(false);
    const openWeightReportModal = () => setIsWeightReportModalOpen(true);
    const closeWeightReportModal = () => setIsWeightReportModalOpen(false);
    const openGrnSaleReportModal = () => setIsGrnSaleReportModalOpen(true);
    const closeGrnSaleReportModal = () => setIsGrnSaleReportModalOpen(false);
    const openSalesAdjustmentReportModal = () => setIsSalesAdjustmentReportModalOpen(true);
    const closeSalesAdjustmentReportModal = () => setIsSalesAdjustmentReportModalOpen(false);
    const openGrnSalesOverviewReport = () => setIsGrnSalesOverviewReportOpen(true);
    const closeGrnSalesOverviewReport = () => setIsGrnSalesOverviewReportOpen(false);
    const openGrnSalesOverviewReport2 = () => setIsGrnSalesOverviewReport2Open(true);
    const closeGrnSalesOverviewReport2 = () => setIsGrnSalesOverviewReport2Open(false);
    const openSalesReportModal = () => setIsSalesReportModalOpen(true);
    const closeSalesReportModal = () => setIsSalesReportModalOpen(false);
    const openGrnReportModal = () => setIsGrnReportModalOpen(true);
    const closeGrnReportModal = () => setIsGrnReportModalOpen(false);
    const openDayProcessModal = () => setIsDayProcessModalOpen(true);
    const closeDayProcessModal = () => setIsDayProcessModalOpen(false);
    const openTodaysKuliyaModal = () => setIsTodaysKuliyaModalOpen(true);
    const closeTodaysKuliyaModal = () => setIsTodaysKuliyaModalOpen(false);

    const handleProfitReportClick = () => {
        window.location.href = `${BASE_URL}/supplier-profit`;
    };

    const handleSupplierReportClick = () => {
        navigate('/reports/supplier');
    };

    const navTextBtn = {
        background: "none",
        border: "none",
        color: "#fff",
        fontWeight: "700",
        fontSize: "14px",
        margin: "0 clamp(10px, 2vw, 28px)",
        padding: "0",
        cursor: "pointer",
        whiteSpace: "nowrap"
    };

    const handleBottomPasswordChange = (e) => {
        setBottomPassword(e.target.value);
    };

    // Handle print mode change with persistence
    const handlePrintModeChange = (e) => {
        const newMode = e.target.value;
        setLocalPrintMode(newMode);
        // Save to localStorage
        localStorage.setItem('printModeV2', newMode);
        
        // Also update parent component if setPrintMode is provided
        if (setPrintMode && typeof setPrintMode === 'function') {
            setPrintMode(newMode);
        }
    };

    // Router basename already adds APP_BASE
    const navigateTo = (path) => navigate(path);

    return (
        <div>
            {/* === Top Navigation Bar - Hidden on Supplier Report pages === */}
            {!shouldHideNavbar && (
                <nav className="navbar navbar-expand-lg navbar-dark fixed-top" style={{ backgroundColor: 'var(--jd-bar)', width: '100%', zIndex: 1030 }}>
                    <div className="container-fluid">
                        <Link className="navbar-brand fw-bold d-flex align-items-center me-3" to="/">
                            <i className="material-icons align-middle me-2">warehouse</i>
                            {SHOP_NAME}
                        </Link>
                        <button
                            className="navbar-toggler"
                            type="button"
                            aria-controls="layoutTopNav"
                            aria-expanded={isNavOpen}
                            aria-label="Toggle navigation"
                            onClick={() => setIsNavOpen(o => !o)}
                        >
                            <span className="navbar-toggler-icon"></span>
                        </button>

                        <div id="layoutTopNav" className={`collapse navbar-collapse layout-top-collapse ${isNavOpen ? 'show' : ''}`}>
                        <div className="d-flex flex-column flex-lg-row align-items-start align-items-lg-center flex-grow-1 gap-2 gap-lg-0">
                            <div className="navbar-nav d-flex flex-row flex-wrap align-items-center gap-2 gap-lg-0">
                                <div className="nav-item dropdown mx-1">
                                    <button className="btn btn-outline-light btn-sm dropdown-toggle" id="masterDropdown" data-bs-toggle="dropdown" aria-expanded="false">
                                        <i className="material-icons align-middle me-1">menu_book</i> {tr('Master Files', 'ප්‍රධාන ගොනුව')}
                                    </button>
                                    <ul className="dropdown-menu dropdown-menu-dark" aria-labelledby="masterDropdown">
                                        <li><Link to="/customers" className="dropdown-item"><i className="material-icons align-middle me-1">people</i> {tr('Customers', 'පාරිභෝගිකයින්')}</Link></li>
                                        <li><Link to="/items" className="dropdown-item"><i className="material-icons align-middle me-1">inventory_2</i> {tr('Items', 'භාණ්ඩ')}</Link></li>
                                        <li><Link to="/suppliers" className="dropdown-item"><i className="material-icons align-middle me-1">local_shipping</i> {tr('Suppliers', 'සැපයුම්කරුවන්')}</Link></li>
                                        <li><Link to="/commissions" className="dropdown-item"><i className="material-icons align-middle me-1">attach_money</i> {tr('Commissions', 'කොමිස් මුදල්')}</Link></li>
                                        <li><hr className="dropdown-divider" /></li>
                                        <li>
                                            <button type="button" className="dropdown-item text-warning" onClick={() => navigateTo('/customers-loans/report')}>
                                                <i className="material-icons align-middle me-1 text-warning">account_balance</i> {tr('Loan Report', 'ණය වාර්තාව')}
                                            </button>
                                        </li>
                                        <li>
                                            <Link to="/old-customer-loans" className="dropdown-item text-warning">
                                                <i className="material-icons align-middle me-1 text-warning">history</i> {tr('Old Customer Loans', 'පැරණි පාරිභෝගික ණය')}
                                            </Link>
                                        </li>
                                        <li><hr className="dropdown-divider" /></li>
                                        <li>
                                            <button type="button" className="dropdown-item text-success" onClick={openTodaysKuliyaModal}>
                                                <i className="material-icons align-middle me-1 text-success">account_balance_wallet</i> {tr("Today's Vedges", 'අද එළවළු')}
                                            </button>
                                        </li>
                                        <li><hr className="dropdown-divider" /></li>
                                        <li>
                                            <button type="button" className="dropdown-item" onClick={openItemReportModal}>
                                                <i className="material-icons align-middle me-1">eco</i> {tr('Vegetables', 'එළවළු')}
                                            </button>
                                        </li>
                                        <li>
                                            <button type="button" className="dropdown-item" onClick={openWeightReportModal}>
                                                <i className="material-icons align-middle me-1">scale</i> {tr('By Weight', 'බර මත')}
                                            </button>
                                        </li>
                                        <li>
                                            <button type="button" className="dropdown-item" onClick={openSalesAdjustmentReportModal}>
                                                <i className="material-icons align-middle me-1">tune</i> {tr('Adjustments', 'වෙනස් කිරීම')}
                                            </button>
                                        </li>
                                        <li>
                                            <button type="button" className="dropdown-item" onClick={handleProfitReportClick}>
                                                <i className="material-icons align-middle me-1">trending_up</i> {tr('Supplier Profit', 'සැපයුම් ලාභ')}
                                            </button>
                                        </li>
                                    </ul>
                                </div>

                                {user?.role !== 'Admin' && (
                                    <>
                                        {/* Back to the main billing screen (Sales Entry) from any other page */}
                                        {!isSalesEntryPage && (
                                            <Link to="/sales" className="btn btn-warning btn-sm mx-1 d-inline-flex align-items-center" style={{ fontWeight: 'bold', color: '#000' }}>
                                                <i className="material-icons me-1" style={{ fontSize: 18 }}>point_of_sale</i>
                                                {tr('Billing', 'බිල්පත් කිරීම')}
                                            </Link>
                                        )}
                                        <Link to="/customers-loans" className="btn btn-outline-success btn-sm mx-1" style={{ fontWeight: 'bold', color: '#fff' }}>{tr('Loans', 'ණය')}</Link>
                                        <Link to="/supplierreport" className="btn btn-outline-success btn-sm mx-1" style={{ fontWeight: 'bold', color: '#fff' }}>{tr('Supplier Bills', 'සැපයුම්කරු බිල්පත්')}</Link>
                                        <Link to="/new-supplier-bills" className="btn btn-outline-success btn-sm mx-1" style={{ fontWeight: 'bold', color: '#fff' }}>{tr('New Bills', 'නව බිල්පත්')}</Link>
                                        <button type="button" className="btn btn-outline-success btn-sm mx-1" style={{ fontWeight: 'bold', color: '#fff' }} onClick={openDayProcessModal}>{tr('Day End Process', 'දින අවසාන ක්‍රියාවලිය')}</button>
                                    </>
                                )}
                            </div>

                            {/* Print Mode and Bill Size Controls - Only show on Sales Entry page */}
                            {isSalesEntryPage && user?.role !== 'Admin' && (
                                <div className="d-flex align-items-center me-3 ms-lg-4">
                                    <label className="text-white me-2" style={{ fontSize: '0.9rem', whiteSpace: 'nowrap' }}>{tr('Print Mode:', 'මුද්‍රණ ආකාරය:')}</label>
                                    <select
                                        value={localPrintMode}
                                        onChange={handlePrintModeChange}
                                        className="form-select form-select-sm me-2"
                                        style={{ width: '100px', backgroundColor: 'var(--jd-panel-head)', color: 'white', border: '1px solid #4a5568' }}
                                    >
                                        <option value="thermal">Thermal</option>
                                        <option value="a4">{tr('A4 Paper', 'A4 කඩදාසි')}</option>
                                    </select>

                                    {/* Only show Bill Size selector when in Thermal mode */}
                                   
                                </div>
                            )}
                        </div>

                        {user && (
                            <div className="d-flex align-items-center text-white py-2 py-lg-0 nav-right">
                                <span className="me-3 fw-bold" style={{ color: '#ff4444', fontSize: '1.1rem' }}>{settingValue}</span>
                                <LanguageToggle className="me-2" />
                                <ThemeToggle className="me-3" />
                                <button onClick={handleLogout} className="btn btn-sm btn-outline-light" style={{ fontWeight: 'bold' }}>{tr('Logout', 'ඉවත් වන්න')}</button>
                            </div>
                        )}
                        </div>
                    </div>
                </nav>
            )}

            {/* Main Content - adjust top margin when navbar is hidden */}
            <main className={`layout-main ${shouldHideNavbar ? "layout-main--no-nav" : ""} ${isSalesEntryPage ? "p-0" : "container-fluid py-4"}`} style={{ 
                marginTop: shouldHideNavbar ? '20px' : '80px', 
                marginBottom: '80px', 
                width: '100%', 
                maxWidth: isSalesEntryPage ? '100%' : undefined 
            }}>
                {children}
            </main>

            {/* Bottom Navigation Bar - Hidden on Supplier Report pages */}
            {!shouldHideNavbar && (
                <nav className="navbar navbar-dark fixed-bottom layout-bottom-nav" style={{ backgroundColor: 'var(--jd-bar)', width: '100%', zIndex: 1030 }}>
                    <div className="container-fluid d-flex flex-nowrap justify-content-start align-items-center">
                        {/* Text box shown as dots, not type="password": on every page Chrome took this for a
                            login form and filled the saved user ID into the box before it (e.g. a search box) */}
                        <input
                            type="text"
                            name="bottom-bar-code"
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            placeholder={tr('Enter password', 'මුරපදය')}
                            value={bottomPassword}
                            onChange={handleBottomPasswordChange}
                            className="form-control form-control-sm me-3"
                            style={{ width: '100px', backgroundColor: 'var(--jd-bar-dark)', color: '#fff', border: '1px solid #66bb6a', WebkitTextSecurity: 'disc' }}
                        />
                        
                        {/* Bottom Navigation Buttons */}
                        <button
                            type="button"
                            onClick={() => window.location.href = `${BASE_URL}/financial-report`}
                            style={navTextBtn}
                        >
                            {tr('Income / Expenses', 'ආදායම් / වියදම්')}
                        </button>
                        <button
                            type="button"
                            onClick={openSalesReportModal}
                            style={navTextBtn}
                        >
                            {tr('Sales Report', 'විකුණුම් වාර්තාව')}
                        </button>
                        <button
                            type="button"
                            onClick={handleSupplierReportClick}
                            style={navTextBtn}
                        >
                            {tr('Supplier Report', 'සැපයුම් වාර්තාව')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsAccountsModalOpen(true)}
                            style={navTextBtn}
                        >
                            {tr('Accounts', 'ගිණුම්')}
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/stock-management')}
                            style={navTextBtn}
                        >
                            {tr('Stock Management', 'තොග කළමනාකරණය')}
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/stock-balances')}
                            style={navTextBtn}
                        >
                            {tr('Stock Balances', 'තොග ශේෂ')}
                        </button>
                    </div>
                </nav>
            )}
            
            {/* Modals - Always visible */}
            <ItemReportModal isOpen={isItemReportModalOpen} onClose={closeItemReportModal} onGenerateReport={() => { }} loading={false} />
            <WeightReportModal isOpen={isWeightReportModalOpen} onClose={closeWeightReportModal} />
            <GrnSaleReportModal isOpen={isGrnSaleReportModalOpen} onClose={closeGrnSaleReportModal} />
            <SalesAdjustmentReportModal isOpen={isSalesAdjustmentReportModalOpen} onClose={closeSalesAdjustmentReportModal} />
            <GrnSalesOverviewReport isOpen={isGrnSalesOverviewReportOpen} onClose={closeGrnSalesOverviewReport} />
            <GrnSalesOverviewReport2 isOpen={isGrnSalesOverviewReport2Open} onClose={closeGrnSalesOverviewReport2} />
            <SalesReportModal isOpen={isSalesReportModalOpen} onClose={closeSalesReportModal} />
            <GrnReportModal isOpen={isGrnReportModalOpen} onClose={closeGrnReportModal} />
            <DayProcessModal isOpen={isDayProcessModalOpen} onClose={closeDayProcessModal} />
            <TodaysKuliyaModal isOpen={isTodaysKuliyaModalOpen} onClose={closeTodaysKuliyaModal} />
            <AccountsModal isOpen={isAccountsModalOpen} onClose={() => setIsAccountsModalOpen(false)} />
        </div>
    );
};

export default Layout;