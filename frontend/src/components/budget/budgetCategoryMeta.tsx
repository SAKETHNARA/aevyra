import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BedDouble,
  Bus,
  CheckCircle2,
  Compass,
  Fuel,
  Milestone,
  Package,
  Shield,
  ShoppingBag,
  Sparkles,
  Ticket,
  Train,
  Utensils,
} from 'lucide-react';
import {formatPaiseInr} from '../../services/budget/budgetSimulatorEngine';
import type {BudgetCategoryId, BudgetSimulationResult} from '../../types';

export const BUDGET_CATEGORY_COLORS: Record<BudgetCategoryId, string> = {
  accommodation: 'var(--chart-1)',
  transportation: 'var(--chart-2)',
  food_drinks: 'var(--chart-3)',
  activities: 'var(--chart-4)',
  fuel: 'var(--chart-5)',
  local_transport: 'var(--chart-6)',
  entry_tickets: 'var(--primary-light)',
  shopping: 'var(--accent-earth)',
  emergency_reserve: 'var(--accent-secondary)',
  tolls: 'var(--semantic-warning)',
  miscellaneous: 'var(--text-secondary)',
};

export function getBudgetCategoryIcon(
  id: BudgetCategoryId,
): React.ComponentType<{className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden']}> {
  switch (id) {
    case 'transportation':
      return Train;
    case 'fuel':
      return Fuel;
    case 'tolls':
      return Milestone;
    case 'accommodation':
      return BedDouble;
    case 'food_drinks':
      return Utensils;
    case 'entry_tickets':
      return Ticket;
    case 'activities':
      return Compass;
    case 'local_transport':
      return Bus;
    case 'shopping':
      return ShoppingBag;
    case 'emergency_reserve':
      return Shield;
    case 'miscellaneous':
    default:
      return Package;
  }
}

export type BudgetUtilizationStateId =
  | 'no_target'
  | 'within'
  | 'approaching'
  | 'utilized'
  | 'over';

export interface BudgetStatusDescriptor {
  state: BudgetUtilizationStateId;
  label: string;
  description: string;
  textClass: string;
  surfaceClass: string;
  barColor: string;
  Icon: React.ComponentType<{className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden']}>;
}

export function getBudgetStatusDescriptor(
  simulation: BudgetSimulationResult,
): BudgetStatusDescriptor {
  if (simulation.totalBudgetPaise <= 0) {
    return {
      state: 'no_target',
      label: 'No Target Budget Set',
      description: 'Enter a target budget in INR to track utilization and remaining headroom.',
      textClass: 'text-amber-700 dark:text-amber-300',
      surfaceClass: 'bg-amber-500/12 border-amber-500/35',
      barColor: 'var(--semantic-warning)',
      Icon: AlertCircle,
    };
  }

  if (simulation.isOverBudget) {
    return {
      state: 'over',
      label: 'Over Budget',
      description: `Estimated spend exceeds target budget by ${formatPaiseInr(simulation.shortfallPaise)}.`,
      textClass: 'text-red-700 dark:text-red-300',
      surfaceClass: 'bg-red-500/12 border-red-500/40',
      barColor: 'var(--semantic-error)',
      Icon: AlertTriangle,
    };
  }

  if (simulation.budgetUtilizationPercent === 100 || simulation.remainingPaise === 0) {
    return {
      state: 'utilized',
      label: 'Budget Fully Utilized',
      description: 'Estimated expenses match your target budget exactly with ₹0 remaining buffer.',
      textClass: 'text-[var(--accent-text)]',
      surfaceClass: 'bg-[var(--sidebar-active-bg)] border-[var(--glass-gold-border)]',
      barColor: 'var(--primary)',
      Icon: Sparkles,
    };
  }

  if (simulation.budgetUtilizationPercent >= 80) {
    return {
      state: 'approaching',
      label: 'Approaching Budget Limit',
      description: `${formatPaiseInr(simulation.remainingPaise)} remaining before reaching your target cap.`,
      textClass: 'text-amber-700 dark:text-amber-300',
      surfaceClass: 'bg-amber-500/12 border-amber-500/35',
      barColor: 'var(--semantic-warning)',
      Icon: AlertTriangle,
    };
  }

  return {
    state: 'within',
    label: 'Within Budget',
    description: `${formatPaiseInr(simulation.remainingPaise)} unallocated headroom inside your target budget.`,
    textClass: 'text-emerald-700 dark:text-emerald-300',
    surfaceClass: 'bg-emerald-500/12 border-emerald-500/35',
    barColor: 'var(--semantic-success)',
    Icon: CheckCircle2,
  };
}
