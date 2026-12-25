/** Canonical shapes of the pipeline's CSV output. The Node pipeline writes these files and the
 *  browser reads them; both import from here so a column change fails the compile in one place. */

export type EasClass = "served" | "former" | "neither";
export type EasStatus = "current" | "alternate" | "former";

/** A ZIP counts as "within reach" of an EAS airport at or under this great-circle distance. */
export const THRESHOLD_MI = 50;

/** data/zcta_eas.csv */
export interface ZctaRow {
  zcta: string;
  lat: number;
  lon: number;
  near_current_mi: number;
  near_former_mi: number;
  near_current: string;
  near_former: string;
  class: EasClass;
}

/** data/eas_airports.csv */
export interface Airport {
  status: EasStatus;
  ident: string;
  community: string;
  airport: string;
  ended: string;
  lat: number;
  lon: number;
}

/** data/eas_routes.csv: one community-to-hub link. */
export interface Route {
  status: EasStatus;
  community: string;
  origin: string;
  hub: string;
  hub_ident: string;
  olat: number;
  olon: number;
  hlat: number;
  hlon: number;
  ended: string;
  pax_2024: number;
}

/** Warped positions in Albers-USA pixels, keyed by ZCTA or aptKey(ident). */
export type Positions = Map<string, [number, number]>;

/** The one way an airport is keyed in position maps and warp inputs. */
export const aptKey = (ident: string) => `apt:${ident}`;
