import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, X, ArrowRight, Sparkles } from 'lucide-react';
import { SERVICES, SERVICE_SKUS, SERVICE_SUBCATEGORIES } from '../data/mockData';
import type { ServiceId, ServiceSubCategory } from '../types';

interface SubCategorySheetModalProps {
  open: boolean;
  serviceId: ServiceId | null;
  isHi: boolean;
  onClose: () => void;
  onSelect: (serviceId: ServiceId, subCategoryId: string | null) => void;
}

export default function SubCategorySheetModal({
  open,
  serviceId,
  isHi,
  onClose,
  onSelect,
}: SubCategorySheetModalProps) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);

  // Manage smooth CSS mount + two-frame slide-up / slide-down animation
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let unmountTimer: ReturnType<typeof setTimeout> | null = null;

    if (open && serviceId) {
      setRendered(true);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
        });
      });
    } else {
      setVisible(false);
      unmountTimer = setTimeout(() => {
        setRendered(false);
      }, 300);
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      if (unmountTimer) clearTimeout(unmountTimer);
    };
  }, [open, serviceId]);

  // Body scroll lock & Escape handler without layout jump
  useEffect(() => {
    if (!rendered) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [rendered, onClose]);

  const service = useMemo(
    () => (serviceId ? SERVICES.find((s) => s.id === serviceId) || null : null),
    [serviceId]
  );

  const subCategories: ServiceSubCategory[] = useMemo(
    () => (serviceId ? SERVICE_SUBCATEGORIES[serviceId] || [] : []),
    [serviceId]
  );

  const skuStatsBySub = useMemo(() => {
    const stats: Record<string, { count: number; minPrice: number }> = {};
    if (!serviceId) return stats;
    SERVICE_SKUS.filter((sku) => sku.serviceId === serviceId).forEach((sku) => {
      if (!sku.subCategory) return;
      const existing = stats[sku.subCategory];
      if (!existing) {
        stats[sku.subCategory] = { count: 1, minPrice: sku.price };
      } else {
        existing.count += 1;
        if (sku.price < existing.minPrice) existing.minPrice = sku.price;
      }
    });
    return stats;
  }, [serviceId]);

  if (!rendered || !service || subCategories.length === 0 || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="subcategory-sheet-title"
      className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4"
    >
      {/* Dimmed Backdrop */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className={`fixed inset-0 bg-[#0B2545]/60 backdrop-blur-[2px] transition-opacity duration-300 ease-out ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Animated Slide-Up Sheet (Mobile Bottom Sheet / Desktop Clean Modal) */}
      <div
        className={`relative z-10 w-full md:max-w-lg bg-[#FAF9F5] border-t md:border border-slate-200/90 rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden transition-all duration-300 ease-out transform ${
          visible
            ? 'translate-y-0 opacity-100 md:scale-100'
            : 'translate-y-full opacity-0 md:translate-y-6 md:scale-95'
        }`}
      >
        {/* Mobile Drag Handle */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden bg-white">
          <span className="h-1.5 w-11 rounded-full bg-slate-300" />
        </div>

        {/* Sheet Header */}
        <div className="bg-white px-5 pt-3 pb-4 md:pt-5 border-b border-[#EAE7DC] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {service.iconImage && (
              <div className="h-12 w-12 rounded-xl overflow-hidden bg-slate-100 border border-slate-200/80 shrink-0 shadow-2xs">
                <img
                  src={service.iconImage}
                  alt={service.title}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-teal-700">
                <Sparkles className="h-3 w-3 text-[#E59A2B] shrink-0" />
                {isHi ? 'श्रेणी चुनें' : 'Select sub-service'}
              </span>
              <h2
                id="subcategory-sheet-title"
                className="font-display text-lg md:text-xl font-black text-[#0B2545] leading-tight truncate"
              >
                {service.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close selector"
            className="h-9 w-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Sub-Category Options List */}
        <div className="p-4 sm:p-5 space-y-3 max-h-[68vh] overflow-y-auto">
          {subCategories.map((sub) => {
            const stat = skuStatsBySub[sub.id];
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => onSelect(service.id, sub.id)}
                className="group w-full text-left bg-white hover:bg-teal-50/40 border border-[#E5E2D8] hover:border-teal-500 rounded-2xl p-3.5 sm:p-4 flex items-center gap-3.5 shadow-2xs hover:shadow-md transition-all active:scale-[0.985] cursor-pointer"
              >
                <div className="h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200/80 shrink-0 shadow-2xs">
                  <img
                    src={sub.image}
                    alt={isHi ? sub.titleHi : sub.title}
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="font-display text-base sm:text-[17px] font-black text-[#0B2545] group-hover:text-teal-800 transition-colors">
                      {isHi ? sub.titleHi : sub.title}
                    </h3>
                    {sub.badge && (
                      <span className="inline-flex items-center rounded-full bg-amber-100 border border-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                        {sub.badge}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 leading-snug line-clamp-2">
                    {isHi ? sub.subtitleHi : sub.subtitle}
                  </p>
                  {stat && (
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] font-bold text-teal-700">
                      <span>
                        {stat.count} {stat.count === 1 ? (isHi ? 'सेवा' : 'task') : (isHi ? 'सेवाएं' : 'tasks')}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-[#0B2545]">
                        {isHi ? `₹${stat.minPrice} से` : `From ₹${stat.minPrice}`}
                      </span>
                    </div>
                  )}
                </div>

                <span className="h-9 w-9 rounded-full bg-[#0B2545]/5 group-hover:bg-teal-600 text-[#0B2545] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                  <ChevronRight className="h-4.5 w-4.5" />
                </span>
              </button>
            );
          })}
        </div>

        {/* Footer "View All" Shortcut */}
        <div className="px-4 sm:px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-5 bg-white border-t border-[#EAE7DC]">
          <button
            type="button"
            onClick={() => onSelect(service.id, null)}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-[#0B2545] text-[#0B2545] hover:text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>
              {isHi
                ? `${service.title} की सभी सेवाएं देखें`
                : `View all tasks in ${service.title}`}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
