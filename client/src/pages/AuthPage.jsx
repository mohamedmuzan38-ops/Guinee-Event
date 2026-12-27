import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  User,
  UserPlus,
  Building2,
  KeyRound,
  LogIn,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import PhoneInput from '../components/PhoneInput.jsx';
import { validateGuineaPhone } from '../utils/phone.js';

const DEMO_ACCOUNTS = [
  { label: 'Participant', email: 'participant@evt.local', pass: 'Part123!' },
  { label: 'Organisateur', email: 'orga@evt.local', pass: 'Orga123!' },
  { label: 'Scanner', email: 'scanner@evt.local', pass: 'Scan123!' },
  { label: 'Admin', email: 'admin@evt.local', pass: 'Admin123!' },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.2-1.4 3.6-5.4 3.6-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" />
      <path fill="#34A853" d="M3.3 7.5l3.2 2.3C7.4 7.8 9.5 6.3 12 6.3c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.1 14.6 2.2 12 2.2 8.2 2.2 4.9 4.4 3.3 7.5z" />
      <path fill="#FBBC05" d="M12 21.8c2.6 0 4.8-.9 6.4-2.4l-3-2.4c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.6 3.2 4.9 5.4 8.8 5.4z" />
      <path fill="#4285F4" d="M21.4 12.2c0-.7-.1-1.3-.2-2H12v3.9h5.4c-.3 1.4-1.1 2.4-2.2 3.1l3 2.4c1.8-1.7 3.2-4.2 3.2-7.4z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#1877F2" />
      <path
        fill="#ffffff"
        d="M13.3 19v-6.4h2.1l.3-2.5h-2.4V8.5c0-.7.2-1.2 1.2-1.2h1.3V5.1c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.2-3.2 3.3v1.8H8.6v2.5h2.1V19h2.6z"
      />
    </svg>
  );
}

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <span id={id} className="fx-auth-field-error" role="alert">
      <AlertCircle size={13} />
      <span>{message}</span>
    </span>
  );
}

const EMPTY_LOGIN_FORM = {
  email: '',
  password: '',
};

const EMPTY_REGISTER_FORM = {
  name: '',
  email: '',
  phone: '',
  password: '',
  role: 'participant',
  organizationName: '',
  consentGdpr: true,
};

export default function AuthPage() {
  const {
    user,
    login,
    loginWithGoogleCredential,
    exchangeGoogleCode,
    register,
    logout,
    refreshUser,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryMode = searchParams.get('mode');
  const googleCodeParam = searchParams.get('google_code');
  const googleErrorParam = searchParams.get('google_error');

  const [mode, setMode] = useState(() =>
    queryMode === 'register' || queryMode === 'forgot' ? queryMode : 'login'
  );
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showDemoPicker, setShowDemoPicker] = useState(false);
  const [googleProvider, setGoogleProvider] = useState({
    enabled: false,
    mode: 'unconfigured',
    clientId: null,
    oauthRedirectEnabled: false,
  });
  const [googleSetupNotice, setGoogleSetupNotice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginForm, setLoginForm] = useState(EMPTY_LOGIN_FORM);
  const [registerForm, setRegisterForm] = useState(EMPTY_REGISTER_FORM);
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [fieldErrors, setFieldErrors] = useState({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const consumedGoogleCodeRef = useRef(null);
  const googleBtnRef = useRef(null);

  function navigateByRole(logged) {
    if (logged?.role === 'organizer') navigate('/organizer');
    else if (logged?.role === 'scanner') navigate('/scanner');
    else if (logged?.role === 'admin') navigate('/admin');
    else navigate('/');
  }

  function clearFieldError(field) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
  }

  function clearAuthForms() {
    setLoginForm(EMPTY_LOGIN_FORM);
    setRegisterForm(EMPTY_REGISTER_FORM);
    setForgotEmail('');
    setResetToken('');
    setNewPassword('');
    setFieldErrors({});
    setShowPassword(false);
    setShowNewPassword(false);
    setShowDemoPicker(false);
    setGoogleSetupNotice(false);
  }

  useEffect(() => {
    if (queryMode === 'register' || queryMode === 'forgot' || queryMode === 'login') {
      setMode(queryMode);
      setError('');
      setMessage('');
      setFieldErrors({});
    }
  }, [queryMode]);

  useEffect(() => {
    let active = true;
    apiRequest('/api/auth/providers')
      .then((data) => {
        if (active && data?.google) {
          setGoogleProvider(data.google);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (googleErrorParam) {
      setError(googleErrorParam);
      navigate('/auth', { replace: true });
      return;
    }
    if (!googleCodeParam || consumedGoogleCodeRef.current === googleCodeParam) {
      return;
    }
    consumedGoogleCodeRef.current = googleCodeParam;
    setSubmitting(true);
    setError('');
    exchangeGoogleCode(googleCodeParam)
      .then((logged) => {
        clearAuthForms();
        navigateByRole(logged);
      })
      .catch((err) => {
        setError(err.message || 'Impossible de finaliser la connexion Google.');
        navigate('/auth', { replace: true });
      })
      .finally(() => {
        setSubmitting(false);
      });
  }, [googleCodeParam, googleErrorParam]);

  useEffect(() => {
    if (
      user ||
      mode !== 'login' ||
      googleProvider.mode !== 'gis' ||
      !googleProvider.clientId ||
      !googleBtnRef.current
    ) {
      return undefined;
    }

    let cancelled = false;

    const renderGisButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleProvider.clientId,
        callback: async (response) => {
          if (!response?.credential) return;
          setError('');
          setSubmitting(true);
          try {
            const logged = await loginWithGoogleCredential(response.credential);
            clearAuthForms();
            navigateByRole(logged);
          } catch (err) {
            setError(err.message || 'Échec de la connexion avec Google.');
          } finally {
            setSubmitting(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        locale: 'fr',
        width: Math.min(260, Math.max(180, googleBtnRef.current.offsetWidth || 200)),
      });
    };

    if (window.google?.accounts?.id) {
      renderGisButton();
      return () => {
        cancelled = true;
      };
    }

    const existingScript = document.querySelector('script[data-google-gsi="true"]');
    const script = existingScript || document.createElement('script');
    if (!existingScript) {
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.googleGsi = 'true';
      document.head.appendChild(script);
    }
    script.addEventListener('load', renderGisButton);

    return () => {
      cancelled = true;
      script.removeEventListener('load', renderGisButton);
    };
  }, [user, mode, googleProvider.mode, googleProvider.clientId]);

  function handleGoogleLoginClick() {
    setError('');
    if (googleProvider.oauthRedirectEnabled) {
      setSubmitting(true);
      window.location.assign(
        `/api/auth/google?origin=${encodeURIComponent(window.location.origin)}`
      );
      return;
    }
    if (googleProvider.mode === 'gis' && window.google?.accounts?.id) {
      window.google.accounts.id.prompt();
      return;
    }
    setGoogleSetupNotice(true);
    setShowDemoPicker((prev) => !prev);
  }

  useEffect(() => {
    if (user) {
      setProfileName(user.name || '');
      setProfilePhone(user.phone || '');
      clearAuthForms();
    } else {
      setProfileName('');
      setProfilePhone('');
      clearAuthForms();
    }
  }, [user]);

  function switchMode(next) {
    setError('');
    setMessage('');
    clearAuthForms();
    setMode(next);
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    const nextErrors = {};
    const identifier = String(loginForm.email || '').trim();

    if (!identifier) {
      nextErrors.email = 'Veuillez saisir votre adresse e-mail ou numéro guinéen.';
    } else if (identifier.includes('@')) {
      if (!EMAIL_PATTERN.test(identifier)) {
        nextErrors.email = 'Format d’adresse e-mail invalide (ex. nom@domaine.com).';
      }
    } else {
      const phoneCheck = validateGuineaPhone(identifier, { required: true });
      if (!phoneCheck.valid) {
        nextErrors.email = /^[+\d\s().-]+$/.test(identifier)
          ? phoneCheck.error
          : 'Identifiant invalide : saisissez une adresse e-mail ou un numéro guinéen à 9 chiffres.';
      }
    }

    if (!loginForm.password) {
      nextErrors.password = 'Veuillez saisir votre mot de passe.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const logged = await login(identifier, loginForm.password);
      clearAuthForms();
      navigateByRole(logged);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setError('');
    const nextErrors = {};

    if (!registerForm.name.trim()) {
      nextErrors.name = 'Veuillez renseigner votre nom complet.';
    }
    if (!registerForm.email.trim() || !EMAIL_PATTERN.test(registerForm.email.trim())) {
      nextErrors.email = 'Veuillez saisir une adresse e-mail valide.';
    }
    const phoneCheck = validateGuineaPhone(registerForm.phone, {
      required: true,
      requiredMessage: 'Le numéro de téléphone guinéen est obligatoire (9 chiffres commençant par 6).',
    });
    if (!phoneCheck.valid) {
      nextErrors.phone = phoneCheck.error;
    }
    if (!registerForm.password || registerForm.password.length < 6) {
      nextErrors.password = 'Le mot de passe doit contenir au moins 6 caractères.';
    }
    if (!registerForm.consentGdpr) {
      nextErrors.consentGdpr = 'Veuillez accepter la politique de confidentialité pour continuer.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await register({
        ...registerForm,
        phone: phoneCheck.normalized,
      });
      clearAuthForms();
      if (res.user.role === 'organizer') navigate('/organizer');
      else navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgot(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!forgotEmail.trim() || !EMAIL_PATTERN.test(forgotEmail.trim())) {
      setFieldErrors((prev) => ({ ...prev, forgotEmail: 'Veuillez saisir une adresse e-mail valide.' }));
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: forgotEmail },
      });
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(e) {
    e.preventDefault();
    setError('');
    const nextErrors = {};
    if (!resetToken.trim()) {
      nextErrors.resetToken = 'Veuillez saisir le code reçu par e-mail.';
    }
    if (!newPassword || newPassword.length < 6) {
      nextErrors.newPassword = 'Le nouveau mot de passe doit contenir au moins 6 caractères.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors((prev) => ({ ...prev, ...nextErrors }));
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { token: resetToken, newPassword },
      });
      clearAuthForms();
      setMessage(res.message);
      setMode('login');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateProfile(e) {
    e.preventDefault();
    setError('');
    const phoneCheck = validateGuineaPhone(profilePhone, {
      required: false,
      existingPhone: user?.phone || '',
    });
    if (!phoneCheck.valid) {
      setError(phoneCheck.error);
      return;
    }
    try {
      await apiRequest('/api/auth/me', {
        method: 'PATCH',
        body: { name: profileName, phone: phoneCheck.normalized },
      });
      await refreshUser();
      setMessage('Profil mis à jour.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleGdprExport() {
    const data = await apiRequest('/api/auth/gdpr-export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mes-donnees-guinee-event.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleGdprDelete() {
    if (!window.confirm('Supprimer et anonymiser définitivement votre compte ?')) return;
    await apiRequest('/api/auth/gdpr-delete', { method: 'DELETE' });
    logout();
    navigate('/');
  }

  if (user) {
    return (
      <div className="card" style={{ maxWidth: 560, margin: '1rem auto' }}>
        <h1 style={{ marginTop: 0 }}>Mon compte ({user.role})</h1>
        {!user.phone && !message && (
          <div className="alert alert-info">
            Votre compte Google est connecté. Ajoutez votre numéro de téléphone guinéen ci-dessous pour recevoir vos billets par SMS/WhatsApp si nécessaire.
          </div>
        )}
        {error && <div className="alert alert-error">{error}</div>}
        {message && <div className="alert alert-success">{message}</div>}
        <form onSubmit={handleUpdateProfile}>
          <div className="field">
            <label className="label">Nom complet</label>
            <input className="input" value={profileName || user.name} onChange={(e) => setProfileName(e.target.value)} />
          </div>
          <div className="field">
            <label className="label">E-mail</label>
            <input className="input" disabled value={user.email} />
          </div>
          <div className="field">
            <label className="label">Téléphone</label>
            <PhoneInput value={profilePhone} onChange={setProfilePhone} />
          </div>
          <button type="submit" className="btn btn-primary">Enregistrer</button>
        </form>

        <hr style={{ margin: '1.25rem 0', borderColor: 'var(--border)' }} />
        <h3 style={{ marginTop: 0 }}>Confidentialité &amp; RGPD</h3>
        <div className="row responsive-stack-xs">
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleGdprExport}>
            Exporter mes données (JSON)
          </button>
          <button type="button" className="btn btn-danger btn-sm" onClick={handleGdprDelete}>
            Supprimer mon compte
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fx-auth-stage">
      <span className="fx-auth-dots fx-auth-dots--tl" aria-hidden="true" />
      <span className="fx-auth-dots fx-auth-dots--br" aria-hidden="true" />

      <div className="fx-auth-card">
        <section className="fx-auth-right">
          <div className="fx-auth-form-wrap">
            <div className="fx-auth-avatar" aria-hidden="true">
              <User size={28} strokeWidth={2} />
            </div>

            <h1 className="fx-auth-script-title">
              {mode === 'login' && 'Connectez-vous'}
              {mode === 'register' && 'Créer un compte'}
              {mode === 'forgot' && 'Mot de passe oublié'}
            </h1>
            <p className="fx-auth-subtitle">
              {mode === 'login' && 'Accédez à votre compte pour continuer'}
              {mode === 'register' && 'Rejoignez Guinée-Event en quelques secondes'}
              {mode === 'forgot' && 'Recevez un code de réinitialisation par e-mail'}
            </p>

            {error && (
              <div className="alert alert-error" role="alert">
                <div className="meta-item">
                  <AlertCircle size={17} style={{ color: 'var(--danger)' }} />
                  <span>{error}</span>
                </div>
              </div>
            )}
            {message && (
              <div className="alert alert-success" role="status">
                <div className="meta-item">
                  <CheckCircle2 size={17} style={{ color: 'var(--success)' }} />
                  <span>{message}</span>
                </div>
              </div>
            )}

            {mode === 'login' && (
              <>
                <form key="login-form" onSubmit={handleLogin} autoComplete={rememberMe ? 'on' : 'off'} noValidate>
                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="login-email">
                      Adresse e-mail ou téléphone
                    </label>
                    <div className={`fx-auth-input-row${fieldErrors.email ? ' fx-auth-input-row--error' : ''}`}>
                      <span className="fx-auth-input-icon" aria-hidden="true">
                        <Mail size={18} />
                      </span>
                      <input
                        id="login-email"
                        name="loginEmail"
                        className="fx-auth-input"
                        placeholder="exemple@domaine.com ou 620 00 00 00"
                        autoComplete={rememberMe ? 'username' : 'off'}
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                        value={loginForm.email}
                        onChange={(e) => {
                          setLoginForm({ ...loginForm, email: e.target.value });
                          clearFieldError('email');
                          setError('');
                        }}
                      />
                    </div>
                    <FieldError id="login-email-error" message={fieldErrors.email} />
                  </div>

                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="login-password">
                      Mot de passe
                    </label>
                    <div className={`fx-auth-input-row${fieldErrors.password ? ' fx-auth-input-row--error' : ''}`}>
                      <span className="fx-auth-input-icon" aria-hidden="true">
                        <Lock size={18} />
                      </span>
                      <input
                        id="login-password"
                        name="loginPassword"
                        type={showPassword ? 'text' : 'password'}
                        className="fx-auth-input fx-auth-input--pw"
                        placeholder="Votre mot de passe"
                        autoComplete={rememberMe ? 'current-password' : 'off'}
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                        value={loginForm.password}
                        onChange={(e) => {
                          setLoginForm({ ...loginForm, password: e.target.value });
                          clearFieldError('password');
                          setError('');
                        }}
                      />
                      <button
                        type="button"
                        className="fx-auth-eye"
                        aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        title={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        onClick={() => setShowPassword((prev) => !prev)}
                      >
                        {showPassword ? <Eye size={18} /> : <EyeOff size={18} />}
                      </button>
                    </div>
                    <FieldError id="login-password-error" message={fieldErrors.password} />
                  </div>

                  <div className="fx-auth-options">
                    <label className="fx-auth-remember">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                      />
                      <span>Se souvenir de moi</span>
                    </label>
                    <button
                      type="button"
                      className="fx-auth-forgot"
                      onClick={() => switchMode('forgot')}
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>

                  <button type="submit" className="fx-auth-submit" disabled={submitting}>
                    {submitting ? <Loader2 size={18} className="spin" /> : <LogIn size={18} />}
                    <span>{submitting ? 'Connexion en cours...' : 'Se connecter'}</span>
                  </button>
                </form>

                <div className="fx-auth-divider">Ou se connecter avec</div>

                <div className="fx-auth-social-row">
                  {googleProvider.mode === 'gis' && googleProvider.clientId ? (
                    <div ref={googleBtnRef} className="fx-auth-gis-slot" />
                  ) : (
                    <button
                      type="button"
                      className="fx-auth-social-btn"
                      disabled={submitting}
                      onClick={handleGoogleLoginClick}
                    >
                      <GoogleIcon />
                      <span>Google</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="fx-auth-social-btn"
                    disabled={submitting}
                    onClick={() => {
                      setGoogleSetupNotice(false);
                      setShowDemoPicker((prev) => !prev);
                    }}
                  >
                    <FacebookIcon />
                    <span>Facebook</span>
                  </button>
                </div>

                {showDemoPicker && (
                  <div className="fx-auth-demo-bar">
                    <div className="muted" style={{ fontSize: '0.77rem' }}>
                      {googleSetupNotice
                        ? 'Google OAuth prêt côté serveur : ajoutez GOOGLE_CLIENT_ID (et GOOGLE_CLIENT_SECRET pour la redirection) dans server/.env. En attendant, accès rapide démo :'
                        : 'OAuth externe non configuré en local — accès rapide démo :'}
                    </div>
                    <div className="fx-auth-demo-chips">
                      {DEMO_ACCOUNTS.map((d) => (
                        <button
                          key={d.label}
                          type="button"
                          className="fx-auth-demo-pill"
                          onClick={() => {
                            setFieldErrors({});
                            setError('');
                            setLoginForm({ email: d.email, password: d.pass });
                          }}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="fx-auth-register-box" style={{ marginTop: showDemoPicker ? '0.85rem' : 0 }}>
                  <span className="fx-auth-register-left">
                    <span className="fx-auth-register-icon"><UserPlus size={15} /></span>
                    <span>Vous n’avez pas de compte ?</span>
                  </span>
                  <button
                    type="button"
                    className="fx-auth-register-link"
                    onClick={() => switchMode('register')}
                  >
                    <span>Créer un compte</span>
                    <ArrowRight size={14} />
                  </button>
                </div>

                <div className="fx-auth-trust-note">
                  <ShieldCheck size={14} />
                  <span>Connexion chiffrée &amp; authentification sécurisée</span>
                </div>
              </>
            )}

            {mode === 'register' && (
              <>
                <form key="register-form" onSubmit={handleRegister} autoComplete="off" noValidate>
                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="register-name">Nom complet *</label>
                    <div className={`fx-auth-input-row${fieldErrors.name ? ' fx-auth-input-row--error' : ''}`}>
                      <span className="fx-auth-input-icon" aria-hidden="true"><User size={18} /></span>
                      <input
                        id="register-name"
                        name="registerName"
                        className="fx-auth-input"
                        placeholder="Ex. Mamadou Diallo"
                        autoComplete="off"
                        aria-invalid={Boolean(fieldErrors.name)}
                        value={registerForm.name}
                        onChange={(e) => {
                          setRegisterForm({ ...registerForm, name: e.target.value });
                          clearFieldError('name');
                        }}
                      />
                    </div>
                    <FieldError id="register-name-error" message={fieldErrors.name} />
                  </div>

                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="register-email">Adresse e-mail *</label>
                    <div className={`fx-auth-input-row${fieldErrors.email ? ' fx-auth-input-row--error' : ''}`}>
                      <span className="fx-auth-input-icon" aria-hidden="true"><Mail size={18} /></span>
                      <input
                        id="register-email"
                        name="registerEmail"
                        type="email"
                        className="fx-auth-input"
                        placeholder="nom@domaine.com"
                        autoComplete="off"
                        aria-invalid={Boolean(fieldErrors.email)}
                        value={registerForm.email}
                        onChange={(e) => {
                          setRegisterForm({ ...registerForm, email: e.target.value });
                          clearFieldError('email');
                        }}
                      />
                    </div>
                    <FieldError id="register-email-error" message={fieldErrors.email} />
                  </div>

                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="register-phone">Téléphone guinéen *</label>
                    <PhoneInput
                      id="register-phone"
                      name="registerPhone"
                      autoComplete="off"
                      variant="auth"
                      hasError={Boolean(fieldErrors.phone)}
                      required
                      placeholder="620 00 00 00"
                      value={registerForm.phone}
                      onChange={(val) => {
                        setRegisterForm({ ...registerForm, phone: val });
                        clearFieldError('phone');
                      }}
                    />
                    <FieldError id="register-phone-error" message={fieldErrors.phone} />
                  </div>

                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="register-role">Type de compte</label>
                    <select
                      id="register-role"
                      name="registerRole"
                      className="select"
                      style={{ height: 48, borderRadius: 12, backgroundColor: '#f9fcff', borderWidth: '1.5px' }}
                      value={registerForm.role}
                      onChange={(e) => setRegisterForm({ ...registerForm, role: e.target.value })}
                    >
                      <option value="participant">Participant</option>
                      <option value="organizer">Organisateur d’événements</option>
                    </select>
                  </div>

                  {registerForm.role === 'organizer' && (
                    <div className="fx-auth-field">
                      <label className="fx-auth-label" htmlFor="register-org">Nom de l’organisation</label>
                      <div className="fx-auth-input-row">
                        <span className="fx-auth-input-icon" aria-hidden="true"><Building2 size={18} /></span>
                        <input
                          id="register-org"
                          name="registerOrganization"
                          className="fx-auth-input"
                          placeholder="Votre structure ou collectif"
                          autoComplete="off"
                          value={registerForm.organizationName}
                          onChange={(e) => setRegisterForm({ ...registerForm, organizationName: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="register-password">Mot de passe *</label>
                    <div className={`fx-auth-input-row${fieldErrors.password ? ' fx-auth-input-row--error' : ''}`}>
                      <span className="fx-auth-input-icon" aria-hidden="true"><Lock size={18} /></span>
                      <input
                        id="register-password"
                        name="registerPassword"
                        type={showPassword ? 'text' : 'password'}
                        className="fx-auth-input fx-auth-input--pw"
                        placeholder="6 caractères minimum"
                        autoComplete="new-password"
                        aria-invalid={Boolean(fieldErrors.password)}
                        value={registerForm.password}
                        onChange={(e) => {
                          setRegisterForm({ ...registerForm, password: e.target.value });
                          clearFieldError('password');
                        }}
                      />
                      <button
                        type="button"
                        className="fx-auth-eye"
                        aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        title={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        onClick={() => setShowPassword((prev) => !prev)}
                      >
                        {showPassword ? <Eye size={18} /> : <EyeOff size={18} />}
                      </button>
                    </div>
                    <FieldError id="register-password-error" message={fieldErrors.password} />
                  </div>

                  <div className="fx-auth-field">
                    <label className="fx-auth-remember" style={{ fontSize: '0.82rem', alignItems: 'flex-start' }}>
                      <input
                        type="checkbox"
                        style={{ marginTop: 2 }}
                        checked={registerForm.consentGdpr}
                        onChange={(e) => {
                          setRegisterForm({ ...registerForm, consentGdpr: e.target.checked });
                          clearFieldError('consentGdpr');
                        }}
                      />
                      <span>J’accepte la politique de confidentialité et le traitement de mes données.</span>
                    </label>
                    <FieldError id="register-gdpr-error" message={fieldErrors.consentGdpr} />
                  </div>

                  <button type="submit" className="fx-auth-submit" disabled={submitting}>
                    {submitting ? <Loader2 size={18} className="spin" /> : <UserPlus size={18} />}
                    <span>{submitting ? 'Création en cours...' : 'Créer mon compte'}</span>
                  </button>
                </form>

                <div className="fx-auth-register-box" style={{ marginTop: '1.1rem' }}>
                  <span className="fx-auth-register-left">
                    <span>Déjà un compte Guinée-Event ?</span>
                  </span>
                  <button
                    type="button"
                    className="fx-auth-register-link"
                    onClick={() => switchMode('login')}
                  >
                    <span>Se connecter</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </>
            )}

            {mode === 'forgot' && (
              <>
                <form key="forgot-form" onSubmit={handleForgot} autoComplete="off" style={{ marginBottom: '1.15rem' }} noValidate>
                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="forgot-email">Votre adresse e-mail</label>
                    <div className={`fx-auth-input-row${fieldErrors.forgotEmail ? ' fx-auth-input-row--error' : ''}`}>
                      <span className="fx-auth-input-icon" aria-hidden="true"><Mail size={18} /></span>
                      <input
                        id="forgot-email"
                        name="forgotEmail"
                        type="email"
                        className="fx-auth-input"
                        placeholder="exemple@domaine.com"
                        autoComplete="off"
                        aria-invalid={Boolean(fieldErrors.forgotEmail)}
                        value={forgotEmail}
                        onChange={(e) => {
                          setForgotEmail(e.target.value);
                          clearFieldError('forgotEmail');
                        }}
                      />
                    </div>
                    <FieldError id="forgot-email-error" message={fieldErrors.forgotEmail} />
                  </div>
                  <button type="submit" className="btn btn-secondary" style={{ width: '100%', height: 44 }} disabled={submitting}>
                    {submitting ? 'Envoi en cours...' : 'Envoyer le code'}
                  </button>
                </form>

                <form key="reset-form" onSubmit={handleReset} autoComplete="off" noValidate>
                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="reset-token">Code de réinitialisation</label>
                    <div className={`fx-auth-input-row${fieldErrors.resetToken ? ' fx-auth-input-row--error' : ''}`}>
                      <span className="fx-auth-input-icon" aria-hidden="true"><KeyRound size={18} /></span>
                      <input
                        id="reset-token"
                        name="resetToken"
                        className="fx-auth-input"
                        placeholder="Code reçu par e-mail"
                        autoComplete="off"
                        aria-invalid={Boolean(fieldErrors.resetToken)}
                        value={resetToken}
                        onChange={(e) => {
                          setResetToken(e.target.value);
                          clearFieldError('resetToken');
                        }}
                      />
                    </div>
                    <FieldError id="reset-token-error" message={fieldErrors.resetToken} />
                  </div>

                  <div className="fx-auth-field">
                    <label className="fx-auth-label" htmlFor="reset-new-password">Nouveau mot de passe</label>
                    <div className={`fx-auth-input-row${fieldErrors.newPassword ? ' fx-auth-input-row--error' : ''}`}>
                      <span className="fx-auth-input-icon" aria-hidden="true"><Lock size={18} /></span>
                      <input
                        id="reset-new-password"
                        name="resetNewPassword"
                        type={showNewPassword ? 'text' : 'password'}
                        className="fx-auth-input fx-auth-input--pw"
                        placeholder="6 caractères minimum"
                        autoComplete="new-password"
                        aria-invalid={Boolean(fieldErrors.newPassword)}
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          clearFieldError('newPassword');
                        }}
                      />
                      <button
                        type="button"
                        className="fx-auth-eye"
                        aria-label={showNewPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        title={showNewPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        onClick={() => setShowNewPassword((prev) => !prev)}
                      >
                        {showNewPassword ? <Eye size={18} /> : <EyeOff size={18} />}
                      </button>
                    </div>
                    <FieldError id="reset-new-password-error" message={fieldErrors.newPassword} />
                  </div>

                  <button type="submit" className="fx-auth-submit" disabled={submitting}>
                    {submitting && <Loader2 size={18} className="spin" />}
                    <span>Réinitialiser le mot de passe</span>
                  </button>
                </form>

                <div className="fx-auth-register-box" style={{ marginTop: '1.1rem' }}>
                  <span className="fx-auth-register-left">
                    <span>Retour à la connexion</span>
                  </span>
                  <button
                    type="button"
                    className="fx-auth-register-link"
                    onClick={() => switchMode('login')}
                  >
                    <span>Se connecter</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
