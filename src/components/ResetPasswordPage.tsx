import { useState } from 'react';
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import { updateUserPassword } from '../services/authService';
import { useLanguage } from '../context/LanguageContext';
import { useApp } from '../context/AppContext';

export default function ResetPasswordPage() {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const { setView, openAuthModal, showToast } = useApp();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (newPassword.length < 6) {
      setErrorMsg(
        isHi
          ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए'
          : 'Password must be at least 6 characters long'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg(
        isHi
          ? 'दोनों पासवर्ड मेल नहीं खाते हैं'
          : 'Passwords do not match. Please verify both fields.'
      );
      return;
    }

    setLoading(true);
    const res = await updateUserPassword(newPassword);
    setLoading(false);

    if (res.success) {
      setSuccess(true);
      showToast(
        isHi ? 'पासवर्ड सफलतापूर्वक बदल दिया गया!' : 'Password updated successfully!',
        'success'
      );
    } else {
      setErrorMsg(res.message);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-500/25 mb-4">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-black text-slate-900 tracking-tight">
            {isHi ? 'नया पासवर्ड बनाएं' : 'Set New Password'}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {isHi
              ? 'कृपया अपने MadadMitra खाते के लिए एक सुरक्षित नया पासवर्ड दर्ज करें।'
              : 'Please enter a strong new password for your MadadMitra account.'}
          </p>
        </div>

        {/* Card Container */}
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xl shadow-slate-200/40 p-6 sm:p-8">
          {success ? (
            <div className="text-center py-4 space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border-2 border-emerald-200">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                {isHi ? 'पासवर्ड रीसेट सफल!' : 'Password Reset Successfully!'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isHi
                  ? 'आपका पासवर्ड सफलतापूर्वक अपडेट हो गया है। अब आप नए पासवर्ड से साइन इन कर सकते हैं।'
                  : 'Your password has been securely updated. You can now sign in using your new credentials.'}
              </p>
              <div className="pt-4 flex flex-col gap-3">
                <button
                  onClick={() => {
                    setView('home');
                    openAuthModal('customer', 'login');
                  }}
                  className="w-full py-3.5 px-4 rounded-xl font-semibold bg-brand-600 text-white hover:bg-brand-700 shadow-lg shadow-brand-600/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
                >
                  <span>{isHi ? 'साइन इन करें' : 'Sign In Now'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setView('home')}
                  className="w-full py-2.5 text-sm font-medium text-slate-500 hover:text-slate-800 transition-colors"
                >
                  {isHi ? 'होमपेज पर जाएं' : 'Return to Home'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium flex items-start gap-2.5 animate-shake">
                  <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* New Password */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  {isHi ? 'नया पासवर्ड' : 'New Password'}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Lock className="h-5 w-5" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-11 py-3 text-sm rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 transition-all outline-none text-slate-800 placeholder-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {isHi ? 'कम से कम 6 अक्षर' : 'Minimum 6 characters'}
                </p>
              </div>

              {/* Confirm New Password */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  {isHi ? 'नया पासवर्ड दोहराएं' : 'Confirm New Password'}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Lock className="h-5 w-5" />
                  </div>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-11 py-3 text-sm rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 transition-all outline-none text-slate-800 placeholder-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none"
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-3.5 px-4 rounded-xl font-bold bg-brand-600 text-white hover:bg-brand-700 shadow-lg shadow-brand-600/25 active:scale-[0.99] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>{isHi ? 'सहेजा जा रहा है...' : 'Saving Password...'}</span>
                  </>
                ) : (
                  <>
                    <span>{isHi ? 'पासवर्ड अपडेट करें' : 'Update Password'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setView('home')}
                  className="text-xs font-semibold text-slate-500 hover:text-brand-600 transition-colors"
                >
                  {isHi ? '← होमपेज पर लौटें' : '← Return to Homepage'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
