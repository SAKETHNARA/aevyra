import {strict as assert} from 'node:assert';
import test from 'node:test';
import {
  buildStylePresetConfig,
  calculateGroupSettlementPaise,
  calculateRoadTripCosts,
  computeExpenseSharesPaise,
  simulateTripBudget,
} from '../../frontend/src/services/budget/budgetSimulatorEngine';
import type {ExpenseEntry} from '../../frontend/src/types';

function expense(overrides: Partial<ExpenseEntry> = {}): ExpenseEntry {
  return {
    id: 'expense-fixture',
    title: 'Fixture expense',
    category: 'Food',
    amountInr: 100,
    paidBy: 'A',
    dayNumber: 1,
    splitMethod: 'equal',
    participantNames: ['A', 'B', 'C'],
    ...overrides,
  };
}

test('equal paise splitting preserves exact totals across required edge amounts', () => {
  for (const [amountInr, memberCount] of [
    [100, 3],
    [1, 3],
    [0.01, 3],
    [999.99, 7],
  ] as const) {
    const members = Array.from({length: memberCount}, (_, index) => `Member ${index + 1}`);
    const shares = computeExpenseSharesPaise(
      expense({amountInr, participantNames: members}),
      members,
    );
    const values = Object.values(shares);
    const total = Math.round(amountInr * 100);
    assert.equal(values.reduce((sum, value) => sum + value, 0), total);
    assert.ok(Math.max(...values) - Math.min(...values) <= 1);
    assert.ok(values.every((value) => value >= 0));
  }
});

test('duplicate participant names do not create extra shares', () => {
  const shares = computeExpenseSharesPaise(
    expense({amountInr: 100, participantNames: ['A', 'A', 'B']}),
    ['A', 'B'],
  );
  assert.deepEqual(shares, {A: 5000, B: 5000});
});

test('custom and percentage splits reconcile to the original amount', () => {
  const custom = computeExpenseSharesPaise(
    expense({
      amountInr: 100.01,
      splitMethod: 'custom_amount',
      customSharesPaise: {A: 3334, B: 3333, C: 3334},
    }),
    ['A', 'B', 'C'],
  );
  const percentage = computeExpenseSharesPaise(
    expense({
      amountInr: 100.01,
      splitMethod: 'percentage',
      customPercentages: {A: 50, B: 30, C: 20},
    }),
    ['A', 'B', 'C'],
  );
  assert.equal(Object.values(custom).reduce((sum, value) => sum + value, 0), 10001);
  assert.equal(Object.values(percentage).reduce((sum, value) => sum + value, 0), 10001);
});

test('settlements conserve exact paise and retain removed historical payers', () => {
  const result = calculateGroupSettlementPaise(
    [
      expense({id: 'expense-a', amountInr: 100.01, paidBy: 'A'}),
      expense({id: 'expense-removed', amountInr: 50, paidBy: 'Former Member'}),
    ],
    ['A', 'B', 'C'],
  );
  assert.equal(result.reconciliationDeltaPaise, 0);
  assert.equal(result.totalExpensePaise, 15001);
  assert.ok(result.transfers.every((transfer) => transfer.amountPaise > 0));
  assert.ok(result.transfers.every((transfer) => transfer.fromName !== transfer.toName));
  assert.equal(result.balances.find((balance) => balance.name === 'Former Member')?.isHistoricalRemoved, true);
});

test('zero-budget simulations remain finite and do not produce infinite utilization', () => {
  const config = buildStylePresetConfig('trip-finance-zero', 'budget', {
    totalBudgetInr: 0,
    travellers: 0,
    days: 0,
  });
  const simulation = simulateTripBudget({...config, totalBudgetInr: 0, travellers: 0, days: 0});
  assert.equal(Number.isFinite(simulation.budgetUtilizationPercent), true);
  assert.equal(simulation.budgetUtilizationPercent, simulation.totalEstimatedPaise > 0 ? 100 : 0);
});

test('petrol and electric road-trip formulas use the configured dimensional units', () => {
  const petrol = calculateRoadTripCosts({
    enabled: true,
    fuelType: 'petrol',
    distanceKm: 100,
    mileage: 10,
    fuelPriceInr: 100,
    vehicleCount: 1,
    estimatedTollsInr: 50,
  });
  const electric = calculateRoadTripCosts({
    enabled: true,
    fuelType: 'electric',
    distanceKm: 100,
    mileage: 5,
    fuelPriceInr: 8,
    vehicleCount: 1,
    estimatedTollsInr: 0,
  });
  assert.equal(petrol.fuelCostPaise, 100000);
  assert.equal(petrol.totalRoadTripPaise, 105000);
  assert.equal(electric.fuelCostPaise, 16000);
  assert.equal(electric.totalRoadTripPaise, 16000);
});

test('invalid road-trip inputs produce warnings rather than non-finite results', () => {
  const result = calculateRoadTripCosts({
    enabled: true,
    fuelType: 'diesel',
    distanceKm: -10,
    mileage: 0,
    fuelPriceInr: Number.NaN,
    vehicleCount: 1,
    estimatedTollsInr: Number.POSITIVE_INFINITY,
  });
  assert.equal(result.fuelCostPaise, 0);
  assert.equal(result.totalRoadTripPaise, 0);
  assert.ok(result.missingInputs.length >= 3);
  assert.equal(Number.isFinite(result.costPerKmPaise), true);
});
