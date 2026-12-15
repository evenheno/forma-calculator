/** Segment geometry in em, shared with the CSS glyphs. Leave room for the slant. */
export function fitDisplay(value: string, width: number, height: number) {
  const capacity = Math.max(1, width - 6);
  const cells = value.length - (value.includes('.') ? 1 : 0);
  const advance = 0.55 + 0.09;
  const required = cells * advance + (value.includes('.') ? 0.21 : 0);
  const size = Math.max(1, Math.min(height, capacity / required));
  const padding = Math.max(0, Math.min(12 - cells, Math.floor((capacity / size - required) / advance)));
  return { size, padding };
}
