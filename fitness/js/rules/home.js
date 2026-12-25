// 홈의 "지금 할 일" 순서 (화면구성 "홈의 지금 할 일 순서")
export function nowTask(s) {
  if (s.stopped) return 'stop';
  if (!s.morningDone && !s.morningSkipped && !s.started && s.hour < 15) return 'morning';
  if (s.sunday && !s.weekChecked) return 'weekcheck';
  if (s.monthDue) return 'month';
  if (s.postMissing) return 'post';
  if (!s.sessionDone && s.hour < 23) return s.resting ? 'rest' : 'session';
  if (s.hour < 21 && !s.dinnerDone) return 'meal';
  return 'done';
}
