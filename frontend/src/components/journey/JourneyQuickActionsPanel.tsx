import React, {useRef, useState} from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Compass,
  ExternalLink,
  FileText,
  Fuel,
  HeartPulse,
  PhoneCall,
  Pill,
  Plus,
  Printer,
  ShieldAlert,
  Sparkles,
  Utensils,
  Wallet,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {GLASS_INPUT_CLASS, GlassModal, GlassPanel} from '../glass';
import {buildGoogleMapsNearbySearchUrl} from '../../services/journey/journeyEngine';
import type {
  ExpenseEntry,
  ItineraryActivity,
  JourneyLocationReading,
  MemoryItem,
  TripItinerary,
} from '../../types';

interface JourneyQuickActionsPanelProps {
  trip: TripItinerary;
  currentDayNumber: number;
  focusStop: ItineraryActivity | null;
  effectiveLocation: JourneyLocationReading | null;
  onAddExpense: (entry: Omit<ExpenseEntry, 'id' | 'createdAtIso'>) => ExpenseEntry;
  onAddMemory: (entry: Omit<MemoryItem, 'id' | 'capturedAtIso'>) => MemoryItem;
  onOpenAddNearbyAttraction: () => void;
  onActionFeedback: (message: string) => void;
}

const EXPENSE_CATEGORIES: ExpenseEntry['category'][] = [
  'Food',
  'Transit',
  'Activities',
  'Stay',
  'Gear',
];

async function compressImageFileToDataUrl(file: File, maxDim = 960): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not decode image.'));
      };
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(typeof reader.result === 'string' ? reader.result : '');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      } else {
        reject(new Error('Invalid image payload.'));
      }
    };
    reader.readAsDataURL(file);
  });
}

export function JourneyQuickActionsPanel({
  trip,
  currentDayNumber,
  focusStop,
  effectiveLocation,
  onAddExpense,
  onAddMemory,
  onOpenAddNearbyAttraction,
  onActionFeedback,
}: JourneyQuickActionsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeModal, setActiveModal] = useState<
    null | 'expense' | 'memory' | 'emergency' | 'offline'
  >(null);

  // Add Expense form state
  const memberNames =
    trip.members.length > 0 ? trip.members.map((m) => m.name) : ['Traveller 1'];
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseEntry['category']>('Food');
  const [expPaidBy, setExpPaidBy] = useState(memberNames[0] ?? 'Traveller 1');

  // Add Memory / Captured Photo state
  const [memLocation, setMemLocation] = useState('');
  const [memCaption, setMemCaption] = useState('');
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const anchor = effectiveLocation
    ? {lat: effectiveLocation.lat, lng: effectiveLocation.lng, label: effectiveLocation.label}
    : focusStop
      ? {
          lat: focusStop.coordinates.lat,
          lng: focusStop.coordinates.lng,
          label: focusStop.location || focusStop.title,
        }
      : {lat: 20.5937, lng: 78.9629, label: trip.destinations[0] || trip.title};

  const foodUrl = buildGoogleMapsNearbySearchUrl('restaurants local food', anchor);
  const fuelUrl = buildGoogleMapsNearbySearchUrl('petrol pump fuel station', anchor);
  const pharmacyUrl = buildGoogleMapsNearbySearchUrl('pharmacy medical store', anchor);
  const hospitalUrl = buildGoogleMapsNearbySearchUrl('hospital emergency clinic', anchor);
  const policeUrl = buildGoogleMapsNearbySearchUrl('police station', anchor);

  const openExpenseModal = () => {
    setExpTitle(focusStop ? `${focusStop.title} expense` : '');
    setExpAmount('');
    setExpCategory('Food');
    setExpPaidBy(memberNames[0] ?? 'Traveller 1');
    setActiveModal('expense');
  };

  const openMemoryModal = (photoDataUrl: string | null = null) => {
    setCapturedPhotoUrl(photoDataUrl);
    setPhotoError(null);
    setMemLocation(
      focusStop ? `${focusStop.title}, ${focusStop.location}` : trip.destinations[0] || trip.title,
    );
    setMemCaption('');
    setActiveModal('memory');
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      openMemoryModal(dataUrl);
    } catch {
      setPhotoError(
        'Unable to read the selected photo. You can still log a written travel memory.',
      );
      openMemoryModal(null);
    }
  };

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(expAmount);
    if (!expTitle.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    onAddExpense({
      tripId: trip.id,
      title: expTitle.trim(),
      category: expCategory,
      amountInr: Math.round(numeric),
      paidBy: expPaidBy,
      dayNumber: currentDayNumber,
    });
    setActiveModal(null);
    onActionFeedback(
      `Logged ₹${Math.round(numeric).toLocaleString('en-IN')} (${expCategory}) to ${trip.title} expenses.`,
    );
  };

  const handleMemorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memCaption.trim()) return;
    const matchedDest = SAMPLE_DESTINATIONS.find((d) =>
      `${memLocation} ${trip.title}`.toLowerCase().includes(d.name.toLowerCase()),
    );
    const nowTime = new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
    onAddMemory({
      tripId: trip.id,
      tripTitle: trip.title,
      dayNumber: currentDayNumber,
      location: memLocation.trim() || trip.title,
      caption: memCaption.trim(),
      mediaType: 'photo',
      capturedLabel: `Day ${currentDayNumber} · ${nowTime}`,
      imageUrl: capturedPhotoUrl || matchedDest?.imageUrl || trip.imageUrl,
      illustrationVariant: matchedDest?.illustrationVariant || trip.illustrationVariant,
    });
    setActiveModal(null);
    onActionFeedback(`Saved memory to "${trip.title}" (Day ${currentDayNumber}).`);
  };

  const tileBtnClass =
    'min-h-[54px] px-3.5 py-2.5 rounded-2xl aevyra-glass-inner hover:border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] text-left flex items-center gap-2.5 text-[var(--text-primary)] font-medium cursor-pointer transition-all duration-150 active:scale-[0.98]';

  return (
    <>
      <GlassPanel variant="surface" goldBorder className="space-y-4">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-[var(--accent-text)]">On-The-Road Toolkit</p>
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Quick Travel Actions
          </h3>
        </div>

        {/* Hidden file input for Capture Photo */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void handlePhotoFileSelected(e)}
          className="hidden"
          aria-label="Capture or upload trip photo"
        />

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          <button type="button" onClick={openExpenseModal} className={tileBtnClass}>
            <Wallet className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>Add Expense</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={tileBtnClass}
          >
            <Camera className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>Capture Photo</span>
          </button>

          <button type="button" onClick={() => openMemoryModal(null)} className={tileBtnClass}>
            <Sparkles className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>Add Memory</span>
          </button>

          <button type="button" onClick={onOpenAddNearbyAttraction} className={tileBtnClass}>
            <Compass className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>Add Nearby Stop</span>
          </button>

          <a
            href={foodUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`${tileBtnClass} justify-between`}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Utensils className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span className="truncate">Find Food</span>
            </span>
            <ExternalLink className="w-3 h-3 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          </a>

          <a
            href={fuelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`${tileBtnClass} justify-between`}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Fuel className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span className="truncate">Find Fuel</span>
            </span>
            <ExternalLink className="w-3 h-3 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          </a>

          <a
            href={pharmacyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`${tileBtnClass} justify-between`}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Pill className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span className="truncate">Find Pharmacy</span>
            </span>
            <ExternalLink className="w-3 h-3 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          </a>

          <button
            type="button"
            onClick={() => setActiveModal('emergency')}
            className="min-h-[54px] px-3.5 py-2.5 rounded-2xl border border-amber-400/45 bg-amber-500/12 hover:bg-amber-500/20 text-left flex items-center gap-2.5 text-[var(--text-primary)] font-medium cursor-pointer transition-all duration-150 active:scale-[0.98]"
          >
            <HeartPulse
              className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0"
              aria-hidden="true"
            />
            <span>Emergency Help</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('offline')}
            className={`${tileBtnClass} col-span-2 sm:col-span-1`}
          >
            <FileText className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>Offline Itinerary</span>
          </button>
        </div>

        <p className="text-[11px] text-[var(--text-muted)]">
          Food, fuel, and pharmacy links open official Google Maps search anchored to your current
          location or active stop. Live store hours and availability are verified directly in Google
          Maps.
        </p>
      </GlassPanel>

      {/* Add Expense Modal */}
      <GlassModal
        open={activeModal === 'expense'}
        onClose={() => setActiveModal(null)}
        size="sm"
        subtitle={`Day ${currentDayNumber} · ${trip.title}`}
        title="Add Trip Expense"
      >
        <form onSubmit={handleExpenseSubmit} className="space-y-4">
          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Description</span>
              <input
                type="text"
                required
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="e.g., Chai & snacks, Entry ticket, Auto fare"
                className={GLASS_INPUT_CLASS}
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Amount (INR ₹)</span>
                <input
                  type="number"
                  required
                  min={1}
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="e.g., 450"
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Category</span>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseEntry['category'])}
                  className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Paid By</span>
              <select
                value={expPaidBy}
                onChange={(e) => setExpPaidBy(e.target.value)}
                className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
              >
                {memberNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--glass-border-subtle)]">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save Expense</span>
            </button>
          </div>
        </form>
      </GlassModal>

      {/* Add Memory / Captured Photo Modal */}
      <GlassModal
        open={activeModal === 'memory'}
        onClose={() => setActiveModal(null)}
        size="sm"
        subtitle={`Day ${currentDayNumber} · ${trip.title}`}
        title={capturedPhotoUrl ? 'Save Captured Photo' : 'Add Travel Memory'}
      >
        <form onSubmit={handleMemorySubmit} className="space-y-4">
          {photoError && (
            <p className="text-xs text-amber-600 dark:text-amber-300">{photoError}</p>
          )}

          {capturedPhotoUrl && (
            <div className="rounded-2xl overflow-hidden border border-[var(--glass-border)] max-h-52">
              <img
                src={capturedPhotoUrl}
                alt="Captured journey preview"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Location</span>
              <input
                type="text"
                required
                value={memLocation}
                onChange={(e) => setMemLocation(e.target.value)}
                placeholder="Where are you right now?"
                className={GLASS_INPUT_CLASS}
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Memory Caption</span>
              <textarea
                rows={3}
                required
                value={memCaption}
                onChange={(e) => setMemCaption(e.target.value)}
                placeholder="Write what made this moment memorable..."
                className={`${GLASS_INPUT_CLASS} resize-none`}
              />
            </label>

            {!capturedPhotoUrl && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Attach Photo from Device</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--glass-border-subtle)]">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Archive Memory</span>
            </button>
          </div>
        </form>
      </GlassModal>

      {/* Emergency Assistance Modal (Strictly Verified India National Numbers + Official Maps Links) */}
      <GlassModal
        open={activeModal === 'emergency'}
        onClose={() => setActiveModal(null)}
        size="md"
        subtitle="India National Emergency Helplines"
        title="Emergency Assistance"
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-400/45 bg-amber-500/12 p-3.5 text-xs text-[var(--text-secondary)] flex items-start gap-2.5">
            <ShieldAlert
              className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="leading-relaxed">
              Aevyra does not dispatch emergency services, store local clinic phone books, or
              verify live hospital bed/service availability. Dial official national numbers or
              verify nearby facilities directly.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              {label: 'All-in-One Emergency (ERSS)', num: '112'},
              {label: 'Police', num: '100'},
              {label: 'Ambulance', num: '108'},
              {label: 'Fire Services', num: '101'},
              {label: 'India Tourist Helpline (24x7)', num: '1363'},
              {label: 'Highway Accident Helpline', num: '1033'},
            ].map((item) => (
              <a
                key={item.num}
                href={`tel:${item.num}`}
                className="min-h-[48px] px-3.5 py-2.5 rounded-2xl aevyra-glass-inner hover:border-[var(--glass-gold-border)] flex items-center justify-between gap-2 text-[var(--text-primary)] transition-colors"
              >
                <span className="font-medium">{item.label}</span>
                <span className="font-mono-tabular font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 shrink-0">
                  <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                  {item.num}
                </span>
              </a>
            ))}
          </div>

          <div className="pt-3 border-t border-[var(--glass-border-subtle)] space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Search Nearby Facilities via Google Maps</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={hospitalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Search Hospitals</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <a
                href={policeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
              >
                <span>Search Police Stations</span>
                <ExternalLink
                  className="w-3.5 h-3.5 text-[var(--accent-text)]"
                  aria-hidden="true"
                />
              </a>
            </div>
          </div>
        </div>
      </GlassModal>

      {/* Offline Itinerary Reader Modal */}
      <GlassModal
        open={activeModal === 'offline'}
        onClose={() => setActiveModal(null)}
        size="lg"
        subtitle={`Saved Locally in Browser Storage · ${trip.startDate} to ${trip.endDate}`}
        title={trip.title}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>{trip.routeLabel}</span>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-4 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Print Snapshot</span>
            </button>
          </div>

          <div className="space-y-3.5 text-xs">
            {trip.days.map((day) => (
              <div key={day.dayNumber} className="rounded-2xl aevyra-glass-inner p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    Day {day.dayNumber} · {day.title}
                  </h4>
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    {day.dateIso || day.destinationName}
                  </span>
                </div>
                {day.activities.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No stops planned for this day.</p>
                ) : (
                  <ol className="divide-y divide-[var(--glass-border-subtle)]">
                    {day.activities.map((act, idx) => (
                      <li key={act.id} className="py-2 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--text-primary)]">
                            {idx + 1}. {act.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            {act.location} · {act.category}
                          </p>
                          {act.notes && (
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {act.notes}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0 font-mono-tabular">
                          <span className="font-semibold text-[var(--accent-text)] block">
                            {act.arrivalTime}–{act.departureTime}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            Est. ₹{(act.estimatedExpenseInr || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ))}
          </div>
        </div>
      </GlassModal>
    </>
  );
}
