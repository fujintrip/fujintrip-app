// Day colors shared by the itinerary and the map (kept out of the
// Leaflet module so the server bundle never loads Leaflet).
export const DAY_COLORS = ['#34597e', '#4d9348', '#1e2a32', '#6f8fb0', '#3b7337', '#5f6672', '#223b54', '#7fae7a'];
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];
