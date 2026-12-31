import {useMemo} from 'react';
import {AlertCircle, Calculator, Info, RotateCcw} from 'lucide-react';
import {
  estimateTripBudget,
  updateBudgetAssumption,
  type BudgetAssumptionKey,
  type BudgetAssumptionOverrides,
  type TransparentBudgetValue,
} from '../../../../shared/tripBudgetEstimator';
import type {
  BudgetCategory,
  Itinerary,
  TripRequest,
} from '../../../../shared/tripPlannerContracts';
import {GLASS_INPUT_CLASS, GlassPanel} from '../glass';

const CATEGORY_META: Array<{
  key: BudgetCategory;
  label: string;
  overrideKey?: BudgetAssumptionKey;
  unitHint: string;
}> = [
  {
    key: 'transport',
    label: 'Intercity Transport',
    overrideKey: 'transportPerPersonInr',
    unitHint: 'INR / person (total)',
  },
  {
    key: 'accommodation',
    label: 'Accommodation',
    overrideKey: 'accommodationPerNightInr',
    unitHint: 'INR / room-night (ceil(travellers ÷ 2) rooms)',
  },
  {
    key: 'food',
    label: 'Food & Dining',
    overrideKey: 'foodPerPersonPerDayInr',
    unitHint: 'INR / person / day',
  },
  {
    key: 'activities',
    label: 'Activities & Entry',
    overrideKey: 'activitiesPerStopInr',
    unitHint: 'INR / person / stop',
  },
  {
    key: 'contingency',
    label: 'Contingency Buffer',
    unitHint: 'Set % of base OR fixed INR / person',
  },
];

function provenanceLabel(value: TransparentBudgetValue): string {
  if (value.provenance === 'user_override') return 'User override · Estimate';
  if (value.provenance === 'derived_assumption') return 'Derived assumption · Estimate';
  return 'Unverified · Missing';
}

function formatInrOrMissing(value: TransparentBudgetValue): string {
  if (value.amountInr === null) return 'Unavailable';
  return `₹${Math.round(value.amountInr).toLocaleString('en-IN')}`;
}

export interface Stage6BudgetPanelProps {
  tripRequest: TripRequest | null;
  itinerary: Itinerary;
  overrides: BudgetAssumptionOverrides;
  onChangeOverrides: (next: BudgetAssumptionOverrides) => void;
  missingRequestFields?: string[];
}

export function Stage6BudgetPanel({
  tripRequest,
  itinerary,
  overrides,
  onChangeOverrides,
  missingRequestFields = [],
}: Stage6BudgetPanelProps) {
  const estimation = useMemo(() => {
    if (!tripRequest) return {estimate: null, error: null};
    try {
      return {
        estimate: estimateTripBudget(tripRequest, itinerary, overrides),
        error: null,
      };
    } catch (error) {
      return {
        estimate: null,
        error: error instanceof Error ? error.message : 'Unable to compute INR budget estimate.',
      };
    }
  }, [tripRequest, itinerary, overrides]);

  const handleFieldChange = (key: BudgetAssumptionKey, rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      onChangeOverrides(updateBudgetAssumption(overrides, key, null));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    if (key === 'contingencyPercent' && parsed > 100) return;
    onChangeOverrides(updateBudgetAssumption(overrides, key, parsed));
  };

  return (
    <GlassPanel
      variant="surface"
      goldBorder
      className="space-y-4"
      data-testid="stage6-budget-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-medium text-[var(--accent-text)] inline-flex items-center gap-1.5">
            <Calculator className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Transparent INR Budget Estimator</span>
          </p>
          <h4 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Per-Person &amp; Group Cost Breakdown
          </h4>
        </div>

        {Object.keys(overrides).length > 0 && (
          <button
            type="button"
            onClick={() => onChangeOverrides({})}
            className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Clear Overrides</span>
          </button>
        )}
      </div>

      {/* Explicit Estimate-Only Disclaimer */}
      <div
        role="note"
        className="rounded-xl border border-amber-400/45 bg-amber-500/12 px-3.5 py-2.5 text-xs text-[var(--text-primary)] flex items-start gap-2"
      >
        <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="font-semibold">Estimates only — not guaranteed achievable</p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {estimation.estimate?.disclaimer ??
              'All INR figures are user-supplied assumptions or unverified estimates; never confirmed tariffs.'}
          </p>
        </div>
      </div>

      {!tripRequest && (
        <div className="rounded-xl aevyra-glass-inner p-3.5 text-xs text-[var(--text-secondary)] space-y-1">
          <p className="font-semibold text-[var(--text-primary)]">
            Complete required trip inputs to compute INR totals
          </p>
          {missingRequestFields.length > 0 && (
            <p className="font-mono-tabular text-[11px]">
              Missing: {missingRequestFields.join(', ')}
            </p>
          )}
        </div>
      )}

      {estimation.error && (
        <div role="alert" className="rounded-xl border border-red-400/50 bg-red-500/12 p-3 text-xs text-red-700 dark:text-red-200">
          {estimation.error}
        </div>
      )}

      {/* Per-Person vs Group Totals */}
      {estimation.estimate && tripRequest && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">Per-Person Total</span>
                <span className="text-[10px] font-mono-tabular text-[var(--accent-text)]">
                  isEstimate: {String(estimation.estimate.perPersonInr.isEstimate)}
                </span>
              </div>
              <p
                data-testid="stage6-budget-per-person"
                className="font-mono-tabular text-xl font-semibold text-[var(--text-primary)]"
              >
                {formatInrOrMissing(estimation.estimate.perPersonInr)}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {provenanceLabel(estimation.estimate.perPersonInr)}
              </p>
            </div>

            <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  Group Total ({tripRequest.travellersCount}{' '}
                  {tripRequest.travellersCount === 1 ? 'traveller' : 'travellers'})
                </span>
                <span className="text-[10px] font-mono-tabular text-[var(--accent-text)]">
                  isEstimate: {String(estimation.estimate.groupTotalInr.isEstimate)}
                </span>
              </div>
              <p
                data-testid="stage6-budget-group-total"
                className="font-mono-tabular text-xl font-semibold text-[var(--text-primary)]"
              >
                {formatInrOrMissing(estimation.estimate.groupTotalInr)}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {provenanceLabel(estimation.estimate.groupTotalInr)}
              </p>
            </div>
          </div>

          {/* Missing Price Categories Callout */}
          {estimation.estimate.missingPriceCategories.length > 0 && (
            <div
              data-testid="stage6-missing-price-categories"
              className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs space-y-1"
            >
              <p className="font-semibold text-[var(--text-primary)]">
                Missing / unverified price categories ({estimation.estimate.missingPriceCategories.length})
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] font-mono-tabular">
                {estimation.estimate.missingPriceCategories.join(' · ')}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Totals stay unavailable until every category has an explicit assumption or verified fare.
              </p>
            </div>
          )}

          {/* Category Breakdown + Editable Assumptions / Overrides */}
          <div className="space-y-2.5">
            {CATEGORY_META.map((cat) => {
              const value = estimation.estimate![cat.key];
              return (
                <div
                  key={cat.key}
                  className="rounded-xl aevyra-glass-inner p-3 space-y-2 border border-[var(--glass-border)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">{cat.label}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">{cat.unitHint}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-tabular text-sm font-semibold text-[var(--text-primary)]">
                        {formatInrOrMissing(value)}
                      </p>
                      <p className="text-[10px] text-[var(--accent-text)]">
                        {provenanceLabel(value)}
                      </p>
                    </div>
                  </div>

                  {cat.overrideKey ? (
                    <label className="block">
                      <span className="sr-only">{cat.label} override in INR</span>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        placeholder="Leave blank if unverified"
                        aria-label={`${cat.label} assumption in INR`}
                        value={overrides[cat.overrideKey] ?? ''}
                        onChange={(e) => handleFieldChange(cat.overrideKey!, e.target.value)}
                        className={`${GLASS_INPUT_CLASS} min-h-[44px] py-1.5 px-3 text-xs font-mono-tabular`}
                      />
                    </label>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="space-y-1 block">
                        <span className="text-[10px] text-[var(--text-muted)] block">
                          Contingency (%)
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          placeholder="e.g., 10"
                          aria-label="Contingency percentage assumption"
                          value={overrides.contingencyPercent ?? ''}
                          onChange={(e) => handleFieldChange('contingencyPercent', e.target.value)}
                          className={`${GLASS_INPUT_CLASS} min-h-[44px] py-1.5 px-3 text-xs font-mono-tabular`}
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="text-[10px] text-[var(--text-muted)] block">
                          OR Fixed INR / person
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={100}
                          placeholder="e.g., 2000"
                          aria-label="Fixed contingency assumption per person in INR"
                          value={overrides.contingencyPerPersonInr ?? ''}
                          onChange={(e) => handleFieldChange('contingencyPerPersonInr', e.target.value)}
                          className={`${GLASS_INPUT_CLASS} min-h-[44px] py-1.5 px-3 text-xs font-mono-tabular`}
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Transparent Assumptions List */}
          <details className="rounded-xl aevyra-glass-inner p-3 text-xs">
            <summary className="cursor-pointer font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 min-h-[32px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
              <Info className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>View planning assumptions ({estimation.estimate.assumptions.length})</span>
            </summary>
            <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)] list-disc pl-5">
              {estimation.estimate.assumptions.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </details>
        </>
      )}
    </GlassPanel>
  );
}
