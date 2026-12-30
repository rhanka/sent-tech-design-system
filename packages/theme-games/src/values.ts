import { houseDay, houseEvening, houseSpring } from "./house.js";
import { teenDay, teenEvening } from "./teen.js";

export const gamesValues = {
  house: {
    day: houseDay,
    evening: { ...houseDay, ...houseEvening },
  },
  teen: {
    day: { ...houseDay, ...teenDay },
    evening: { ...houseDay, ...houseEvening, ...teenDay, ...teenEvening },
  },
} as const;

export const gamesHouseSpring = houseSpring["--st-semantic-game-motion-easing"];
