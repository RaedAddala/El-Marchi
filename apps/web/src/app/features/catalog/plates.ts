const PLATES = ['bg-plate-sky', 'bg-plate-straw', 'bg-plate-petal', 'bg-plate-mint'] as const;

export function plateFor(id: string): string {
  const sum = Array.from(id).reduce(
    (total, character) => total + (character.codePointAt(0) ?? 0),
    0,
  );
  return PLATES[sum % PLATES.length] ?? PLATES[0];
}
