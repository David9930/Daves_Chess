export const PIECE_SETS = [
  { id: 'staunton', name: 'Classic Staunton', desc: 'Ivory and ebony on a tournament board' },
  { id: 'wood', name: 'Walnut & Maple', desc: 'Hand-turned wood with visible grain' },
  { id: 'marble', name: 'Marble', desc: 'Carrara white and verde green stone' },
  { id: 'glass', name: 'Glass', desc: 'Clear and smoked glass on a mirrored board' },
  { id: 'metal', name: 'Gold & Silver', desc: 'Polished metal pieces' },
  { id: 'minimal', name: 'Minimalist', desc: 'Clean geometric shapes, matte finish' },
] as const;
export type PieceSetId = (typeof PIECE_SETS)[number]['id'];
export const isPieceSet = (s: unknown): s is PieceSetId => PIECE_SETS.some((p) => p.id === s);
