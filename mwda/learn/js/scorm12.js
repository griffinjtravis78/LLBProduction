// Minimal SCORM 1.2 run-time API for the MWDA learning platform.
// One instance per lesson (SCO) launch. The content finds it as window.API
// (pipwerks / eXeLearning search window.parent for "API").

const READ_ONLY = new Set(['cmi.core._children', 'cmi.core.student_id', 'cmi.core.student_name', 'cmi.core.credit',
  'cmi.core.entry', 'cmi.core.total_time', 'cmi.core.lesson_mode', 'cmi.launch_data', 'cmi.student_data._children',
  'cmi.student_data.mastery_score', 'cmi.student_data.max_time_allowed', 'cmi.student_data.time_limit_action',
  'cmi.core.score._children', 'cmi.objectives._children', 'cmi.objectives._count', 'cmi.interactions._children',
  'cmi.interactions._count', 'cmi.comments_from_lms', 'cmi._version', 'cmi.student_preference._children']);
const WRITE_ONLY = new Set(['cmi.core.exit', 'cmi.core.session_time']);
const STATUSES = ['passed', 'completed', 'failed', 'incomplete', 'browsed', 'not attempted'];
const ERRORS = { '0': 'No error', '101': 'General exception', '201': 'Invalid argument error', '301': 'Not initialized',
  '401': 'Not implemented error', '402': 'Invalid set value, element is a keyword', '403': 'Element is read only',
  '404': 'Element is write only', '405': 'Incorrect data type' };

// "HHHH:MM:SS.SS" <-> seconds
export const toSeconds = t => { const m = /^(\d{1,4}):(\d{2}):(\d{2}(?:\.\d{1,2})?)$/.exec(t || ''); return m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 0; };
export const fromSeconds = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = (s % 60).toFixed(2);
  return `${String(Math.min(h, 9999)).padStart(4, '0')}:${String(m).padStart(2, '0')}:${sec.padStart(5, '0')}`; };

export class Scorm12API {
  /**
   * @param {object} init  saved row: { lesson_status, score_raw, lesson_location, suspend_data, total_time, cmi }
   * @param {object} who   { id, name, masteryScore }
   * @param {(state) => Promise<void>} save  called on LMSCommit / LMSFinish
   */
  constructor(init, who, save) {
    this.save = save;
    this.state = 'idle';
    this.err = '0';
    const extra = init?.cmi ?? {};
    this.data = {
      ...extra,
      'cmi._version': '3.4',
      'cmi.core._children': 'student_id,student_name,lesson_location,credit,lesson_status,entry,score,total_time,lesson_mode,exit,session_time',
      'cmi.core.score._children': 'raw,min,max',
      'cmi.objectives._children': 'id,score,status',
      'cmi.interactions._children': 'id,objectives,time,type,correct_responses,weighting,student_response,result,latency',
      'cmi.student_data._children': 'mastery_score,max_time_allowed,time_limit_action',
      'cmi.student_preference._children': 'audio,language,speed,text',
      'cmi.core.student_id': who.id,
      'cmi.core.student_name': who.name,
      'cmi.core.credit': 'credit',
      'cmi.core.lesson_mode': 'normal',
      'cmi.core.lesson_status': init?.lesson_status || 'not attempted',
      'cmi.core.lesson_location': init?.lesson_location ?? '',
      'cmi.suspend_data': init?.suspend_data ?? '',
      'cmi.core.total_time': init?.total_time || '0000:00:00.00',
      'cmi.core.score.raw': init?.score_raw == null ? '' : String(init.score_raw),
      'cmi.core.entry': init?.suspend_data || init?.lesson_location ? 'resume' : 'ab-initio',
      'cmi.launch_data': '',
      'cmi.comments_from_lms': '',
      'cmi.student_data.mastery_score': who.masteryScore == null ? '' : String(who.masteryScore),
    };
    if (this.data['cmi.objectives._count'] == null) this.data['cmi.objectives._count'] = '0';
    if (this.data['cmi.interactions._count'] == null) this.data['cmi.interactions._count'] = '0';
    this.sessionTime = 0;
  }

  _ok(v = 'true') { this.err = '0'; return v; }
  _fail(code, v = 'false') { this.err = code; return v; }

  LMSInitialize(arg) {
    if (arg !== '' && arg !== undefined) return this._fail('201');
    if (this.state === 'active') return this._fail('101');
    this.state = 'active';
    if (this.data['cmi.core.lesson_status'] === 'not attempted') this.data['cmi.core.lesson_status'] = 'incomplete';
    return this._ok();
  }

  LMSFinish(arg) {
    if (arg !== '' && arg !== undefined) return this._fail('201');
    if (this.state !== 'active') return this._fail('301');
    this.data['cmi.core.total_time'] = fromSeconds(toSeconds(this.data['cmi.core.total_time']) + this.sessionTime);
    this.sessionTime = 0;
    this.state = 'finished';
    this.save(this.snapshot()).catch(() => {});
    return this._ok();
  }

  LMSGetValue(el) {
    if (this.state !== 'active') return this._fail('301', '');
    if (WRITE_ONLY.has(el)) return this._fail('404', '');
    if (el in this.data) return this._ok(String(this.data[el]));
    if (/^cmi\.(core|student_data|student_preference|objectives|interactions|comments|suspend_data|launch_data)/.test(el)) return this._ok('');
    return this._fail('401', '');
  }

  LMSSetValue(el, value) {
    if (this.state !== 'active') return this._fail('301');
    value = String(value ?? '');
    if (/\._(children|count|version)$/.test(el) || el === 'cmi._version') return this._fail('402');
    if (READ_ONLY.has(el)) return this._fail('403');
    if (el === 'cmi.core.lesson_status') {
      if (!STATUSES.includes(value) || value === 'not attempted') return this._fail('405');
    } else if (el === 'cmi.core.session_time') {
      if (!/^\d{2,4}:\d{2}:\d{2}(\.\d{1,2})?$/.test(value)) return this._fail('405');
      this.sessionTime = toSeconds(value);
      return this._ok();
    } else if (/^cmi\.core\.score\.(raw|min|max)$/.test(el)) {
      if (value !== '' && (isNaN(Number(value)) || Number(value) < 0 || Number(value) > 100)) return this._fail('405');
    } else if (el === 'cmi.suspend_data' && value.length > 4096 * 4) {
      return this._fail('405');
    } else if (el === 'cmi.core.lesson_location' && value.length > 255) {
      return this._fail('405');
    }
    // Keep the _count values in step when content writes objectives.N / interactions.N
    const m = /^cmi\.(objectives|interactions)\.(\d+)\./.exec(el);
    if (m) {
      const key = `cmi.${m[1]}._count`;
      if (Number(m[2]) > Number(this.data[key] ?? 0)) return this._fail('201');
      if (Number(m[2]) === Number(this.data[key] ?? 0)) this.data[key] = String(Number(m[2]) + 1);
    }
    this.data[el] = value;
    return this._ok();
  }

  LMSCommit(arg) {
    if (arg !== '' && arg !== undefined) return this._fail('201');
    if (this.state !== 'active') return this._fail('301');
    this.save(this.snapshot()).catch(() => {});
    return this._ok();
  }

  LMSGetLastError() { return this.err; }
  LMSGetErrorString(code) { return ERRORS[String(code)] ?? ''; }
  LMSGetDiagnostic(code) { return ERRORS[String(code ?? this.err)] ?? ''; }

  // What we store for this lesson.
  snapshot() {
    const d = this.data;
    const raw = d['cmi.core.score.raw'] === '' ? null : Number(d['cmi.core.score.raw']);
    const extra = {};
    for (const [k, v] of Object.entries(d)) {
      if (/^cmi\.(objectives|interactions|student_preference|comments)/.test(k) || k === 'cmi.core.score.min' || k === 'cmi.core.score.max' || k === 'cmi.core.exit') extra[k] = v;
    }
    return {
      lesson_status: d['cmi.core.lesson_status'],
      score_raw: Number.isFinite(raw) ? raw : null,
      lesson_location: d['cmi.core.lesson_location'] || null,
      suspend_data: d['cmi.suspend_data'] || null,
      total_time: fromSeconds(toSeconds(d['cmi.core.total_time']) + this.sessionTime),
      cmi: extra,
    };
  }
}
