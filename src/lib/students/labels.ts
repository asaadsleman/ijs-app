// Hebrew display labels for enum values stored in the DB.
// Keep in sync with the enum types declared in the initial schema migration.

export type Subject = 'chemistry' | 'math' | 'physics' | 'cs';
export type Gender = 'male' | 'female' | 'other' | 'prefer_not_to_say';

export const SUBJECT_LABEL_HE: Record<Subject, string> = {
  chemistry: 'כימיה',
  math: 'מתמטיקה',
  physics: 'פיזיקה',
  cs: 'מדעי המחשב',
};

export const GENDER_LABEL_HE: Record<Gender, string> = {
  male: 'זכר',
  female: 'נקבה',
  other: 'אחר',
  prefer_not_to_say: 'לא צוין',
};