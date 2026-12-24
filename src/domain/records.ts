export type ActionKind = 'meal' | 'activity' | 'exercise' | 'weight';

export interface HealthRecord {
  id: number;
  kind: ActionKind;
  day: string;
  text: string;       // 食事の文章、活動量の段階など
  kg?: number;        // 体重のみ
}
