import { describe, expect, it } from 'vitest';
import GameData from '../dataManager';
import { createInitialGameState, getCurrentPlanet } from '../gameState';
import { computeItemAssetScore } from '../scoring';
import { createInitialState } from '../../sim/defs/seed';
import { tryActivateNext } from '../../sim/engine/lanes';
import { computeNetOutputsPerTurn } from '../../sim/engine/outputs';
import { simulate } from '../../sim/engine/turn';
import { queueItem } from '../../sim/engine/__tests__/test-helpers';
import gameDataJson from '../game_data.json';

function createBuildingState(mineral: number) {
  const defs = getCurrentPlanet(createInitialGameState()).defs;
  return createInitialState(defs, {
    stocks: { metal: 36000, mineral, food: 100000, energy: 0 },
    population: { workersTotal: 100000 },
    structures: { outpost: 1, leisure_centre: 1, launch_site: 1 },
  });
}

// Public manual snapshot: https://beta.infiniteconflict.com/api/manual (2026-12-24).
// Exercise real definitions so stale source data cannot hide behind mocked costs.
describe('Manual-aligned housing and Hospital', () => {
  it.each(['living_quarters', 'habitat'])(
    '%s waits below 3600 minerals and pays the full cost at activation',
    function checkHousingAffordability(itemId) {
      const state = createBuildingState(3599);
      queueItem(state, itemId, 1);
      tryActivateNext(state, 'building');
      expect(state.lanes.building.active).toBeNull();
      expect(state.stocks.mineral).toBe(3599);

      state.stocks.mineral = 3600;
      tryActivateNext(state, 'building');
      expect(state.lanes.building.active?.itemId).toBe(itemId);
      expect(state.stocks.mineral).toBe(0);
      expect(state.stocks.metal).toBe(31200);
      expect(state.population.busyByLane.building).toBe(25000);
    }
  );

  it('starts Hospital at exactly 16000 minerals, but not one mineral below', function checkHospitalAffordability() {
    const state = createBuildingState(15999);
    queueItem(state, 'hospital', 1);
    tryActivateNext(state, 'building');
    expect(state.lanes.building.active).toBeNull();
    expect(state.stocks.mineral).toBe(15999);

    state.stocks.mineral = 16000;
    tryActivateNext(state, 'building');
    expect(state.lanes.building.active?.itemId).toBe('hospital');
    expect(state.stocks.mineral).toBe(0);
    expect(state.stocks.metal).toBe(0);
    expect(state.population.busyByLane.building).toBe(20000);
  });

  it('completes Hospital after 16 turns and only then adds 10 energy upkeep', function checkHospitalCompletion() {
    const state = createBuildingState(24000);
    const initialEnergyOutput = computeNetOutputsPerTurn(state).energy;
    queueItem(state, 'hospital', 1);

    const states = simulate(state, 16);
    expect(states[15].completedCounts.hospital ?? 0).toBe(0);
    expect(computeNetOutputsPerTurn(states[15]).energy).toBe(initialEnergyOutput);
    expect(states[16].completedCounts.hospital).toBe(1);
    expect(states[16].lanes.building.active).toBeNull();
    expect(computeNetOutputsPerTurn(states[16]).energy).toBe(initialEnergyOutput - 10);
  });

  it.each(['living_quarters', 'habitat', 'hospital'])(
    '%s keeps the UI data and derived asset score consistent',
    function checkBuildingData(itemId) {
      const state = createBuildingState(16000);
      const structure = GameData.getStructureById(itemId);
      const raw = gameDataJson.structures.find(function matchesId(item) {
        return item.id === itemId;
      });

      expect(structure?.cost).toContainEqual({
        type: 'resource', id: 'mineral', amount: itemId === 'hospital' ? 16000 : 3600,
      });
      expect(raw?.score_value).toBe(computeItemAssetScore(state.defs[itemId]));
    }
  );
});
