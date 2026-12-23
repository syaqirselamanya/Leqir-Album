import type { AssetRecord, DuplicateGroup } from '../../types/asset';

const HEX_POPCOUNT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

/**
 * Computes a 64-bit difference hash (dHash) from a 9x8 grayscale luminance array (length 72).
 * Each row compares 8 adjacent horizontal pixel pairs (left > right -> bit 1),
 * yielding 64 bits encoded as a 16-character lowercase hex string.
 */
export function computeDHashFromLumaGrid(luma9x8: ArrayLike<number>): string {
  if (luma9x8.length < 72) {
    throw new Error('dHash requires a 9x8 (72-element) grayscale luminance grid.');
  }
  let hex = '';
  for (let row = 0; row < 8; row++) {
    let highNibble = 0;
    let lowNibble = 0;
    for (let col = 0; col < 8; col++) {
      const idx = row * 9 + col;
      const bit = luma9x8[idx] > luma9x8[idx + 1] ? 1 : 0;
      if (col < 4) {
        highNibble = (highNibble << 1) | bit;
      } else {
        lowNibble = (lowNibble << 1) | bit;
      }
    }
    hex += highNibble.toString(16) + lowNibble.toString(16);
  }
  return hex;
}

/**
 * Computes Hamming distance between two 16-character hex perceptual hashes (0..64).
 */
export function hammingDistanceHex(hashA: string, hashB: string): number {
  if (!hashA || !hashB || hashA.length !== hashB.length) return 64;
  let distance = 0;
  for (let i = 0; i < hashA.length; i++) {
    const a = parseInt(hashA[i], 16);
    const b = parseInt(hashB[i], 16);
    if (Number.isNaN(a) || Number.isNaN(b)) return 64;
    distance += HEX_POPCOUNT[(a ^ b) & 0xf];
  }
  return distance;
}

export function similarityPercentFromHamming(distance: number, totalBits = 64): number {
  const clamped = Math.max(0, Math.min(totalBits, distance));
  return Math.round(((totalBits - clamped) / totalBits) * 100);
}

/**
 * 2-Level Duplicate Detection:
 * - Level 1 (Exact): Identical SHA-256 file checksums (never relies on file name alone).
 * - Level 2 (Visual Similarity): 64-bit dHash perceptual hash within Hamming threshold (default <= 8 bits, ~88%+ visual similarity).
 * Excludes trashed assets so deleted duplicates disappear cleanly from review.
 */
export function detectDuplicateGroups(
  assets: AssetRecord[],
  options: { maxVisualHammingDistance?: number } = {}
): DuplicateGroup[] {
  const maxDist = options.maxVisualHammingDistance ?? 8;
  const active = assets.filter((a) => !a.isTrashed);
  const groups: DuplicateGroup[] = [];

  // Level 1: Exact SHA-256 Checksum Groups
  const byChecksum = new Map<string, AssetRecord[]>();
  for (const asset of active) {
    if (!asset.checksum) continue;
    const key = asset.checksum.toLowerCase();
    const list = byChecksum.get(key) ?? [];
    list.push(asset);
    byChecksum.set(key, list);
  }

  const exactMemberPairs = new Set<string>();
  for (const [checksum, list] of byChecksum.entries()) {
    if (list.length >= 2) {
      const sorted = [...list].sort((a, b) => a.id.localeCompare(b.id));
      groups.push({
        id: `exact_${checksum.slice(0, 12)}`,
        matchType: 'exact',
        similarityPercent: 100,
        hammingDistance: 0,
        checksum,
        assetIds: sorted.map((a) => a.id),
      });
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          exactMemberPairs.add(`${sorted[i].id}::${sorted[j].id}`);
        }
      }
    }
  }

  // Level 2: Perceptual Visual Similarity (Union-Find clustering over assets with valid dHash)
  const hashed = active.filter((a) => typeof a.perceptualHash === 'string' && a.perceptualHash.length === 16);
  const parent = new Map<string, string>();
  hashed.forEach((a) => parent.set(a.id, a.id));

  const find = (x: string): string => {
    const p = parent.get(x);
    if (!p || p === x) return x;
    const root = find(p);
    parent.set(x, root);
    return root;
  };

  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const pairBestDist = new Map<string, number>();

  for (let i = 0; i < hashed.length; i++) {
    for (let j = i + 1; j < hashed.length; j++) {
      const a = hashed[i];
      const b = hashed[j];
      const pairKey = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;
      // Skip pairs already grouped as exact binary duplicates
      if (exactMemberPairs.has(pairKey)) continue;

      const dist = hammingDistanceHex(a.perceptualHash!, b.perceptualHash!);
      if (dist <= maxDist) {
        union(a.id, b.id);
        pairBestDist.set(pairKey, dist);
      }
    }
  }

  const clusters = new Map<string, AssetRecord[]>();
  for (const asset of hashed) {
    const root = find(asset.id);
    const list = clusters.get(root) ?? [];
    list.push(asset);
    clusters.set(root, list);
  }

  for (const cluster of clusters.values()) {
    if (cluster.length < 2) continue;
    const sorted = [...cluster].sort((a, b) => a.id.localeCompare(b.id));
    let minDist = maxDist;
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const key = `${sorted[i].id}::${sorted[j].id}`;
        const d = pairBestDist.get(key);
        if (typeof d === 'number' && d < minDist) {
          minDist = d;
        }
      }
    }
    groups.push({
      id: `visual_${sorted[0].id.slice(0, 10)}_${sorted[1].id.slice(0, 6)}`,
      matchType: 'visual',
      similarityPercent: similarityPercentFromHamming(minDist),
      hammingDistance: minDist,
      assetIds: sorted.map((a) => a.id),
    });
  }

  return groups;
}

/**
 * Checks if a candidate SHA-256 checksum already exists among active (non-trashed) assets.
 */
export function findExactDuplicateByChecksum(
  assets: AssetRecord[],
  checksum: string
): AssetRecord | null {
  if (!checksum) return null;
  const target = checksum.toLowerCase();
  return assets.find((a) => !a.isTrashed && a.checksum?.toLowerCase() === target) ?? null;
}
