import React, { useState } from 'react';
import { Download, Smartphone, X, CheckCircle, ShieldCheck } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'login';
  schoolName?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  schoolName = 'Dream Academy',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showAndroidGuide, setShowAndroidGuide] = useState(false);

  // If already installed or running as standalone Android app, do not show
  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    } else {
      setShowAndroidGuide(true);
    }
  };

  // 1. Header Variant
  if (variant === 'header') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-all shadow-xs"
          title="Install School Android App on your device"
        >
          <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
          <span className="hidden sm:inline">Install Android App</span>
          <span className="sm:hidden">Install App</span>
        </button>

        {showGuideModals({
          showIOSGuide,
          setShowIOSGuide,
          showAndroidGuide,
          setShowAndroidGuide,
          schoolName,
        })}
      </>
    );
  }

  // 2. Login Variant (Visible on the login screen for parents and staff)
  if (variant === 'login') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-all"
        >
          <Smartphone className="w-4 h-4 text-blue-700" />
          <span>Install School App on Android / Mobile</span>
          <Download className="w-3.5 h-3.5 text-blue-600" />
        </button>

        {showGuideModals({
          showIOSGuide,
          setShowIOSGuide,
          showAndroidGuide,
          setShowAndroidGuide,
          schoolName,
        })}
      </>
    );
  }

  // 3. Banner Variant (Visible on Dashboard / Parent View)
  return (
    <>
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-xl p-4 sm:p-5 shadow-sm border border-blue-800/40 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center shrink-0 border border-white/15">
              <Smartphone className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm sm:text-base text-white">
                  Install {schoolName} App on Android
                </h3>
                <span className="bg-amber-400 text-slate-950 font-bold text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Parent App
                </span>
              </div>
              <p className="text-xs text-blue-200 mt-0.5 max-w-xl">
                Install as a dedicated Android app to check attendance, exam marks, and pay child fees directly via PhonePe, Google Pay, or Paytm.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleInstallClick}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 font-bold text-xs rounded-lg shadow-md transition-all shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Install App on Phone</span>
          </button>
        </div>
      </div>

      {showGuideModals({
        showIOSGuide,
        setShowIOSGuide,
        showAndroidGuide,
        setShowAndroidGuide,
        schoolName,
      })}
    </>
  );
};

function showGuideModals({
  showIOSGuide,
  setShowIOSGuide,
  showAndroidGuide,
  setShowAndroidGuide,
  schoolName,
}: {
  showIOSGuide: boolean;
  setShowIOSGuide: (val: boolean) => void;
  showAndroidGuide: boolean;
  setShowAndroidGuide: (val: boolean) => void;
  schoolName: string;
}) {
  return (
    <>
      {/* iOS Installation Guide Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full p-6 text-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <Smartphone className="w-5 h-5 text-blue-600" />
                <span>Install on iPhone / iPad</span>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600">
              <p>To install {schoolName} on your iPhone:</p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <span className="font-bold text-blue-700">1.</span>
                  <span>Tap the <strong>Share</strong> button (box with upward arrow) in Safari.</span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="font-bold text-blue-700">2.</span>
                  <span>Scroll down and select <strong>Add to Home Screen</strong>.</span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="font-bold text-blue-700">3.</span>
                  <span>Tap <strong>Add</strong> in the top-right corner.</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs rounded-lg transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Android Manual Guide Modal (if prompt wasn't fired yet by Chrome) */}
      {showAndroidGuide && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full p-6 text-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <Smartphone className="w-5 h-5 text-emerald-600" />
                <span>Install on Android Phone</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAndroidGuide(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600">
              <p>Install {schoolName} directly as an Android App:</p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                <div className="flex items-start gap-2">
                  <span className="font-bold text-emerald-700">1.</span>
                  <span>Tap the <strong>three dots (⋮)</strong> menu in Google Chrome on your phone.</span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="font-bold text-emerald-700">2.</span>
                  <span>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="font-bold text-emerald-700">3.</span>
                  <span>Tap <strong>Install</strong>. The app icon will appear on your phone home screen!</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-emerald-700 font-medium text-[11px] pt-1">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Zero download charges · Direct school UPI fee payment ready</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAndroidGuide(false)}
              className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs rounded-lg transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
