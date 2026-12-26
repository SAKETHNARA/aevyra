import {useState} from 'react';
import {CheckCircle2, Layers, Lightbulb, Save, Sparkles} from 'lucide-react';
import {GLASS_INPUT_CLASS, GlassPanel} from '../glass';
import {
  formatPaiseInr,
  summarizeScenarioForComparison,
} from '../../services/budget/budgetSimulatorEngine';
import type {
  BudgetScenario,
  BudgetSimulationResult,
  BudgetSimulatorConfig,
} from '../../types';

interface BudgetScenariosAndIntelligenceProps {
  scenarios: BudgetScenario[];
  activeScenarioId: string | null;
  simulation: BudgetSimulationResult;
  onApplyScenario: (scenarioId: string) => void;
  onSaveCurrentToSlot: (slotIndex: 0 | 1 | 2, name: string) => void;
  onApplyRecommendationPatch: (patch: Partial<BudgetSimulatorConfig>) => void;
}

export function BudgetScenariosAndIntelligence({
  scenarios,
  activeScenarioId,
  simulation,
  onApplyScenario,
  onSaveCurrentToSlot,
  onApplyRecommendationPatch,
}: BudgetScenariosAndIntelligenceProps) {
  const [slotIndex, setSlotIndex] = useState<0 | 1 | 2>(1);
  const [customScenarioName, setCustomScenarioName] = useState('My Custom Plan');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      {/* Up to 3 Scenarios Comparison */}
      <GlassPanel variant="strong" goldBorder className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--glass-border-subtle)] pb-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Budget Scenario Comparison · Up to 3 Saved Scenarios</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Compare Budget, Standard &amp; Premium Plans
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={customScenarioName}
              onChange={(e) => setCustomScenarioName(e.target.value)}
              placeholder="Scenario name"
              aria-label="Scenario name to save"
              className={`${GLASS_INPUT_CLASS} w-44 py-2 text-xs`}
            />
            <select
              value={slotIndex}
              onChange={(e) => setSlotIndex(Number(e.target.value) as 0 | 1 | 2)}
              aria-label="Select scenario slot"
              className={`${GLASS_INPUT_CLASS} w-24 py-2 text-xs [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
            >
              <option value={0}>Slot 1</option>
              <option value={1}>Slot 2</option>
              <option value={2}>Slot 3</option>
            </select>
            <button
              type="button"
              onClick={() => {
                onSaveCurrentToSlot(slotIndex, customScenarioName);
                setStatusMessage(`Saved current simulation into Slot ${slotIndex + 1}.`);
              }}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Save className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Save Current</span>
            </button>
          </div>
        </div>

        {statusMessage && (
          <p role="status" className="text-xs text-[var(--accent-text)] font-medium">
            {statusMessage}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {scenarios.slice(0, 3).map((scenario) => {
            const summary = summarizeScenarioForComparison(scenario);
            const isActive = activeScenarioId === scenario.id;
            return (
              <div
                key={scenario.id}
                className={`rounded-[var(--radius-md)] p-5 flex flex-col justify-between gap-4 transition-all ${
                  isActive
                    ? 'aevyra-glass-inner border-[var(--glass-gold-border)] ring-1 ring-[var(--border-focus)]/35'
                    : 'aevyra-glass-inner'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-[var(--accent-text)] font-medium capitalize">
                        {scenario.style} plan
                      </p>
                      <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                        {scenario.name}
                      </h3>
                    </div>
                    {isActive && (
                      <CheckCircle2
                        className="w-5 h-5 text-[var(--accent-text)] shrink-0"
                        aria-label="Applied scenario"
                      />
                    )}
                  </div>

                  <div className="space-y-2 text-xs border-t border-[var(--glass-border-subtle)] pt-3">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Accommodation</span>
                      <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        {formatPaiseInr(summary.accommodationPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Transport</span>
                      <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        {formatPaiseInr(summary.transportPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Food</span>
                      <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        {formatPaiseInr(summary.foodPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Activities &amp; Tickets</span>
                      <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        {formatPaiseInr(summary.activitiesPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-[var(--glass-border-subtle)] pt-2">
                      <span className="font-semibold text-[var(--text-primary)]">Total Cost</span>
                      <span
                        className={`font-mono-tabular font-semibold ${
                          summary.isOverBudget
                            ? 'text-red-500 dark:text-red-300'
                            : 'text-[var(--accent-text)]'
                        }`}
                      >
                        {formatPaiseInr(summary.totalPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Cost / Traveller</span>
                      <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                        {formatPaiseInr(summary.perTravellerPaise)}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onApplyScenario(scenario.id)}
                  className={`min-h-[44px] w-full px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                    isActive
                      ? 'bg-[var(--glass-surface)] border border-[var(--glass-gold-border)] text-[var(--text-primary)] hover:bg-[var(--glass-hover)]'
                      : 'aevyra-gold-btn'
                  }`}
                >
                  {isActive ? 'Applied · Re-sync to Itinerary' : 'Apply to Itinerary'}
                </button>
              </div>
            );
          })}
        </div>
      </GlassPanel>

      {/* Budget Intelligence Recommendations */}
      <GlassPanel variant="strong" goldBorder className="space-y-4">
        <div className="space-y-1 border-b border-[var(--glass-border-subtle)] pb-3.5">
          <p className="text-xs font-medium text-[var(--accent-text)] inline-flex items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Budget Intelligence · Calculated From Your Entered Inputs</span>
          </p>
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Actionable Cost Optimization Suggestions
          </h2>
        </div>

        {simulation.recommendations.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Your simulated allocation is well balanced against your target budget. Adjust any stay,
            transport, or activity sliders to explore further scenarios.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {simulation.recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">{rec.title}</h3>
                    {rec.estimatedSavingsPaise > 0 && (
                      <span className="text-xs font-mono-tabular font-semibold text-[var(--accent-text)] shrink-0">
                        Save {formatPaiseInr(rec.estimatedSavingsPaise)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {rec.detail}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onApplyRecommendationPatch(rec.patch)}
                  className="min-h-[44px] self-start px-4 py-2 rounded-full bg-[var(--glass-surface)] border border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--glass-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>{rec.actionLabel}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
