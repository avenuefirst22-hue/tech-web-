import { useSyncExternalStore } from 'react';
import { engine } from '../engine/index.js';

/** Subscribe a component to the engine state (read-only). */
export function useEngineState() {
  return useSyncExternalStore(engine.subscribe, engine.getState);
}
