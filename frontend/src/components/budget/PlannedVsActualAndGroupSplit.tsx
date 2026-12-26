import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Plus,
  Receipt,
  Scale,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import {GLASS_INPUT_CLASS, GlassButton, GlassPanel} from '../glass';
import {
  BUDGET_CATEGORY_ORDER,
  calculateGroupSettlementPaise,
  formatPaiseInr,
  inrToPaise,
  mapBudgetCategoryToLegacy,
  mapExpenseToBudgetCategory,
  type PlannedVsActualSummary,
} from '../../services/budget/budgetSimulatorEngine';
import type {BudgetCategoryId, ExpenseEntry, GroupSplitMethod} from '../../types';

const SPLIT_METHODS: Array<{id: GroupSplitMethod; label: string; hint: string}> = [
  {id: 'equal', label: 'Equal Split', hint: 'Shared evenly across all active members'},
  {
    id: 'selected_participants',
    label: 'Selected Only',
    hint: 'Split evenly among chosen participants',
  },
  {
    id: 'custom_amount',
    label: 'Custom INR',
    hint: 'Enter exact rupee amounts per participant',
  },
  {
    id: 'percentage',
    label: 'Percentage %',
    hint: 'Assign percentage shares summing to 100%',
  },
];

interface PlannedVsActualAndGroupSplitProps {
  tripId?: string;
  tripTitle: string;
  plannedVsActual: PlannedVsActualSummary;
  expenses: ExpenseEntry[];
  activeMembers: string[];
  onChangeActiveMembers: (next: string[]) => void;
  onAddExpense: (entry: Omit<ExpenseEntry, 'id'>) => void;
  onRemoveExpense: (id: string) => void;
}

export function PlannedVsActualAndGroupSplit({
  tripId,
  tripTitle,
  plannedVsActual,
  expenses,
  activeMembers,
  onChangeActiveMembers,
  onAddExpense,
  onRemoveExpense,
}: PlannedVsActualAndGroupSplitProps) {
  const [newMemberName, setNewMemberName] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [budgetCategory, setBudgetCategory] = useState<BudgetCategoryId>('food_drinks');
  const [paidBy, setPaidBy] = useState(activeMembers[0] ?? 'Aarav');
  const [dayNumber, setDayNumber] = useState(1);
  const [splitMethod, setSplitMethod] = useState<GroupSplitMethod>('equal');
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>(activeMembers);
  const [customAmountsInr, setCustomAmountsInr] = useState<Record<string, string>>({});
  const [customPercentages, setCustomPercentages] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (activeMembers.length > 0 && !activeMembers.includes(paidBy)) {
      setPaidBy(activeMembers[0]);
    }
    setSelectedParticipants((prev) => {
      const kept = prev.filter((name) => activeMembers.includes(name));
      return kept.length > 0 ? kept : [...activeMembers];
    });
  }, [activeMembers, paidBy]);

  const settlement = useMemo(
    () => calculateGroupSettlementPaise(expenses, activeMembers),
    [expenses, activeMembers],
  );

  const amountPaisePreview = useMemo(() => {
    const parsed = Number(amount);
    return Number.isFinite(parsed) && parsed > 0 ? inrToPaise(parsed) : 0;
  }, [amount]);

  const customSumPaise = useMemo(() => {
    return activeMembers.reduce((sum, name) => {
      const n = Number(customAmountsInr[name] ?? 0);
      return sum + (Number.isFinite(n) && n > 0 ? inrToPaise(n) : 0);
    }, 0);
  }, [activeMembers, customAmountsInr]);

  const percentageSum = useMemo(() => {
    return activeMembers.reduce((sum, name) => {
      const n = Number(customPercentages[name] ?? 0);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
  }, [activeMembers, customPercentages]);

  const handleAddMember = () => {
    const clean = newMemberName.trim();
    const candidate = clean || `Traveller ${activeMembers.length + 1}`;
    if (activeMembers.some((m) => m.toLowerCase() === candidate.toLowerCase())) {
      setNewMemberName('');
      return;
    }
    if (activeMembers.length >= 12) return;
    onChangeActiveMembers([...activeMembers, candidate]);
    setNewMemberName('');
  };

  const handleRemoveMember = (name: string) => {
    if (activeMembers.length <= 1) return;
    onChangeActiveMembers(activeMembers.filter((m) => m !== name));
  };

  const toggleParticipant = (name: string) => {
    setSelectedParticipants((prev) => {
      if (prev.includes(name)) {
        return prev.length > 1 ? prev.filter((p) => p !== name) : prev;
      }
      return [...prev, name];
    });
  };

  const autofillEqualCustomAmounts = () => {
    if (amountPaisePreview <= 0 || activeMembers.length === 0) return;
    const base = Math.floor(amountPaisePreview / activeMembers.length);
    const rem = amountPaisePreview - base * activeMembers.length;
    const next: Record<string, string> = {};
    activeMembers.forEach((name, idx) => {
      const p = base + (idx < rem ? 1 : 0);
      next[name] = (p / 100).toFixed(p % 100 === 0 ? 0 : 2);
    });
    setCustomAmountsInr(next);
  };

  const autofillEqualPercentages = () => {
    if (activeMembers.length === 0) return;
    const base = Math.floor(10000 / activeMembers.length) / 100;
    const next: Record<string, string> = {};
    let running = 0;
    activeMembers.forEach((name, idx) => {
      if (idx === activeMembers.length - 1) {
        const last = Math.max(0, Number((100 - running).toFixed(2)));
        next[name] = String(last);
      } else {
        next[name] = String(base);
        running += base;
      }
    });
    setCustomPercentages(next);
  };

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedAmount = Number(amount);
    if (!title.trim()) {
      setFormError('Enter an expense description.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Enter a valid amount greater than ₹0.');
      return;
    }

    const totalPaise = inrToPaise(parsedAmount);
    let participantNames: string[] = [...activeMembers];
    let customSharesPaise: Record<string, number> | undefined;
    let percentagesPayload: Record<string, number> | undefined;

    if (splitMethod === 'selected_participants') {
      if (selectedParticipants.length === 0) {
        setFormError('Select at least one participant to split this expense.');
        return;
      }
      participantNames = [...selectedParticipants];
    } else if (splitMethod === 'custom_amount') {
      const shares: Record<string, number> = {};
      let sumPaise = 0;
      const included: string[] = [];
      for (const name of activeMembers) {
        const val = Number(customAmountsInr[name] ?? 0);
        const paise = Number.isFinite(val) && val > 0 ? inrToPaise(val) : 0;
        if (paise > 0) {
          shares[name] = paise;
          included.push(name);
          sumPaise += paise;
        }
      }
      if (included.length === 0) {
        setFormError('Enter at least one custom participant amount.');
        return;
      }
      if (sumPaise !== totalPaise) {
        setFormError(
          `Custom amounts sum to ${formatPaiseInr(sumPaise)}, which must match ${formatPaiseInr(totalPaise)}.`,
        );
        return;
      }
      participantNames = included;
      customSharesPaise = shares;
    } else if (splitMethod === 'percentage') {
      const pcts: Record<string, number> = {};
      let sumPct = 0;
      const included: string[] = [];
      for (const name of activeMembers) {
        const val = Number(customPercentages[name] ?? 0);
        if (Number.isFinite(val) && val > 0) {
          pcts[name] = val;
          included.push(name);
          sumPct += val;
        }
      }
      if (included.length === 0) {
        setFormError('Enter percentage shares for participating members.');
        return;
      }
      if (Math.abs(sumPct - 100) > 0.05) {
        setFormError(`Percentages currently total ${sumPct.toFixed(2)}% (must equal 100%).`);
        return;
      }
      participantNames = included;
      percentagesPayload = pcts;
    }

    onAddExpense({
      tripId,
      title: title.trim(),
      category: mapBudgetCategoryToLegacy(budgetCategory),
      budgetCategory,
      amountInr: totalPaise / 100,
      paidBy: paidBy || activeMembers[0] || 'Traveller 1',
      dayNumber: Math.max(1, Math.round(dayNumber || 1)),
      splitMethod,
      participantNames,
      customSharesPaise,
      customPercentages: percentagesPayload,
    });

    setTitle('');
    setAmount('');
    setCustomAmountsInr({});
    setCustomPercentages({});
    setFormError(null);
  };

  const categoryLabelById = useMemo(
    () =>
      BUDGET_CATEGORY_ORDER.reduce(
        (acc, item) => {
          acc[item.id] = item.label;
          return acc;
        },
        {} as Record<BudgetCategoryId, string>,
      ),
    [],
  );

  return (
    <div className="space-y-6">
      {/* 1. Planned vs Actual 11-Category Reconciliation */}
      <GlassPanel variant="strong" goldBorder className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Planned vs Actual · User-Entered Expenses Only</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Category Variance — {tripTitle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-mono-tabular">
            <div>
              <span className="text-[var(--text-muted)] block">Planned Total</span>
              <span className="font-semibold text-[var(--text-primary)]">
                {formatPaiseInr(plannedVsActual.totalPlannedPaise)}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Logged Actual</span>
              <span className="font-semibold text-[var(--text-primary)]">
                {formatPaiseInr(plannedVsActual.totalActualPaise)}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">
                {plannedVsActual.overspendPaise > 0 ? 'Overspent' : 'Remaining'}
              </span>
              <span
                className={`font-semibold ${
                  plannedVsActual.overspendPaise > 0
                    ? 'text-red-500 dark:text-red-300'
                    : 'text-[var(--accent-text)]'
                }`}
              >
                {plannedVsActual.overspendPaise > 0
                  ? `-${formatPaiseInr(plannedVsActual.overspendPaise)}`
                  : formatPaiseInr(plannedVsActual.remainingPaise)}
              </span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--glass-border-subtle)] text-[var(--text-muted)]">
                <th className="py-2.5 pr-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium text-right">Planned</th>
                <th className="py-2.5 px-3 font-medium text-right">Actual</th>
                <th className="py-2.5 px-3 font-medium text-right">Variance</th>
                <th className="py-2.5 pl-3 font-medium w-36 hidden sm:table-cell">Utilization</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--glass-border-subtle)]">
              {plannedVsActual.categories.map((row) => {
                const isOver = row.overspendPaise > 0;
                const fillPct = Math.min(100, row.percentUsed);
                return (
                  <tr key={row.id} className="hover:bg-[var(--glass-light)] transition-colors">
                    <td className="py-3 pr-3 font-medium text-[var(--text-primary)]">
                      {row.label}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-[var(--text-secondary)]">
                      {formatPaiseInr(row.plannedPaise)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {formatPaiseInr(row.actualPaise)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono-tabular font-semibold ${
                        isOver ? 'text-red-500 dark:text-red-300' : 'text-[var(--accent-text)]'
                      }`}
                    >
                      {isOver
                        ? `+${formatPaiseInr(row.overspendPaise)} over`
                        : `${formatPaiseInr(row.remainingPaise)} left`}
                    </td>
                    <td className="py-3 pl-3 hidden sm:table-cell">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isOver ? 'bg-red-500' : ''
                            }`}
                            style={{
                              width: `${fillPct}%`,
                              backgroundImage: isOver ? undefined : 'var(--gold-gradient)',
                            }}
                          />
                        </div>
                        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-9 text-right">
                          {row.percentUsed}%
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--glass-gold-border)] font-semibold">
                <td className="py-3 pr-3 text-[var(--text-primary)]">Total Across 11 Categories</td>
                <td className="py-3 px-3 text-right font-mono-tabular text-[var(--text-primary)]">
                  {formatPaiseInr(plannedVsActual.totalPlannedPaise)}
                </td>
                <td className="py-3 px-3 text-right font-mono-tabular text-[var(--text-primary)]">
                  {formatPaiseInr(plannedVsActual.totalActualPaise)}
                </td>
                <td
                  className={`py-3 px-3 text-right font-mono-tabular ${
                    plannedVsActual.overspendPaise > 0
                      ? 'text-red-500 dark:text-red-300'
                      : 'text-[var(--accent-text)]'
                  }`}
                >
                  {plannedVsActual.overspendPaise > 0
                    ? `+${formatPaiseInr(plannedVsActual.overspendPaise)} over`
                    : `${formatPaiseInr(plannedVsActual.remainingPaise)} left`}
                </td>
                <td className="py-3 pl-3 hidden sm:table-cell" />
              </tr>
            </tfoot>
          </table>
        </div>
      </GlassPanel>

      {/* 2. Group Settlement + Log Expense & Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-6">
          <GlassPanel variant="strong" goldBorder className="space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Exact Integer-Paise Group Split</span>
                </p>
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                  Member Balances &amp; Settlement
                </h2>
              </div>
              <div className="text-right font-mono-tabular">
                <span className="text-[11px] text-[var(--text-muted)] block">Total Logged</span>
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {formatPaiseInr(settlement.totalExpensePaise)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  Active Group Members ({activeMembers.length})
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Removed payers stay preserved in history
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeMembers.map((name) => (
                  <div
                    key={name}
                    className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full aevyra-glass-inner text-xs text-[var(--text-primary)]"
                  >
                    <span className="font-medium">{name}</span>
                    {activeMembers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(name)}
                        aria-label={`Remove ${name} from active group`}
                        title={`Remove ${name} (historical payments remain preserved)`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] cursor-pointer transition-colors"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddMember();
                    }
                  }}
                  placeholder="Add member name (e.g., Meera)"
                  aria-label="New group member name"
                  className={`${GLASS_INPUT_CLASS} flex-1 py-2 text-xs`}
                />
                <GlassButton
                  type="button"
                  size="sm"
                  variant="glass"
                  onClick={handleAddMember}
                  className="rounded-full min-h-[44px] px-4 shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add</span>
                </GlassButton>
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--glass-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                Per-Member Balance
              </h3>
              <div className="divide-y divide-[var(--glass-border-subtle)]">
                {settlement.balances.map((b) => {
                  const statusColor =
                    b.netBalancePaise > 0
                      ? 'text-[var(--accent-text)]'
                      : b.netBalancePaise < 0
                        ? 'text-red-500 dark:text-red-300'
                        : 'text-[var(--text-muted)]';
                  return (
                    <div
                      key={b.name}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[var(--text-primary)]">{b.name}</span>
                          {b.isHistoricalRemoved && (
                            <span className="text-[11px] text-[var(--text-muted)]">
                              · Historical
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                          Paid {formatPaiseInr(b.paidPaise)} · Share {formatPaiseInr(b.owedPaise)}
                        </p>
                      </div>
                      <span className={`font-semibold font-mono-tabular shrink-0 ${statusColor}`}>
                        {b.netBalancePaise > 0
                          ? `Receives ${formatPaiseInr(b.netBalancePaise)}`
                          : b.netBalancePaise < 0
                            ? `Owes ${formatPaiseInr(Math.abs(b.netBalancePaise))}`
                            : 'Settled'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--glass-border-subtle)] pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                  Who Owes Whom
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[var(--accent-text)]">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Drift: {formatPaiseInr(settlement.reconciliationDeltaPaise, {forceDecimals: true})}
                  </span>
                </span>
              </div>

              {settlement.transfers.length === 0 ? (
                <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 text-xs text-[var(--text-secondary)] flex items-center gap-2">
                  <CheckCircle2
                    className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>All logged group balances are currently settled.</span>
                </div>
              ) : (
                <ul className="space-y-2">
                  {settlement.transfers.map((tx, idx) => (
                    <li
                      key={`${tx.fromName}_${tx.toName}_${idx}`}
                      className="rounded-[var(--radius-md)] aevyra-glass-inner border-[var(--glass-gold-border)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {tx.fromName}
                        </span>
                        <ArrowRight
                          className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {tx.toName}
                        </span>
                      </div>
                      <span className="font-semibold font-mono-tabular text-[var(--accent-text)] shrink-0">
                        {formatPaiseInr(tx.amountPaise)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                Local settlement guidance only. Aevyra does not process UPI, card, or bank
                payments.
              </p>
            </div>
          </GlassPanel>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <form
            onSubmit={handleSubmitExpense}
            className="rounded-[var(--radius-glass)] aevyra-glass-strong border-[var(--glass-gold-border)] p-5 sm:p-6 space-y-4 aevyra-card-glow"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                Log Actual Expense
              </h2>
              <span className="text-[11px] text-[var(--text-muted)]">
                Synced with Active Journey Mode
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Description (e.g., Homestay dinner, NH44 toll)"
                aria-label="Expense description"
                className={GLASS_INPUT_CLASS}
              />
              <input
                type="number"
                min={0.01}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount in INR (₹)"
                aria-label="Amount in INR"
                className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
              />
              <select
                value={budgetCategory}
                onChange={(e) => setBudgetCategory(e.target.value as BudgetCategoryId)}
                aria-label="Budget expense category"
                className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
              >
                {BUDGET_CATEGORY_ORDER.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={paidBy}
                  onChange={(e) => setPaidBy(e.target.value)}
                  aria-label="Paid by member"
                  className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                >
                  {activeMembers.map((n) => (
                    <option key={n} value={n}>
                      Paid by: {n}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={dayNumber}
                  onChange={(e) => setDayNumber(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Trip day number"
                  title="Trip day number"
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                />
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Split Method
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {SPLIT_METHODS.find((m) => m.id === splitMethod)?.hint}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SPLIT_METHODS.map((m) => {
                  const active = splitMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSplitMethod(m.id);
                        setFormError(null);
                      }}
                      className={`min-h-[44px] px-3 py-2 rounded-[var(--radius-md)] text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'aevyra-gold-btn'
                          : 'aevyra-glass-inner text-[var(--text-secondary)] hover:border-[var(--glass-gold-border)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {splitMethod === 'selected_participants' && (
                <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 space-y-2">
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    Select participants sharing this expense ({selectedParticipants.length} selected)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {activeMembers.map((name) => {
                      const checked = selectedParticipants.includes(name);
                      return (
                        <label
                          key={name}
                          className={`inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer border transition-colors ${
                            checked
                              ? 'bg-[var(--surface-selected)] border-[var(--glass-gold-border)] text-[var(--text-primary)]'
                              : 'bg-[var(--glass-surface)] border-[var(--glass-border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleParticipant(name)}
                            className="accent-[var(--primary)]"
                          />
                          <span>{name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {splitMethod === 'custom_amount' && (
                <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      Custom INR per member
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono-tabular font-semibold ${
                          amountPaisePreview > 0 && customSumPaise === amountPaisePreview
                            ? 'text-[var(--accent-text)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Assigned {formatPaiseInr(customSumPaise)} /{' '}
                        {formatPaiseInr(amountPaisePreview)}
                      </span>
                      <button
                        type="button"
                        onClick={autofillEqualCustomAmounts}
                          className="min-h-[44px] text-[11px] font-semibold text-[var(--accent-text)] underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        Auto-fill equal
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeMembers.map((name) => (
                      <label key={name} className="flex items-center gap-2 text-xs">
                        <span className="w-24 truncate text-[var(--text-secondary)] font-medium">
                          {name}
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={customAmountsInr[name] ?? ''}
                          onChange={(e) =>
                            setCustomAmountsInr((prev) => ({...prev, [name]: e.target.value}))
                          }
                          placeholder="0.00"
                          aria-label={`Custom amount for ${name}`}
                          className={`${GLASS_INPUT_CLASS} flex-1 py-2 text-xs font-mono-tabular`}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {splitMethod === 'percentage' && (
                <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      Percentage share per member
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono-tabular font-semibold ${
                          Math.abs(percentageSum - 100) <= 0.05
                            ? 'text-[var(--accent-text)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Total: {percentageSum.toFixed(2)}% / 100%
                      </span>
                      <button
                        type="button"
                        onClick={autofillEqualPercentages}
                        className="min-h-[44px] text-[11px] font-semibold text-[var(--accent-text)] underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        Auto-fill equal
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeMembers.map((name) => (
                      <label key={name} className="flex items-center gap-2 text-xs">
                        <span className="w-24 truncate text-[var(--text-secondary)] font-medium">
                          {name}
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={customPercentages[name] ?? ''}
                          onChange={(e) =>
                            setCustomPercentages((prev) => ({...prev, [name]: e.target.value}))
                          }
                          placeholder="0%"
                          aria-label={`Percentage share for ${name}`}
                          className={`${GLASS_INPUT_CLASS} flex-1 py-2 text-xs font-mono-tabular`}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] bg-red-500/10 border border-red-400/40 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300 flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <button
              type="submit"
              className="aevyra-gold-btn min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Expense</span>
            </button>
          </form>

          <div className="rounded-[var(--radius-glass)] aevyra-glass-strong overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--glass-border-subtle)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  Expense Ledger
                </h2>
              </div>
              <span className="text-xs text-[var(--accent-text)] font-mono-tabular font-medium">
                {expenses.length} {expenses.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {expenses.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[var(--text-muted)]">
                No actual expenses logged for this trip yet. Add one above or record spending live
                from Active Journey Mode.
              </div>
            ) : (
              <div className="divide-y divide-[var(--glass-border-subtle)]">
                {expenses.map((item) => {
                  const catId = mapExpenseToBudgetCategory(item);
                  const catLabel = categoryLabelById[catId] ?? item.category;
                  const splitLabel =
                    item.splitMethod === 'custom_amount'
                      ? 'Custom split'
                      : item.splitMethod === 'percentage'
                        ? 'Percentage split'
                        : item.splitMethod === 'selected_participants'
                          ? `Split (${item.participantNames?.length ?? 1})`
                          : 'Equal split';

                  return (
                    <div
                      key={item.id}
                      className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-[var(--glass-light)] transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {catLabel} · Paid by {item.paidBy} · Day {item.dayNumber} · {splitLabel}
                          {item.isSampleDemo ? ' · Demo' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-semibold font-mono-tabular text-[var(--text-primary)]">
                          {formatPaiseInr(inrToPaise(item.amountInr))}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveExpense(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full aevyra-glass-inner text-[var(--text-muted)] hover:text-red-400 hover:border-red-400/50 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
