// The planner's own type (Dec 19, 2026): a real display face for the
// greeting, card titles and totals, and a mono face only for compared
// numbers. Loaded by the planner page alone; self-hosted by next/font.
import { Bricolage_Grotesque, JetBrains_Mono } from 'next/font/google';

const display = Bricolage_Grotesque({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-bricolage', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['600'], variable: '--font-mono', display: 'swap', preload: false });
export const plannerFonts = `${display.variable} ${mono.variable}`;
