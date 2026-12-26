// Day colors shared by the itinerary and the map (kept out of the
// Leaflet module so the server bundle never loads Leaflet).
export const DAY_COLORS = ['#34597e', '#e4572e', '#17a398', '#9b5de5', '#f4a259', '#d1495b', '#2e86ab', '#6a994e'];
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];
