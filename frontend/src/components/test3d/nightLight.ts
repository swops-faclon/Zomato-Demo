/**
 * How much the lights inside the 5th floor are on in the building overview: 0 by day, about a
 * half in the evening, 1 at night. Written by the time-of-day scene each frame and read by the
 * 5th floor's glass, so the two change together.
 */
let warm = 0;
export const setNightWarm = (value: number) => {
  warm = value;
};
export const nightWarm = () => warm;
