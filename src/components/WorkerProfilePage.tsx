import { useState, useEffect } from 'react';
import {
    Star,
    BadgeCheck,
    ShieldCheck,
    Clock,
    ArrowLeft,
    CheckCircle2,
    Sparkles,
    Info,
    ArrowRight,
} from 'lucide-react';
import { SERVICE_LABELS, SERVICES, type Worker } from '../data/mockData';
import { useApp } from '../context/AppContext';
import { isNewHelper, toTitleCase } from '../utils/formatters';
import SafetyBadgeModal from './SafetyBadgeModal';
import { AadhaarVerifyExplainer } from './AadhaarVerifyExplainer';

interface Props {
    worker: Worker;
    onBack: () => void;
}

export default function WorkerProfilePage({ worker, onBack }: Props) {
    const { setPreferredHelper, setSelectedCategory, setView, showToast } = useApp();
    const [showSafetyModal, setShowSafetyModal] = useState(false);

    useEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, [worker.id]);

    const categoryMeta = SERVICES.find((s) => s.id === worker.service);
    const startingPrice = categoryMeta?.startingPrice || 119;
    const isVerified = worker.verification_status === 'verified' && (worker.verified === true || worker.is_verified === true);
    const displayName = toTitleCase(worker.name, 'Service Partner');
    const displayArea = toTitleCase(worker.area, 'Deoria');
    const helperIsNew = isNewHelper(worker);

    const handleSelectTasksWithHelper = () => {
        setPreferredHelper(worker);
        setSelectedCategory(worker.service);
        setView('category');
        showToast(`✓ Preferred Helper Selected: ${displayName}`, 'success');
    };

    return (
        <div className="pb-28 max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6 w-full max-w-full overflow-x-hidden">
            <button
                onClick={onBack}
                className="btn-ghost mb-4 inline-flex items-center gap-2 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
                <ArrowLeft className="h-4 w-4" /> Back to Category Rate Card
            </button>

            {/* Profile Header */}
            <div className="card p-4 sm:p-8">
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
                    <div className={`grid h-20 w-20 shrink-0 place-items-center rounded-2xl ${worker.avatarColor} text-white font-bold text-3xl shadow-soft`}>
                        {displayName.charAt(0)}
                    </div>
                    <div className="flex-1">
                        <div className="flex items-center gap-2">
                            <h1 className="font-display text-2xl font-extrabold text-slate-900">{displayName}</h1>
                            {isVerified && <BadgeCheck className="h-6 w-6 text-brand-600" />}
                        </div>
                        <p className="text-slate-500 font-medium">{SERVICE_LABELS[worker.service]} • {displayArea}, Deoria</p>

                        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold text-slate-700">
                            {helperIsNew ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200 px-3 py-0.5 text-xs font-bold">
                                    ✨ New Helper
                                </span>
                            ) : (
                                <>
                                    <span className="flex items-center gap-1 text-amber-500">
                                        <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> {worker.rating}
                                    </span>
                                    <span>•</span>
                                    <span className="text-emerald-700">{worker.jobs} Jobs Completed</span>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <div className="mt-6 border-t border-slate-100 pt-4 flex flex-wrap items-center gap-2.5">
                    {isVerified ? (
                        <>
                            <button
                                onClick={() => setShowSafetyModal(true)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 text-xs font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                            >
                                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Aadhaar Verified
                            </button>
                            <AadhaarVerifyExplainer />
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Deoria Local Onboarding Checked
                            </span>
                        </>
                    ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1.5 text-xs font-bold">
                            <Clock className="h-4 w-4 text-amber-600" />
                            {worker.verification_status === 'pending'
                                ? 'KYC Review in Progress'
                                : worker.verification_status === 'rejected'
                                ? 'KYC Incomplete'
                                : 'KYC Verification Pending'}
                        </span>
                    )}
                </div>
            </div>

            {/* About / Transparent Pricing Note */}
            <div className="mt-6 card p-5 sm:p-6 space-y-4">
                <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 mb-1.5">About {worker.name}</h2>
                    <p className="text-slate-600 text-sm leading-relaxed">
                        Verified local helper serving {worker.area} and nearby Deoria colonies. All bookings follow MadadMitra&apos;s unified task-based rate card (starting from ₹{startingPrice}) with 0% commission deducted from helper earnings.
                    </p>
                </div>

                <div className="rounded-xl bg-brand-50 p-4 flex gap-3 items-start border border-brand-100">
                    <Info className="h-5 w-5 text-brand-600 shrink-0 mt-0.5" />
                    <div>
                        <p className="text-sm font-bold text-brand-900">48-Hour Re-work Guarantee &amp; Pay After Work</p>
                        <p className="text-xs text-brand-700 mt-1">
                            Pay only the tiered ₹29–₹199 booking/Suraksha fee online (or ₹0 with MADADDO), and pay the task rate directly to {worker.name} after service completion.
                        </p>
                    </div>
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                        <Sparkles className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                        <div>
                            <p className="text-xs sm:text-sm font-extrabold text-emerald-950">
                                1x, Weekly (-15%) &amp; Monthly (-35%) Task Rate Card
                            </p>
                            <p className="text-xs text-emerald-800 mt-0.5">
                                Choose your exact household tasks starting from ₹{startingPrice} and lock {worker.name} as your preferred helper.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleSelectTasksWithHelper}
                        className="btn-primary py-2.5 px-4 text-xs font-bold rounded-xl shrink-0 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                        <span>Request Preferred Helper</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                </div>
            </div>

            {/* Bottom Bar for Unified Task-Based Booking */}
            <div className="fixed bottom-0 inset-x-0 border-t border-slate-200 bg-white px-3 sm:px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-2xl z-40 box-border">
                <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-slate-500 truncate">Task Rate Card • Pay After Work</p>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
                            From ₹{startingPrice}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={handleSelectTasksWithHelper}
                        className="btn-primary px-5 sm:px-7 py-3 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                        Select Tasks with {worker.name.split(' ')[0]} →
                    </button>
                </div>
            </div>

            <SafetyBadgeModal open={showSafetyModal} onClose={() => setShowSafetyModal(false)} worker={worker} />
        </div>
    );
}
