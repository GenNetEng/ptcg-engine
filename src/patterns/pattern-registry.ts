import type { AttackContext, EngineAPI, GameState } from '../engine/types.js';

// ─── Pattern Definition ───────────────────────────────────────────────────────

export interface PatternDefinition {
  /** Human-readable description used in import reports and diagnostics. */
  description: string;

  /**
   * Declares the expected params and their types.
   * Used for validation at import time — not enforced at runtime for perf.
   *
   * @example { damage: 'number', condition: 'string' }
   */
  params: Record<string, 'number' | 'string' | 'boolean'>;

  /**
   * The pattern's execution body. Called by the pipeline at step 6 (ExecutePattern).
   *
   * Patterns declare damage via engine.dealDamage() and secondary effects via
   * engine.applyMarker() / engine.removeMarker(). They never mutate state directly.
   */
  execute(engine: EngineAPI, state: GameState, ctx: AttackContext): void;
}

// ─── Pattern Registry ─────────────────────────────────────────────────────────

export class PatternRegistry {
  private readonly patterns = new Map<string, PatternDefinition>();

  /**
   * Register a named pattern. Called at module load time by each pattern file.
   * Throws if a pattern with the same name is already registered (prevents
   * silent overwrites during development).
   */
  registerPattern(name: string, definition: PatternDefinition): void {
    if (this.patterns.has(name)) {
      throw new Error(
        `PatternRegistry: pattern "${name}" is already registered. ` +
        `Each pattern name must be unique.`
      );
    }
    this.patterns.set(name, definition);
  }

  /**
   * Retrieve a registered pattern by name.
   * Throws if the pattern is unknown — forces explicit registration before use.
   */
  resolvePattern(name: string): PatternDefinition {
    const pattern = this.patterns.get(name);
    if (pattern === undefined) {
      throw new Error(
        `PatternRegistry: unknown pattern "${name}". ` +
        `Register it before use, or check for a typo in the card JSON.`
      );
    }
    return pattern;
  }

  /**
   * Returns true if a pattern with the given name has been registered.
   * Useful in import-time validators.
   */
  hasPattern(name: string): boolean {
    return this.patterns.has(name);
  }

  /**
   * Returns all registered pattern names. Useful for diagnostics and
   * import-time reports.
   */
  listPatterns(): string[] {
    return [...this.patterns.keys()];
  }
}

// ─── Singleton ────────────────────────────────────────────────────────────────

export const patternRegistry = new PatternRegistry();

/**
 * Convenience wrapper — pattern files call this at module load:
 *
 * ```ts
 * registerPattern('damage-only', { ... });
 * ```
 */
export function registerPattern(
  name: string,
  definition: PatternDefinition
): void {
  patternRegistry.registerPattern(name, definition);
}
