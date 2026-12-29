// Hebrew display labels for camp-related enums.
// Keep in sync with the enum types declared in the initial schema migration.

export type CampType = 'study_day' | 'regular' | 'split' | 'closing';
export type Cluster = 'a' | 'b';

export const CAMP_TYPE_LABEL_HE: Record<CampType, string> = {
  study_day: 'יום עיון',
  regular: 'רגיל',
  split: 'מפוצל',
  closing: 'סיום',
};

export const CLUSTER_LABEL_HE: Record<Cluster, string> = {
  a: 'A',
  b: 'B',
};