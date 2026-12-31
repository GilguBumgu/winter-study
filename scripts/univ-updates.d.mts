export interface UnivUpdate { at: string; t: string; u: string[] }
export function parseLog(out: string): UnivUpdate[];
export function univUpdates(n?: number): UnivUpdate[];
