import React, { useEffect, useRef, useState } from "react";
import api from "../../api";
import { SHOP_NAME, SHOP_PHONE, SHOP_PHONE_PRIMARY } from "../../config/shop";
import "./LoginPage.css";
import { APP_BASE } from "../../config/paths";
import { tr, LanguageToggle } from '../../i18n/language';
import jdLogo from "../../assets/jd-logo.png";

// The market basket on the brand side: every vegetable piled into one basket.
// x / y = position in the pile (% of the scene), s = size (px), r = tilt (deg),
// d = parallax depth (how far it moves with the mouse), z = stacking order.
const PILE = [
  { e: "🍍", name: ['Pineapple', 'අන්නාසි'], x: 50, y: 6, s: 92, r: -4, d: 10, z: 1 },
  { e: "🥬", name: ['Cabbage', 'ගෝවා'], x: 27, y: 22, s: 86, r: -18, d: 14, z: 2 },
  { e: "🍌", name: ['Banana', 'කෙසෙල්'], x: 73, y: 20, s: 84, r: 16, d: 14, z: 2 },
  { e: "🥕", name: ['Carrot', 'කැරට්'], x: 36, y: 34, s: 76, r: -38, d: 18, z: 3 },
  { e: "🥕", name: ['Carrot', 'කැරට්'], x: 62, y: 33, s: 70, r: 30, d: 18, z: 3 },
  { e: "🥬", name: ['Cabbage', 'ගෝවා'], x: 84, y: 38, s: 66, r: 22, d: 16, z: 3 },
  { e: "🍅", name: ['Tomato', 'තක්කාලි'], x: 18, y: 42, s: 64, r: -8, d: 22, z: 4 },
  { e: "🥔", name: ['Potato', 'අර්තාපල්'], x: 44, y: 46, s: 66, r: 12, d: 24, z: 4 },
  { e: "🍅", name: ['Tomato', 'තක්කාලි'], x: 58, y: 47, s: 70, r: 6, d: 24, z: 5 },
  { e: "🥔", name: ['Potato', 'අර්තාපල්'], x: 76, y: 50, s: 60, r: -14, d: 22, z: 4 },
  { e: "🍅", name: ['Tomato', 'තක්කාලි'], x: 31, y: 52, s: 58, r: 10, d: 26, z: 5 },
];

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return tr('Good morning', 'සුභ උදෑසනක්');
  if (h < 17) return tr('Good afternoon', 'සුභ දහවලක්');
  return tr('Good evening', 'සුභ සන්ධ්‍යාවක්');
};

const LoginPage = () => {
  const [user_id, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showPassword2, setShowPassword2] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [shake, setShake] = useState(0);
  const [popped, setPopped] = useState(null); // index of the vegetable just clicked
  const sceneRef = useRef(null);

  useEffect(() => {
    const savedUserId = localStorage.getItem("remembered_user");
    if (savedUserId) {
      setUserId(savedUserId);
      setRememberMe(true);
    }
  }, []);

  // Parallax: the basket scene follows the mouse a little (CSS vars --mx / --my, -1..1)
  const handleSceneMove = (e) => {
    const el = sceneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', (((e.clientX - rect.left) / rect.width) * 2 - 1).toFixed(3));
    el.style.setProperty('--my', (((e.clientY - rect.top) / rect.height) * 2 - 1).toFixed(3));
  };
  const resetScene = () => {
    sceneRef.current?.style.setProperty('--mx', 0);
    sceneRef.current?.style.setProperty('--my', 0);
  };

  const popVeg = (i) => {
    setPopped(i);
    setTimeout(() => setPopped((p) => (p === i ? null : p)), 650);
  };

  const checkCaps = (e) => setCapsLock(!!e.getModifierState?.('CapsLock'));

  // Fields filled so far: shown as 3 vegetables lighting up above the Sign In button
  const filled = [user_id.trim(), password, password2].filter(Boolean).length;

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const response = await api.post("/login", {
        user_id,
        password,
        password2,
      });

      if (response.data.token) {
        localStorage.setItem("token", response.data.token);

        if (response.data.user) {
          localStorage.setItem("user", JSON.stringify(response.data.user));
        }

        if (rememberMe) {
          localStorage.setItem("remembered_user", user_id);
        } else {
          localStorage.removeItem("remembered_user");
        }

        setSuccess(true);
        setTimeout(() => { window.location.href = `${APP_BASE}/sales`; }, 650);
      } else {
        setError("Invalid credentials");
        setShake((n) => n + 1);
      }
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      const firstFieldError = fieldErrors ? Object.values(fieldErrors).flat()[0] : null;
      setError(firstFieldError || err.response?.data?.message || "Login failed. Please check your credentials.");
      setShake((n) => n + 1);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="lp-root lp-v2">
      <div className="lp-bg-orb lp-bg-orb-1" aria-hidden="true" />
      <div className="lp-bg-orb lp-bg-orb-2" aria-hidden="true" />

      <div className="lp-card">
        {/* Brand side */}
        <div className="lp-brand" onMouseMove={handleSceneMove} onMouseLeave={resetScene}>
          <div className="lp-logo">
            <div className="lp-logo-badge lp-logo-img">
              <img src={jdLogo} alt="J.D." />
            </div>
            <div>
              <h1 className="lp-shop-name">{SHOP_NAME}</h1>
              <p className="lp-tagline">{tr('Wholesale Vegetable & Fruit Traders', 'එළවළු හා පළතුරු තොග වෙළෙන්දෝ')}</p>
            </div>
          </div>

          <div className="lp-hero-text">
            <span className="lp-pill">🌿 {tr('Fresh from the farm, every day', 'සෑම දිනකම ගොවිපළෙන් නැවුම්ව')}</span>
            <p className="lp-headline">{tr('Vegetable & Fruit Stock System', 'තොග කළමනාකරණ පද්ධතිය')}</p>
            <p className="lp-sub">{tr('GRN, sales, farmer loans and daily reports — all in one place.', 'GRN, විකුණුම්, ගොවි ණය සහ දෛනික වාර්තා — සියල්ල එකම තැනකින්.')}</p>
          </div>

          {/* One market basket with all the vegetables */}
          <div className="lp-scene" ref={sceneRef}>
            <div className="lp-scene-sun" />
            <div className="lp-scene-ring" />
            <div className="lp-pile">
              {PILE.map((v, i) => (
                <button
                  type="button"
                  key={i}
                  className={`lp-veg ${popped === i ? 'is-popped' : ''}`}
                  style={{
                    left: `${v.x}%`, top: `${v.y}%`, fontSize: v.s, zIndex: v.z,
                    '--r': `${v.r}deg`, '--d': v.d, '--delay': `${(i % 5) * -0.9}s`,
                  }}
                  onClick={() => popVeg(i)}
                  aria-label={tr(v.name[0], v.name[1])}
                >
                  <span className="lp-veg-emoji">{v.e}</span>
                  <span className="lp-veg-tag">{tr(v.name[0], v.name[1])}</span>
                </button>
              ))}
            </div>
            {/* Woven basket (front) */}
            <svg className="lp-basket" viewBox="0 0 400 170" aria-hidden="true">
              <defs>
                <linearGradient id="lpWood" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#d9a05b" />
                  <stop offset="1" stopColor="#8a5424" />
                </linearGradient>
                <pattern id="lpWeave" width="28" height="22" patternUnits="userSpaceOnUse">
                  <rect width="28" height="22" fill="url(#lpWood)" />
                  <path d="M0 11 Q7 3 14 11 T28 11" stroke="#6e3f17" strokeWidth="2.2" fill="none" opacity="0.55" />
                  <path d="M14 0 V22" stroke="#f3c98b" strokeWidth="1.4" opacity="0.35" />
                  <path d="M0 0 V22" stroke="#5c3412" strokeWidth="1.4" opacity="0.35" />
                </pattern>
              </defs>
              <path d="M18 30 H382 L350 158 Q348 166 338 166 H62 Q52 166 50 158 Z" fill="url(#lpWeave)" />
              <path d="M18 30 H382 L350 158 Q348 166 338 166 H62 Q52 166 50 158 Z" fill="url(#lpWood)" opacity="0.25" />
              <rect x="6" y="14" width="388" height="26" rx="13" fill="#b9793a" />
              <rect x="6" y="14" width="388" height="10" rx="5" fill="#e6b06c" opacity="0.7" />
              <path d="M40 66 H360 M48 100 H352 M56 134 H344" stroke="#5c3412" strokeWidth="3" opacity="0.25" />
              <g className="lp-basket-label">
                <rect x="140" y="78" width="120" height="40" rx="10" fill="#fffdf6" />
                <text x="200" y="105" textAnchor="middle" fontSize="20" fontWeight="800" fill="#1b5e20">J.D. FRESH</text>
              </g>
            </svg>
            <div className="lp-scene-shadow" />
            <div className="lp-scene-hint">{tr('Tap a vegetable 👆', 'එළවළුවක් තට්ටු කරන්න 👆')}</div>
          </div>

          <div className="lp-stats">
            <div className="lp-stat"><strong>📦</strong>{tr('Stock Control', 'තොග පාලනය')}</div>
            <div className="lp-stat"><strong>⚖️</strong>{tr('Weight & Price', 'බර හා මිල')}</div>
            <div className="lp-stat"><strong>📊</strong>{tr('Daily Reports', 'දෛනික වාර්තා')}</div>
          </div>

          <div className="lp-contact">
            <span aria-hidden="true">📞</span>
            <a href={`tel:${SHOP_PHONE_PRIMARY}`}>{SHOP_PHONE}</a>
          </div>
        </div>

        {/* Form side */}
        <div className={`lp-form-side ${success ? 'is-success' : ''}`}>
          <div className="lp-form-head">
            <div className="lp-form-top">
              <span className="lp-greet">👋 {greeting()}</span>
              <LanguageToggle />
            </div>
            <h2>{tr('Sign In', 'පිවිසෙන්න')}</h2>
            <p>{tr("Sign in to manage today's stock and sales", 'අද තොග සහ විකුණුම් කළමනාකරණයට පිවිසෙන්න')}</p>
          </div>

          {error && (
            <div key={shake} className="lp-error lp-shake" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} key={`f${shake}`} className={shake ? 'lp-shake' : ''}>
            <div className="lp-field">
              <label className="lp-label" htmlFor="lp-user">{tr('User ID', 'පරිශීලක නාමය / User ID')}</label>
              <div className="lp-input-wrap">
                <span className="lp-input-icon" aria-hidden="true">👤</span>
                <input
                  id="lp-user"
                  type="text"
                  className="lp-input"
                  value={user_id}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="Enter your user ID"
                  autoComplete="username"
                  autoFocus={!user_id}
                  required
                  disabled={isLoading}
                />
                {user_id.trim() && <span className="lp-input-ok" aria-hidden="true">✓</span>}
              </div>
            </div>

            <div className="lp-field">
              <label className="lp-label" htmlFor="lp-pass">{tr('Password', 'මුරපදය / Password')}</label>
              <div className="lp-input-wrap">
                <span className="lp-input-icon" aria-hidden="true">🔒</span>
                <input
                  id="lp-pass"
                  type={showPassword ? "text" : "password"}
                  className="lp-input has-toggle"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={checkCaps}
                  onKeyDown={checkCaps}
                  onBlur={() => setCapsLock(false)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  disabled={isLoading}
                />
                <button type="button" className="lp-toggle" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? "🙈 Hide" : "👁 Show"}
                </button>
              </div>
            </div>

            <div className="lp-field">
              <label className="lp-label" htmlFor="lp-pass2">{tr('Second Password', 'දෙවන මුරපදය / Second Password')}</label>
              <div className="lp-input-wrap">
                <span className="lp-input-icon" aria-hidden="true">🔐</span>
                <input
                  id="lp-pass2"
                  type={showPassword2 ? "text" : "password"}
                  className="lp-input has-toggle"
                  value={password2}
                  onChange={(e) => setPassword2(e.target.value)}
                  onKeyUp={checkCaps}
                  onKeyDown={checkCaps}
                  onBlur={() => setCapsLock(false)}
                  placeholder="Enter your second password"
                  autoComplete="off"
                  disabled={isLoading}
                />
                <button type="button" className="lp-toggle" onClick={() => setShowPassword2(!showPassword2)}>
                  {showPassword2 ? "🙈 Hide" : "👁 Show"}
                </button>
              </div>
            </div>

            {capsLock && (
              <div className="lp-caps">⇪ {tr('Caps Lock is on', 'Caps Lock සක්‍රියයි')}</div>
            )}

            <div className="lp-options">
              <label className="lp-remember">
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                <span>{tr('Remember me', 'මතක තබා ගන්න')}</span>
              </label>
              <a href={`${APP_BASE}/forgot-password`} className="lp-link">Forgot password?</a>
            </div>

            {/* Basket fills up as the fields are filled */}
            <div className="lp-progress" aria-hidden="true">
              {['🥕', '🍅', '🥬'].map((v, i) => (
                <span key={i} className={i < filled ? 'on' : ''}>{v}</span>
              ))}
              <div className="lp-progress-bar"><div style={{ width: `${(filled / 3) * 100}%` }} /></div>
            </div>

            <button type="submit" className="lp-submit" disabled={isLoading || success}>
              {success ? (
                <>✅ {tr('Welcome!', 'සාදරයෙන් පිළිගනිමු!')}</>
              ) : isLoading ? (
                <>
                  <span className="lp-spinner" aria-hidden="true"></span>
                  {tr('Authenticating...', 'සත්‍යාපනය වෙමින්...')}
                </>
              ) : (
                <>{tr('Sign In', 'පිවිසෙන්න · Sign In')} <span className="lp-arrow">→</span></>
              )}
            </button>

            <div className="lp-register">
              New user?{" "}
              <a href={`${APP_BASE}/register`} className="lp-link">Create an account</a>
            </div>
          </form>

          <div className="lp-hint">Demo: admin / password123</div>

          <div className="lp-footer">© {new Date().getFullYear()} {SHOP_NAME}</div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
