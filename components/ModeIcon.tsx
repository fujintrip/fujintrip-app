// Travel-mode icons (Dec 26, 2026): line icons in place of emoji in the
// interface. The data keeps its own icon text for older consumers.
import { Bus, Car, Plane, Ship, TrainFront } from 'lucide-react';

const ICONS = { fly: Plane, train: TrainFront, bus: Bus, ferry: Ship, drive: Car } as const;

export default function ModeIcon({ mode, size = 18 }: { mode: string; size?: number }) {
  const Icon = ICONS[mode as keyof typeof ICONS] ?? TrainFront;
  return <Icon size={size} strokeWidth={1.75} aria-hidden style={{ verticalAlign: '-3px' }} />;
}
