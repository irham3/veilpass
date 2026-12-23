/**
 * How many points of the public setup data to load. The membership circuit has 2^15 rows, but bb.js checks the
 * download in blocks of 2^17 points, so this is the smallest size it accepts. The library's default is 2^19.
 * Raise this if the circuit outgrows it: proving then stops with an error.
 */
export const SRS_POINTS = 2 ** 17;
