import React, { useState, useEffect } from 'react';
import api from '../../api'; // ← Use global axios instance
import { Link, useNavigate } from 'react-router-dom';
import { APP_BASE, STORAGE_URL as BACKEND_STORAGE_URL } from '../../config/paths';
import { tr } from '../../i18n/language';

const SupplierList = () => {
  const [suppliers, setSuppliers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const navigate = useNavigate();

  // ⭐ LOCALHOST STORAGE LINK
  const STORAGE_URL = `${BACKEND_STORAGE_URL}/`;

  useEffect(() => {
    loadSuppliers();
  }, []);

  const loadSuppliers = async () => {
    try {
      const response = await api.get('/suppliers');
      setSuppliers(response.data);
    } catch (error) {
      console.error('Error loading suppliers:', error);
      setMessage('Error loading suppliers');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    window.location.href = `${APP_BASE}/login`;
  };

  const handleSearch = async (value) => {
    setSearchTerm(value);

    if (value.trim() === '') {
      loadSuppliers();
      return;
    }

    try {
      const response = await api.get(`/suppliers/search/${value}`);
      setSuppliers(response.data);
    } catch (error) {
      console.error('Error searching suppliers:', error);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm(tr('Delete this supplier?', 'මෙම සැපයුම්කරු මකන්නද?'))) {
      try {
        await api.delete(`/suppliers/${id}`);
        setMessage('Supplier deleted successfully!');
        loadSuppliers();
      } catch (error) {
        console.error('Error deleting supplier:', error);
        setMessage('Error deleting supplier');
      }
    }
  };

  // Helper to render images in table cells
  const renderImage = (path, alt) => {
    if (!path) return <span className="text-muted small" style={{ fontSize: '10px' }}>{tr('N/A', 'නැත')}</span>;
    return (
      <a href={`${STORAGE_URL}${path}`} target="_blank" rel="noreferrer">
        <img 
          src={`${STORAGE_URL}${path}`} 
          alt={alt} 
          className="rounded shadow-sm"
          style={{ width: "45px", height: "45px", objectFit: "cover", border: "1px solid #dee2e6" }} 
        />
      </a>
    );
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100" style={{ background: 'var(--jd-page-bg)' }}>
        <div className="spinner-border text-success" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--jd-page-bg)' }}>

      {/* --- VERTICAL SIDEBAR --- */}
      <div
        style={{
          width: '260px',
          backgroundColor: 'var(--jd-bar)',
          color: 'white',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          position: 'fixed',
          height: '100vh',
          overflowY: 'auto',
          boxShadow: '2px 0 5px rgba(0,0,0,0.2)',
          zIndex: 1000
        }}
      >
        <Link className="navbar-brand fw-bold d-flex align-items-center mb-4 text-white text-decoration-none" to="/sales">
          <i className="material-icons me-2">warehouse</i>
          {tr('Home', 'මුල් පිටුව')}
        </Link>

        <h6 className="text-uppercase text-light opacity-50 small fw-bold mb-3">{tr('Master Data', 'ප්‍රධාන දත්ත')}</h6>
        <ul className="list-unstyled flex-grow-1">
          <li className="mb-2">
            <Link to="/customers" className="nav-link text-white d-flex align-items-center p-2 rounded">
              <i className="material-icons me-2">people</i> {tr('Customers', 'ගනුදෙනුකරුවන්')}
            </Link>
          </li>
          <li className="mb-2">
            <Link to="/items" className="nav-link text-white d-flex align-items-center p-2 rounded">
              <i className="material-icons me-2">inventory_2</i> {tr('Items', 'අයිතමය')}
            </Link>
          </li>
          <li className="mb-2">
            <Link to="/suppliers" className="nav-link text-white d-flex align-items-center p-2 rounded" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
              <i className="material-icons me-2">local_shipping</i> {tr('Suppliers', 'සැපයුම්කරුවන්')}
            </Link>
          </li>
          <li className="mb-2">
            <Link to="/commissions" className="nav-link text-white d-flex align-items-center p-2 rounded">
              <i className="material-icons me-2">attach_money</i> {tr('Commission', 'කොමිෂන්')}
            </Link>
          </li>
          <hr className="bg-light" />
        </ul>

        <div className="mt-auto pt-3 border-top border-secondary">
          <button
            onClick={handleLogout}
            className="btn btn-outline-light w-100 fw-bold d-flex align-items-center justify-content-center"
          >
            <i className="material-icons me-2">logout</i>{tr('Logout', 'ඉවත් වන්න')}
          </button>
        </div>
      </div>

      {/* --- MAIN CONTENT AREA --- */}
      <div style={{ marginLeft: '260px', flexGrow: 1, padding: '30px', width: 'calc(100vw - 260px)' }}>
        <div
          className="card shadow-lg border-0 rounded-4"
          style={{
            backgroundColor: 'var(--jd-panel-head)',
            color: '#fff',
            overflow: 'hidden'
          }}
        >
          <div className="card-header border-0 py-4 text-center">
            <h2 className="fw-bold mb-0">{tr('📦 Suppliers', '📦 සැපයුම්කරුවන් (Suppliers)')}</h2>
          </div>

          <div className="card-body bg-light text-dark">
            {/* Top Bar */}
            <div className="d-flex flex-column flex-md-row justify-content-between align-items-center mb-3 gap-2">
              <Link to="/suppliers/create" className="btn btn-success fw-bold px-4 shadow-sm">
                {tr('+ New Supplier', '+ නව සැපයුම්කරු')}
              </Link>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => handleSearch(e.target.value.toUpperCase())}
                className="form-control form-control-sm"
                placeholder={tr('Search...', 'සොයන්න...')}
                style={{ maxWidth: '300px', border: '1px solid #ced4da', textTransform: 'uppercase' }}
              />
            </div>

            {/* Message */}
            {message && (
              <div className={`alert ${message.includes('Error') ? 'alert-danger' : 'alert-success'} text-center py-2`}>
                {message}
              </div>
            )}

            {/* Table */}
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 bg-white shadow-sm">
                <thead style={{ backgroundColor: 'var(--jd-bar)', color: 'white' }}>
                  <tr className="text-center">
                    <th>{tr('Photo', 'ඡායාරූපය')}</th>
                    <th>{tr('Code', 'සංකේතය')}</th>
                    <th>{tr('Name', 'නම')}</th>
                    <th>{tr('Date of Birth', 'උපන් දිනය')}</th>
                    <th>Telephone_no</th>
                    <th>{tr('Address', 'ලිපිනය')}</th>
                    <th>NIC (F/B)</th>
                    <th>{tr('Actions', 'මෙහෙයුම්')}</th>
                  </tr>
                </thead>

                <tbody>
                  {suppliers.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="text-center text-muted py-3">
                        {tr('No suppliers', 'සැපයුම්කරුවන් නොමැත')}
                      </td>
                    </tr>
                  ) : (
                    suppliers.map((supplier) => (
                      <tr key={supplier.id} className="text-center">
                        <td>{renderImage(supplier.profile_pic, "Profile")}</td>
                        <td style={{ textTransform: 'uppercase' }} className="fw-bold">{supplier.code}</td>
                        <td>{supplier.name}</td>
                        <td className="small">{supplier.dob || '---'}</td>
                         <td>{supplier.telephone_no}</td>
                        <td style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {supplier.address}
                        </td>
                        <td>
                          <div className="d-flex justify-content-center gap-1">
                            {renderImage(supplier.nic_front, "NIC Front")}
                            {renderImage(supplier.nic_back, "NIC Back")}
                          </div>
                        </td>
                        <td>
                          <Link
                            to={`/suppliers/edit/${supplier.id}`}
                            className="btn btn-warning btn-sm me-1 fw-bold"
                          >
                            {tr('Edit', 'සංස්කරණය')}
                          </Link>

                          <button
                            onClick={() => handleDelete(supplier.id)}
                            className="btn btn-danger btn-sm fw-bold"
                          >
                            {tr('Delete', 'මකන්න')}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* ⭐ NEW BIRTHDAY REPORT BUTTON BELOW TABLE */}
            <div className="d-flex justify-content-end mt-4">
              <Link 
                to="/suppliers/dobreport" 
                className="btn btn-primary fw-bold px-4 shadow-sm d-flex align-items-center"
              >
                <i className="material-icons me-2">cake</i>
                {tr('Birthday Report', 'උපන් දින වාර්තාව (Birthday Report)')}
              </Link>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
};

export default SupplierList;