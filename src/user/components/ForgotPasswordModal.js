import React, { useState } from 'react';
import { requestPasswordReset, resetPasswordWithToken } from '../../api';
import './signup-verify.css';

export default function ForgotPasswordModal({ open, onClose }) {
  const [step, setStep] = useState('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleRequest = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await requestPasswordReset(email.trim());
      setMessage(res?.message || 'If that email is registered, you will receive reset instructions shortly.');
      if (res?.dev_token) {
        setToken(res.dev_token);
        setStep('reset');
        setMessage('Development mode: use the token below or open the reset link from mail.log.');
      } else {
        setStep('reset');
      }
    } catch (err) {
      setError(err?.message || 'Could not send reset request.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await resetPasswordWithToken(token.trim(), password);
      setMessage('Password updated. You can sign in with your new password.');
      setStep('done');
    } catch (err) {
      setError(err?.message || 'Reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sv-overlay" role="dialog" aria-modal="true">
      <div className="sv-modal">
        <button type="button" className="sv-close" onClick={onClose} aria-label="Close">&times;</button>
        <h2 className="sv-title">Reset password</h2>

        {step === 'request' && (
          <form onSubmit={handleRequest}>
            <p className="sv-subtitle" style={{ marginBottom: 16 }}>Enter your account email. We will send reset instructions if the address is registered.</p>
            <label className="ui-field-wrap" style={{ marginBottom: 14 }}>
              <span className="ui-field-label">Email</span>
              <input type="email" className="ui-field form-input" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            {error && <div className="sv-banner sv-banner--error">{error}</div>}
            <button type="submit" className="ui-btn ui-btn--primary" style={{ width: '100%' }} disabled={busy}>
              {busy ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleReset}>
            {message && <div className="sv-banner sv-banner--info">{message}</div>}
            <label className="ui-field-wrap" style={{ marginBottom: 14 }}>
              <span className="ui-field-label">Reset token</span>
              <input type="text" className="ui-field form-input" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste token from email" required />
            </label>
            <label className="ui-field-wrap" style={{ marginBottom: 14 }}>
              <span className="ui-field-label">New password</span>
              <input type="password" className="ui-field form-input" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
            </label>
            {error && <div className="sv-banner sv-banner--error">{error}</div>}
            <button type="submit" className="ui-btn ui-btn--primary" style={{ width: '100%' }} disabled={busy}>
              {busy ? 'Saving…' : 'Set new password'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div>
            <div className="sv-banner sv-banner--info">{message}</div>
            <button type="button" className="ui-btn ui-btn--primary" style={{ width: '100%', marginTop: 12 }} onClick={onClose}>
              Back to sign in
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
