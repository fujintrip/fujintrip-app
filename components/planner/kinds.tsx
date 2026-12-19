// One icon per kind of thing, drawn in one line style.
import { BedDouble, CarTaxiFront, MapPin, Plane, Ship, Sparkles, Ticket, TrainFront, UtensilsCrossed, type LucideIcon } from 'lucide-react';

export const KIND_ICONS: Record<string, LucideIcon> = {
  flight: Plane,
  stay: BedDouble,
  activity: Ticket,
  restaurant: UtensilsCrossed,
  transfer: CarTaxiFront,
  ground: TrainFront,
  cruise: Ship,
  place: MapPin,
  idea: Sparkles,
};
export const STEP_KIND: Record<string, string> = { arrival: 'transfer', flights: 'flight', stay: 'stay', activities: 'activity', cruise: 'cruise', food: 'restaurant', ground: 'ground', destination: 'place', plan: 'idea' };

/** Getting around by car is drawn as a car, not a train. */
export const drawnAs = (kind: string, label: string) => (kind === 'ground' && /\b(car|van|driver|taxi|drive)\b/i.test(label) && !/\btrain|rail/i.test(label) ? 'transfer' : kind);

export function KindIcon({ kind, size = 18 }: { kind: string; size?: number }) {
  const I = KIND_ICONS[kind] ?? Sparkles;
  return <I size={size} strokeWidth={1.75} aria-hidden />;
}
