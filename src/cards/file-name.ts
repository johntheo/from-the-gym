/** The card's download name, unique per entry: its UTC date (same as the card) and the start of its id. */
export const cardFileName = (entry: { id: string; createdAt: Date }, format: string) =>
  `from-the-gym-${entry.createdAt.toISOString().slice(0, 10)}-${entry.id.slice(0, 8)}-${format}.png`;
