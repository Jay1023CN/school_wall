(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExamCountdown = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var dayMs = 86400000;
  var exams = {
    spring: { label: '春季考试', month: 1, day: 9, officialYear: 2027 },
    level: { label: '等级考', month: 5, day: 5, officialYear: 2027 },
    gaokao: { label: '高考', month: 6, day: 7 }
  };

  function getCountdown(mode, now) {
    var current = now || new Date();
    var shanghaiYear = new Date(current.getTime() + 8 * 3600000).getUTCFullYear();
    var candidates = (mode === 'auto' ? Object.keys(exams) : [mode]).map(function (key) {
      var exam = exams[key];
      var year = shanghaiYear;
      var target = Date.UTC(year, exam.month - 1, exam.day, 1);
      if (target <= current.getTime()) {
        year++;
        target = Date.UTC(year, exam.month - 1, exam.day, 1);
      }
      var milliseconds = target - current.getTime();
      return {
        mode: key,
        label: exam.label,
        dateLabel: year + '年' + exam.month + '月' + exam.day + '日',
        days: Math.ceil(milliseconds / dayMs),
        milliseconds: milliseconds,
        expected: year !== exam.officialYear
      };
    });
    return candidates.sort(function (a, b) { return a.milliseconds - b.milliseconds; })[0];
  }
  return { getCountdown: getCountdown };
}));
