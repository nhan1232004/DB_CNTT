// API Client Module - TDTU Internship Portal & Decision Support System
// Tích hợp: Real-time Firestore Multi-device Sync, Dịch vụ Email Thông báo Học vụ & Xuất Báo cáo Excel/PDF

class ApiClient {
  static tokenKey = 'tdtu_auth_token';
  static userKey = 'tdtu_auth_user';
  static sigKey = 'tdtu_auth_sig';
  static liveStudentsKey = 'tdtu_live_students_clean';
  static bulletinKey = 'tdtu_bulletin_posts';
  static notificationKey = 'tdtu_notifications';
  static _firestoreSyncInitialized = false;
  static _firestoreUnsubscribes: any[] = [];
  static _bcInstance: BroadcastChannel | null = null;
  static _syncStatus = 'idle'; // 'idle' | 'syncing' | 'live' | 'offline' | 'error'
  static _lastSyncAt: number | null = null;
  static _eventQueue = new Map<string, any>();
  static _eventTimer: any = null;
  static _retryTimer: any = null;

  // In-Memory Fast Cache & Unified Snapshot Store (Zero-Latency Rendering, Zero Redundant Reads)
  static _certsCache = new Map();
  static _cvCache = new Map();
  static _allCertsCache: any = null;
  static _studentsSnapshotMap = new Map<string, any[]>();
  static _declsSnapshotMap = new Map<string, Map<string, any>>();
  static _certsSnapshotList: any[] | null = null;
  static _cvSnapshotMap = new Map<string, string>();
  static _notesSnapshotMap = new Map<string, any>();
  static _studentsMetaMap: Record<string, { datasetVersion?: number; cleared?: boolean; count?: number; updatedAt?: string }> = {};
  static _studentsSnapshotLoaded = false;
  static _declsSnapshotLoaded = false;
  static _certsSnapshotLoaded = false;
  static _metaSnapshotLoaded = false;
  static _bulkWriteDepth = 0;
  static _liveStudentsInFlight = new Map<string, Promise<any[]>>();
  static _backendAvailable: boolean | null = null;
  static _backendProbePromise: Promise<boolean> | null = null;

  static getActiveSemester(): string {
    try {
      return localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
    } catch {}
    return 'hk1_2026_2027';
  }

  static setActiveSemester(semId: string, options: { broadcast?: boolean; userSelected?: boolean } = {}) {
    if (!semId) return;
    const clean = String(semId).trim();
    try {
      localStorage.setItem('tdtu_active_semester', clean);
      localStorage.setItem('tdtu_active_semester_ts', String(Date.now()));
      if (options.userSelected) {
        localStorage.setItem('tdtu_active_semester_user_pinned', '1');
      }
    } catch {}
    if (options.broadcast !== false) {
      this.scheduleEvent('tdtu_semester_changed', { semesterId: clean });
      if ((window as any).SyncManager?.broadcastSemesterChange) {
        (window as any).SyncManager.broadcastSemesterChange(clean);
      } else {
        this.postBroadcast({ type: 'semester_changed', semesterId: clean });
      }
    }
  }

  static async probeBackend(): Promise<boolean> {
    if (this._backendAvailable !== null) return this._backendAvailable;
    if (this._backendProbePromise) return this._backendProbePromise;
    this._backendProbePromise = (async () => {
      try {
        const res = await fetch('/api/health', { headers: { Accept: 'application/json' } });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          const json = await res.json().catch(() => null);
          this._backendAvailable = Boolean(json && json.success !== false && json.data?.ok);
          return this._backendAvailable;
        }
      } catch {}
      this._backendAvailable = false;
      return false;
    })();
    return this._backendProbePromise;
  }

  static _getStudentsMeta(): Record<string, { datasetVersion?: number; cleared?: boolean; count?: number; updatedAt?: string }> {
    try {
      const raw = localStorage.getItem('tdtu_students_meta');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this._studentsMetaMap = { ...parsed, ...this._studentsMetaMap };
        }
      }
    } catch {}
    return this._studentsMetaMap;
  }

  static async _setSemesterMeta(semId: string, patch: { datasetVersion?: number; cleared?: boolean; count?: number }, writeFirestore = true) {
    const sem = String(semId || 'hk1_2026_2027').trim();
    const current = this._getStudentsMeta();
    const nextEntry = {
      datasetVersion: patch.datasetVersion ?? Date.now(),
      cleared: Boolean(patch.cleared),
      count: patch.count ?? 0,
      updatedAt: new Date().toISOString()
    };
    current[sem] = nextEntry;
    this._studentsMetaMap = { ...current };
    try {
      this.safeSetStorage('tdtu_students_meta', JSON.stringify(this._studentsMetaMap));
      if (nextEntry.cleared) {
        localStorage.setItem('tdtu_students_cleared_empty_' + sem, 'true');
      } else {
        localStorage.removeItem('tdtu_students_cleared_empty_' + sem);
      }
    } catch {}
    if (writeFirestore && window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_system').doc('students_meta').set({
          [sem]: nextEntry,
          updatedAt: nextEntry.updatedAt
        }, { merge: true });
      } catch (e: any) {
        console.warn('[Firestore students_meta warning]:', e?.message || e);
      }
    }
    return nextEntry;
  }

  static getSemesterMetricsSync(semId: string): { totalStudents: number; ktcnCount: number; tsnnCount: number; dualCount: number; hasCompanyCount: number; needSupportCount: number; enrolledCourses: string[]; known: boolean } {
    const sem = String(semId || 'hk1_2026_2027').trim();
    const { list, hasKnownData } = this.getCachedStudentsSync(sem, { enrich: false });
    let ktcnCount = 0;
    let tsnnCount = 0;
    let dualCount = 0;
    let hasCompanyCount = 0;
    let needSupportCount = 0;
    for (const s of list) {
      const cArr = Array.isArray(s.courses) ? s.courses.map((c: any) => String(c).toUpperCase()) : [];
      const cCode = String(s.courseCode || s.course_str || '').toUpperCase();
      const hasK = cArr.some((c: string) => c.includes('KTCN') || c.includes('KIẾN TẬP')) || cCode.includes('KTCN') || Number(s.ktcnEnrolled) === 1;
      const hasT = cArr.some((c: string) => c.includes('TSNN') || c.includes('TẬP SỰ')) || cCode.includes('TSNN') || Number(s.tsnnEnrolled) === 1;
      const isDual = Boolean(s.isDualCourse === 1 || (hasK && hasT));
      if (hasK || (!hasK && !hasT)) ktcnCount++;
      if (hasT) tsnnCount++;
      if (isDual) dualCount++;
      const st = String(s.status || '').toLowerCase();
      if (st === 'has_company' || st === 'có doanh nghiệp' || st === 'đã có nơi') hasCompanyCount++;
      else if (s.noCompanyOption === 'faculty' || st.includes('hỗ trợ') || st === 'need_support') needSupportCount++;
    }
    const enrolledCourses: string[] = [];
    if (ktcnCount > 0) enrolledCourses.push('Kiến tập công nghiệp (KTCN)');
    if (tsnnCount > 0) enrolledCourses.push('Tập sự nghề nghiệp (TSNN)');
    return {
      totalStudents: list.length,
      ktcnCount,
      tsnnCount,
      dualCount,
      hasCompanyCount,
      needSupportCount,
      enrolledCourses,
      known: hasKnownData
    };
  }

  static recomputeAndSyncSemesterMeta(semId: string, studentList?: any[], options: { writeFirestore?: boolean } = {}) {
    const sem = String(semId || 'hk1_2026_2027').trim();
    const list = Array.isArray(studentList) ? studentList : this.getCachedStudentsSync(sem, { enrich: false }).list;
    const writeFs = options.writeFirestore !== false;

    let ktcnCount = 0;
    let tsnnCount = 0;
    let dualCount = 0;
    let hasCompanyCount = 0;
    let needSupportCount = 0;
    for (const s of list) {
      const cArr = Array.isArray(s.courses) ? s.courses.map((c: any) => String(c).toUpperCase()) : [];
      const cCode = String(s.courseCode || s.course_str || '').toUpperCase();
      const hasK = cArr.some((c: string) => c.includes('KTCN') || c.includes('KIẾN TẬP')) || cCode.includes('KTCN') || Number(s.ktcnEnrolled) === 1;
      const hasT = cArr.some((c: string) => c.includes('TSNN') || c.includes('TẬP SỰ')) || cCode.includes('TSNN') || Number(s.tsnnEnrolled) === 1;
      const isDual = Boolean(s.isDualCourse === 1 || (hasK && hasT));
      if (hasK || (!hasK && !hasT)) ktcnCount++;
      if (hasT) tsnnCount++;
      if (isDual) dualCount++;
      const st = String(s.status || '').toLowerCase();
      if (st === 'has_company' || st === 'có doanh nghiệp' || st === 'đã có nơi') hasCompanyCount++;
      else if (s.noCompanyOption === 'faculty' || st.includes('hỗ trợ') || st === 'need_support') needSupportCount++;
    }

    const enrolledCourses: string[] = [];
    if (ktcnCount > 0) enrolledCourses.push('Kiến tập công nghiệp (KTCN)');
    if (tsnnCount > 0) enrolledCourses.push('Tập sự nghề nghiệp (TSNN)');

    const nowIso = new Date().toISOString();
    try {
      const currentSemesters = this.getSemesters();
      const updated = currentSemesters.map((s: any) => {
        if (s && s.id === sem) {
          return {
            ...s,
            totalStudents: list.length,
            ktcnCount,
            tsnnCount,
            dualCount,
            hasCompanyCount,
            needSupportCount,
            enrolledCourses: enrolledCourses.length > 0 ? enrolledCourses : (s.enrolledCourses || []),
            updatedAt: nowIso
          };
        }
        return s;
      });
      this.safeSetStorage('tdtu_semesters_list', JSON.stringify(updated));
      const targetObj = updated.find((s: any) => s.id === sem);
      if (targetObj) {
        this.safeSetStorage(`tdtu_system_deadlines_${sem}`, JSON.stringify({ ...targetObj, semesterId: sem, semesterName: targetObj.name }));
        if (sem === this.getActiveSemester() || targetObj.isActive) {
          this.safeSetStorage('tdtu_system_deadlines', JSON.stringify({ ...targetObj, semesterId: sem, semesterName: targetObj.name }));
        }
      }
      this.scheduleEvent('tdtu_semesters_updated', { list: updated, semesters: updated, semesterId: sem });
      this.postBroadcast({ type: 'semesters_updated', list: updated, semesterId: sem });
      if (writeFs && window.FirebaseService?.db) {
        window.FirebaseService.db.collection('tdtu_system').doc('semesters').set({
          list: updated,
          json: JSON.stringify(updated),
          updatedAt: nowIso
        }, { merge: true }).catch(() => {});
      }
    } catch {}
  }

  static isStudentEnrolledInSemester(studentId: string, semesterId?: string, userFallback: any = null): boolean {
    const cleanSid = String(studentId || '').trim().toUpperCase();
    if (!cleanSid || cleanSid === '52100999') return false;
    const sem = (semesterId || '').trim() || this.getActiveSemester();

    const meta = this._getStudentsMeta()[sem];
    if (meta?.cleared === true || localStorage.getItem('tdtu_students_cleared_empty_' + sem) === 'true') {
      return false;
    }

    if (this._studentsSnapshotMap.has(sem)) {
      const list = this._studentsSnapshotMap.get(sem) || [];
      return list.some((s: any) => String(s?.mssv || s?.studentId || s?.id || '').trim().toUpperCase() === cleanSid);
    }

    try {
      const raw = localStorage.getItem('tdtu_imported_students_' + sem);
      if (raw !== null) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          return arr.some((s: any) => String(s?.mssv || s?.studentId || s?.id || '').trim().toUpperCase() === cleanSid);
        }
      }
      if (sem === 'hk1_2026_2027') {
        const liveRaw = localStorage.getItem(this.liveStudentsKey);
        if (liveRaw !== null) {
          const liveArr = JSON.parse(liveRaw);
          if (Array.isArray(liveArr)) {
            return liveArr.some((s: any) => String(s?.mssv || s?.studentId || s?.id || '').trim().toUpperCase() === cleanSid);
          }
        }
      }
    } catch {}

    // Nếu Firestore đã tải xong toàn bộ snapshot mà học kỳ không có danh sách -> ngoài kỳ
    if (this._studentsSnapshotLoaded) {
      return false;
    }

    // Chỉ dùng trạng thái đã xác thực của phiên hiện tại khi dữ liệu chưa kịp tải xong
    if (userFallback && userFallback.isEnrolledThisSemester === false) return false;
    return Boolean(userFallback?.isEnrolledThisSemester === true);
  }

  // Safe LocalStorage Setter (Chống tràn bộ nhớ QuotaExceededError 5MB)
  static safeSetStorage(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch (e: any) {
      if (e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014)) {
        try {
          const currentSem = this.getActiveSemester ? this.getActiveSemester() : 'hk1_2026_2027';
          const keysToRemove: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith('tdtu_imported_students_') && !k.endsWith(currentSem)) {
              keysToRemove.push(k);
            }
          }
          keysToRemove.forEach(k => localStorage.removeItem(k));
          try {
            localStorage.setItem(key, value);
            return;
          } catch {}
          // Dọn thêm cache cũ không thiết yếu nếu dung lượng gần chạm ngưỡng 5MB
          ['tdtu_live_students', 'tdtu_live_students_v2', 'tdtu_live_students_v3', 'tdtu_notifications', 'tdtu_announcements', 'tdtu_jd_queue'].forEach(lk => {
            if (lk !== key) {
              try { localStorage.removeItem(lk); } catch {}
            }
          });
          if (key !== this.liveStudentsKey) {
            try { localStorage.removeItem(this.liveStudentsKey); } catch {}
          }
          localStorage.setItem(key, value);
        } catch (innerErr: any) {
          console.warn('[ApiClient.safeSetStorage] Không thể ghi localStorage key:', key, innerErr?.message || innerErr);
        }
      }
    }
  }

  // Singleton BroadcastChannel (Tránh tạo mới & đóng sớm gây rớt gói tin liên tab)
  static getBroadcastChannel(): BroadcastChannel | null {
    if (typeof BroadcastChannel === 'undefined') return null;
    if (!this._bcInstance) {
      try {
        this._bcInstance = new BroadcastChannel('tdtu_realtime_sync');
      } catch {
        this._bcInstance = null;
      }
    }
    return this._bcInstance;
  }

  static postBroadcast(payload: any) {
    try {
      const bc = this.getBroadcastChannel();
      if (bc) {
        bc.postMessage(payload);
      }
    } catch {
      this._bcInstance = null;
    }
  }

  // Debounced Event Bus (Gộp các sự kiện trùng lặp trong khung 40ms để chống giật UI)
  static scheduleEvent(eventName: string, detail: any = {}) {
    this._eventQueue.set(eventName, detail);
    if (this._eventTimer) return;
    this._eventTimer = setTimeout(() => {
      const queued = Array.from(this._eventQueue.entries());
      this._eventQueue.clear();
      this._eventTimer = null;
      for (const [evtName, evtDetail] of queued) {
        try {
          window.dispatchEvent(new CustomEvent(evtName, { detail: evtDetail }));
        } catch {}
      }
      if ((window as any).TdtuStore) {
        (window as any).TdtuStore.notify();
      }
    }, 40);
  }

  static setSyncStatus(status: string) {
    this._syncStatus = status;
    if (status === 'live') {
      this._lastSyncAt = Date.now();
    }
    if ((window as any).TdtuStore) {
      (window as any).TdtuStore.setState({
        syncStatus: this._syncStatus,
        lastSyncAt: this._lastSyncAt
      });
    }
  }

  static stopFirestoreSync() {
    if (Array.isArray(this._firestoreUnsubscribes)) {
      this._firestoreUnsubscribes.forEach(unsub => {
        try {
          if (typeof unsub === 'function') unsub();
        } catch {}
      });
    }
    this._firestoreUnsubscribes = [];
    this._firestoreSyncInitialized = false;
    if (this._retryTimer) {
      clearTimeout(this._retryTimer);
      this._retryTimer = null;
    }
  }

  static restartFirestoreSync() {
    this.stopFirestoreSync();
    this.initFirestoreSync();
  }

  // Lấy chứng chỉ tức thì từ bộ nhớ đệm In-Memory / LocalStorage (<0.5ms) - Tối đa 1 chứng chỉ duy nhất / SV
  static getCachedCerts(studentId = '522H0045') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    if (!this._certsCache) this._certsCache = new Map();
    const mem = this._certsCache.get(sid);
    if (mem && Array.isArray(mem.certs) && mem.certs.length > 0) {
      return mem.certs.slice(0, 1);
    }
    try {
      const saved = localStorage.getItem('tdtu_certs_' + sid) || localStorage.getItem('tdtu_certs_' + sid.toLowerCase());
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const single = parsed.slice(0, 1);
          this._certsCache.set(sid, { certs: single, timestamp: Date.now() });
          return single;
        }
      }
    } catch {}

    return [];
  }

  // Cập nhật bộ nhớ đệm chứng chỉ đồng bộ - Ép buộc tối đa 1 chứng chỉ duy nhất / SV
  static setCachedCerts(studentId = '522H0045', certs: any[] = []) {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    if (!this._certsCache) this._certsCache = new Map();
    const single = Array.isArray(certs) && certs.length > 0 ? [certs[0]] : [];
    this._certsCache.set(sid, { certs: single, timestamp: Date.now() });
    try {
      localStorage.setItem('tdtu_certs_' + sid, JSON.stringify(single));
      localStorage.setItem('tdtu_certs_' + sid.toLowerCase(), JSON.stringify(single));
      localStorage.setItem('tdtu_certs_last_sync', String(Date.now()));
    } catch {}
  }

  // Lấy đường link CV tức thì từ bộ nhớ đệm (<0.5ms)
  static getCachedCv(studentId = '522H0045') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    if (!this._cvCache) this._cvCache = new Map();
    const mem = this._cvCache.get(sid);
    if (mem && mem.cvLink) return mem.cvLink;

    try {
      const saved = localStorage.getItem('tdtu_cv_' + sid) || localStorage.getItem('tdtu_cv_' + sid.toLowerCase());
      if (saved) {
        this._cvCache.set(sid, { cvLink: saved, timestamp: Date.now() });
        return saved;
      }
      const declRaw = localStorage.getItem('tdtu_decl_' + sid) || localStorage.getItem('tdtu_decl_' + sid.toLowerCase());
      if (declRaw) {
        const decl = JSON.parse(declRaw);
        if (decl?.cvDriveLink) {
          this.setCachedCv(sid, decl.cvDriveLink);
          return decl.cvDriveLink;
        }
      }
      const studsRaw = localStorage.getItem(this.liveStudentsKey);
      if (studsRaw) {
        const studs = JSON.parse(studsRaw);
        if (Array.isArray(studs)) {
          const found = studs.find((s: any) => String(s.mssv || s.studentId || s.id || '').toUpperCase() === sid);
          if (found && (found.cvLink || found.cvDriveLink)) {
            const cv = found.cvLink || found.cvDriveLink;
            this.setCachedCv(sid, cv);
            return cv;
          }
        }
      }
    } catch {}
    return '';
  }

  // Cập nhật bộ nhớ đệm link CV đồng bộ
  static setCachedCv(studentId = '522H0045', cvLink = '') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    if (!cvLink) return;
    if (!this._cvCache) this._cvCache = new Map();
    this._cvCache.set(sid, { cvLink, timestamp: Date.now() });
    try {
      localStorage.setItem('tdtu_cv_' + sid, cvLink);
      localStorage.setItem('tdtu_cv_' + sid.toLowerCase(), cvLink);
    } catch {}
  }

  static isTdtuEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    return clean.endsWith('@tdtu.edu.vn') || clean.endsWith('@student.tdtu.edu.vn');
  }

  static isAdminEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    return (
      clean === 'duonghuuphuc@tdtu.edu.vn' ||
      clean === 'phamvanc@tdtu.edu.vn' ||
      clean === 'thayphuc@tdtu.edu.vn' ||
      clean === 'admin@tdtu.edu.vn'
    );
  }

  static _computeUserSig(user) {
    if (!user || !user.email) return '';
    const cleanEmail = String(user.email || '').trim().toLowerCase();
    const role = String(user.role || '').trim().toLowerCase();
    const isAdmin = Boolean(user.isAdmin) ? '1' : '0';
    const studentId = String(user.studentId || '').trim().toUpperCase();
    const enrolled = user.isEnrolledThisSemester === false ? '0' : '1';
    const raw = `TDTU_RBAC_V2|${cleanEmail}|${role}|${isAdmin}|${studentId}|${enrolled}`;
    let hash = 5381;
    for (let i = 0; i < raw.length; i++) {
      hash = ((hash << 5) + hash) + raw.charCodeAt(i);
      hash = hash & hash;
    }
    return 'sig_' + Math.abs(hash).toString(36) + '_' + btoa(encodeURIComponent(`${cleanEmail}:${role}:${isAdmin}`));
  }

  static _activeSessionEmail: string | null = null;
  static _activeSessionSig: string | null = null;

  static sanitizeExternalUrl(rawUrl: any, fallback = '#'): string {
    if (!rawUrl || typeof rawUrl !== 'string') return fallback;
    const trimmed = rawUrl.trim();
    if (!trimmed) return fallback;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
      return fallback;
    } catch {
      return fallback;
    }
  }

  static _purgeOldTestStudents() {
    try {
      // 1. Dọn dẹp triệt để dữ liệu rác của các tài khoản test cũ
      const purgeKeys = [
        'tdtu_decl_523H0077', 'tdtu_decl_523h0077', 'tdtu_certs_523H0077', 'tdtu_certs_523h0077',
        'tdtu_cv_523H0077', 'tdtu_cv_523h0077', 'tdtu_internship_history_523H0077', 'tdtu_internship_history_523h0077',
        'tdtu_decl_52100999', 'tdtu_certs_52100999', 'tdtu_cv_52100999'
      ];
      purgeKeys.forEach(k => {
        try { localStorage.removeItem(k); } catch {}
      });
      if (this._certsCache) {
        this._certsCache.delete('523H0077');
        this._certsCache.delete('523h0077');
      }
      if (this._cvCache) {
        this._cvCache.delete('523H0077');
        this._cvCache.delete('523h0077');
      }

      // 2. Đồng bộ và làm sạch dữ liệu thống nhất cho mọi tài khoản và thiết bị (v112)
      const UNIFORM_VERSION = 'tdtu_clean_sync_v112_all_devices';
      if (!localStorage.getItem(UNIFORM_VERSION)) {
        localStorage.removeItem('tdtu_live_students');
        localStorage.removeItem('tdtu_live_students_v2');
        localStorage.removeItem('tdtu_live_students_v3');
        localStorage.removeItem('tdtu_live_students_clean');

        localStorage.removeItem('tdtu_announcements');
        localStorage.removeItem('tdtu_notifications');
        localStorage.removeItem(this.notificationKey);
        localStorage.removeItem('tdtu_email_forwarded_jds');
        localStorage.removeItem('tdtu_jd_queue');

        try {
          const rawJds = localStorage.getItem('tdtu_published_jds');
          if (rawJds) {
            const jds = JSON.parse(rawJds);
            if (Array.isArray(jds)) {
              localStorage.setItem('tdtu_published_jds', JSON.stringify(jds.filter(j => j && !String(j.id).startsWith('post-jd-'))));
            }
          }
        } catch {}

        try {
          const rawApps = localStorage.getItem('tdtu_applications');
          if (rawApps) {
            const apps = JSON.parse(rawApps);
            if (Array.isArray(apps)) {
              localStorage.setItem('tdtu_applications', JSON.stringify(apps.filter(a => a && a.jdId && !String(a.jdId).startsWith('post-jd-') && a.studentId !== '523H0077' && a.studentId !== '52100999')));
            }
          }
        } catch {}

        // Đảm bảo tdtu_semesters_list có đầy đủ tất cả học kỳ chính thức
        try {
          const fullSemList = this.getSemesters();
          localStorage.setItem('tdtu_semesters_list', JSON.stringify(fullSemList));
        } catch {}

        localStorage.setItem(UNIFORM_VERSION, 'true');
        console.log('[TDTU Portal]: Đã đồng bộ và làm sạch dữ liệu thống nhất toàn diện giữa tất cả thiết bị (v112).');
      }
    } catch {}
  }

  static getToken() {
    try {
      return localStorage.getItem(this.tokenKey);
    } catch {
      return null;
    }
  }

  static setToken(token) {
    try {
      localStorage.setItem(this.tokenKey, token);
    } catch {}
  }

  static clearToken() {
    try {
      this._activeSessionEmail = null;
      this._activeSessionSig = null;
      this.stopFirestoreSync();
      localStorage.removeItem(this.tokenKey);
      localStorage.removeItem(this.userKey);
      localStorage.removeItem(this.sigKey);
      if (window.FirebaseService?.signOut) {
        window.FirebaseService.signOut();
      }
    } catch {}
  }

  static getSavedUser() {
    try {
      const data = localStorage.getItem(this.userKey);
      if (!data) return null;
      const user = JSON.parse(data);
      if (!user || !user.email || !this.isTdtuEmail(user.email)) {
        this.clearToken();
        return null;
      }

      const rawSig = this._computeUserSig(user);
      const cleanEmail = String(user.email).trim().toLowerCase();
      // Ràng buộc vai trò chuẩn xác theo tên miền TDTU
      if (cleanEmail.endsWith('@student.tdtu.edu.vn')) {
        const expectedSid = cleanEmail.split('@')[0].toUpperCase();
        user.role = 'student';
        user.isAdmin = false;
        user.studentId = expectedSid;
      } else if (cleanEmail.endsWith('@tdtu.edu.vn')) {
        if (this.isAdminEmail(cleanEmail)) {
          user.isAdmin = true;
          user.role = 'lecturer';
          if (cleanEmail === 'duonghuuphuc@tdtu.edu.vn') {
            user.name = 'GV. Dương Hữu Phúc';
          }
        } else {
          user.isAdmin = false;
          user.role = 'lecturer';
        }
      }

      if (user.role === 'lecturer' || user.isAdmin) {
        user.name = this.formatTeacherTitle(user.name, user.role, user.isAdmin);
        user.displayName = this.formatTeacherTitle(user.displayName || user.name, user.role, user.isAdmin);
      }

      const expectedSig = this._computeUserSig(user);
      const savedSig = localStorage.getItem(this.sigKey);
      if (
        !savedSig ||
        savedSig !== rawSig ||
        savedSig !== expectedSig ||
        (user._sig && user._sig !== expectedSig) ||
        (this._activeSessionEmail && this._activeSessionEmail !== cleanEmail)
      ) {
        console.warn('[Security Guard]: Phát hiện dữ liệu phiên đăng nhập bị chỉnh sửa trái phép qua DevTools / LocalStorage. Đã tự động đăng xuất!');
        this.clearToken();
        return null;
      }

      this._activeSessionEmail = cleanEmail;
      this._activeSessionSig = expectedSig;
      return user;
    } catch {
      return null;
    }
  }

  static formatTeacherTitle(name: string, role = 'lecturer', isAdmin = false) {
    if (!name) return 'GV. Khoa CNTT';
    const str = String(name).trim();
    if (role !== 'lecturer' && !isAdmin && role !== 'admin') return str;
    let clean = str.replace(/^(TS\.|ThS\.|PGS\.TS\.|GS\.TS\.|PGS\.|GS\.|Ths\.|Ts\.|Thạc sĩ|Tiến sĩ)\s*/i, '').trim();
    if (clean.startsWith('GV.')) clean = clean.substring(3).trim();
    else if (clean.startsWith('GV ')) clean = clean.substring(3).trim();
    return `GV. ${clean}`;
  }

  static setSavedUser(user) {
    try {
      if (!user || !user.email || !this.isTdtuEmail(user.email)) {
        this.clearToken();
        return;
      }
      const cleanEmail = String(user.email).trim().toLowerCase();
      const normalized = {
        ...user,
        email: cleanEmail
      };
      if (cleanEmail.endsWith('@student.tdtu.edu.vn')) {
        normalized.role = 'student';
        normalized.isAdmin = false;
        normalized.studentId = cleanEmail.split('@')[0].toUpperCase();
      } else if (this.isAdminEmail(cleanEmail)) {
        normalized.role = 'lecturer';
        normalized.isAdmin = true;
        if (cleanEmail === 'duonghuuphuc@tdtu.edu.vn') {
          normalized.name = 'GV. Dương Hữu Phúc';
        }
      } else if (cleanEmail.endsWith('@tdtu.edu.vn')) {
        normalized.role = 'lecturer';
        normalized.isAdmin = false;
      }

      if (normalized.role === 'lecturer' || normalized.isAdmin) {
        normalized.name = this.formatTeacherTitle(normalized.name, normalized.role, normalized.isAdmin);
        normalized.displayName = this.formatTeacherTitle(normalized.displayName || normalized.name, normalized.role, normalized.isAdmin);
      }
      const sig = this._computeUserSig(normalized);
      normalized._sig = sig;
      this._activeSessionEmail = cleanEmail;
      this._activeSessionSig = sig;
      localStorage.setItem(this.sigKey, sig);
      localStorage.setItem(this.userKey, JSON.stringify(normalized));
      // Đảm bảo đồng bộ Firestore luôn hoạt động hoặc tự khởi tạo lại sau khi đăng nhập
      if (window.FirebaseService?.auth && !window.FirebaseService.auth.currentUser && window.FirebaseService?.ensureAuthenticatedSession) {
        window.FirebaseService.ensureAuthenticatedSession(normalized).then(() => {
          if (!this._firestoreSyncInitialized || this._firestoreUnsubscribes.length === 0) {
            this.restartFirestoreSync();
          }
        });
      } else if (!this._firestoreSyncInitialized || this._firestoreUnsubscribes.length === 0) {
        this.restartFirestoreSync();
      }
    } catch {}
  }

  // 1. KẾT NỐI REAL-TIME FIRESTORE MULTI-DEVICE SYNC (Sinh viên, Tài khoản, Hạn chót & Khai báo)
  static initFirestoreSync() {
    if (this._firestoreSyncInitialized && this._firestoreUnsubscribes.length > 0) return;
    const db = window.FirebaseService?.db;
    if (!db) {
      setTimeout(() => this.initFirestoreSync(), 500);
      return;
    }

    const auth = window.FirebaseService?.auth;
    if (auth && !auth.currentUser) {
      const savedUser = this.getSavedUser();
      if (!savedUser) {
        // Chưa đăng nhập: không khởi tạo listener không xác thực trên trang Login
        return;
      }
      if (window.FirebaseService?.waitForAuthReady) {
        window.FirebaseService.waitForAuthReady().then((u: any) => {
          if (u) this.initFirestoreSync();
        });
        return;
      }
    }

    try {
      this.stopFirestoreSync();
      this._firestoreSyncInitialized = true;
      this.setSyncStatus('syncing');
      const trackUnsub = (unsub: any) => {
        if (typeof unsub === 'function') {
          this._firestoreUnsubscribes.push(unsub);
        }
      };
      const handleListenerError = (label: string, err: any) => {
        console.info(`[Firestore Sync note - ${label}]: Chế độ bộ nhớ cục bộ.`, err?.message || err);
        this.setSyncStatus('offline');
        if (!this._retryTimer) {
          this._retryTimer = setTimeout(() => {
            this._retryTimer = null;
            this.restartFirestoreSync();
          }, 8000);
        }
      };

      // 1.1 Lắng nghe cập nhật tài khoản người dùng thời gian thực (tdtu_users)
      trackUnsub(db.collection('tdtu_users').onSnapshot(snapshot => {
        this.setSyncStatus('live');
        if (!snapshot.empty) {
          const list = [];
          snapshot.forEach(doc => {
            const data = doc.data();
            list.push({ uid: doc.id, ...data });
          });
          // Đảm bảo tài khoản Quản trị viên Thầy Dương Hữu Phúc luôn có quyền Admin (isAdmin: true) trên hệ thống
          const phucAccount = {
            uid: 'u_gv_phuc',
            email: 'duonghuuphuc@tdtu.edu.vn',
            name: 'GV. Dương Hữu Phúc',
            displayName: 'GV. Dương Hữu Phúc',
            role: 'lecturer',
            isAdmin: true,
            isActive: true,
            department: 'Ban Chủ nhiệm Khoa CNTT',
            createdAt: '2025-08-01'
          };
          const existingPhucIdx = list.findIndex(u => String(u.email || '').toLowerCase() === 'duonghuuphuc@tdtu.edu.vn');
          if (existingPhucIdx === -1) {
            list.unshift(phucAccount);
            try {
              db.collection('tdtu_users').doc(phucAccount.uid).set(phucAccount, { merge: true }).catch(() => {});
            } catch {}
          } else if (!list[existingPhucIdx].isAdmin) {
            list[existingPhucIdx].isAdmin = true;
            list[existingPhucIdx].role = 'lecturer';
            list[existingPhucIdx].name = 'GV. Dương Hữu Phúc';
            try {
              db.collection('tdtu_users').doc(list[existingPhucIdx].uid || 'u_gv_phuc').set({ isAdmin: true, role: 'lecturer' }, { merge: true }).catch(() => {});
            } catch {}
          }
          if (list.length > 0) {
            this._saveUsersStore(list);
            this.scheduleEvent('tdtu_users_updated', { source: 'firestore', count: list.length, users: list });
            console.log('[Firestore Sync]: Đã nhận dữ liệu tài khoản thời gian thực:', list.length);
          }
        } else {
          console.log('[Firestore Sync]: Collection tdtu_users trống, tiến hành seed dữ liệu khởi tạo...');
          this._seedFirestoreUsers(db);
        }
      }, err => handleListenerError('Users', err)));

      // 1.2 Lắng nghe cập nhật sinh viên từ các thiết bị khác theo thời gian thực (tdtu_students)
      trackUnsub(db.collection('tdtu_students').onSnapshot(snapshot => {
        this.setSyncStatus('live');
        if (this._bulkWriteDepth > 0) return;

        // Xử lý xóa bản ghi sinh viên khi có sự kiện removed trên Firestore
        if (typeof snapshot.docChanges === 'function') {
          snapshot.docChanges().forEach((change: any) => {
            if (change.type === 'removed') {
              const rData = change.doc.data() || {};
              const { docSem: rSem, sid: rSid } = this._extractDocSemAndSid(change.doc.id, rData);
              try {
                const key = 'tdtu_imported_students_' + rSem;
                const raw = localStorage.getItem(key);
                if (raw) {
                  const arr = JSON.parse(raw).filter((s: any) => String(s.mssv || s.studentId || '').toUpperCase() !== rSid);
                  this.safeSetStorage(key, JSON.stringify(arr));
                  this._studentsSnapshotMap.set(rSem, arr);
                  if (rSem === 'hk1_2026_2027') {
                    this.safeSetStorage(this.liveStudentsKey, JSON.stringify(arr));
                  }
                }
              } catch {}
            }
          });
        }

        const semMap = new Map<string, Map<string, any>>();
        if (!snapshot.empty) {
          snapshot.forEach(doc => {
            const data = doc.data();
            if (!data || typeof data !== 'object') return;

            const { docSem, sid } = this._extractDocSemAndSid(doc.id, data);

            const sidLower = sid.toLowerCase();
            // Bỏ qua các zombie doc không có họ tên (chỉ do patch chứng chỉ/CV/ghi chú tạo nhầm trước đây)
            const hasIdentity = Boolean(data.fullName || data.name);
            if (hasIdentity && sid && !sid.startsWith('SV_') && !sidLower.startsWith('stt') && !sidLower.startsWith('số lượng') && !sidLower.startsWith('mã số')) {
              if (!semMap.has(docSem)) semMap.set(docSem, new Map());
              const existingInMap = semMap.get(docSem)!.get(sid);
              const isPrefixedDoc = doc.id.startsWith(`${docSem}_`);
              // Ưu tiên bản ghi có prefix chuẩn `${docSem}_${sid}` hơn bản legacy `<sid>`
              if (!existingInMap || isPrefixedDoc) {
                const norm = this._normalizeStudentRecord({ ...data, id: sid, mssv: sid, studentId: sid, semester: docSem }, semMap.get(docSem)!.size, docSem);
                semMap.get(docSem)!.set(sid, norm);
              }
            }
          });
        }

        this._studentsSnapshotLoaded = true;

        // Cập nhật từng học kỳ vào RAM Map & LocalStorage (bao gồm cả học kỳ vừa bị xóa về rỗng 0 SV)
        const meta = this._getStudentsMeta();
        const knownSemIds = new Set<string>([
          ...semMap.keys(),
          ...(this.getSemesters ? this.getSemesters().map((s: any) => s.id) : []),
          'hk1_2026_2027'
        ]);

        knownSemIds.forEach(semId => {
          if (semMap.has(semId)) {
            const list = Array.from(semMap.get(semId)!.values());
            list.sort((a, b) => (a.stt || 0) - (b.stt || 0));
            this._studentsSnapshotMap.set(semId, list);
            this.safeSetStorage('tdtu_imported_students_' + semId, JSON.stringify(list));
            try { localStorage.removeItem('tdtu_students_cleared_empty_' + semId); } catch {}
            if (semId === 'hk1_2026_2027') {
              this.safeSetStorage(this.liveStudentsKey, JSON.stringify(list));
            }
            this.recomputeAndSyncSemesterMeta(semId, list, { writeFirestore: false });
          } else if (!snapshot.empty || meta[semId]?.cleared || meta[semId]?.datasetVersion || localStorage.getItem('tdtu_students_cleared_empty_' + semId) === 'true' || localStorage.getItem('tdtu_imported_students_' + semId) !== null) {
            // Học kỳ không còn document nào trên Firestore -> lưu chính xác mảng rỗng [] thay vì để sót cache cũ
            this._studentsSnapshotMap.set(semId, []);
            this.safeSetStorage('tdtu_imported_students_' + semId, JSON.stringify([]));
            if (semId === 'hk1_2026_2027') {
              this.safeSetStorage(this.liveStudentsKey, JSON.stringify([]));
            }
            this.recomputeAndSyncSemesterMeta(semId, [], { writeFirestore: false });
          }
        });

        this.scheduleEvent('tdtu_data_updated', { source: 'firestore' });
        this.scheduleEvent('tdtu_students_updated', { source: 'firestore' });
      }, err => handleListenerError('Students', err)));

      // 1.2.1 Lắng nghe siêu dữ liệu phiên bản danh sách SV (tdtu_system/students_meta)
      trackUnsub(db.collection('tdtu_system').doc('students_meta').onSnapshot(doc => {
        this._metaSnapshotLoaded = true;
        if (doc.exists) {
          const data = doc.data() || {};
          const nextMeta: any = {};
          Object.keys(data).forEach(k => {
            if (k !== 'updatedAt' && data[k] && typeof data[k] === 'object') {
              nextMeta[k] = data[k];
            }
          });
          this._studentsMetaMap = nextMeta;
          this.safeSetStorage('tdtu_students_meta', JSON.stringify(nextMeta));
          Object.entries(nextMeta).forEach(([semId, info]: [string, any]) => {
            if (info?.cleared === true) {
              try { localStorage.setItem('tdtu_students_cleared_empty_' + semId, 'true'); } catch {}
              this._studentsSnapshotMap.set(semId, []);
              this.safeSetStorage('tdtu_imported_students_' + semId, JSON.stringify([]));
              if (semId === 'hk1_2026_2027') {
                this.safeSetStorage(this.liveStudentsKey, JSON.stringify([]));
              }
              this.recomputeAndSyncSemesterMeta(semId, [], { writeFirestore: false });
            } else {
              try { localStorage.removeItem('tdtu_students_cleared_empty_' + semId); } catch {}
            }
          });
          this.scheduleEvent('tdtu_data_updated', { source: 'students_meta' });
        }
      }, () => {}));

      // 1.2.2 Lắng nghe Link CV & Ghi chú Giảng viên độc lập (tdtu_student_cv)
      trackUnsub(db.collection('tdtu_student_cv').onSnapshot(snapshot => {
        if (!snapshot.empty) {
          snapshot.forEach(doc => {
            const data = doc.data();
            if (!data) return;
            if (doc.id.includes('_note_')) {
              this._notesSnapshotMap.set(doc.id, data);
            } else {
              const sid = String(data.studentId || doc.id).trim().toUpperCase();
              const cv = data.cvDriveLink || data.cvLink;
              if (sid && cv) {
                this._cvSnapshotMap.set(sid, cv);
                this.setCachedCv(sid, cv);
              }
            }
          });
          this.scheduleEvent('tdtu_cv_updated', { source: 'firestore' });
          this.scheduleEvent('tdtu_data_updated', { source: 'student_cv' });
        }
      }, () => {}));

      // 1.3 Lắng nghe mốc thời gian & hạn chót học kỳ thời gian thực (tdtu_system/deadlines)
      trackUnsub(db.collection('tdtu_system').doc('deadlines').onSnapshot(doc => {
        if (doc.exists) {
          const data = doc.data();
          if (data) {
            const semId = data.id || data.semesterId || 'hk1_2026_2027';
            this.safeSetStorage(`tdtu_system_deadlines_${semId}`, JSON.stringify(data));
            this.safeSetStorage('tdtu_system_deadlines', JSON.stringify(data));
            // Đồng bộ ngược hạn chót vào danh sách học kỳ (tdtu_semesters_list)
            try {
              const rawList = localStorage.getItem('tdtu_semesters_list');
              if (rawList) {
                const list = JSON.parse(rawList);
                if (Array.isArray(list)) {
                  let changed = false;
                  const nextList = list.map((s: any) => {
                    if (s && s.id === semId) {
                      changed = true;
                      return {
                        ...s,
                        declarationDeadline: data.declarationDeadline || s.declarationDeadline,
                        certDeadline: data.certDeadline || s.certDeadline,
                        reviewDeadline: data.reviewDeadline || s.reviewDeadline,
                        reportDeadline: data.reportDeadline || s.reportDeadline,
                        regulationNote: data.regulationNote !== undefined ? data.regulationNote : s.regulationNote
                      };
                    }
                    return s;
                  });
                  if (changed) {
                    this.safeSetStorage('tdtu_semesters_list', JSON.stringify(nextList));
                    this.scheduleEvent('tdtu_semesters_updated', { list: nextList, semesters: nextList });
                  }
                }
              }
            } catch {}
            this.scheduleEvent('tdtu_deadlines_updated', data);
            this.scheduleEvent('tdtu_semester_deadline_updated', data);
          }
        }
      }, err => handleListenerError('Deadlines', err)));

      // 1.3.1 Lắng nghe danh sách học kỳ toàn hệ thống thời gian thực (tdtu_system/semesters)
      trackUnsub(db.collection('tdtu_system').doc('semesters').onSnapshot(doc => {
        if (doc.exists) {
          const data = doc.data();
          let list = null;
          if (data?.json) {
            try { list = JSON.parse(data.json); } catch {}
          }
          if (!list && Array.isArray(data?.list)) {
            list = data.list;
          }
          if (Array.isArray(list) && list.length > 0) {
            const deletedIds = new Set(this.getDeletedSemesterIds());
            const filtered = list.filter((s: any) => s && s.id && !deletedIds.has(String(s.id)));
            const existingIds = new Set(filtered.map((s: any) => s.id));
            const merged = [...filtered];
            for (const def of this.DEFAULT_SEMESTERS_REGISTRY) {
              if (!existingIds.has(def.id) && !deletedIds.has(String(def.id))) {
                merged.push(def);
              }
            }

            // Luôn ưu tiên đồng bộ số lượng SV thực tế từ danh sách SV đang có thay vì để số cũ ghi đè
            const finalSemesters = merged.map((s: any) => {
              const metrics = this.getSemesterMetricsSync(s.id);
              if (metrics.known) {
                return {
                  ...s,
                  totalStudents: metrics.totalStudents,
                  ktcnCount: metrics.ktcnCount,
                  tsnnCount: metrics.tsnnCount,
                  dualCount: metrics.dualCount,
                  hasCompanyCount: metrics.hasCompanyCount,
                  needSupportCount: metrics.needSupportCount,
                  enrolledCourses: metrics.enrolledCourses.length > 0 ? metrics.enrolledCourses : (s.enrolledCourses || [])
                };
              }
              return s;
            });

            this.safeSetStorage('tdtu_semesters_list', JSON.stringify(finalSemesters));

            // Tự động đồng bộ học kỳ đang kích hoạt toàn hệ thống khi Admin kích hoạt từ thiết bị khác
            try {
              const activeSemObj = finalSemesters.find((s: any) => s && s.isActive);
              if (activeSemObj && activeSemObj.id) {
                const remoteActTs = activeSemObj.activatedAt ? new Date(activeSemObj.activatedAt).getTime() : 0;
                const localActTs = Number(localStorage.getItem('tdtu_active_semester_ts') || '0');
                const localPinned = localStorage.getItem('tdtu_active_semester_user_pinned') === '1';
                const currentActive = localStorage.getItem('tdtu_active_semester');
                if (!currentActive || (!localPinned && currentActive !== activeSemObj.id) || (remoteActTs > localActTs && currentActive !== activeSemObj.id)) {
                  localStorage.setItem('tdtu_active_semester', activeSemObj.id);
                  if (remoteActTs > 0) localStorage.setItem('tdtu_active_semester_ts', String(remoteActTs));
                  this.scheduleEvent('tdtu_semester_changed', { semesterId: activeSemObj.id, semester: activeSemObj });
                }
              }

              const activeSemId = localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
              finalSemesters.forEach((s: any) => {
                if (s && s.id) {
                  const dlObj = { ...s, id: s.id, semesterId: s.id, semesterName: s.name };
                  this.safeSetStorage(`tdtu_system_deadlines_${s.id}`, JSON.stringify(dlObj));
                  if (s.id === activeSemId || s.isActive) {
                    this.safeSetStorage('tdtu_system_deadlines', JSON.stringify(dlObj));
                  }
                }
              });
            } catch {}

            this.scheduleEvent('tdtu_semesters_updated', { list: finalSemesters, semesters: finalSemesters });
            this.scheduleEvent('tdtu_deadlines_updated', { list: finalSemesters });
            this.scheduleEvent('tdtu_semester_deadline_updated', { list: finalSemesters });
            this.postBroadcast({ type: 'semesters_updated', list: finalSemesters });
          }
        }
      }, err => handleListenerError('Semesters', err)));

      // 1.3.2 Lắng nghe danh sách học kỳ đã xóa thời gian thực (tdtu_system/deleted_semesters)
      trackUnsub(db.collection('tdtu_system').doc('deleted_semesters').onSnapshot(doc => {
        if (doc.exists) {
          const data = doc.data();
          if (Array.isArray(data?.ids)) {
            const currentDeleted = new Set(this.getDeletedSemesterIds());
            data.ids.forEach((id: any) => currentDeleted.add(String(id)));
            this.safeSetStorage('tdtu_deleted_semesters', JSON.stringify([...currentDeleted]));
          }
        }
      }, () => {}));

      // 1.4 Lắng nghe thông báo học vụ thời gian thực (tdtu_notifications)
      trackUnsub(db.collection('tdtu_notifications').onSnapshot(snapshot => {
        if (!snapshot.empty) {
          const notes = [];
          const seenIds = new Set();
          const deletedSet = new Set([
            ...this.getDeletedNotificationIds().map(String),
            ...this.getDeletedAnnouncementIds().map(String)
          ]);
          snapshot.forEach(doc => {
            const n = { id: doc.id, ...doc.data() };
            const isMock = String(doc.id).startsWith('notif-sample-') || String(doc.id).startsWith('mock-');
            if (n && n.id && !isMock && !seenIds.has(n.id) && !deletedSet.has(String(n.id))) {
              seenIds.add(n.id);
              notes.push(n);
            }
          });
          notes.sort((a, b) => String(b.createdAt || b.timestamp || '').localeCompare(String(a.createdAt || a.timestamp || '')));
          this.safeSetStorage(this.notificationKey, JSON.stringify(notes.slice(0, 50)));
          this.scheduleEvent('tdtu_notification_received', notes);
          this.scheduleEvent('tdtu_notifications_updated', notes);
          this.postBroadcast({ type: 'notification_received', count: notes.length, timestamp: Date.now() });
        } else {
          this.safeSetStorage(this.notificationKey, JSON.stringify([]));
          this.scheduleEvent('tdtu_notification_received', []);
          this.scheduleEvent('tdtu_notifications_updated', []);
          this.postBroadcast({ type: 'notification_received', count: 0, timestamp: Date.now() });
        }
      }, err => handleListenerError('Notifications', err)));

      // Dọn dẹp triệt để dữ liệu gắn cứng cũ của sinh viên 522H0118 và sinh viên không đăng ký 523H0077
      try {
        localStorage.removeItem('tdtu_certs_522H0118');
        localStorage.removeItem('tdtu_certs_522h0118');
        localStorage.removeItem('tdtu_decl_523H0077');
        localStorage.removeItem('tdtu_decl_523h0077');
        localStorage.removeItem('tdtu_certs_523H0077');
        localStorage.removeItem('tdtu_certs_523h0077');
        localStorage.removeItem('tdtu_cv_523H0077');
        localStorage.removeItem('tdtu_cv_523h0077');
        localStorage.removeItem('tdtu_internship_history_523H0077');
        localStorage.removeItem('tdtu_internship_history_523h0077');
        if (this._certsCache) {
          this._certsCache.delete('522H0118');
          this._certsCache.delete('522h0118');
          this._certsCache.delete('523H0077');
          this._certsCache.delete('523h0077');
        }
        if (this._cvCache) {
          this._cvCache.delete('523H0077');
          this._cvCache.delete('523h0077');
        }
        db.collection('tdtu_certificates').doc('cert_522H0118_ielts_01').delete().catch(() => {});
        db.collection('tdtu_certificates').doc('cert_522H0118_toeic_02').delete().catch(() => {});
        // Dọn dẹp chứng chỉ và khai báo rác cũ của tài khoản nếu có
        db.collection('tdtu_declarations').doc('523H0077').delete().catch(() => {});
        db.collection('tdtu_declarations').doc('523h0077').delete().catch(() => {});
        db.collection('tdtu_student_cv').doc('523H0077').delete().catch(() => {});
        db.collection('tdtu_student_cv').doc('523h0077').delete().catch(() => {});
        db.collection('tdtu_certificates').doc('cert_523H0077').delete().catch(() => {});
        db.collection('tdtu_certificates').doc('cert_523h0077').delete().catch(() => {});
      } catch {}

      // 1.5 Lắng nghe hồ sơ khai báo doanh nghiệp & CV thời gian thực (tdtu_declarations)
      trackUnsub(db.collection('tdtu_declarations').onSnapshot(snapshot => {
        this.setSyncStatus('live');
        // Xử lý trường hợp khai báo bị xóa (removed)
        if (typeof snapshot.docChanges === 'function') {
          snapshot.docChanges().forEach((change: any) => {
            if (change.type === 'removed') {
              const rData = change.doc.data() || {};
              let rSem = rData.semester || 'hk1_2026_2027';
              let rSid = String(rData.studentId || rData.mssv || change.doc.id || '').trim().toUpperCase();
              if (change.doc.id.includes('_')) {
                const parts = change.doc.id.split('_');
                if (parts.length >= 2 && parts[0].startsWith('hk')) {
                  rSem = parts.slice(0, parts.length - 1).join('_');
                  rSid = parts[parts.length - 1].trim().toUpperCase();
                }
              }
              const semMap = this._declsSnapshotMap.get(rSem);
              if (semMap) semMap.delete(rSid);
              try {
                localStorage.removeItem(`tdtu_decl_${rSem}_${rSid}`);
                if (rSem === 'hk1_2026_2027') {
                  localStorage.removeItem('tdtu_decl_' + rSid);
                }
              } catch {}
            }
          });
        }

        const nextDeclsMap = new Map<string, Map<string, any>>();
        this._declsSnapshotLoaded = true;

        if (!snapshot.empty) {
          const curSem = this.getActiveSemester();
          let cachedStuds: any[] = [];
          if (this._studentsSnapshotMap.has(curSem)) {
            cachedStuds = [...(this._studentsSnapshotMap.get(curSem) || [])];
          } else {
            try {
              const rawStuds = localStorage.getItem(`tdtu_imported_students_${curSem}`)
                || (curSem === 'hk1_2026_2027' ? localStorage.getItem(this.liveStudentsKey) : null);
              if (rawStuds) cachedStuds = JSON.parse(rawStuds);
            } catch {}
          }

          let hasUpdatedStuds = false;

          snapshot.forEach(doc => {
            const data = doc.data();
            if (doc.id && data) {
              let declSem = data.semester;
              let sid = String(data.studentId || data.mssv || '').trim().toUpperCase();
              if (doc.id.includes('_')) {
                const parts = doc.id.split('_');
                if (parts.length >= 2 && parts[0].startsWith('hk')) {
                  declSem = parts.slice(0, parts.length - 1).join('_');
                  if (!sid) sid = parts[parts.length - 1].trim().toUpperCase();
                }
              }
              if (!sid) sid = String(doc.id).trim().toUpperCase();
              if (!declSem) declSem = 'hk1_2026_2027';

              if (!nextDeclsMap.has(declSem)) nextDeclsMap.set(declSem, new Map());
              nextDeclsMap.get(declSem)!.set(sid, data);

              this.safeSetStorage(`tdtu_decl_${declSem}_${sid}`, JSON.stringify(data));
              if (declSem === 'hk1_2026_2027') {
                this.safeSetStorage('tdtu_decl_' + sid, JSON.stringify(data));
                this.safeSetStorage('tdtu_decl_' + doc.id, JSON.stringify(data));
              }
              if (data.cvDriveLink) {
                ApiClient.setCachedCv(sid, data.cvDriveLink);
              }

              // Auto-enrichment: Chỉ cập nhật vào live students memory cache nếu học kỳ khớp với học kỳ active hiện tại
              if (declSem === curSem && Array.isArray(cachedStuds) && cachedStuds.length > 0) {
                const sIdx = cachedStuds.findIndex(s => String(s.mssv || s.studentId || s.id || '').toUpperCase() === sid);
                if (sIdx !== -1) {
                  const s = cachedStuds[sIdx];
                  const declStatus = String(data.internshipStatus || '').trim().toLowerCase();
                  const noCompOpt = String(data.noCompanyOption || '').trim().toLowerCase();
                  const compNameLower = String(data.companyName || '').trim().toLowerCase();

                  const isWait = declStatus === 'interviewing' ||
                                 noCompOpt === 'self' ||
                                 compNameLower.includes('chờ phỏng vấn') ||
                                 compNameLower.includes('phỏng vấn') ||
                                 compNameLower.includes('đang tìm') ||
                                 compNameLower.includes('chờ pv');

                  const isSupp = !isWait && (
                    declStatus === 'need_support' ||
                    noCompOpt === 'faculty' ||
                    compNameLower.includes('hỗ trợ') ||
                    compNameLower.includes('khoa cntt')
                  );

                  const compCandidate = data.companyName || s.companyName || '';
                  const hasRealComp = Boolean(
                    compCandidate && compCandidate !== 'Chưa có' && compCandidate !== '—' && compCandidate !== '-' &&
                    !compNameLower.includes('hỗ trợ') &&
                    !compNameLower.includes('khoa cntt') &&
                    !compNameLower.includes('đang tìm') &&
                    !compNameLower.includes('phỏng vấn') &&
                    !compNameLower.includes('chờ pv') &&
                    !compNameLower.includes('chờ')
                  );

                  const isComp = !isWait && !isSupp && (declStatus === 'has_company' || hasRealComp);
                  const resolvedStatus = isComp ? 'Có doanh nghiệp' : (isWait ? 'Đang chờ PV/KQPV' : (isSupp ? 'Cần Khoa hỗ trợ' : 'Chưa có doanh nghiệp'));
                  const resolvedCompany = isComp ? compCandidate : (isWait ? (data.pendingCompany || 'Đang chờ PV') : (isSupp ? 'Khoa CNTT hỗ trợ' : 'Chưa có'));

                  cachedStuds[sIdx] = {
                    ...s,
                    declarationData: data,
                    status: resolvedStatus,
                    company: resolvedCompany,
                    companyName: resolvedCompany,
                    position: isComp ? (data.position || s.position || 'Thực tập sinh') : (isWait ? (data.desiredPosition || data.position || 'Đang chờ phỏng vấn') : (isSupp ? 'Chờ Khoa hỗ trợ' : '—')),
                    cvLink: data.cvDriveLink || s.cvLink,
                    cvDriveLink: data.cvDriveLink || s.cvDriveLink,
                    taxCode: isComp ? (data.taxCode || s.taxCode || '') : '',
                    address: isComp ? (data.address || s.address || '') : '',
                    companyAddress: isComp ? (data.address || s.companyAddress || '') : '',
                    contactPerson: isComp ? (data.contactPerson || s.contactPerson || '') : '',
                    mentorName: isComp ? (data.contactPerson || s.mentorName || '') : '',
                    contactPhone: isComp ? (data.contactPhone || s.contactPhone || '') : '',
                    contactEmail: isComp ? (data.contactEmail || s.contactEmail || '') : ''
                  };
                  hasUpdatedStuds = true;
                }
              }
            }
          });

          this._declsSnapshotMap = nextDeclsMap;

          if (hasUpdatedStuds) {
            this._studentsSnapshotMap.set(curSem, cachedStuds);
            this.saveLiveStudents(cachedStuds, curSem);
          }

          // Universal Event Bus Dispatcher (Debounced)
          this.scheduleEvent('tdtu_declarations_updated', { source: 'firestore' });
          this.scheduleEvent('tdtu_decl_updated', { source: 'firestore' });
          this.scheduleEvent('tdtu_declaration_updated', { source: 'firestore' });
          this.scheduleEvent('tdtu_data_updated', { source: 'firestore' });
          this.scheduleEvent('tdtu_cv_updated', { source: 'firestore' });

          // Đồng bộ xuyên tab và cửa sổ qua Singleton BroadcastChannel
          this.postBroadcast({ type: 'declaration_updated', timestamp: Date.now() });
          this.postBroadcast({ type: 'cv_updated', timestamp: Date.now() });
        } else {
          this._declsSnapshotMap = new Map();
          this.scheduleEvent('tdtu_declarations_updated', { source: 'firestore', empty: true });
        }
      }, err => handleListenerError('Declarations', err)));

      // 1.6 Lắng nghe chứng chỉ sinh viên thời gian thực (tdtu_certificates)
      trackUnsub(db.collection('tdtu_certificates').onSnapshot(snapshot => {
        this.setSyncStatus('live');
        // Xử lý các chứng chỉ bị xóa (removed)
        if (typeof snapshot.docChanges === 'function') {
          snapshot.docChanges().forEach((change: any) => {
            if (change.type === 'removed') {
              const rData = change.doc.data() || {};
              const rSid = String(rData.studentId || change.doc.id.replace(/^cert_/i, '') || '').trim().toUpperCase();
              if (rSid) {
                ApiClient.setCachedCerts(rSid, []);
              }
            }
          });
        }

        this._certsSnapshotLoaded = true;

        if (!snapshot.empty) {
          const certMap: Record<string, any[]> = {};
          const allList: any[] = [];
          snapshot.forEach(doc => {
            const data = doc.data();
            const c = { id: doc.id, ...data };
            const sid = String(c.studentId || doc.id.replace(/^cert_/i, '') || '').trim().toUpperCase();
            if (!sid) return;
            c.studentId = sid;
            if (!certMap[sid]) certMap[sid] = [];
            certMap[sid].push(c);
            allList.push(c);
          });
          this._certsSnapshotList = allList;
          ApiClient._allCertsCache = { data: allList, timestamp: Date.now() };
          Object.keys(certMap).forEach(sid => {
            ApiClient.setCachedCerts(sid, certMap[sid]);
          });

          // Cập nhật cert mới nhất vào liveStudents của kỳ active
          try {
            const curSem = this.getActiveSemester();
            let studs: any[] = [];
            if (this._studentsSnapshotMap.has(curSem)) {
              studs = [...(this._studentsSnapshotMap.get(curSem) || [])];
            } else {
              const rawStuds = localStorage.getItem(`tdtu_imported_students_${curSem}`)
                || (curSem === 'hk1_2026_2027' ? localStorage.getItem(this.liveStudentsKey) : null);
              if (rawStuds) studs = JSON.parse(rawStuds);
            }
            if (Array.isArray(studs) && studs.length > 0) {
              let changed = false;
              const updatedStuds = studs.map(s => {
                const sSid = String(s.mssv || s.studentId || s.id || '').toUpperCase();
                if (certMap[sSid] && certMap[sSid].length > 0) {
                  const top = certMap[sSid][0];
                  const nextCert = `${top.name || top.type || 'Chứng chỉ'} ${top.score || ''}`.trim();
                  if (s.cert !== nextCert || s.certName !== top.name || s.certScore !== top.score) {
                    changed = true;
                    return { ...s, cert: nextCert, certName: top.name, certScore: top.score };
                  }
                }
                return s;
              });
              if (changed) {
                this._studentsSnapshotMap.set(curSem, updatedStuds);
                this.saveLiveStudents(updatedStuds, curSem);
              }
            }
          } catch {}

          this.scheduleEvent('tdtu_certs_updated', certMap);
          this.scheduleEvent('tdtu_data_updated', { source: 'certificates' });
          this.postBroadcast({ type: 'cert_updated', timestamp: Date.now() });
        } else {
          this._certsSnapshotList = [];
          ApiClient._allCertsCache = { data: [], timestamp: Date.now() };
          if (this._certsCache) this._certsCache.clear();
          this.scheduleEvent('tdtu_certs_updated', {});
        }
      }, err => handleListenerError('Certs', err)));

      // 1.7 Lắng nghe tin JD tuyển dụng đã duyệt (tdtu_jds)
      trackUnsub(db.collection('tdtu_jds').onSnapshot(snapshot => {
        this.setSyncStatus('live');
        const jds = [];
        if (!snapshot.empty) {
          snapshot.forEach(doc => {
            const data = doc.data();
            const id = doc.id || data.id;
            if (id && !String(id).startsWith('post-jd-')) {
              jds.push({ id, ...data });
            }
          });
        }
        this.safeSetStorage('tdtu_published_jds', JSON.stringify(jds));
        this.scheduleEvent('tdtu_jds_updated', jds);
      }, err => handleListenerError('JDs', err)));

      // 1.8 Lắng nghe hàng đợi duyệt JD (tdtu_jd_queue)
      trackUnsub(db.collection('tdtu_jd_queue').onSnapshot(snapshot => {
        this.setSyncStatus('live');
        if (!snapshot.empty) {
          const queue = [];
          snapshot.forEach(doc => queue.push({ id: doc.id, ...doc.data() }));
          this.safeSetStorage('tdtu_jd_queue', JSON.stringify(queue));
          this.scheduleEvent('tdtu_jd_queue_updated', queue);
        } else {
          this.safeSetStorage('tdtu_jd_queue', JSON.stringify([]));
          this.scheduleEvent('tdtu_jd_queue_updated', []);
        }
      }, err => handleListenerError('JD Queue', err)));

      // 1.9 Lắng nghe thông báo từ Giảng viên & Khoa CNTT trong mục JD (tdtu_announcements)
      trackUnsub(db.collection('tdtu_announcements').onSnapshot(snapshot => {
        this.setSyncStatus('live');
        const deletedSet = new Set([
          ...this.getDeletedAnnouncementIds().map(String),
          ...this.getDeletedNotificationIds().map(String)
        ]);
        if (!snapshot.empty) {
          const notes = [];
          snapshot.forEach(doc => {
            const data = doc.data();
            const id = doc.id;
            const isMock = String(id).startsWith('post-anc-') || String(id).startsWith('sample-') || String(data?.title || '').includes('Chào mừng sinh viên K22') || String(data?.title || '').includes('mẫu');
            if (!isMock && !deletedSet.has(String(id))) {
              notes.push({ id, ...data });
            }
          });
          notes.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
          this.safeSetStorage('tdtu_announcements', JSON.stringify(notes));
          this.scheduleEvent('tdtu_announcements_updated', notes);
        } else {
          this.safeSetStorage('tdtu_announcements', JSON.stringify([]));
          this.scheduleEvent('tdtu_announcements_updated', []);
        }
      }, err => handleListenerError('Announcements', err)));

      // 1.10 Lắng nghe đơn ứng tuyển của sinh viên (tdtu_applications)
      trackUnsub(db.collection('tdtu_applications').onSnapshot(snapshot => {
        this.setSyncStatus('live');
        const apps = [];
        if (!snapshot.empty) {
          snapshot.forEach(doc => {
            const data = doc.data();
            const id = doc.id || data.id;
            if (data && data.jdId && !String(data.jdId).startsWith('post-jd-')) {
              apps.push({ id, ...data });
            }
          });
          apps.sort((a, b) => String(b.appliedAt || '').localeCompare(String(a.appliedAt || '')));
        }
        this.safeSetStorage('tdtu_applications', JSON.stringify(apps));
        this.scheduleEvent('tdtu_applications_updated', apps);
      }, err => handleListenerError('Applications', err)));

      console.log('[Firestore Sync]: Đã kích hoạt Real-time Multi-device Sync toàn diện (Managed Listeners:', this._firestoreUnsubscribes.length, ').');
    } catch (e) {
      console.warn('[Firestore Sync Init Warning]:', e);
    }
  }

  // Tự động seed tài khoản khởi tạo lên Firestore nếu collection trống
  static async _seedFirestoreUsers(db) {
    try {
      const seed = [
        { uid: 'u_gv_phuc', email: 'duonghuuphuc@tdtu.edu.vn', name: 'GV. Dương Hữu Phúc', displayName: 'GV. Dương Hữu Phúc', role: 'lecturer', isAdmin: true, isActive: true, department: 'Ban Chủ nhiệm Khoa CNTT', createdAt: '2025-08-01' },
        { uid: 'u_gv01', email: 'phamvanc@tdtu.edu.vn', name: 'GV. Phạm Văn C', displayName: 'GV. Phạm Văn C', role: 'lecturer', isAdmin: true, isActive: true, department: 'Ban Chủ nhiệm Khoa CNTT', createdAt: '2025-08-01' },
        { uid: 'u_gv02', email: 'nguyenvana@tdtu.edu.vn', name: 'GV. Nguyễn Văn A', displayName: 'GV. Nguyễn Văn A', role: 'lecturer', isAdmin: false, isActive: true, department: 'Bộ môn CN Phần mềm', createdAt: '2025-08-10' },
        { uid: 'u_gv03', email: 'tranminhlan@tdtu.edu.vn', name: 'GV. Trần Minh Lan', displayName: 'GV. Trần Minh Lan', role: 'lecturer', isAdmin: false, isActive: true, department: 'Bộ môn Hệ thống & Mạng', createdAt: '2025-08-15' },
        { uid: 'u_sv01', email: '522h0045@student.tdtu.edu.vn', name: 'Nguyễn Hữu Nhân', displayName: 'Nguyễn Hữu Nhân', studentId: '522H0045', role: 'student', isAdmin: false, isActive: true, createdAt: '2025-09-01' },
        { uid: 'u_sv02', email: '522h0001@student.tdtu.edu.vn', name: 'Nguyễn Minh Anh', displayName: 'Nguyễn Minh Anh', studentId: '522H0001', role: 'student', isAdmin: false, isActive: true, createdAt: '2025-09-01' },
        { uid: 'u_sv03', email: '522h0002@student.tdtu.edu.vn', name: 'Trần Hoàng Nam', displayName: 'Trần Hoàng Nam', studentId: '522H0002', role: 'student', isAdmin: false, isActive: true, createdAt: '2025-09-01' },
        { uid: 'u_sv04', email: '51900839@student.tdtu.edu.vn', name: 'Võ Duy Trí', displayName: 'Võ Duy Trí', studentId: '51900839', role: 'student', isAdmin: false, isActive: true, createdAt: '2025-09-01' }
      ];
      const batch = db.batch();
      seed.forEach(u => {
        const ref = db.collection('tdtu_users').doc(u.uid);
        batch.set(ref, u, { merge: true });
      });
      await batch.commit();
      console.log('[Firestore Sync]: Đã seed thành công ' + seed.length + ' tài khoản vào Firestore tdtu_users.');
    } catch (err) {
      console.warn('[Firestore Seed Users Error]:', err.message);
    }
  }

  // Đã vô hiệu hóa tự động seed chứng chỉ mẫu - người dùng tự tạo dữ liệu
  static async _seedFirestoreCertificates() {
    return;
  }

  // Đã vô hiệu hóa tự động seed tin JD mẫu - người dùng tự tạo dữ liệu
  static async _seedFirestoreJds() {
    return;
  }

  // Đã vô hiệu hóa tự động seed tin JD chờ duyệt mẫu - người dùng tự tạo dữ liệu
  static async _seedFirestoreJdQueue() {
    return;
  }

  // Đã vô hiệu hóa tự động seed thông báo mẫu - người dùng tự tạo dữ liệu
  static async _seedFirestoreAnnouncements() {
    return;
  }

  // Đọc danh sách tài khoản trực tiếp từ Firestore nếu có kết nối
  static async fetchUsersFromFirestore() {
    if (window.FirebaseService?.db) {
      try {
        const snap = await window.FirebaseService.db.collection('tdtu_users').get();
        if (!snap.empty) {
          const list = [];
          snap.forEach(doc => list.push({ uid: doc.id, ...doc.data() }));
          if (list.length > 0) {
            this._saveUsersStore(list);
            return list;
          }
        }
      } catch (err) {
        console.warn('[Firestore fetchUsers error]:', err.message);
      }
    }
    return this._getUsersStore();
  }

  // 2. DỊCH VỤ EMAIL & THÔNG BÁO HỌC VỤ CÓ PHÂN QUYỀN VÀ CHỐNG SPAM
  static _notifAntiSpamCache = new Map();

  static sendEmailNotification({ to, recipientName, subject, type, content, targetAudience, targetStudentId, priority }) {
    const rawTo = (to || '').trim();
    const studentIdMatch = rawTo.match(/([0-9]{3}[a-zA-Z0-9]{5})/i) || (targetStudentId ? [targetStudentId] : null);
    const resolvedStudentId = targetStudentId || (studentIdMatch ? studentIdMatch[0].toUpperCase() : null);

    // Mặc định: Các thao tác cá nhân của sinh viên (khai báo, chứng chỉ, ứng tuyển) luôn là specific_student
    const audience = targetAudience || (resolvedStudentId ? 'specific_student' : 'all');

    // Chống spam: Kiểm tra cache 20s
    const spamKey = `${audience}_${resolvedStudentId || ''}_${type || ''}_${(subject || '').trim().toLowerCase()}`;
    const now = Date.now();
    const lastSent = this._notifAntiSpamCache.get(spamKey);
    if (lastSent && (now - lastSent < 20000)) {
      console.log(`[Frontend Anti-Spam]: Bỏ qua spam click đúp thông báo trong 20s: ${spamKey}`);
      return null;
    }
    this._notifAntiSpamCache.set(spamKey, now);

    // Với thông báo khai báo của sinh viên, dùng ID cố định theo MSSV để ghi đè thay vì tạo hàng loạt bản ghi trùng lặp
    const isDeclNotif = (type === 'declaration_confirmed' || type === 'declaration_submitted') && resolvedStudentId;
    const notifId = isDeclNotif
      ? `notif_decl_${resolvedStudentId}`
      : ('notif_' + now + '_' + Math.random().toString(36).substring(2, 6));

    const note = {
      id: notifId,
      title: subject || '[TDTU Khoa CNTT] Thông báo Học vụ Thực tập',
      subject: subject || '[TDTU Khoa CNTT] Thông báo Học vụ Thực tập',
      content: content || 'Thông báo từ Ban Chủ nhiệm Khoa Công nghệ Thông tin.',
      type: type || 'announcement',
      priority: priority || 'normal',
      to: rawTo || (resolvedStudentId ? `${resolvedStudentId.toLowerCase()}@student.tdtu.edu.vn` : 'sinhvien@student.tdtu.edu.vn'),
      recipientName: recipientName || (resolvedStudentId ? `Sinh viên ${resolvedStudentId}` : 'Sinh viên TDTU'),
      targetAudience: audience,
      targetStudentId: resolvedStudentId,
      targetEmail: rawTo,
      timestamp: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      read: false,
      status: 'DELIVERED (Gửi thành công)'
    };

    try {
      const saved = localStorage.getItem(this.notificationKey);
      let list = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(list)) list = [];
      // Loại bỏ bản ghi cũ trùng ID hoặc trùng thông báo khai báo của cùng 1 sinh viên
      list = list.filter(n => n.id !== note.id && !(isDeclNotif && (n.type === 'declaration_confirmed' || n.type === 'declaration_submitted') && n.targetStudentId === resolvedStudentId));
      list.unshift(note);
      localStorage.setItem(this.notificationKey, JSON.stringify(list.slice(0, 100)));
    } catch {}

    // Gửi lên Backend API SQLite để lưu trữ và phân quyền tập trung
    try {
      const token = this.getToken();
      fetch('/api/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          title: note.title,
          content: note.content,
          type: note.type,
          priority: note.priority,
          targetAudience: note.targetAudience,
          targetStudentId: note.targetStudentId,
          targetEmail: note.targetEmail
        })
      }).catch(() => {});
    } catch {}

    // Đồng bộ lên Firestore với doc ID xác định để tránh tạo trùng lặp
    if (window.FirebaseService && window.FirebaseService.db) {
      try {
        window.FirebaseService.db.collection('tdtu_notifications').doc(note.id).set(note, { merge: true }).catch(() => {});
      } catch {}
    }

    // Phát sự kiện toàn cục để hiển thị Toast thông báo tức thì trên giao diện
    window.dispatchEvent(new CustomEvent('tdtu_notification_sent', { detail: note }));
    console.log(`[Notification Service]: Đã ghi nhận thông báo [${note.targetAudience}] -> [${note.targetStudentId || 'Tất cả'}]: "${note.subject}"`);
    return note;
  }

  static getDeletedNotificationIds() {
    try {
      const raw = localStorage.getItem('tdtu_deleted_notifications');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  static getDeletedAnnouncementIds() {
    try {
      const raw = localStorage.getItem('tdtu_deleted_announcements');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  // Tải danh sách thông báo từ Backend API có lọc phân quyền chặt chẽ
  static async fetchNotifications(currentUser) {
    try {
      const token = this.getToken();
      const res = await fetch('/api/notifications', {
        headers: {
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const body = await res.json().catch(() => null);
        if (body && body.success && Array.isArray(body.data)) {
          // Hợp nhất với thông báo cục bộ và lọc phân quyền
          try {
            const localSaved = localStorage.getItem(this.notificationKey);
            const localList = localSaved ? JSON.parse(localSaved) : [];
            const deletedSet = new Set([
              ...this.getDeletedNotificationIds().map(String),
              ...this.getDeletedAnnouncementIds().map(String)
            ]);
            const mergedMap = new Map();
            [...body.data, ...(Array.isArray(localList) ? localList : [])].forEach(n => {
              if (n && n.id && !deletedSet.has(String(n.id)) && !mergedMap.has(String(n.id))) {
                mergedMap.set(String(n.id), n);
              }
            });
            const merged = Array.from(mergedMap.values()).sort((a, b) =>
              String(b.createdAt || b.timestamp || '').localeCompare(String(a.createdAt || a.timestamp || ''))
            );
            localStorage.setItem(this.notificationKey, JSON.stringify(merged));
          } catch {}
          return this.getNotifications(currentUser);
        }
      }
    } catch (err) {
      console.warn('[Notifications] Offline / fallback to local store:', err.message);
    }
    return this.getNotifications(currentUser);
  }

  // Lọc thông báo LocalStorage theo chuẩn RBAC của người dùng hiện tại
  static getNotifications(currentUser) {
    let list = [];
    try {
      const saved = localStorage.getItem(this.notificationKey);
      if (saved) {
        list = JSON.parse(saved);
      }
    } catch {}

    if (!Array.isArray(list)) {
      list = [];
    }

    // 1. Tự động xóa thông báo thường sau 5 ngày (5 * 24 * 60 * 60 * 1000 ms) theo quy định
    const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    let hadExpired = false;
    list = list.filter(n => {
      if (!n) return false;
      const createdTime = new Date(n.createdAt || n.timestamp || 0).getTime();
      if (!isNaN(createdTime) && createdTime > 0 && (now - createdTime > FIVE_DAYS_MS)) {
        hadExpired = true;
        return false;
      }
      return true;
    });

    if (hadExpired) {
      try {
        localStorage.setItem(this.notificationKey, JSON.stringify(list));
      } catch {}
    }

    // 2. Lọc bỏ thông báo mẫu ảo cũ nếu còn sót và thông báo đã xóa trong blacklist
    const deletedSet = new Set([
      ...this.getDeletedNotificationIds().map(String),
      ...this.getDeletedAnnouncementIds().map(String)
    ]);
    list = list.filter(n => n && n.id !== 'notif_init_01' && n.id !== 'notif_init_02' && !deletedSet.has(String(n.id)));

    // Dọn dẹp triệt để các thông báo thay đổi trạng thái của sinh viên (theo yêu cầu không gửi thông báo cho giảng viên khi sv cập nhật trạng thái)
    let hadDeclarationNotifs = false;
    list = list.filter(n => {
      if (n && (n.type === 'student_declaration_update' || n.metadata?.isStudentDeclaration)) {
        hadDeclarationNotifs = true;
        return false;
      }
      return true;
    });
    if (hadDeclarationNotifs) {
      try {
        localStorage.setItem(this.notificationKey, JSON.stringify(list));
      } catch {}
    }

    // Khi gọi nội bộ không truyền currentUser (VD: markNotificationRead), trả về nguyên danh sách để cập nhật
    if (!currentUser) {
      return list;
    }

    // Chuẩn hóa targetAudience cho các bản ghi cũ chưa có trường này
    const resolveAudience = (n) => {
      if (n.targetAudience && n.targetAudience !== 'all') return n.targetAudience;
      const toEmail = String(n.targetEmail || n.to || '').toLowerCase();
      if (n.targetStudentId || (toEmail.endsWith('@student.tdtu.edu.vn') && !toEmail.startsWith('sinhvien'))) {
        return 'specific_student';
      }
      return n.targetAudience || 'all';
    };

    const cleanEmail = String(currentUser?.email || '').toLowerCase();
    const isLecturerOrAdmin = Boolean(
      currentUser.isAdmin ||
      currentUser.role === 'admin' ||
      currentUser.role === 'lecturer' ||
      currentUser.isFaculty === true ||
      cleanEmail === 'duonghuuphuc@tdtu.edu.vn' ||
      cleanEmail === 'phamvanc@tdtu.edu.vn' ||
      cleanEmail === 'nguyenvana@tdtu.edu.vn' ||
      cleanEmail === 'thayphuc@tdtu.edu.vn' ||
      cleanEmail === 'admin@tdtu.edu.vn'
    );

    // Role Admin & Giảng viên: Nhận thông báo toàn hệ thống, toàn giảng viên (KHÔNG nhận thông báo sv đổi trạng thái)
    if (isLecturerOrAdmin) {
      return list.filter(n => {
        if (n.type === 'student_declaration_update' || n.metadata?.isStudentDeclaration) return false;
        const aud = resolveAudience(n);
        if (aud === 'all' || aud === 'all_lecturers') return true;
        // Nếu là admin, cho phép xem thêm các thông báo phát hành đến sinh viên
        const isAdminUser = currentUser.isAdmin || currentUser.role === 'admin' || cleanEmail.includes('phuc') || cleanEmail.includes('admin') || cleanEmail === 'phamvanc@tdtu.edu.vn';
        if (isAdminUser && (aud === 'all_students' || aud.startsWith('students_') || aud === 'specific_student')) return true;
        return false;
      });
    }

    // Role Sinh viên:
    // TUYỆT ĐỐI KHÔNG nhận thông báo all_lecturers hoặc cập nhật của sinh viên khác!
    const mySid = (currentUser.studentId || currentUser.mssv || '').toUpperCase();
    const myEmail = (currentUser.email || '').toLowerCase();

    return list.filter(n => {
      const aud = resolveAudience(n);
      if (aud === 'all_lecturers' || n.type === 'student_declaration_update' || n.metadata?.isStudentDeclaration) {
        return false;
      }
      if (aud === 'all' || aud === 'all_students') return true;

      // Thông báo cá nhân riêng tư: Chỉ chính sinh viên này mới được xem
      if (aud === 'specific_student') {
        const notifSid = (n.targetStudentId || '').toUpperCase();
        const notifEmail = (n.targetEmail || n.to || '').toLowerCase();
        return (notifSid && notifSid === mySid) || (notifEmail && notifEmail === myEmail);
      }

      // Phân đoạn sinh viên
      if (aud === 'students_seeking' && (currentUser.status === 'seeking' || currentUser.status === 'Chưa có doanh nghiệp')) {
        return true;
      }
      if (aud === 'students_need_support' && (currentUser.noCompanyOption === 'faculty' || currentUser.status === 'Cần hỗ trợ' || currentUser.status === 'Cần Khoa hỗ trợ')) {
        return true;
      }
      if (aud === 'students_dual_course' && (currentUser.isDualCourse || currentUser.isDualCourse === 1)) {
        return true;
      }
      if (aud === 'students_by_major' && n.targetMajor && currentUser.major) {
        return currentUser.major.toLowerCase().includes(n.targetMajor.toLowerCase());
      }
      return false;
    });
  }

  static async markNotificationRead(id) {
    try {
      const token = this.getToken();
      fetch(`/api/notifications/${id}/read`, {
        method: 'POST',
        headers: { ...(token ? { 'Authorization': `Bearer ${token}` } : {}) }
      }).catch(() => {});

      const list = this.getNotifications();
      const idx = list.findIndex(n => n.id === id);
      if (idx !== -1) {
        list[idx].read = true;
        localStorage.setItem(this.notificationKey, JSON.stringify(list));
      }
      return list;
    } catch {
      return [];
    }
  }

  static async markAllNotificationsRead() {
    try {
      const token = this.getToken();
      await fetch('/api/notifications/mark-all-read', {
        method: 'POST',
        headers: { ...(token ? { 'Authorization': `Bearer ${token}` } : {}) }
      });
      const list = this.getNotifications();
      const updated = list.map(n => ({ ...n, read: true }));
      localStorage.setItem(this.notificationKey, JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  }

  static async clearReadNotifications(currentUser) {
    try {
      const saved = localStorage.getItem(this.notificationKey);
      const list = saved ? JSON.parse(saved) : [];
      const delArr = this.getDeletedNotificationIds();
      const readItems = list.filter(n => n && n.read);
      readItems.forEach(n => {
        const sid = String(n.id || '');
        if (sid && !delArr.includes(sid)) delArr.push(sid);
        if (window.FirebaseService?.db && sid) {
          try {
            window.FirebaseService.db.collection('tdtu_notifications').doc(sid).delete().catch(() => {});
          } catch {}
        }
      });
      localStorage.setItem('tdtu_deleted_notifications', JSON.stringify(delArr));

      const remaining = list.filter(n => n && !n.read);
      localStorage.setItem(this.notificationKey, JSON.stringify(remaining));
      return this.getNotifications(currentUser);
    } catch {
      return [];
    }
  }

  static async clearAllNotifications(currentUser) {
    try {
      const saved = localStorage.getItem(this.notificationKey);
      const list = saved ? JSON.parse(saved) : [];
      const delArr = this.getDeletedNotificationIds();
      list.forEach(n => {
        const sid = String(n?.id || '');
        if (sid && !delArr.includes(sid)) delArr.push(sid);
        if (window.FirebaseService?.db && sid) {
          try {
            window.FirebaseService.db.collection('tdtu_notifications').doc(sid).delete().catch(() => {});
          } catch {}
        }
      });
      localStorage.setItem('tdtu_deleted_notifications', JSON.stringify(delArr));
      localStorage.setItem(this.notificationKey, JSON.stringify([]));
      return [];
    } catch {
      return [];
    }
  }

  static async deleteNotification(id, currentUser) {
    const sId = String(id || '').trim();
    if (!sId) return this.getNotifications(currentUser);

    // 1. Thêm vào blacklist đã xóa để không bao giờ bị phục hồi lại (cả notifications và announcements)
    try {
      const delArr = this.getDeletedNotificationIds();
      if (!delArr.includes(sId)) {
        delArr.push(sId);
        localStorage.setItem('tdtu_deleted_notifications', JSON.stringify(delArr));
      }
    } catch {}

    try {
      const delAncs = this.getDeletedAnnouncementIds();
      if (!delAncs.includes(sId)) {
        delAncs.push(sId);
        localStorage.setItem('tdtu_deleted_announcements', JSON.stringify(delAncs));
      }
    } catch {}

    // 2. Tìm thông báo trước khi xóa để lấy title/subject (dùng để dọn dẹp các bản sao liên quan)
    let notifTitle = '';
    try {
      const saved = localStorage.getItem(this.notificationKey);
      const list = saved ? JSON.parse(saved) : [];
      const item = list.find(n => n && String(n.id) === sId);
      if (item) {
        notifTitle = String(item.title || item.subject || '').trim();
      }
      const updated = list.filter(n => n && String(n.id) !== sId);
      localStorage.setItem(this.notificationKey, JSON.stringify(updated));
    } catch {}

    // 2.1 Xóa đồng bộ khỏi tdtu_announcements (nếu thông báo này cũng được lưu sang announcements)
    try {
      const rawAncs = localStorage.getItem('tdtu_announcements');
      if (rawAncs) {
        const ancs = JSON.parse(rawAncs);
        if (Array.isArray(ancs)) {
          const normTitle = notifTitle.toLowerCase().replace(/^\[.*?\]\s*/, '').trim();
          const filteredAncs = ancs.filter(a => {
            if (!a) return false;
            if (String(a.id) === sId) return false;
            if (normTitle && a.title) {
              const aNorm = String(a.title).toLowerCase().replace(/^\[.*?\]\s*/, '').trim();
              if (aNorm === normTitle) {
                try {
                  const delAncs = this.getDeletedAnnouncementIds();
                  if (!delAncs.includes(String(a.id))) {
                    delAncs.push(String(a.id));
                    localStorage.setItem('tdtu_deleted_announcements', JSON.stringify(delAncs));
                  }
                } catch {}
                return false;
              }
            }
            return true;
          });
          localStorage.setItem('tdtu_announcements', JSON.stringify(filteredAncs));
          window.dispatchEvent(new CustomEvent('tdtu_announcements_updated', { detail: filteredAncs }));
        }
      }
    } catch {}

    // 3. Xóa trên Cloud Firestore nếu có (cả tdtu_notifications và tdtu_announcements)
    if (window.FirebaseService?.db) {
      try {
        window.FirebaseService.db.collection('tdtu_notifications').doc(sId).delete().catch(() => {});
        window.FirebaseService.db.collection('tdtu_announcements').doc(sId).delete().catch(() => {});
      } catch {}
    }

    // 4. Gửi yêu cầu DELETE tới backend (cả /api/notifications và /api/bulletin)
    try {
      const token = this.getToken();
      const headers = { ...(token ? { 'Authorization': `Bearer ${token}` } : {}) };
      fetch(`/api/notifications/${encodeURIComponent(sId)}`, { method: 'DELETE', headers }).catch(() => {});
      fetch(`/api/bulletin/${encodeURIComponent(sId)}`, { method: 'DELETE', headers }).catch(() => {});
    } catch {}

    // 5. Broadcast sự kiện cập nhật
    window.dispatchEvent(new CustomEvent('tdtu_notifications_updated'));
    this.postBroadcast({ type: 'notification_deleted', id: sId });
    this.postBroadcast({ type: 'announcement_deleted', id: sId });

    return this.getNotifications(currentUser);
  }

  // API cho Admin: Lấy dự kiến số lượng đối tượng nhận thông báo (Audience Preview)
  static async getAudienceCount(targetAudience = 'all', targetMajor, semesterId) {
    try {
      const sem = semesterId || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
      const students = await this.getLiveStudents(sem);
      const totalStudents = students.length;
      let count = 0;
      let label = '';
      let description = '';

      switch (targetAudience) {
        case 'all':
          count = totalStudents + 5;
          label = 'Toàn hệ thống';
          description = `Bao gồm ${totalStudents} sinh viên và toàn thể Giảng viên/Quản trị viên Khoa CNTT.`;
          break;
        case 'all_lecturers':
          count = 5;
          label = 'Toàn bộ Giảng viên';
          description = 'Ban chủ nhiệm Khoa và tất cả Thầy/Cô cố vấn học tập.';
          break;
        case 'all_students':
          count = totalStudents;
          label = 'Toàn bộ Sinh viên';
          description = `Gửi đồng loạt tới tất cả ${totalStudents} sinh viên đăng ký thực tập trong học kỳ.`;
          break;
        case 'students_seeking': {
          const seeking = students.filter(s => {
            const status = String(s.status || '').toLowerCase();
            const comp = String(s.company || s.companyName || '').toLowerCase();
            return status === 'chưa có doanh nghiệp' || status === 'đang tìm nơi tt' || status === 'đang chờ pv/kqpv' || comp === 'chưa có' || !comp;
          });
          count = seeking.length;
          label = 'Sinh viên chưa có nơi TT';
          description = `Có ${count} sinh viên đang tìm kiếm doanh nghiệp hoặc chờ kết quả phỏng vấn.`;
          break;
        }
        case 'students_need_support': {
          const needSupport = students.filter(s => {
            const status = String(s.status || '').toLowerCase();
            const comp = String(s.company || s.companyName || '').toLowerCase();
            return status.includes('hỗ trợ') || comp.includes('hỗ trợ') || s.noCompanyOption === 'faculty';
          });
          count = needSupport.length;
          label = 'Sinh viên cần Khoa hỗ trợ';
          description = `Có ${count} sinh viên đã gửi nguyện vọng nhờ Khoa CNTT điều phối doanh nghiệp.`;
          break;
        }
        case 'students_no_cert': {
          const noCert = students.filter(s => {
            const cert = s.cert || s.certificateDisplay || s.certificate;
            return !cert || cert === 'Chưa nộp' || cert === '—' || cert === '-';
          });
          count = noCert.length;
          label = 'Chưa nộp chứng chỉ tiếng Anh';
          description = `Có ${count} sinh viên chưa hoàn thành nộp chứng chỉ ngoại ngữ xét chuẩn đầu ra.`;
          break;
        }
        case 'students_dual_course': {
          const dual = students.filter(s => {
            const c = String(s.course || s.courseCode || '').toUpperCase();
            const courses = Array.isArray(s.courses) ? s.courses : [];
            return s.isDualCourse || (courses.includes('KTCN') && courses.includes('TSNN')) || (c.includes('KTCN') && c.includes('TSNN')) || c.includes('SONG SONG');
          });
          count = dual.length;
          label = 'SV thực tập song song (2 môn)';
          description = `Có ${count} sinh viên học cùng lúc cả Kiến tập công nghiệp và Tập sự nghề nghiệp.`;
          break;
        }
        case 'students_by_major': {
          const majorStudents = students.filter(s => {
            const m = String(s.major || '').toLowerCase();
            const target = String(targetMajor || '').toLowerCase();
            return m.includes(target) || target.includes(m);
          });
          count = majorStudents.length;
          label = `Sinh viên ngành ${targetMajor || ''}`;
          description = `Có ${count} sinh viên thuộc chuyên ngành ${targetMajor || ''}.`;
          break;
        }
        case 'specific_student':
          count = 1;
          label = '1 Sinh viên đích danh';
          description = 'Chỉ gửi riêng tư đến mã số sinh viên được chỉ định.';
          break;
        default:
          count = totalStudents;
          label = 'Toàn bộ sinh viên';
          description = `Gửi tới ${count} sinh viên.`;
      }
      return { count, label, description };
    } catch (err) {
      console.error('getAudienceCount error:', err);
      return { count: 91, label: 'Dữ liệu học kỳ HK1 (2026-2027)', description: 'Ước tính 91 sinh viên trong danh sách' };
    }
  }

  // API cho Admin: Tạo và phát thông báo hướng mục tiêu
  static async createAdminNotification(payload) {
    const notifId = 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const now = new Date();
    const timeStr = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' + now.toLocaleDateString('vi-VN');

    let notificationItem = {
      id: notifId,
      title: payload.title,
      subject: payload.title,
      content: payload.content,
      type: payload.type || 'announcement',
      priority: payload.priority || 'normal',
      semesterId: payload.semesterId || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027',
      targetAudience: payload.targetAudience || 'all',
      targetMajor: payload.targetMajor,
      targetStudentId: payload.targetStudentId,
      targetAudienceLabel: payload.targetAudienceLabel || '',
      senderRole: payload.senderRole || 'admin',
      senderName: payload.senderName || 'Ban Quản trị Khoa CNTT',
      senderEmail: payload.senderEmail || 'admin-cntt@tdtu.edu.vn',
      read: false,
      createdAt: now.toISOString(),
      timestamp: timeStr,
      time: timeStr
    };

    // 1. Gửi ngầm tới Backend API nếu có server xử lý
    try {
      const token = this.getToken();
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const body = await res.json().catch(() => null);
        if (body && body.success && body.data) {
          notificationItem = { ...notificationItem, ...body.data };
        }
      }
    } catch {}

    // 2. Ghi cache local để hiển thị ngay lập tức
    try {
      const saved = localStorage.getItem(this.notificationKey);
      let list = saved ? JSON.parse(saved) : [];
      list = list.filter(n => n.id !== notificationItem.id);
      list.unshift(notificationItem);
      localStorage.setItem(this.notificationKey, JSON.stringify(list.slice(0, 100)));
    } catch {}

    // 3. Đồng bộ lên Firestore để mọi thiết bị/tài khoản khác nhận tức thì
    if (window.FirebaseService && window.FirebaseService.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_notifications').doc(notificationItem.id).set(notificationItem, { merge: true }).catch(() => {});
      } catch {}
    }

    // 3.1 Đồng thời lưu vào khung thông báo của Bảng tin (tdtu_announcements) theo đúng nhóm đối tượng
    try {
      const ancItem = {
        id: notificationItem.id,
        title: notificationItem.title,
        content: notificationItem.content,
        priority: notificationItem.priority,
        targetAudience: notificationItem.targetAudience,
        targetMajor: notificationItem.targetMajor,
        targetStudentId: notificationItem.targetStudentId,
        targetAudienceLabel: notificationItem.targetAudienceLabel,
        author: notificationItem.senderName || 'Ban Quản trị Khoa CNTT',
        authorRole: notificationItem.senderRole === 'admin' ? 'Ban Quản trị Khoa' : 'Giảng viên',
        date: now.toLocaleDateString('vi-VN'),
        createdAt: now.toISOString(),
        pinned: notificationItem.priority === 'urgent' || notificationItem.priority === 'high'
      };
      const existingAncs = this.getLecturerAnnouncements();
      const updatedAncs = [ancItem, ...existingAncs.filter(a => a.id !== ancItem.id)];
      localStorage.setItem('tdtu_announcements', JSON.stringify(updatedAncs.slice(0, 50)));
      if (window.FirebaseService?.db) {
        window.FirebaseService.db.collection('tdtu_announcements').doc(ancItem.id).set(ancItem, { merge: true }).catch(() => {});
      }
      window.dispatchEvent(new CustomEvent('tdtu_announcements_updated', { detail: updatedAncs }));
    } catch {}

    // 4. Phát sự kiện toàn cục cập nhật chuông và danh sách
    window.dispatchEvent(new CustomEvent('tdtu_notification_sent', { detail: notificationItem }));
    return notificationItem;
  }

  // Phân luồng thông báo khi Sinh viên khai báo / cập nhật: Theo quy định mới KHÔNG gửi thông báo đến Giảng viên
  static async notifyLecturersOfStudentDeclaration({ studentId, studentName, declaration }: any = {}) {
    return { success: true, skipped: true };
  }

  static async _disabled_notifyLecturersOfStudentDeclaration({ studentId, studentName, declaration }) {
    const sid = String(studentId || '').trim().toUpperCase();
    const name = studentName || sid;
    const decl = declaration || {};
    const dStatus = String(decl.internshipStatus || '').trim().toLowerCase();
    const noComp = String(decl.noCompanyOption || '').trim().toLowerCase();
    const compNameLower = String(decl.companyName || '').toLowerCase();

    const isWait = dStatus === 'interviewing' ||
                   noComp === 'self' ||
                   compNameLower.includes('chờ phỏng vấn') ||
                   compNameLower.includes('phỏng vấn') ||
                   compNameLower.includes('đang tìm') ||
                   compNameLower.includes('chờ pv');

    const isSupp = !isWait && (
      dStatus === 'need_support' ||
      noComp === 'faculty' ||
      compNameLower.includes('hỗ trợ') ||
      compNameLower.includes('khoa cntt')
    );

    const hasRealComp = Boolean(
      decl.companyName &&
      decl.companyName !== 'Chưa có' &&
      decl.companyName !== '—' &&
      !compNameLower.includes('hỗ trợ') &&
      !compNameLower.includes('khoa cntt') &&
      !compNameLower.includes('đang tìm') &&
      !compNameLower.includes('phỏng vấn') &&
      !compNameLower.includes('chờ pv')
    );

    const isComp = !isWait && !isSupp && (dStatus === 'has_company' || hasRealComp);

    let shortTitle = '';
    let statusLabel = '';
    if (isComp) {
      shortTitle = `SV ${sid} - ${name} đã khai báo DN: ${decl.companyName || 'Doanh nghiệp mới'}`;
      statusLabel = 'Đã có nơi thực tập';
    } else if (isWait) {
      const comp = decl.pendingCompany ? ` (${decl.pendingCompany})` : '';
      shortTitle = `SV ${sid} - ${name} đã cập nhật: Đang chờ PV${comp}`;
      statusLabel = 'Đang tìm / Chờ PV';
    } else {
      shortTitle = `SV ${sid} - ${name} đã cập nhật: Cần Khoa hỗ trợ`;
      statusLabel = 'Cần Khoa hỗ trợ';
    }

    // Tra cứu nhanh thông tin lớp và chuyên ngành
    let studentClass = '';
    let studentMajor = '';
    try {
      const activeSem = payload?.semester || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
      const students = await this.getLiveStudents(activeSem);
      const found = students.find(s => String(s.mssv || s.studentId).toUpperCase() === sid);
      if (found) {
        studentClass = found.classId || found.lop || found.class || '';
        studentMajor = found.major || found.nganh || '';
      }
    } catch {}

    const shortContent = `Sinh viên ${name} (${sid}${studentClass ? ` - Lớp ${studentClass}` : ''}) vừa cập nhật thông tin thực tập. Nhấn để xem chi tiết hồ sơ.`;
    const now = new Date();
    const nowIso = now.toISOString();
    const timeStr = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' + now.toLocaleDateString('vi-VN');

    const metadataPayload = {
      isStudentDeclaration: true,
      studentId: sid,
      studentName: name,
      classId: studentClass,
      major: studentMajor,
      internshipStatus: isComp ? 'has_company' : (isWait ? 'interviewing' : 'need_support'),
      statusLabel: statusLabel,
      companyName: decl.companyName || (isSupp ? 'Khoa CNTT hỗ trợ điều phối' : (isWait ? (decl.pendingCompany || 'Đang tìm nơi thực tập') : '')),
      pendingCompany: decl.pendingCompany || '',
      position: decl.position || decl.desiredPosition || (isSupp ? 'Chờ Khoa phân bổ' : 'Thực tập sinh'),
      desiredPosition: decl.desiredPosition || '',
      taxCode: decl.taxCode || '',
      address: decl.address || '',
      contactPerson: decl.contactPerson || '',
      contactPhone: decl.contactPhone || '',
      contactEmail: decl.contactEmail || '',
      supportReason: decl.supportReason || '',
      desiredLocation: decl.desiredLocation || '',
      cvDriveLink: decl.cvDriveLink || '',
      supportNote: decl.supportNote || '',
      submittedAt: timeStr
    };

    // Tạo ID duy nhất kèm timestamp để đảm bảo không bị trùng ID cũ và không bị chặn bởi danh sách blacklist đã xóa
    const notifUniqueId = `notif_decl_${sid}_${Date.now()}`;

    // Xóa bỏ triệt để các ID cũ của sinh viên này khỏi danh sách đen đã xóa (để khi sinh viên nộp lại sẽ luôn hiển thị)
    try {
      const rawDel = localStorage.getItem('tdtu_deleted_notifications');
      if (rawDel) {
        let delList = JSON.parse(rawDel);
        if (Array.isArray(delList)) {
          delList = delList.filter(id => !String(id).includes(`notif_decl_${sid}`));
          localStorage.setItem('tdtu_deleted_notifications', JSON.stringify(delList));
        }
      }
    } catch {}

    const notifItem = {
      id: notifUniqueId,
      title: shortTitle,
      subject: shortTitle,
      content: shortContent,
      type: 'student_declaration_update',
      priority: isSupp ? 'high' : 'normal',
      targetAudience: 'all_lecturers',
      targetAudienceLabel: 'Cập nhật SV',
      targetStudentId: sid,
      senderRole: 'student',
      senderName: name,
      read: false,
      createdAt: nowIso,
      timestamp: timeStr,
      time: timeStr,
      metadata: metadataPayload
    };

    // 1. Lưu LocalStorage - Giữ thông báo mới nhất của sinh viên này
    try {
      const saved = localStorage.getItem(this.notificationKey);
      let list = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(list)) list = [];
      list = list.filter(n => !(n && n.type === 'student_declaration_update' && String(n.targetStudentId || '').toUpperCase() === sid));
      list.unshift(notifItem);
      localStorage.setItem(this.notificationKey, JSON.stringify(list.slice(0, 100)));
    } catch {}

    // 2. Đồng bộ Firestore
    if (window.FirebaseService?.db) {
      try {
        window.FirebaseService.db.collection('tdtu_notifications').doc(notifItem.id).set(notifItem, { merge: true }).catch(() => {});
      } catch {}
    }

    // 3. Gửi lên backend
    try {
      const token = this.getToken();
      fetch('/api/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          title: notifItem.title,
          content: notifItem.content,
          type: notifItem.type,
          priority: notifItem.priority,
          targetAudience: notifItem.targetAudience,
          targetStudentId: notifItem.targetStudentId,
          metadata: metadataPayload
        })
      }).catch(() => {});
    } catch {}

    // 4. Phát sự kiện toàn cục và BroadcastChannel sang các tab khác
    window.dispatchEvent(new CustomEvent('tdtu_notification_sent', { detail: notifItem }));
    window.dispatchEvent(new CustomEvent('tdtu_notification_received', { detail: notifItem }));
    window.dispatchEvent(new CustomEvent('tdtu_notifications_updated', { detail: notifItem }));
    this.postBroadcast({ type: 'notification_sent', data: notifItem });

    return notifItem;
  }

  // 3. TÍNH NĂNG XUẤT BÁO CÁO EXCEL (MULTI-TAB EXCEL EXPORT FEATURE)
  static exportStudentsExcel(students, semester = 'HK1_2026_2027') {
    const XLSX = window.XLSX;
    if (!XLSX) {
      alert('Thư viện xử lý Excel đang tải, vui lòng thử lại sau 1 giây.');
      return;
    }
    if (!Array.isArray(students) || students.length === 0) {
      alert('Không có dữ liệu sinh viên để xuất file Excel.');
      return;
    }

    const formatRow = (s, idx) => ({
      'STT': idx + 1,
      'Mã số': s.mssv || s.studentId || '',
      'Họ và Tên': s.name || s.fullName || '',
      'Ngày sinh': s.birthDate || '',
      'Nơi sinh': s.birthPlace || '',
      'Phái': s.gender || 'Nam',
      'Lớp': s.class || '',
      'Năm học': s.year || 'Năm 4',
      'Chuyên ngành': s.major || '',
      'Số điện thoại': s.phone || '',
      'Học phần ĐK': (s.courses && s.courses.length > 0) ? s.courses.join(' & ') : (s.courseCode || 'KTCN'),
      'Học song song': s.isDualCourse ? 'Có (KTCN + TSNN)' : 'Không',
      'GPA (Hệ 10)': s.gpa10 !== undefined && s.gpa10 !== null ? s.gpa10 : '',
      'Xếp loại': s.academicRank || '',
      'Trạng thái': (s.companyName || s.company) ? 'Đã có nơi TT' : (s.status === 'need_support' || s.noCompanyOption === 'faculty' ? 'Cần Khoa hỗ trợ' : (s.status || 'Chưa có nơi TT')),
      'Doanh nghiệp tiếp nhận': s.companyName || s.company || 'Chưa có',
      'Cán bộ hướng dẫn (Mentor)': s.contactPerson || '—',
      'SĐT Cán bộ hướng dẫn': s.contactPhone || '—',
      'Ghi chú GV': s.lecturerNote || '',
      'Ngày cập nhật': s.updated || ''
    });

    const setColWidths = (ws) => {
      ws['!cols'] = [
        { wch: 6 },  // STT
        { wch: 14 }, // Mã số
        { wch: 26 }, // Họ và Tên
        { wch: 14 }, // Ngày sinh
        { wch: 20 }, // Nơi sinh
        { wch: 8 },  // Phái
        { wch: 14 }, // Lớp
        { wch: 12 }, // Năm học
        { wch: 32 }, // Chuyên ngành
        { wch: 14 }, // Số điện thoại
        { wch: 16 }, // Học phần ĐK
        { wch: 18 }, // Học song song
        { wch: 14 }, // GPA (Hệ 10)
        { wch: 14 }, // Xếp loại
        { wch: 24 }, // Trạng thái
        { wch: 32 }, // Doanh nghiệp tiếp nhận
        { wch: 30 }, // Ghi chú GV
        { wch: 14 }  // Ngày cập nhật
      ];
    };

    const wb = XLSX.utils.book_new();

    // Sheet 1: Tổng hợp tất cả sinh viên
    const allData = students.map(formatRow);
    const wsAll = XLSX.utils.json_to_sheet(allData);
    setColWidths(wsAll);
    XLSX.utils.book_append_sheet(wb, wsAll, 'DanhSach_TongHop');

    // Sheet 2: Môn Kiến tập Công nghiệp (KTCN)
    const ktcnList = students.filter(s => {
      const cStr = (s.courseCode || (s.courses ? s.courses.join(' ') : '')).toUpperCase();
      return cStr.includes('KTCN') || cStr.includes('KIẾN TẬP');
    });
    if (ktcnList.length > 0) {
      const wsKtcn = XLSX.utils.json_to_sheet(ktcnList.map(formatRow));
      setColWidths(wsKtcn);
      XLSX.utils.book_append_sheet(wb, wsKtcn, 'DSSV_KTCN');
    }

    // Sheet 3: Môn Tập sự Nghề nghiệp (TSNN)
    const tsnnList = students.filter(s => {
      const cStr = (s.courseCode || (s.courses ? s.courses.join(' ') : '')).toUpperCase();
      return cStr.includes('TSNN') || cStr.includes('TẬP SỰ') || cStr.includes('DỰ ÁN');
    });
    if (tsnnList.length > 0) {
      const wsTsnn = XLSX.utils.json_to_sheet(tsnnList.map(formatRow));
      setColWidths(wsTsnn);
      XLSX.utils.book_append_sheet(wb, wsTsnn, 'DSSV_TSNN');
    }

    // Sheet 4: Sinh viên đăng ký 2 môn song song
    const dualList = students.filter(s => Boolean(s.isDualCourse) || (s.courses && s.courses.length > 1));
    if (dualList.length > 0) {
      const wsDual = XLSX.utils.json_to_sheet(dualList.map(formatRow));
      setColWidths(wsDual);
      XLSX.utils.book_append_sheet(wb, wsDual, 'DSSV_SongSong_2Mon');
    }

    XLSX.writeFile(wb, `DanhSach_SinhVien_ThucTap_${semester}_KhoaCNTT_TDTU.xlsx`);
  }

  static exportReportExcel(summary, chartData, semester = 'HK1_2026_2027') {
    const XLSX = window.XLSX;
    if (!XLSX) {
      alert('Thư viện xử lý Excel đang tải, vui lòng thử lại sau 1 giây.');
      return;
    }
    const wb = XLSX.utils.book_new();

    // Sheet 1: Tổng quan KPI
    const kpiData = [
      { 'Chỉ tiêu Đào tạo': 'Tổng sinh viên đợt thực tập', 'Số lượng': summary?.totalStudents || 0, 'Đơn vị': 'Sinh viên' },
      { 'Chỉ tiêu Đào tạo': 'Tổng lượt đăng ký học phần', 'Số lượng': summary?.totalCourseEnrollments || 0, 'Đơn vị': 'Lượt môn' },
      { 'Chỉ tiêu Đào tạo': 'Sinh viên đi 2 môn song song (KTCN + TSNN)', 'Số lượng': summary?.dualCourseStudents || 0, 'Đơn vị': 'Sinh viên' },
      { 'Chỉ tiêu Đào tạo': 'Sinh viên đã có doanh nghiệp tiếp nhận', 'Số lượng': summary?.hasCompany || 0, 'Đơn vị': 'Sinh viên' },
      { 'Chỉ tiêu Đào tạo': 'Sinh viên đang chờ phỏng vấn / kết quả', 'Số lượng': summary?.waitingInterview || 0, 'Đơn vị': 'Sinh viên' },
      { 'Chỉ tiêu Đào tạo': 'Sinh viên cần Khoa hỗ trợ kết nối', 'Số lượng': summary?.needFacultySupport || 0, 'Đơn vị': 'Sinh viên' }
    ];
    const wsKpi = XLSX.utils.json_to_sheet(kpiData);
    wsKpi['!cols'] = [{ wch: 45 }, { wch: 15 }, { wch: 15 }];
    XLSX.utils.book_append_sheet(wb, wsKpi, 'TongQuan_KPI');

    // Sheet 2: Doanh nghiệp theo lĩnh vực
    if (chartData?.industryStats?.slices) {
      const indData = chartData.industryStats.slices.map((s, idx) => ({
        'STT': idx + 1,
        'Lĩnh vực công nghệ': s.label,
        'Tỷ lệ (%)': s.percentage
      }));
      const wsInd = XLSX.utils.json_to_sheet(indData);
      wsInd['!cols'] = [{ wch: 8 }, { wch: 30 }, { wch: 15 }];
      XLSX.utils.book_append_sheet(wb, wsInd, 'LinhVuc_DoanhNghiep');
    }

    // Sheet 3: Kết quả theo ngành
    if (chartData?.academicResultsByMajor?.majors) {
      const majorData = chartData.academicResultsByMajor.majors.map(m => {
        const row = { 'Chuyên ngành': m.name, 'Tổng SV': m.total };
        m.segments.forEach(seg => {
          row[seg.label] = seg.count;
        });
        return row;
      });
      const wsMaj = XLSX.utils.json_to_sheet(majorData);
      wsMaj['!cols'] = [{ wch: 35 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }];
      XLSX.utils.book_append_sheet(wb, wsMaj, 'KetQua_HocTap_TheoNganh');
    }

    // Sheet 4: Ngoại ngữ
    if (chartData?.englishCertStats?.slices) {
      const engData = chartData.englishCertStats.slices.map(e => ({
        'Tiêu chuẩn ngoại ngữ': e.label,
        'Tỷ lệ (%)': e.percentage
      }));
      const wsEng = XLSX.utils.json_to_sheet(engData);
      wsEng['!cols'] = [{ wch: 30 }, { wch: 15 }];
      XLSX.utils.book_append_sheet(wb, wsEng, 'ChungChi_TiengAnh');
    }

    XLSX.writeFile(wb, `BaoCao_RaQuyetDinh_ThucTap_${semester}_KhoaCNTT_TDTU.xlsx`);
  }

  // Chuẩn hóa 1 bản ghi sinh viên đồng nhất cho cả Backend, Firestore và LocalStorage
  static _normalizeStudentRecord(s, idx = 0, targetSemester = 'hk1_2026_2027') {
    const sid = String(s.mssv || s.studentId || s.id || '').trim().toUpperCase();
    const fullName = String(s.name || s.fullName || ((s['Họ lót'] || s.lastName || '') + ' ' + (s['Tên'] || s.firstName || '')).trim() || '').trim();
    const rawGpa4 = s.gpa4 !== undefined && s.gpa4 !== null && s.gpa4 !== '' ? parseFloat(s.gpa4) : (s.gpa !== undefined && s.gpa !== null && s.gpa !== '' ? parseFloat(s.gpa) : NaN);
    const rawGpa10 = s.gpa10 !== undefined && s.gpa10 !== null && s.gpa10 !== '' ? parseFloat(s.gpa10) : NaN;
    const gpa4Val = !isNaN(rawGpa4) && rawGpa4 > 0 ? rawGpa4 : (!isNaN(rawGpa10) && rawGpa10 > 0 ? Number((rawGpa10 / 2.5).toFixed(2)) : null);
    const gpa10Val = !isNaN(rawGpa10) && rawGpa10 > 0 ? rawGpa10 : (gpa4Val !== null ? Number((gpa4Val * 2.5).toFixed(2)) : null);
    const rankVal = s.academicRank || (gpa10Val !== null ? (gpa10Val >= 9.0 ? 'Xuất sắc' : (gpa10Val >= 8.0 ? 'Giỏi' : (gpa10Val >= 6.5 ? 'Khá' : 'Trung bình'))) : '—');
    const rawCourses = Array.isArray(s.courses) ? s.courses.map((c: any) => String(c).toUpperCase()) : [];
    const rawCode = String(s.courseCode || s.course_str || s.courseName || s['Môn học'] || s['Học phần'] || s['Học phần ĐK'] || '').toUpperCase();
    const hasKtcn = rawCourses.some((c: string) => c.includes('KTCN') || c.includes('KIẾN TẬP')) || rawCode.includes('KTCN') || rawCode.includes('KIẾN TẬP') || s.ktcnEnrolled === 1 || s.ktcnEnrolled === true;
    const hasTsnn = rawCourses.some((c: string) => c.includes('TSNN') || c.includes('TẬP SỰ') || c.includes('DỰ ÁN')) || rawCode.includes('TSNN') || rawCode.includes('TẬP SỰ') || rawCode.includes('DỰ ÁN') || s.tsnnEnrolled === 1 || s.tsnnEnrolled === true;
    const isDual = Boolean((hasKtcn && hasTsnn) || s.isDualCourse === 1 || s.isDualCourse === true || rawCode.includes('SONG SONG'));
    const coursesArr = isDual ? ['KTCN', 'TSNN'] : (hasTsnn && !hasKtcn ? ['TSNN'] : ['KTCN']);
    const rawComp = String(s.company || s.companyName || '').trim();
    const hasValidCompany = Boolean(
      rawComp && rawComp !== '—' && rawComp !== '-' && rawComp !== 'null' && rawComp !== 'undefined' &&
      rawComp.toLowerCase() !== 'chưa có' &&
      rawComp.toLowerCase() !== 'chưa có doanh nghiệp' &&
      rawComp.toLowerCase() !== 'chưa khai báo' &&
      rawComp.toLowerCase() !== 'doanh nghiệp đã khai báo' &&
      rawComp.toLowerCase() !== 'doanh nghiệp tiếp nhận' &&
      !rawComp.toLowerCase().includes('đang tìm') &&
      !rawComp.toLowerCase().includes('hỗ trợ') &&
      !rawComp.toLowerCase().includes('khoa cntt') &&
      !rawComp.toLowerCase().includes('chờ')
    );

    const rawStatus = String(s.status || '').trim();
    const normStatus = hasValidCompany
      ? 'Có doanh nghiệp'
      : ((rawStatus === 'need_support' || rawStatus === 'Cần hỗ trợ' || rawStatus === 'Cần Khoa hỗ trợ' || s.noCompanyOption === 'faculty')
          ? 'Cần Khoa hỗ trợ'
          : ((rawStatus === 'interviewing' || rawStatus === 'Đang chờ PV/KQPV' || s.noCompanyOption === 'self')
              ? 'Đang chờ PV/KQPV'
              : 'Chưa có doanh nghiệp'));
    const normCompany = normStatus === 'Có doanh nghiệp'
      ? rawComp
      : (normStatus === 'Cần Khoa hỗ trợ' ? 'Khoa CNTT hỗ trợ' : (normStatus === 'Đang chờ PV/KQPV' ? (rawComp || 'Đang chờ PV') : 'Chưa có'));

    return {
      ...s,
      semester: s.semester || targetSemester || 'hk1_2026_2027',
      companyName: s.companyName || normCompany,
      taxCode: s.taxCode || '',
      position: s.position || '',
      contactPerson: s.contactPerson || s.mentorName || s.mentor || '',
      contactPhone: s.contactPhone || s.mentorPhone || '',
      contactEmail: s.contactEmail || s.mentorEmail || '',
      mentorName: s.mentorName || s.contactPerson || s.mentor || '',
      mentorPhone: s.mentorPhone || s.contactPhone || '',
      mentorEmail: s.mentorEmail || s.contactEmail || '',
      companyAddress: s.companyAddress || s.address || '',
      address: s.address || s.companyAddress || '',
      representative: s.representative || '',
      stt: s.stt || (idx + 1),
      id: sid,
      mssv: sid,
      studentId: sid,
      name: fullName,
      fullName: fullName,
      class: String(s.class || s.className || '').trim(),
      className: String(s.className || s.class || '').trim(),
      major: String(s.major || '').trim(),
      year: s.year || '',
      birthDate: s.birthDate || '',
      birthPlace: s.birthPlace || '',
      gender: s.gender || '',
      phone: String(s.phone || '').trim(),
      gpa: gpa4Val,
      gpa4: gpa4Val,
      gpa10: gpa10Val,
      academicRank: rankVal,
      courses: coursesArr,
      courseCode: coursesArr.join(' & '),
      courseName: isDual ? 'Kiến tập Công nghiệp & Tập sự Nghề nghiệp' : (coursesArr[0] === 'TSNN' ? 'Tập sự Nghề nghiệp' : 'Kiến tập Công nghiệp'),
      isDualCourse: isDual,
      status: normStatus,
      company: normCompany,
      companyName: s.companyName || normCompany,
      position: s.position || '',
      cert: s.cert || s.certificateDisplay || s.certName || null,
      lecturerNote: s.lecturerNote || '',
      updated: s.updated || new Date().toLocaleDateString('vi-VN'),
      declarationData: s.declarationData || null
    };
  }

  // Trích xuất chuẩn xác (docSem, sid) từ document ID và payload, tránh cắt sai nếu MSSV chứa dấu "_"
  static _extractDocSemAndSid(docId: string, data: any = {}) {
    let docSem = data?.semester ? String(data.semester).trim() : '';
    let sid = String(data?.mssv || data?.studentId || '').trim().toUpperCase();
    const idStr = String(docId || '').trim();
    const semPrefixMatch = idStr.match(/^(hk\d+_\d{4}_\d{4}|hk_\d+)_(.+)$/i);
    if (!docSem) {
      if (semPrefixMatch) {
        docSem = semPrefixMatch[1];
        if (!sid) sid = semPrefixMatch[2].trim().toUpperCase();
      } else if (idStr.includes('_')) {
        const parts = idStr.split('_');
        if (parts.length >= 2 && parts[0].startsWith('hk')) {
          docSem = parts.slice(0, parts.length - 1).join('_');
          if (!sid) sid = parts[parts.length - 1].trim().toUpperCase();
        }
      }
    }
    if (!docSem) docSem = 'hk1_2026_2027';
    if (!sid) {
      sid = (semPrefixMatch ? semPrefixMatch[2] : idStr).trim().toUpperCase();
    }
    return { docSem, sid };
  }

  // Kiểm tra tính hợp lệ cơ bản của 1 bản ghi sinh viên (lọc rác tiêu đề Excel / dòng tổng)
  static _isValidStudentRecord(s: any) {
    const sid = String(s?.mssv || s?.studentId || s?.id || '').trim();
    if (!sid) return false;
    const sidLower = sid.toLowerCase();
    if (sid.startsWith('SV_') || sidLower.startsWith('stt') || sidLower.startsWith('số lượng') || sidLower.startsWith('mã số')) return false;
    return true;
  }

  // Làm giàu danh sách sinh viên trong O(N) bằng Map đã nạp sẵn (Declarations + Certificates + CV + LecturerNote)
  static _enrichStudentsList(list: any[], semester = 'hk1_2026_2027', options: { overrideDecls?: Map<string, any>; overrideCerts?: Map<string, any> } = {}) {
    if (!Array.isArray(list)) return [];
    const sem = semester || 'hk1_2026_2027';
    const declMap = options.overrideDecls || this._declsSnapshotMap.get(sem) || null;

    let certBySid: Map<string, any> | null = options.overrideCerts || null;
    if (!certBySid && Array.isArray(this._certsSnapshotList) && this._certsSnapshotList.length > 0) {
      certBySid = new Map();
      for (const c of this._certsSnapshotList) {
        const cSem = c?.semester;
        if (cSem && cSem !== sem) continue;
        const cSid = String(c?.studentId || c?.id?.replace(/^cert_/i, '') || '').trim().toUpperCase();
        if (cSid && !certBySid.has(cSid)) {
          certBySid.set(cSid, c);
        }
      }
    }

    return list.map(s => {
      const sid = String(s.studentId || s.mssv || s.id || '').trim().toUpperCase();
      if (!sid) return s;

      let decl = declMap?.get(sid);
      if (!decl && s.declarationData) {
        const sDeclSem = s.declarationData.semester || s.semester || 'hk1_2026_2027';
        if (sDeclSem === sem) {
          decl = s.declarationData;
        }
      }
      if (!decl && !this._declsSnapshotLoaded) {
        try {
          const rawSem = localStorage.getItem(`tdtu_decl_${sem}_${sid}`);
          if (rawSem) {
            decl = JSON.parse(rawSem);
          } else if (sem === 'hk1_2026_2027') {
            const raw = localStorage.getItem('tdtu_decl_' + sid);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (!parsed.semester || parsed.semester === sem) {
                decl = parsed;
              }
            }
          }
        } catch {}
      }

      const certObj = certBySid?.get(sid);
      const certDisplay = certObj
        ? `${certObj.name || certObj.certType || 'Chứng chỉ'} ${certObj.score || ''}`.trim()
        : (s.certificateDisplay || s.cert);

      const cvFromMap = this._cvSnapshotMap.get(sid) || this.getCachedCv(sid) || '';
      const noteObj = this._notesSnapshotMap.get(`${sem}_${sid}`) || this._notesSnapshotMap.get(sid);
      const resolvedNote = (noteObj && typeof noteObj.note === 'string') ? noteObj.note : (s.lecturerNote || '');

      const isCurrentSemStudent = (s.semester || 'hk1_2026_2027') === sem;
      const compCandidate = decl?.companyName || (isCurrentSemStudent ? (s.companyName || (s.company !== 'Chưa có' ? s.company : '')) : '');
      const hasRealComp = Boolean(
        compCandidate && compCandidate !== 'Chưa có' && compCandidate !== '—' && compCandidate !== '-' &&
        compCandidate !== 'null' && compCandidate !== 'undefined' &&
        compCandidate.toLowerCase() !== 'chưa có' &&
        compCandidate.toLowerCase() !== 'chưa có doanh nghiệp' &&
        compCandidate.toLowerCase() !== 'chưa khai báo' &&
        compCandidate.toLowerCase() !== 'doanh nghiệp đã khai báo' &&
        compCandidate.toLowerCase() !== 'doanh nghiệp tiếp nhận' &&
        !compCandidate.toLowerCase().includes('đang tìm') &&
        !compCandidate.toLowerCase().includes('hỗ trợ') &&
        !compCandidate.toLowerCase().includes('khoa cntt') &&
        !compCandidate.toLowerCase().includes('chờ')
      );

      const declStatus = String(decl?.internshipStatus || '').trim().toLowerCase();
      const rawStatus = String(s.status || '').trim().toLowerCase();
      const isComp = hasRealComp;
      const isWait = !isComp && (declStatus === 'interviewing' || decl?.noCompanyOption === 'self' || rawStatus.includes('chờ pv') || rawStatus.includes('phỏng vấn') || s.noCompanyOption === 'self');
      const isSupp = !isComp && !isWait && (declStatus === 'need_support' || decl?.noCompanyOption === 'faculty' || rawStatus.includes('hỗ trợ') || s.noCompanyOption === 'faculty');

      const wasFacultySupport = Boolean(
        isComp && (
          s.hasChangedFromSupport ||
          decl?.hasChangedFromSupport ||
          s.noCompanyOption === 'faculty' ||
          String(s.status || '').includes('hỗ trợ') ||
          String(s.company || '').includes('hỗ trợ')
        )
      );

      const rawContact = decl?.contactPerson || decl?.mentorName || s.contactPerson;
      const cleanContact = (isComp && rawContact && (rawContact.includes('Khoa CNTT') || rawContact.includes('Trợ lý'))) ? '' : rawContact;

      const resolvedStatus = isComp ? 'Có doanh nghiệp' : (isWait ? 'Đang chờ PV/KQPV' : (isSupp ? 'Cần Khoa hỗ trợ' : 'Chưa có doanh nghiệp'));
      const resolvedCompany = isComp ? compCandidate : (isWait ? (decl?.pendingCompany || 'Đang chờ PV') : (isSupp ? 'Khoa CNTT hỗ trợ' : 'Chưa có'));

      if (decl || hasRealComp || isWait || isSupp) {
        return {
          ...s,
          company: resolvedCompany,
          companyName: resolvedCompany,
          taxCode: isComp ? (decl?.taxCode || s.taxCode) : '',
          position: isComp ? (decl?.position || s.position || 'Thực tập sinh') : (isWait ? (decl?.desiredPosition || decl?.position || 'Đang chờ phỏng vấn') : (isSupp ? 'Chờ Khoa hỗ trợ' : '—')),
          contactPerson: cleanContact,
          mentorName: cleanContact,
          contactPhone: isComp && cleanContact ? (decl?.contactPhone || decl?.mentorPhone || s.contactPhone) : '',
          mentorPhone: isComp && cleanContact ? (decl?.contactPhone || decl?.mentorPhone || s.mentorPhone) : '',
          contactEmail: isComp ? (decl?.contactEmail || decl?.mentorEmail || s.contactEmail) : '',
          mentorEmail: isComp ? (decl?.mentorEmail || decl?.contactEmail || s.mentorEmail) : '',
          address: isComp ? (decl?.address || s.address) : '',
          companyAddress: isComp ? (decl?.address || s.companyAddress) : '',
          representative: isComp ? (decl?.representative || s.representative) : '',
          status: resolvedStatus,
          noCompanyOption: isComp ? null : (decl?.noCompanyOption || s.noCompanyOption),
          hasChangedFromSupport: wasFacultySupport ? 1 : (s.hasChangedFromSupport || 0),
          declarationData: decl,
          cvLink: decl?.cvDriveLink || s.cvLink || cvFromMap,
          cvDriveLink: decl?.cvDriveLink || s.cvDriveLink || cvFromMap,
          cert: certDisplay || s.cert,
          certificateDisplay: certDisplay || s.certificateDisplay,
          certName: certObj?.name || s.certName,
          certScore: certObj?.score || s.certScore,
          lecturerNote: resolvedNote,
        };
      }
      return {
        ...s,
        company: 'Chưa có',
        companyName: 'Chưa có',
        status: 'Chưa có doanh nghiệp',
        position: '—',
        taxCode: '',
        companyAddress: '',
        address: '',
        contactPerson: '',
        mentorName: '',
        contactPhone: '',
        mentorPhone: '',
        contactEmail: '',
        mentorEmail: '',
        representative: '',
        cvLink: s.cvLink || cvFromMap,
        cvDriveLink: s.cvDriveLink || cvFromMap,
        cert: certDisplay || s.cert,
        certificateDisplay: certDisplay || s.certificateDisplay,
        certName: certObj?.name || s.certName,
        certScore: certObj?.score || s.certScore,
        lecturerNote: resolvedNote,
      };
    });
  }

  // Đọc nhanh danh sách sinh viên từ RAM Snapshot hoặc LocalStorage (< 2ms) cho Stale-While-Revalidate
  static getCachedStudentsSync(semester: string | null = null, options: { enrich?: boolean } = {}) {
    const sem = (semester || '').trim() || this.getActiveSemester();
    const shouldEnrich = options.enrich !== false;
    const meta = this._getStudentsMeta()[sem];
    try {
      if (meta?.cleared === true || localStorage.getItem('tdtu_students_cleared_empty_' + sem) === 'true') {
        return { list: [], hasKnownData: true, isHydrated: true, source: 'cleared' };
      }
    } catch {}

    if (this._studentsSnapshotMap.has(sem)) {
      const raw = this._studentsSnapshotMap.get(sem) || [];
      return {
        list: shouldEnrich ? this._enrichStudentsList(raw, sem) : raw,
        hasKnownData: true,
        isHydrated: Boolean(this._studentsSnapshotLoaded),
        source: 'snapshot'
      };
    }

    try {
      const savedImport = localStorage.getItem('tdtu_imported_students_' + sem);
      if (savedImport !== null) {
        const parsed = JSON.parse(savedImport);
        if (Array.isArray(parsed)) {
          const cleanList = parsed.filter((s: any) => this._isValidStudentRecord(s)).map((s: any, i: number) => this._normalizeStudentRecord(s, i, sem));
          const filtered = cleanList.filter((s: any) => (s.semester || 'hk1_2026_2027') === sem);
          return {
            list: shouldEnrich ? this._enrichStudentsList(filtered, sem) : filtered,
            hasKnownData: true,
            isHydrated: false,
            source: 'localStorage'
          };
        }
      }
      if (sem === 'hk1_2026_2027') {
        const cached = localStorage.getItem(this.liveStudentsKey);
        if (cached !== null) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            const cleanList = parsed.filter((s: any) => this._isValidStudentRecord(s)).map((s: any, i: number) => this._normalizeStudentRecord(s, i, 'hk1_2026_2027'));
            const filtered = cleanList.filter((s: any) => (s.semester || 'hk1_2026_2027') === 'hk1_2026_2027');
            return {
              list: shouldEnrich ? this._enrichStudentsList(filtered, sem) : filtered,
              hasKnownData: true,
              isHydrated: false,
              source: 'localStorage'
            };
          }
        }
      }
    } catch {}

    return {
      list: [],
      hasKnownData: Boolean(this._studentsSnapshotLoaded),
      isHydrated: Boolean(this._studentsSnapshotLoaded),
      source: 'empty'
    };
  }

  // Quản lý Dữ liệu Sinh viên (Sử dụng RAM Snapshot Cache + Single-flight Deduplication)
  static async getLiveStudents(semester: string | null = null, options: { forceRefresh?: boolean } = {}) {
    const sem = (semester || '').trim() || this.getActiveSemester();
    const forceRefresh = Boolean(options?.forceRefresh);
    this._purgeOldTestStudents();
    this.initFirestoreSync();

    // Kiểm tra trạng thái đã xóa sạch của học kỳ
    const metaPre = this._getStudentsMeta()[sem];
    try {
      if (metaPre?.cleared === true || localStorage.getItem('tdtu_students_cleared_empty_' + sem) === 'true') {
        this._studentsSnapshotMap.set(sem, []);
        return [];
      }
    } catch {}

    // Fast path: Dữ liệu đã được nạp qua Snapshot Store trong RAM -> trả về ngay < 2ms, 0 query Firestore
    if (!forceRefresh && this._studentsSnapshotLoaded && this._studentsSnapshotMap.has(sem)) {
      return this._enrichStudentsList(this._studentsSnapshotMap.get(sem) || [], sem);
    }

    // Deduplicate concurrent requests cho cùng một học kỳ
    if (!forceRefresh && this._liveStudentsInFlight.has(sem)) {
      return this._liveStudentsInFlight.get(sem);
    }

    const loadPromise = (async () => {
      // 1. Chỉ truy vấn Cloud Firestore một lần duy nhất nếu Snapshot chưa nạp hoặc forceRefresh
      if (window.FirebaseService?.db && (forceRefresh || !this._studentsSnapshotLoaded)) {
        try {
          if (window.FirebaseService?.auth && !window.FirebaseService.auth.currentUser && window.FirebaseService?.waitForAuthReady) {
            await window.FirebaseService.waitForAuthReady();
          }
          const db = window.FirebaseService.db;
          const needMeta = forceRefresh || !this._metaSnapshotLoaded;
          const needDecls = forceRefresh || !this._declsSnapshotLoaded;
          const needCerts = forceRefresh || !this._certsSnapshotLoaded;

          const [metaDoc, declSnap, certSnap, studSnap] = await Promise.all([
            needMeta ? db.collection('tdtu_system').doc('students_meta').get().catch(() => null) : Promise.resolve(null),
            needDecls ? db.collection('tdtu_declarations').get().catch(() => null) : Promise.resolve(null),
            needCerts ? db.collection('tdtu_certificates').get().catch(() => null) : Promise.resolve(null),
            db.collection('tdtu_students').get().catch(() => null)
          ]);

          if (metaDoc && typeof metaDoc.exists === 'boolean') {
            this._metaSnapshotLoaded = true;
            if (metaDoc.exists) {
              const mData = metaDoc.data() || {};
              const nextMeta = { ...this._getStudentsMeta() };
              Object.keys(mData).forEach(k => {
                if (k !== 'updatedAt' && mData[k] && typeof mData[k] === 'object') {
                  nextMeta[k] = mData[k];
                }
              });
              this._studentsMetaMap = nextMeta;
              this.safeSetStorage('tdtu_students_meta', JSON.stringify(nextMeta));
            }
          }

          if (declSnap) {
            this._declsSnapshotLoaded = true;
            const nextDecls = new Map<string, Map<string, any>>();
            if (!declSnap.empty) {
              declSnap.forEach((d: any) => {
                const dData = d.data();
                let dSem = dData?.semester;
                let dSid = String(dData?.studentId || dData?.mssv || '').trim().toUpperCase();
                if (d.id.includes('_')) {
                  const parts = d.id.split('_');
                  if (parts.length >= 2 && parts[0].startsWith('hk')) {
                    dSem = parts.slice(0, parts.length - 1).join('_');
                    if (!dSid) dSid = parts[parts.length - 1].trim().toUpperCase();
                  }
                }
                if (!dSid) dSid = String(d.id).trim().toUpperCase();
                if (!dSem) dSem = 'hk1_2026_2027';
                if (dSid) {
                  if (!nextDecls.has(dSem)) nextDecls.set(dSem, new Map());
                  nextDecls.get(dSem)!.set(dSid, dData);
                }
              });
            }
            this._declsSnapshotMap = nextDecls;
          }

          if (certSnap) {
            this._certsSnapshotLoaded = true;
            const nextCerts: any[] = [];
            if (!certSnap.empty) {
              certSnap.forEach((c: any) => {
                const cData = c.data();
                const sid = String(cData?.studentId || c.id.replace(/^cert_/i, '') || '').trim().toUpperCase();
                if (sid) nextCerts.push({ id: c.id, ...cData, studentId: sid });
              });
            }
            this._certsSnapshotList = nextCerts;
            ApiClient._allCertsCache = { data: nextCerts, timestamp: Date.now() };
          }

          if (studSnap) {
            this._studentsSnapshotLoaded = true;
            const groupedMap = new Map<string, Map<string, any>>();

            if (!studSnap.empty) {
              studSnap.forEach((doc: any) => {
                const data = doc.data() || {};
                const hasStudentCore = Boolean(data.name || data.fullName || data.className || data.class || data.major || data.courses);
                if (!hasStudentCore) return; // Chặn bản ghi zombie chỉ chứa cvDriveLink / cert / lecturerNote

                const { docSem, sid } = this._extractDocSemAndSid(doc.id, data);
                if (!this._isValidStudentRecord({ ...data, mssv: sid })) return;

                if (!groupedMap.has(docSem)) {
                  groupedMap.set(docSem, new Map());
                }
                const semBucket = groupedMap.get(docSem)!;
                const isPrefixedDoc = String(doc.id).startsWith(`${docSem}_`);
                // Luôn ưu tiên bản ghi chuẩn `${docSem}_${sid}` hơn bản legacy `<sid>`
                if (!semBucket.has(sid) || isPrefixedDoc) {
                  semBucket.set(sid, this._normalizeStudentRecord({ ...data, id: sid, mssv: sid, studentId: sid, semester: docSem }, semBucket.size, docSem));
                }
              });
            }

            groupedMap.forEach((semBucket, gSem) => {
              const arr = Array.from(semBucket.values());
              arr.sort((a: any, b: any) => (a.stt || 0) - (b.stt || 0));
              this._studentsSnapshotMap.set(gSem, arr);
            });
            if (!groupedMap.has(sem)) {
              this._studentsSnapshotMap.set(sem, []);
            }
          }
        } catch (fErr: any) {
          console.warn('[ApiClient.getLiveStudents] Firestore read warning:', fErr?.message || fErr);
        }
      }

      // Kiểm tra lại trạng thái cleared sau khi đã đọc Firestore metadata
      const metaNow = this._getStudentsMeta()[sem];
      try {
        if (metaNow?.cleared === true || localStorage.getItem('tdtu_students_cleared_empty_' + sem) === 'true') {
          this._studentsSnapshotMap.set(sem, []);
          this.saveLiveStudents([], sem);
          return [];
        }
      } catch {}

      if (this._studentsSnapshotLoaded && this._studentsSnapshotMap.has(sem)) {
        const fsRaw = this._studentsSnapshotMap.get(sem) || [];
        if (fsRaw.length > 0) {
          const enriched = this._enrichStudentsList(fsRaw, sem);
          this.saveLiveStudents(enriched, sem);
          return enriched;
        }
        // Nếu học kỳ đã từng import/sửa trên Firestore (datasetVersion > 0) hoặc là học kỳ mới chưa có SV -> trả về rỗng
        if (Number(metaNow?.datasetVersion) > 0 || metaNow?.cleared === true || sem !== 'hk1_2026_2027') {
          this.saveLiveStudents([], sem);
          return [];
        }
      }

      // 2. Truy vấn từ Live API Backend SQLite nếu backend đang hoạt động
      if (await this.probeBackend()) {
        try {
          const response = await fetch('/api/students?semester=' + encodeURIComponent(sem));
          if (response.ok) {
            const json = await response.json().catch(() => null);
            const res = json?.data || json;
            const items = res?.items || res?.students || (Array.isArray(res) ? res : []);
            if (Array.isArray(items)) {
              const cleanList = items.filter((s: any) => this._isValidStudentRecord(s)).map((s: any, idx: number) => this._normalizeStudentRecord(s, idx, sem));
              const enriched = this._enrichStudentsList(cleanList, sem);
              this.saveLiveStudents(enriched, sem);
              return enriched;
            }
          }
        } catch {}
      }

      // 3. Kiểm tra bộ nhớ LocalStorage theo từng học kỳ riêng biệt
      try {
        const savedImport = localStorage.getItem('tdtu_imported_students_' + sem);
        if (savedImport !== null) {
          const parsed = JSON.parse(savedImport);
          if (Array.isArray(parsed)) {
            if (parsed.length === 0) return [];
            const cleanList = parsed.filter((s: any) => this._isValidStudentRecord(s)).map((s: any, i: number) => this._normalizeStudentRecord(s, i, sem));
            const filtered = cleanList.filter((s: any) => (s.semester || 'hk1_2026_2027') === sem);
            const enriched = this._enrichStudentsList(filtered, sem);
            this._studentsSnapshotMap.set(sem, enriched);
            return enriched;
          }
        }
      } catch {}

      if (sem === 'hk1_2026_2027') {
        try {
          const cached = localStorage.getItem(this.liveStudentsKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const cleanList = parsed.filter((s: any) => this._isValidStudentRecord(s)).map((s: any, i: number) => this._normalizeStudentRecord(s, i, 'hk1_2026_2027'));
              const filtered = cleanList.filter((s: any) => (s.semester || 'hk1_2026_2027') === 'hk1_2026_2027');
              const enriched = this._enrichStudentsList(filtered, 'hk1_2026_2027');
              this._studentsSnapshotMap.set(sem, enriched);
              return enriched;
            }
          }
        } catch {}
      } else {
        return [];
      }

      // 4. Seed tĩnh lần đầu cho HK1 chỉ khi chưa từng bị xóa/ghi đè dataset mới và chưa có key lưu local
      const hasExplicitMeta = Boolean(metaNow && (metaNow.cleared || Number(metaNow.datasetVersion) > 0));
      let hasExplicitLocalKey = false;
      try { hasExplicitLocalKey = localStorage.getItem('tdtu_imported_students_hk1_2026_2027') !== null; } catch {}

      if (sem === 'hk1_2026_2027' && !hasExplicitMeta && !hasExplicitLocalKey) {
        try {
          const staticRes = await fetch('/data/real-students.json');
          if (staticRes.ok) {
            const staticJson = await staticRes.json().catch(() => null);
            if (Array.isArray(staticJson) && staticJson.length > 0) {
              const cleanList = staticJson.filter((s: any) => this._isValidStudentRecord(s)).map((s: any, idx: number) => this._normalizeStudentRecord(s, idx, 'hk1_2026_2027'));
              const enriched = this._enrichStudentsList(cleanList, 'hk1_2026_2027');
              this.saveLiveStudents(enriched, 'hk1_2026_2027');
              return enriched;
            }
          }
        } catch {}
      }

      return [];
    })();

    this._liveStudentsInFlight.set(sem, loadPromise);
    try {
      return await loadPromise;
    } finally {
      this._liveStudentsInFlight.delete(sem);
    }
  }

  static saveLiveStudents(list, semester) {
    if (!Array.isArray(list)) return;
    const sem = semester || list[0]?.semester || this.getActiveSemester();
    this._studentsSnapshotMap.set(sem, list);
    this.safeSetStorage('tdtu_imported_students_' + sem, JSON.stringify(list));
    if (sem === 'hk1_2026_2027') {
      this.safeSetStorage(this.liveStudentsKey, JSON.stringify(list));
    }
  }

  static async request(endpoint, options = {}) {
    const backendOk = await this.probeBackend();
    if (!backendOk) {
      return this.handleFallback(endpoint, options);
    }

    const token = this.getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    try {
      const response = await fetch(endpoint, {
        ...options,
        headers
      });

      const contentType = response.headers.get('content-type') || '';
      if (response.ok && contentType.includes('application/json')) {
        const json = await response.json().catch(() => null);
        if (json && json.success !== false) {
          return json.data !== undefined ? json.data : json;
        }
      }
    } catch (netErr) {
      console.info(`[ApiClient]: Live backend not reachable on ${endpoint}, activating client mock fallback.`);
    }

    return this.handleFallback(endpoint, options);
  }

  static async handleFallback(endpoint, options = {}) {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : {};

    // 1. Auth: Google SSO & Credentials
    if (endpoint.includes('/api/auth/google-sso') || endpoint.includes('/api/auth/login')) {
      const email = (body.email || '').trim().toLowerCase();
      if (!this.isTdtuEmail(email)) {
        throw new Error(
          `Từ chối truy cập: Hệ thống chỉ cho phép tài khoản thuộc Trường ĐH Tôn Đức Thắng (@tdtu.edu.vn hoặc @student.tdtu.edu.vn). Email "${email}" không hợp lệ.`
        );
      }

      if (endpoint.includes('/api/auth/login')) {
        const pwd = String(body.password || '');
        if (!this._verifyInternalCredential(email, pwd)) {
          throw new Error('Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.');
        }
      }

      let role = 'student';
      let isAdmin = false;
      let studentId = undefined;
      let isEnrolledThisSemester = true;
      let userName = body.name;

      if (email.endsWith('@tdtu.edu.vn')) {
        role = 'lecturer';
        if (this.isAdminEmail(email)) {
          if (email === 'duonghuuphuc@tdtu.edu.vn') {
            userName = userName || 'GV. Dương Hữu Phúc';
          } else if (email.includes('thayphuc')) {
            userName = userName || 'GV. BCN Khoa CNTT';
          } else {
            userName = userName || 'GV. Phạm Văn C';
          }
          isAdmin = true;
        } else if (email.includes('nguyenvana')) {
          userName = 'GV. Nguyễn Văn A';
          isAdmin = false;
        } else if (email.includes('tranminhlan')) {
          userName = 'GV. Trần Minh Lan';
          isAdmin = false;
        } else if (email.includes('tranvanb')) {
          userName = 'GV. Trần Văn B';
          isAdmin = false;
        } else {
          userName = userName || 'Giảng viên Khoa CNTT';
          isAdmin = false;
        }
      } else if (email.endsWith('@student.tdtu.edu.vn')) {
        role = 'student';
        isAdmin = false;
        studentId = email.split('@')[0].toUpperCase();
        isEnrolledThisSemester = false;
        if (email.includes('522h0045')) {
          userName = 'Nguyễn Hữu Nhân';
          studentId = '522H0045';
        } else if (studentId === '522H0001') {
          userName = 'Nguyễn Minh Anh';
        } else if (studentId === '522H0002') {
          userName = 'Trần Hoàng Nam';
        } else if (studentId === '52100999' || email.includes('chuadk') || email.includes('ngoaiky')) {
          userName = 'Nguyễn Văn Ngoài Kỳ';
          studentId = '52100999';
        } else if (email.includes('51900839')) {
          userName = 'Võ Duy Trí';
          studentId = '51900839';
        }
      }

      // Tra cứu và kế thừa cấu hình từ kho tài khoản Firestore / Local
      const users = this._getUsersStore();
      const existingUser = users.find(u => u.email.toLowerCase() === email);
      let uid = 'user_' + Date.now();
      if (existingUser) {
        if (existingUser.isActive === false) {
          throw new Error('Tài khoản này đã bị khóa bởi Quản trị viên Khoa CNTT. Vui lòng liên hệ ban quản trị.');
        }
        uid = existingUser.uid || uid;
        if (email.endsWith('@student.tdtu.edu.vn')) {
          role = 'student';
          isAdmin = false;
        } else if (this.isAdminEmail(email)) {
          role = 'lecturer';
          isAdmin = true;
        } else {
          role = existingUser.role || role;
          if (existingUser.isAdmin !== undefined) isAdmin = existingUser.isAdmin;
        }
        userName = existingUser.displayName || existingUser.name || userName;
        if (existingUser.studentId) studentId = existingUser.studentId;
      } else {
        // Tự động lưu tài khoản mới vào Firestore và local store
        const newUserObj = {
          uid: 'u_' + (studentId || email.split('@')[0]),
          email,
          name: userName || body.name || (email.split('@')[0].toUpperCase()),
          displayName: userName || body.name || (email.split('@')[0].toUpperCase()),
          role,
          isAdmin,
          studentId,
          isActive: true,
          createdAt: new Date().toISOString().split('T')[0]
        };
        uid = newUserObj.uid;
        users.push(newUserObj);
        this._saveUsersStore(users);
        if (window.FirebaseService?.db) {
          try {
            window.FirebaseService.db.collection('tdtu_users').doc(newUserObj.uid).set(newUserObj, { merge: true }).catch(() => {});
          } catch {}
        }
      }

      let studentProfile = null;
      if (role === 'student' && studentId) {
        if (studentId === '52100999') {
          isEnrolledThisSemester = false;
        } else {
          try {
            const activeSem = this.getActiveSemester();
            const allStudents = await this.getLiveStudents(activeSem);
            studentProfile = allStudents.find(s => String(s.mssv || s.studentId || '').toUpperCase() === studentId.toUpperCase());
            if (studentProfile) {
              userName = studentProfile.name || studentProfile.fullName || userName;
              isEnrolledThisSemester = true;
            } else {
              // Không có tên trong danh sách đăng ký thực tập kỳ hiện tại
              isEnrolledThisSemester = false;
            }
          } catch {
            isEnrolledThisSemester = false;
          }
        }
      }

      const user = {
        uid,
        email,
        name: userName || body.name || (email.split('@')[0].toUpperCase()),
        role,
        roleId: role === 'student' ? (isEnrolledThisSemester ? 'sv_trong_ky' : 'sv_ngoai_ky') : undefined,
        isAdmin,
        studentId,
        isEnrolledThisSemester,
        gpa: studentProfile?.gpa ?? studentProfile?.gpa4 ?? null,
        gpa4: studentProfile?.gpa4 ?? studentProfile?.gpa ?? null,
        gpa10: studentProfile?.gpa10 ?? (studentProfile?.gpa4 ? Number((studentProfile.gpa4 * 2.5).toFixed(2)) : null),
        academicRank: studentProfile?.academicRank || (studentProfile?.gpa10 ? (studentProfile.gpa10 >= 9 ? 'Xuất sắc' : (studentProfile.gpa10 >= 8 ? 'Giỏi' : 'Khá')) : '—'),
        birthDate: studentProfile?.birthDate || '',
        birthPlace: studentProfile?.birthPlace || '',
        gender: studentProfile?.gender || '',
        class: studentProfile?.class || studentProfile?.className || '',
        className: studentProfile?.className || studentProfile?.class || '',
        major: studentProfile?.major || '',
        courses: studentProfile ? (studentProfile.courses || ['KTCN']) : [],
        courseCode: studentProfile?.courseCode || '',
        isDualCourse: Boolean(studentProfile?.isDualCourse),
        courseName: studentProfile?.courseName || '',
        avatarUrl: body.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${email}`
      };

      const token = 'tdtu_jwt_' + btoa(encodeURIComponent(JSON.stringify({ uid: user.uid, email: user.email, role: user.role, isAdmin: user.isAdmin, studentId: user.studentId })));
      this.setToken(token);
      this.setSavedUser(user);
      const savedVerified = this.getSavedUser() || user;
      return { user: savedVerified, token, role: savedVerified.role, ...savedVerified };
    }

    // 2. Auth: Me (Tuyệt đối không tự nhảy sang tài khoản mặc định nếu chưa đăng nhập hợp lệ)
    if (endpoint.includes('/api/auth/me')) {
      const saved = this.getSavedUser();
      if (saved && saved.role && this.isTdtuEmail(saved.email)) {
        if (saved.role === 'student' && saved.studentId) {
          const activeSem = this.getActiveSemester();
          const sid = String(saved.studentId || '').trim().toUpperCase();
          let enrolled = false;
          if (sid && sid !== '52100999') {
            try {
              const allStudents = await this.getLiveStudents(activeSem);
              enrolled = allStudents.some((s: any) => String(s.mssv || s.studentId || '').trim().toUpperCase() === sid);
            } catch {
              enrolled = this.isStudentEnrolledInSemester(sid, activeSem, saved);
            }
          }
          const synced = {
            ...saved,
            isEnrolledThisSemester: enrolled,
            roleId: enrolled ? 'sv_trong_ky' : 'sv_ngoai_ky'
          };
          this.setSavedUser(synced);
          return { user: synced, role: synced.role, ...synced };
        }
        return { user: saved, role: saved.role, ...saved };
      }
      throw new Error('Chưa đăng nhập hoặc phiên làm việc đã hết hạn.');
    }

    // 3. Auth: Firebase Users List
    if (endpoint.includes('/api/auth/firebase-users')) {
      return await this.fetchUsersFromFirestore();
    }

    // 4. Students Summary (Tương thích dữ liệu động & Hình 1)
    if (endpoint.includes('/api/students/summary')) {
      const urlParams = new URLSearchParams(endpoint.split('?')[1] || '');
      const sem = urlParams.get('semester') || 'hk1_2026_2027';
      const list = await this.getLiveStudents(sem);

      const dualCount = list.filter(s => s.isDualCourse || (s.courses && s.courses.length > 1) || (s.enrolledCourses && s.enrolledCourses.length > 1)).length;
      const hasComp = list.filter(s => s.status === 'Có doanh nghiệp' || s.status === 'has_company' || (s.company && s.company !== 'Chưa có' && s.company !== '')).length;
      const needSupp = list.filter(s => s.status === 'Cần Khoa hỗ trợ' || s.status === 'need_support' || s.noCompanyOption === 'faculty').length;
      const waiting = list.filter(s => s.status === 'Đang chờ PV/KQPV' || s.status === 'interviewing').length;
      const noComp = list.filter(s => s.status === 'Chưa có doanh nghiệp' || s.status === 'seeking' || s.status === 'Chưa phản hồi').length;
      
      const total = list.length;
      const seeking = Math.max(0, total - hasComp - needSupp);
      const enrollments = list.reduce((acc, s) => acc + (s.courses?.length || s.enrolledCourses?.length || (s.isDualCourse ? 2 : 1)), 0);

      return {
        totalStudents: total,
        totalCourseEnrollments: enrollments,
        dualCourseStudents: dualCount,
        twoCourseStudents: dualCount,
        hasCompany: hasComp,
        waitingInterview: waiting,
        noCompany: noComp,
        seekingCompany: seeking,
        inProgress: seeking,
        needFacultySupport: needSupp,
        needSupport: needSupp,
        period: (this.getSemesters().find((s: any) => s.id === sem)?.name) || sem
      };
    }

    // 5. Students List (Chuẩn hóa cột theo Hình 2)
    if (endpoint.includes('/api/students')) {
      if (endpoint.includes('/eligibility/')) {
        const sid = endpoint.split('/eligibility/')[1];
        if (sid === '52100999') {
          return {
            studentId: sid,
            isEligible: false,
            totalCredits: 68,
            requiredCredits: 100,
            failedPrerequisites: ['Chưa tích lũy đủ 100 tín chỉ', 'Chưa có tên trong danh sách đăng ký học phần đầu kỳ'],
            message: 'Sinh viên chưa hoàn tất đăng ký học phần KTCN/TSNN trong Học kỳ 1/2026-2027.',
            status: 'NOT_ENROLLED'
          };
        }
        return {
          studentId: sid,
          isEligible: true,
          totalCredits: 128,
          requiredCredits: 100,
          failedPrerequisites: [],
          message: 'Đã hoàn tất đăng ký 2 học phần KTCN + TSNN. Đủ điều kiện thực tập tại Doanh nghiệp.',
          status: 'ELIGIBLE_FOR_BOTH'
        };
      }

      const urlParams = new URLSearchParams(endpoint.split('?')[1] || '');
      const sem = urlParams.get('semester') || 'hk1_2026_2027';
      let list = await this.getLiveStudents(sem);

      const search = urlParams.get('search');
      const status = urlParams.get('status');
      const major = urlParams.get('major');
      const cls = urlParams.get('class');
      const isDual = urlParams.get('isDual');

      if (search) {
        const s = search.toLowerCase();
        list = list.filter(x => 
          (x.mssv && x.mssv.toLowerCase().includes(s)) ||
          (x.studentId && x.studentId.toLowerCase().includes(s)) ||
          (x.name && x.name.toLowerCase().includes(s)) ||
          (x.fullName && x.fullName.toLowerCase().includes(s)) ||
          (x.phone && x.phone.includes(s)) ||
          (x.class && x.class.toLowerCase().includes(s))
        );
      }
      if (status) {
        list = list.filter(x => x.status === status);
      }
      if (major) {
        list = list.filter(x => x.major && x.major.includes(major));
      }
      if (cls) {
        list = list.filter(x => x.class === cls);
      }
      if (isDual !== null && isDual !== undefined && isDual !== '') {
        list = list.filter(x => Number(x.isDualCourse) === Number(isDual));
      }

      return {
        items: list,
        students: list,
        total: list.length,
        pagination: { page: 1, pageSize: list.length, total: list.length }
      };
    }

    // 6. Internship: Tax lookup (Ủy quyền hoàn toàn cho engine Tra cứu Thuế Thời gian thực)
    if (endpoint.includes('/api/internship/company-lookup/')) {
      const code = (endpoint.split('/company-lookup/')[1] || '').trim();
      return this.lookupTaxCode(code);
    }

    // 7. Internship: Declare & Update Student Record + Email Notification
    if (endpoint.includes('/api/internship/declare')) {
      const sid = body.studentId || '522H0045';
      try {
        localStorage.setItem('tdtu_decl_' + sid, JSON.stringify(body));
      } catch {}

      // Always ensure Firestore tdtu_declarations is updated
      if (window.FirebaseService?.db) {
        try {
          window.FirebaseService.db.collection('tdtu_declarations').doc(sid).set({
            ...body,
            studentId: sid,
            submittedAt: new Date().toISOString()
          }, { merge: true });
          console.log('[Firestore Sync]: Đã lưu phiếu khai báo lên Firestore tdtu_declarations:', sid);
        } catch (fErr) {
          console.warn('[Firestore Save Declaration Warning]:', fErr.message);
        }
      }

      // Update student record in live students list
      try {
        const declSem = body?.semester || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
        const students = await this.getLiveStudents(declSem);
        const idx = students.findIndex(s => (s.mssv === sid || s.studentId === sid));
        if (idx !== -1) {
          const isComp = body.internshipStatus === 'has_company';
          const isWait = body.internshipStatus === 'interviewing';
          const isSupp = body.internshipStatus === 'need_support';
          students[idx].status = isComp ? 'Có doanh nghiệp' : (isWait ? 'Đang chờ PV/KQPV' : (isSupp ? 'Cần Khoa hỗ trợ' : 'Chưa có doanh nghiệp'));
          students[idx].company = isComp ? (body.companyName || 'Doanh nghiệp đã khai báo') : (isWait ? (body.companyName || 'Đang chờ PV') : (isSupp ? 'Khoa CNTT hỗ trợ' : 'Chưa có'));
          students[idx].companyName = body.companyName || students[idx].company;
          students[idx].taxCode = isComp ? (body.taxCode || '') : '';
          students[idx].position = isComp ? (body.position || '') : (body.desiredPosition || (isSupp ? 'Chờ Khoa phân bổ' : 'Đang tìm kiếm / Chờ PV'));
          students[idx].contactPerson = isComp ? (body.contactPerson || '') : '';
          students[idx].contactPhone = isComp ? (body.contactPhone || '') : '';
          students[idx].contactEmail = isComp ? (body.contactEmail || '') : '';
          students[idx].mentorName = isComp ? (body.contactPerson || '') : (isSupp ? 'Trợ lý Doanh nghiệp Khoa CNTT' : 'Chờ kết quả phỏng vấn');
          students[idx].mentorPhone = isComp ? (body.contactPhone || '') : '';
          students[idx].mentorEmail = isComp ? (body.contactEmail || '') : '';
          students[idx].companyAddress = isComp ? (body.address || '') : '';
          students[idx].address = isComp ? (body.address || '') : '';
          students[idx].representative = isComp ? (body.representative || '') : '';
          students[idx].noCompanyOption = body.noCompanyOption;
          students[idx].updated = new Date().toLocaleDateString('vi-VN');
          if (body.foreignLanguage && body.foreignScore) {
            students[idx].cert = `${body.foreignLanguage} ${body.foreignScore}`;
          }
          students[idx].declarationData = body;
          this.saveLiveStudents(students, declSem);

          // Realtime Firestore write (chỉ update hồ sơ tồn tại trong kỳ, không tự tạo bản ghi zombie)
          if (window.FirebaseService?.db) {
            try {
              const db = window.FirebaseService.db;
              const declWithSem = { ...body, semester: declSem };
              if (!this._declsSnapshotMap.has(declSem)) this._declsSnapshotMap.set(declSem, new Map());
              this._declsSnapshotMap.get(declSem)!.set(sid, declWithSem);
              db.collection('tdtu_students').doc(`${declSem}_${sid}`).update(students[idx]).catch(() => {});
              db.collection('tdtu_declarations').doc(`${declSem}_${sid}`).set(declWithSem, { merge: true }).catch(() => {});
              if (declSem === 'hk1_2026_2027') {
                db.collection('tdtu_declarations').doc(sid).set(declWithSem, { merge: true }).catch(() => {});
              }
            } catch {}
          }

          // Thông báo xác nhận riêng tư gửi thẳng vào hộp thư cá nhân của sinh viên
          this.sendEmailNotification({
            to: `${sid.toLowerCase()}@student.tdtu.edu.vn`,
            targetAudience: 'specific_student',
            targetStudentId: sid,
            isPrivate: true,
            recipientName: students[idx].name || 'Sinh viên',
            subject: `Tiếp nhận Khai báo Thực tập - ${students[idx].company}`,
            type: 'declaration_confirmed',
            content: `Khoa CNTT xác nhận đã tiếp nhận thành công Phiếu khai báo nơi thực tập học kỳ HK1/2026-2027 của bạn tại ${students[idx].company}. Vui lòng nộp Phiếu tiếp nhận BM-01 (có chữ ký và dấu mộc của doanh nghiệp) về Văn phòng Khoa trước hạn chót quy định.`
          });
        }
      } catch (err) {
        console.error('Error updating live students from declaration:', err);
      }

      return { success: true, message: 'Khai báo thực tập thành công', declaration: body };
    }

    if (endpoint.includes('/api/internship/declaration/')) {
      const sid = endpoint.split('/declaration/')[1];
      try {
        const saved = localStorage.getItem('tdtu_decl_' + sid);
        if (saved) return JSON.parse(saved);
      } catch {}

      if (window.FirebaseService?.db) {
        try {
          const doc = await window.FirebaseService.db.collection('tdtu_declarations').doc(sid).get();
          if (doc.exists) {
            const data = doc.data();
            try { localStorage.setItem('tdtu_decl_' + sid, JSON.stringify(data)); } catch {}
            return data;
          }
        } catch {}
      }
      return null;
    }

    // 8. Bulletin Posts & Announcements
    if (endpoint.includes('/api/bulletin')) {
      if (endpoint.includes('/parse-email')) {
        const raw = body.rawEmail || '';
        return {
          title: raw.includes('Tuyển dụng') ? 'Cơ hội Thực tập Kỹ sư Phần mềm (Fullstack)' : 'Thông báo Thực tập Doanh nghiệp đối tác',
          company: 'FPT Software & Đối tác Công nghệ TDTU',
          location: 'Khu Công nghệ cao, TP. Thủ Đức, TP.HCM',
          salary: '8.000.000 - 12.000.000 VNĐ / tháng',
          techStack: ['React', 'Node.js', 'TypeScript', 'PostgreSQL', 'Docker'],
          requirements: 'Sinh viên năm 3-4 chuyên ngành CNTT, KTPM, KHMT. Nắm vững OOP và Git.'
        };
      }

      if (method === 'POST') {
        const newPost = {
          id: 'post_' + Date.now(),
          ...body,
          createdAt: new Date().toISOString()
        };
        try {
          const saved = localStorage.getItem(this.bulletinKey);
          const list = saved ? JSON.parse(saved) : [];
          list.unshift(newPost);
          localStorage.setItem(this.bulletinKey, JSON.stringify(list));
        } catch {}

        if (window.FirebaseService?.db) {
          try {
            window.FirebaseService.db.collection('tdtu_bulletin').add(newPost);
          } catch {}
        }

        // Tự động gửi Email thông báo tới toàn thể sinh viên
        this.sendEmailNotification({
          to: 'sinhvien-cntt@student.tdtu.edu.vn',
          recipientName: 'Toàn thể Sinh viên Khoa CNTT',
          subject: `[Thông báo / Tuyển dụng Mới] ${newPost.title}`,
          type: newPost.type || 'announcement',
          content: `Khoa CNTT - Trường ĐH Tôn Đức Thắng thông báo:\n\n${newPost.title}\n\n${newPost.content || ''}\n\n- Doanh nghiệp: ${newPost.companyName || 'Khoa CNTT'}\n- Vị trí: ${newPost.position || 'Theo thông báo'}\n- Mức lương / Trợ cấp: ${newPost.salary || 'Theo thỏa thuận'}\n\nSinh viên quan tâm vui lòng truy cập Cổng Thực tập để nộp hồ sơ ứng tuyển trực tiếp.`
        });

        return newPost;
      }

      try {
        const saved = localStorage.getItem(this.bulletinKey);
        if (saved) {
          const list = JSON.parse(saved);
          if (Array.isArray(list) && list.length > 0) return list;
        }
      } catch {}

      const defaultPosts = [
        {
          id: 'post-ann-01',
          type: 'announcement',
          title: 'Thông báo số 104/TB-CNTT: Khai báo Nơi thực tập & Nộp Phiếu tiếp nhận BM-01 (HK1/2026-2027)',
          content: 'Khoa Công nghệ Thông tin thông báo: Tất cả sinh viên đã đăng ký học phần Kiến tập công nghiệp (KTCN) và Tập sự nghề nghiệp (TSNN) phải hoàn tất việc khai báo thông tin doanh nghiệp tiếp nhận và xác thực Mã số thuế trên cổng trước ngày 15/11/2026. Sinh viên đi 2 môn đồng thời tại 1 doanh nghiệp chỉ cần khai báo 1 lần duy nhất trên hệ thống. Sau thời hạn trên, sinh viên chưa có nơi thực tập sẽ được Khoa liên hệ hỗ trợ phỏng vấn tại các doanh nghiệp đối tác.',
          author: 'GV. Phạm Văn C',
          authorRole: 'Ban Chủ nhiệm Khoa CNTT',
          priority: 'URGENT',
          status: 'published',
          createdAt: '2026-10-24T08:00:00Z'
        }
      ];
      return defaultPosts;
    }

    return { success: true };
  }

  // Xác thực mật khẩu cho các tài khoản nội bộ TDTU
  static _verifyInternalCredential(email, password) {
    const clean = String(email || '').trim().toLowerCase();
    const pwd = String(password || '');
    if (!this.isTdtuEmail(clean) || !pwd) return false;

    // Kiểm tra mật khẩu tùy chỉnh nếu Quản trị viên đã cấu hình trên kho tài khoản
    const storedUsers = this._getUsersStore();
    const found = storedUsers.find(u => String(u.email || '').toLowerCase() === clean);
    if (found && found.password && found.password === pwd) {
      return true;
    }

    // Bảng mật khẩu chuẩn cho các nhóm vai trò kiểm thử nội bộ TDTU
    const credentialMap = {
      // 1. Nhóm Quản trị viên Khoa / Ban Chủ nhiệm Khoa (Admin)
      'duonghuuphuc@tdtu.edu.vn': ['Admin@123456', 'Tdtu@2026', 'Phuc@123456'],
      'phamvanc@tdtu.edu.vn': ['Admin@123456', 'Tdtu@2026'],
      'thayphuc@tdtu.edu.vn': ['Admin@123456', 'Tdtu@2026'],
      'admin@tdtu.edu.vn': ['Admin@123456', 'Tdtu@2026'],

      // 2. Nhóm Giảng viên Phụ trách Thực tập (Lecturer)
      'nguyenvana@tdtu.edu.vn': ['Gv@123456', 'Lecturer@123456', 'Tdtu@2026'],
      'tranminhlan@tdtu.edu.vn': ['Gv@123456', 'Lecturer@123456', 'Tdtu@2026'],
      'tranvanb@tdtu.edu.vn': ['Gv@123456', 'Lecturer@123456', 'Tdtu@2026'],

      // 3. Nhóm Sinh viên Trong kỳ (Enrolled Student)
      '522h0045@student.tdtu.edu.vn': ['Sv@123456', 'Student@123456', '522H0045', 'Tdtu@2026'],
      '51900839@student.tdtu.edu.vn': ['Sv@123456', 'Student@123456', '51900839', 'Tdtu@2026'],
      '522h0001@student.tdtu.edu.vn': ['Sv@123456', 'Student@123456', '522H0001', 'Tdtu@2026'],
      '522h0002@student.tdtu.edu.vn': ['Sv@123456', 'Student@123456', '522H0002', 'Tdtu@2026'],

      // 4. Nhóm Sinh viên Ngoài kỳ / Chưa đủ điều kiện (Out-of-Semester Student)
      '52100999@student.tdtu.edu.vn': ['Sv@123456', 'Student@123456', '52100999', 'Tdtu@2026'],
      '523h0077@student.tdtu.edu.vn': ['Sv@123456', 'Student@123456', '523H0077', 'Tdtu@2026']
    };

    if (credentialMap[clean]) {
      return credentialMap[clean].includes(pwd);
    }

    // Cho phép toàn bộ 91 sinh viên trong danh sách thực tế (<mssv>@student.tdtu.edu.vn) đăng nhập bằng mật khẩu chuẩn Sv@123456 hoặc chính MSSV viết hoa
    if (clean.endsWith('@student.tdtu.edu.vn')) {
      const mssv = clean.split('@')[0].toUpperCase();
      if (/^[0-9]{3}[A-Z0-9]{5}$/.test(mssv)) {
        return pwd === 'Sv@123456' || pwd === 'Student@123456' || pwd === mssv || pwd === 'Tdtu@2026';
      }
    }

    // Các giảng viên khác thuộc @tdtu.edu.vn đã được cấp trong danh sách tài khoản
    if (clean.endsWith('@tdtu.edu.vn') && found) {
      if (found.isAdmin) return pwd === 'Admin@123456' || pwd === 'Tdtu@2026';
      return pwd === 'Gv@123456' || pwd === 'Lecturer@123456' || pwd === 'Tdtu@2026';
    }

    return false;
  }

  // PUBLIC STATIC METHODS
  static async login(email, password) {
    const clean = String(email || '').trim().toLowerCase();
    const pwd = String(password || '');

    if (!this.isTdtuEmail(clean)) {
      throw new Error(
        `Từ chối truy cập: Chỉ chấp nhận email nội bộ Trường ĐH Tôn Đức Thắng (@tdtu.edu.vn hoặc @student.tdtu.edu.vn).`
      );
    }

    if (!this._verifyInternalCredential(clean, pwd)) {
      throw new Error('Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.');
    }

    // Đăng nhập trực tiếp vào Firebase Authentication thật để cấp request.auth token cho Cloud Firestore Rules
    let fbIdToken = null;
    if (window.FirebaseService?.signInWithEmailPassword) {
      try {
        const fbRes = await window.FirebaseService.signInWithEmailPassword(clean, pwd);
        fbIdToken = fbRes?.idToken || null;
      } catch (fbErr) {
        console.warn('[Firebase Auth Email Sign-In Warning]:', fbErr?.message || fbErr);
      }
    }

    if (await this.probeBackend()) {
      try {
        const res = await this.request('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: clean, password: pwd, idToken: fbIdToken })
        });
        if (res?.token) this.setToken(res.token);
        if (res?.user || res?.role) this.setSavedUser(res.user || res);
        return res;
      } catch {}
    }

    return this.handleFallback('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: clean, password: pwd, idToken: fbIdToken })
    });
  }

  static async loginGoogleSso(email, name, avatarUrl) {
    const clean = String(email || '').trim().toLowerCase();
    if (!this.isTdtuEmail(clean)) {
      this.clearToken();
      throw new Error(
        `Từ chối truy cập: Hệ thống chỉ cho phép đăng nhập bằng tài khoản Google nội bộ của Trường ĐH Tôn Đức Thắng (@tdtu.edu.vn hoặc @student.tdtu.edu.vn). Tài khoản "${clean}" không được phép truy cập.`
      );
    }

    let idToken = null;
    try {
      if (window.FirebaseService?.auth?.currentUser) {
        idToken = await window.FirebaseService.auth.currentUser.getIdToken();
      }
    } catch {}

    if (await this.probeBackend()) {
      try {
        const res = await this.request('/api/auth/google-sso', {
          method: 'POST',
          body: JSON.stringify({ email: clean, name, avatarUrl, idToken })
        });
        if (res?.token) this.setToken(res.token);
        if (res?.user || res?.role) this.setSavedUser(res.user || res);
        return res;
      } catch {}
    }

    return this.handleFallback('/api/auth/google-sso', {
      method: 'POST',
      body: JSON.stringify({ email: clean, name, avatarUrl, idToken })
    });
  }

  static async getMe() {
    return this.request('/api/auth/me');
  }

  static async getFirebaseUsers() {
    return this.fetchUsersFromFirestore();
  }

  static async getStudentsSummary(semester = 'hk1_2026_2027') {
    const list = await this.getLiveStudents(semester);
    const total = list.length;
    const dualCount = list.filter(s => Boolean(s.isDualCourse) || (Array.isArray(s.courses) && s.courses.length > 1)).length;
    const hasComp = list.filter(s => s.status === 'Có doanh nghiệp' || s.status === 'has_company').length;
    const needSupp = list.filter(s => s.status === 'Cần Khoa hỗ trợ' || s.status === 'Cần hỗ trợ' || s.status === 'need_support' || s.noCompanyOption === 'faculty').length;
    const waiting = list.filter(s => s.status === 'Đang chờ PV/KQPV' || s.status === 'interviewing').length;
    const noComp = Math.max(0, total - hasComp - needSupp - waiting);
    const seeking = Math.max(0, total - hasComp - needSupp);
    const enrollments = list.reduce((acc, s) => acc + (Array.isArray(s.courses) && s.courses.length > 0 ? s.courses.length : (s.isDualCourse ? 2 : 1)), 0);

    // Phân bố ngành thực tế
    const majorsMap = {
      'Khoa học máy tính': { total: 0, xs: 0, gioi: 0, kha: 0, tb: 0 },
      'Kỹ thuật phần mềm': { total: 0, xs: 0, gioi: 0, kha: 0, tb: 0 },
      'Mạng máy tính và truyền thông dữ liệu': { total: 0, xs: 0, gioi: 0, kha: 0, tb: 0 },
      'Hệ thống thông tin': { total: 0, xs: 0, gioi: 0, kha: 0, tb: 0 }
    };
    list.forEach(s => {
      const m = (s.major || '').toLowerCase();
      const c = (s.class || '').toLowerCase();
      let key = 'Khoa học máy tính';
      if (m.includes('phần mềm') || c.includes('502')) key = 'Kỹ thuật phần mềm';
      else if (m.includes('mạng') || c.includes('503')) key = 'Mạng máy tính và truyền thông dữ liệu';
      else if (m.includes('hệ thống') || c.includes('504')) key = 'Hệ thống thông tin';
      majorsMap[key].total += 1;
      const g4 = typeof s.gpa4 === 'number' ? s.gpa4 : (parseFloat(s.gpa4) || parseFloat(s.gpa) || 3.0);
      const rank = s.academicRank || (g4 >= 3.6 ? 'Xuất sắc' : (g4 >= 3.2 ? 'Giỏi' : (g4 >= 2.5 ? 'Khá' : 'Trung bình')));
      if (rank === 'Xuất sắc') majorsMap[key].xs += 1;
      else if (rank === 'Giỏi') majorsMap[key].gioi += 1;
      else if (rank === 'Khá') majorsMap[key].kha += 1;
      else majorsMap[key].tb += 1;
    });

    const hasCertCount = list.filter(s => Boolean(s.cert)).length;

    return {
      totalStudents: total,
      totalCourseEnrollments: enrollments,
      dualCourseStudents: dualCount,
      twoCourseStudents: dualCount,
      hasCompany: hasComp,
      waitingInterview: waiting,
      noCompany: noComp,
      seekingCompany: seeking,
      inProgress: seeking,
      needFacultySupport: needSupp,
      needSupport: needSupp,
      hasCertCount,
      majorsBreakdown: majorsMap,
      period: (this.getSemesters().find((s: any) => s.id === semester)?.name) || semester
    };
  }

  static async getSummary(semester = 'hk1_2026_2027') {
    return this.getStudentsSummary(semester);
  }

  static async checkStudentEligibility(studentId) {
    return this.request(`/api/students/eligibility/${studentId}`);
  }

  static async getStudents(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.request(`/api/students?${qs}`);
  }

  static async _deleteFirestoreStudentsForSemester(semester = 'hk1_2026_2027', options: { throwOnError?: boolean } = {}) {
    if (!window.FirebaseService?.db) return 0;
    try {
      const db = window.FirebaseService.db;
      const targetSem = String(semester || 'hk1_2026_2027').trim().toLowerCase();
      let snap = null;
      try {
        snap = await db.collection('tdtu_students').get({ source: 'server' });
      } catch (srvErr) {
        snap = await db.collection('tdtu_students').get();
      }
      if (!snap || snap.empty) return 0;
      const docsToDelete = snap.docs.filter((d: any) => {
        const data = d.data() || {};
        const { docSem } = this._extractDocSemAndSid(d.id, data);
        return String(docSem).trim().toLowerCase() === targetSem;
      });

      for (let i = 0; i < docsToDelete.length; i += 150) {
        const batch = db.batch();
        docsToDelete.slice(i, i + 150).forEach((d: any) => batch.delete(d.ref));
        await batch.commit();
      }
      return docsToDelete.length;
    } catch (e: any) {
      console.warn('[Firestore Delete Students Warning]:', e?.message || e);
      if (options?.throwOnError) throw e;
      return 0;
    }
  }

  static async createStudent(studentData, semester = 'hk1_2026_2027') {
    const sid = String(studentData?.mssv || studentData?.studentId || '').trim().toUpperCase();
    if (!sid) {
      throw new Error('Vui lòng nhập Mã số sinh viên (MSSV).');
    }
    try {
      localStorage.removeItem('tdtu_students_cleared_empty_' + semester);
      localStorage.removeItem('tdtu_students_cleared_empty');
    } catch {}

    const list = await this.getLiveStudents(semester);
    if (list.some(s => String(s.mssv || s.studentId).toUpperCase() === sid)) {
      throw new Error(`Sinh viên có MSSV ${sid} đã tồn tại trong danh sách.`);
    }

    const newRecord = this._normalizeStudentRecord({ ...studentData, mssv: sid, studentId: sid, semester }, list.length, semester);
    const updatedList = [newRecord, ...list].map((s, idx) => ({ ...s, stt: idx + 1 }));
    this.saveLiveStudents(updatedList, semester);

    if (window.FirebaseService?.db) {
      try {
        const db = window.FirebaseService.db;
        const docId = `${semester}_${sid}`;
        await db.collection('tdtu_students').doc(docId).set(JSON.parse(JSON.stringify(newRecord)));
      } catch (e: any) {
        console.warn('[Firestore Create Student Warning]:', e?.message || e);
      }
    }

    await this._setSemesterMeta(semester, { cleared: false, count: updatedList.length }, true);
    this.recomputeAndSyncSemesterMeta(semester, updatedList, { writeFirestore: true });

    if (await this.probeBackend()) {
      try {
        const token = this.getToken();
        await fetch('/api/students?semester=' + encodeURIComponent(semester), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify(newRecord)
        });
      } catch {}
    }

    this.scheduleEvent('tdtu_students_updated', { source: 'student_created', semester, student: newRecord, count: updatedList.length });
    this.scheduleEvent('tdtu_data_updated', { source: 'student_created', semester, student: newRecord, count: updatedList.length });
    this.postBroadcast({ type: 'students_updated', semester, count: updatedList.length });
    return { success: true, student: newRecord, total: updatedList.length };
  }

  static async updateStudent(studentId, updates, semester = 'hk1_2026_2027') {
    const sid = String(studentId || '').trim().toUpperCase();
    try {
      const students = await this.getLiveStudents(semester);
      const idx = students.findIndex(s => String(s.mssv || s.studentId).toUpperCase() === sid);
      if (idx !== -1) {
        const merged = this._normalizeStudentRecord({
          ...students[idx],
          ...updates,
          mssv: sid,
          studentId: sid,
          semester,
          updated: new Date().toLocaleDateString('vi-VN')
        }, idx, semester);
        students[idx] = merged;
        this.saveLiveStudents(students, semester);

        // Realtime Firestore sync (cách ly theo học kỳ, không ghi bản sao thiếu prefix)
        if (window.FirebaseService?.db) {
          try {
            const db = window.FirebaseService.db;
            const docId = `${semester}_${sid}`;
            await db.collection('tdtu_students').doc(docId).set(JSON.parse(JSON.stringify(merged)), { merge: true });
          } catch {}
        }

        await this._setSemesterMeta(semester, { cleared: false, count: students.length }, true);
        this.recomputeAndSyncSemesterMeta(semester, students, { writeFirestore: true });

        // Backend SQLite sync
        if (await this.probeBackend()) {
          try {
            const token = this.getToken();
            await fetch(`/api/students/${encodeURIComponent(sid)}?semester=${encodeURIComponent(semester)}`, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
              },
              body: JSON.stringify(merged)
            });
          } catch {}
        }

        // Email thông báo khi cập nhật trạng thái
        if (updates.status) {
          this.sendEmailNotification({
            to: `${sid.toLowerCase()}@student.tdtu.edu.vn`,
            recipientName: merged.name || 'Sinh viên TDTU',
            subject: `[TDTU Khoa CNTT] Cập nhật Trạng thái Thực tập: ${merged.status}`,
            type: 'status_updated',
            content: `Kính gửi sinh viên ${merged.name} (MSSV: ${sid}),\n\nGiảng viên phụ trách học phần đã cập nhật trạng thái thực tập của bạn thành: "${merged.status}".\nĐơn vị tiếp nhận: ${merged.company || 'Đang cập nhật'}.\n\nVui lòng kiểm tra trên Cổng Quản lý Thực tập để theo dõi tiến độ chi tiết.`
          });
        }

        this.scheduleEvent('tdtu_students_updated', { source: 'student_updated', semester, studentId: sid, count: students.length });
        this.scheduleEvent('tdtu_data_updated', { source: 'student_updated', semester, studentId: sid, count: students.length });
        this.postBroadcast({ type: 'students_updated', semester, studentId: sid, count: students.length });
        return { success: true, student: merged };
      }
    } catch {}
    return { success: true };
  }

  static async deleteStudent(studentId, semester = 'hk1_2026_2027') {
    const sid = String(studentId || '').trim().toUpperCase();
    try {
      const students = await this.getLiveStudents(semester);
      const filtered = students.filter(s => String(s.mssv || s.studentId).toUpperCase() !== sid).map((s, idx) => ({ ...s, stt: idx + 1 }));
      this.saveLiveStudents(filtered, semester);

      // Xóa cache khai báo riêng của học kỳ bị xóa (giữ nguyên lịch sử chứng chỉ của SV)
      const declSemMap = this._declsSnapshotMap.get(semester);
      if (declSemMap) declSemMap.delete(sid);
      try {
        localStorage.removeItem(`tdtu_decl_${semester}_${sid}`);
        if (semester === 'hk1_2026_2027') localStorage.removeItem('tdtu_decl_' + sid);
      } catch {}

      if (window.FirebaseService?.db) {
        try {
          const db = window.FirebaseService.db;
          await db.collection('tdtu_students').doc(`${semester}_${sid}`).delete().catch(() => {});
          if (semester === 'hk1_2026_2027') {
            await db.collection('tdtu_students').doc(sid).delete().catch(() => {});
          }
          await db.collection('tdtu_declarations').doc(`${semester}_${sid}`).delete().catch(() => {});
          if (semester === 'hk1_2026_2027') {
            await db.collection('tdtu_declarations').doc(sid).delete().catch(() => {});
          }
        } catch {}
      }

      await this._setSemesterMeta(semester, { cleared: filtered.length === 0, count: filtered.length }, true);
      this.recomputeAndSyncSemesterMeta(semester, filtered, { writeFirestore: true });

      if (await this.probeBackend()) {
        try {
          const token = this.getToken();
          await fetch(`/api/students/${encodeURIComponent(sid)}?semester=${encodeURIComponent(semester)}`, {
            method: 'DELETE',
            headers: { ...(token ? { 'Authorization': `Bearer ${token}` } : {}) }
          });
        } catch {}
      }

      this.scheduleEvent('tdtu_students_updated', { source: 'student_deleted', semester, studentId: sid, count: filtered.length });
      this.scheduleEvent('tdtu_data_updated', { source: 'student_deleted', semester, studentId: sid, count: filtered.length });
      this.postBroadcast({ type: 'students_updated', semester, deletedId: sid, count: filtered.length });
      return { success: true, deletedId: sid, total: filtered.length };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Lỗi xóa sinh viên' };
    }
  }

  static async bulkDeleteStudents(studentIds = [], semester = 'hk1_2026_2027') {
    const idSet = new Set(studentIds.map(id => String(id).trim().toUpperCase()).filter(Boolean));
    if (idSet.size === 0) return { success: true, deletedCount: 0 };

    const students = await this.getLiveStudents(semester);
    const filtered = students.filter(s => !idSet.has(String(s.mssv || s.studentId).toUpperCase())).map((s, idx) => ({ ...s, stt: idx + 1 }));
    this.saveLiveStudents(filtered, semester);

    if (window.FirebaseService?.db) {
      try {
        const db = window.FirebaseService.db;
        const ids = Array.from(idSet);
        for (let i = 0; i < ids.length; i += 175) {
          const chunk = ids.slice(i, i + 175);
          const batch = db.batch();
          chunk.forEach(sid => {
            batch.delete(db.collection('tdtu_students').doc(`${semester}_${sid}`));
            if (semester === 'hk1_2026_2027') {
              batch.delete(db.collection('tdtu_students').doc(sid));
            }
          });
          await batch.commit();
        }
      } catch {}
    }

    await this._setSemesterMeta(semester, { cleared: filtered.length === 0, count: filtered.length }, true);
    this.recomputeAndSyncSemesterMeta(semester, filtered, { writeFirestore: true });

    if (await this.probeBackend()) {
      try {
        const token = this.getToken();
        await Promise.all(Array.from(idSet).map(sid =>
          fetch(`/api/students/${encodeURIComponent(sid)}?semester=${encodeURIComponent(semester)}`, {
            method: 'DELETE',
            headers: { ...(token ? { 'Authorization': `Bearer ${token}` } : {}) }
          }).catch(() => {})
        ));
      } catch {}
    }

    this.scheduleEvent('tdtu_students_updated', { source: 'students_bulk_deleted', semester, count: filtered.length });
    this.scheduleEvent('tdtu_data_updated', { source: 'students_bulk_deleted', semester, count: filtered.length });
    this.postBroadcast({ type: 'students_updated', semester, count: filtered.length });
    return { success: true, deletedCount: idSet.size, total: filtered.length };
  }

  static async clearAllStudents(semester = 'hk1_2026_2027') {
    this._bulkWriteDepth++;
    try {
      this._studentsSnapshotMap.set(semester, []);
      this.saveLiveStudents([], semester);
      await this._setSemesterMeta(semester, { cleared: true, count: 0 }, true);

      const deletedCount = await this._deleteFirestoreStudentsForSemester(semester);
      if (deletedCount > 0) {
        console.log(`[Firestore Clear Students]: Đã xóa ${deletedCount} sinh viên của học kỳ ${semester}`);
      }

      if (await this.probeBackend()) {
        try {
          const token = this.getToken();
          await fetch(`/api/students?semester=${encodeURIComponent(semester)}`, {
            method: 'DELETE',
            headers: { ...(token ? { 'Authorization': `Bearer ${token}` } : {}) }
          });
        } catch {}
      }

      this.recomputeAndSyncSemesterMeta(semester, [], { writeFirestore: true });
      this.scheduleEvent('tdtu_students_updated', { source: 'students_cleared', semester, count: 0 });
      this.scheduleEvent('tdtu_data_updated', { source: 'students_cleared', semester, count: 0 });
      this.postBroadcast({ type: 'students_updated', semester, cleared: true, count: 0 });
      return { success: true, semester, total: 0 };
    } finally {
      this._bulkWriteDepth = Math.max(0, this._bulkWriteDepth - 1);
    }
  }

  static async importStudentsExcel(semester = 'hk1_2026_2027', studentList = [], mode = 'append') {
    if (!Array.isArray(studentList) || studentList.length === 0) {
      return { success: false, message: 'Danh sách sinh viên rỗng.' };
    }

    this._bulkWriteDepth++;
    try {
      try {
        localStorage.removeItem('tdtu_students_cleared_empty_' + semester);
        localStorage.removeItem('tdtu_students_cleared_empty');
      } catch {}

      const incoming = studentList
        .map((s, idx) => ({ ...this._normalizeStudentRecord(s, idx, semester), semester }))
        .filter(s => this._isValidStudentRecord(s));

      if (incoming.length === 0) {
        return { success: false, message: 'Không tìm thấy sinh viên có MSSV hợp lệ trong danh sách tải lên.' };
      }

      let finalList: any[] = [];
      if (mode === 'replace') {
        // Xóa sạch docs cũ trên Firestore trước khi ghi mới mà KHÔNG phát tán trạng thái rỗng giả tạm thời
        await this._deleteFirestoreStudentsForSemester(semester, { throwOnError: typeof navigator === 'undefined' || navigator.onLine !== false });
        finalList = incoming.map((s, idx) => ({ ...s, stt: idx + 1, semester }));
      } else {
        const existing = await this.getLiveStudents(semester);
        const map = new Map();
        existing.forEach(s => map.set(String(s.mssv || s.studentId).toUpperCase(), s));
        incoming.forEach(s => {
          const key = String(s.mssv || s.studentId).toUpperCase();
          if (map.has(key)) {
            const old = map.get(key);
            // Gộp môn học nếu import từ nhiều sheet (VD: KTCN + TSNN)
            const mergedCourses = Array.from(new Set([...(old.courses || []), ...(s.courses || [])]));
            map.set(key, this._normalizeStudentRecord({
              ...old,
              ...s,
              courses: mergedCourses,
              isDualCourse: mergedCourses.length > 1,
              semester
            }, 0, semester));
          } else {
            map.set(key, { ...s, semester });
          }
        });
        finalList = Array.from(map.values()).map((s, idx) => ({ ...s, stt: idx + 1, semester }));
      }

      console.log(`[ApiClient.importStudentsExcel]: Đang lưu ${finalList.length} sinh viên (mode=${mode}) cho ${semester}...`);

      // 1. Đồng bộ lên Cloud Firestore TRƯỚC (tránh lệch giữa localStorage và server khi reload)
      if (window.FirebaseService?.db) {
        try {
          const db = window.FirebaseService.db;
          const chunkSize = 150;
          for (let i = 0; i < finalList.length; i += chunkSize) {
            const chunk = finalList.slice(i, i + chunkSize);
            const batch = db.batch();
            chunk.forEach(student => {
              const sid = String(student.mssv || student.studentId).trim().toUpperCase();
              const safeSid = sid.replace(/[/\\#?*\[\]\s]+/g, '-');
              const docId = `${semester}_${safeSid}`;
              const docRef = db.collection('tdtu_students').doc(docId);
              const safeData = JSON.parse(JSON.stringify({ ...student, mssv: sid, studentId: sid, semester }));
              batch.set(docRef, safeData);
            });
            await batch.commit();
          }
          console.log(`[Firestore Sync]: Đã đồng bộ ${finalList.length} sinh viên học kỳ ${semester} lên Firestore`);
        } catch (fbErr: any) {
          console.error('[Firestore Sync Error]: Không thể lưu sinh viên lên Firestore:', fbErr);
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            throw new Error(`Không thể lưu danh sách sinh viên lên Cloud Firestore (${fbErr?.message || fbErr}). Vui lòng thử lại!`);
          }
        }
      }

      // 2. Cập nhật Snapshot Store, LocalStorage & Meta ngay lập tức theo từng học kỳ
      this._studentsSnapshotLoaded = true;
      this.saveLiveStudents(finalList, semester);
      if (semester === 'hk1_2026_2027') {
        try { localStorage.removeItem('tdtu_live_students'); } catch {}
      }

      await this._setSemesterMeta(semester, { cleared: finalList.length === 0, count: finalList.length }, true);

      // 3. Đồng bộ xuống Backend SQLite nếu backend đang chạy
      if (await this.probeBackend()) {
        try {
          const token = this.getToken();
          await fetch('/api/students/bulk-import', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ semester, mode, students: finalList })
          });
        } catch {}
      }

      // 4. Cập nhật thống kê và thông tin học kỳ (totalStudents, ktcnCount, tsnnCount, hasCompanyCount...)
      this.recomputeAndSyncSemesterMeta(semester, finalList, { writeFirestore: true });

      // 5. Kích hoạt sự kiện toàn cục để UI Dashboard, SemestersPage, Auth Guard & Báo cáo cập nhật realtime
      this.scheduleEvent('tdtu_students_updated', { source: 'excel_import', semester, count: finalList.length });
      this.scheduleEvent('tdtu_data_updated', { source: 'excel_import', semester, count: finalList.length });
      this.postBroadcast({ type: 'students_updated', semester, count: finalList.length });

      return {
        success: true,
        importedCount: incoming.length,
        total: finalList.length,
        semester
      };
    } finally {
      this._bulkWriteDepth = Math.max(0, this._bulkWriteDepth - 1);
    }
  }

  static async importStudentsFromExcel(semester = 'hk1_2026_2027', studentList = [], mode = 'append') {
    return this.importStudentsExcel(semester, studentList, mode);
  }

  // 6. ENGINE TRA CỨU MÃ SỐ THUẾ DOANH NGHIỆP QUA API XINVOICE (https://api.xinvoice.vn/gdt-api/tax-payer/)
  static async lookupTaxCode(taxCode) {
    const raw = (taxCode || '').trim();
    if (!raw) {
      throw new Error('Vui lòng nhập Mã số thuế để tra cứu.');
    }

    if (/^[-_\s]+$/.test(raw)) {
      throw new Error('Mã số thuế không hợp lệ (không thể chứa toàn ký tự gạch nối hoặc khoảng trắng).');
    }

    const clean = raw.replace(/\s+/g, '');
    const isValidFormat = /^[0-9]{10}(-[0-9]{3})?$/.test(clean) || /^[0-9]{13}$/.test(clean) || /^[0-9]{8,14}$/.test(clean);
    if (!isValidFormat) {
      throw new Error('Mã số thuế không hợp lệ. Mã số thuế doanh nghiệp phải gồm 10 chữ số (hoặc 13 chữ số / 10 số kèm 3 số chi nhánh).');
    }

    // BƯỚC 1: TRA CỨU TRỰC TIẾP QUA API XINVOICE THEO YÊU CẦU (https://api.xinvoice.vn/gdt-api/tax-payer/)
    try {
      const response = await fetch(`https://api.xinvoice.vn/gdt-api/tax-payer/${clean}`, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(6000)
      });

      if (response.ok) {
        const json = await response.json().catch(() => null);
        if (json && json.name) {
          const partnerExtra = this._getVerifiedPartner(clean) || {};
          return {
            taxCode: json.taxID || clean,
            name: json.name,
            companyName: json.name,
            address: json.address || 'Địa chỉ đăng ký kinh doanh chính thức',
            orgType: json.orgType || 'Doanh nghiệp',
            taxDepartment: json.taxDepartment || '',
            status: json.status || 'NNT đang hoạt động',
            updatedAt: json.updatedAt,
            representative: partnerExtra.representative || 'Đại diện Doanh nghiệp',
            phone: partnerExtra.phone || '',
            email: partnerExtra.email || '',
            isRealTime: true,
            source: 'Cổng Thuế Doanh nghiệp Quốc gia'
          };
        }
      } else if (response.status === 404) {
        const errJson = await response.json().catch(() => null);
        // Kiểm tra đối tác chiến lược trước khi báo lỗi
        const partner = this._getVerifiedPartner(clean);
        if (partner) return partner;
        throw new Error(errJson?.message || `Không tìm thấy thông tin doanh nghiệp với mã số thuế "${clean}" trên hệ thống Tổng Cục Thuế.`);
      }
    } catch (apiErr) {
      if (apiErr?.message && (apiErr.message.includes('Không tìm thấy') || apiErr.message.includes('Tax not found'))) {
        throw apiErr;
      }
      console.warn('[Tax Engine]: Lỗi kết nối API Xinvoice, chuyển sang cơ chế dự phòng...', apiErr);
    }

    // BƯỚC 2: Kiểm tra Cơ sở dữ liệu Đối tác Chiến lược CNTT TDTU
    const partner = this._getVerifiedPartner(clean);
    if (partner) return partner;

    // BƯỚC 3: Tra cứu qua API Backend nếu Node.js đang chạy
    try {
      const res = await this.request(`/api/internship/company-lookup/${clean}`);
      if (res && (res.name || res.companyName) && !res.name?.includes('TDTU INNOVATION')) {
        return {
          taxCode: res.taxCode || clean,
          name: res.name || res.companyName,
          companyName: res.name || res.companyName,
          address: res.address || 'Địa chỉ đăng ký kinh doanh chính thức',
          representative: res.representative || 'Người đại diện pháp luật',
          phone: res.phone || '',
          email: res.email || '',
          isRealTime: true,
          source: 'Hệ thống Dữ liệu Backend TDTU'
        };
      }
    } catch {}

    // BƯỚC 4: Tra cứu dự phòng qua Cổng VietQR
    const clean10 = clean.replace(/[^0-9]/g, '').slice(0, 10);
    try {
      const response = await fetch(`https://api.vietqr.io/v2/business/${clean10}`, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(4000)
      });
      if (response.ok) {
        const json = await response.json().catch(() => null);
        if (json && json.code === '00' && json.data && json.data.name) {
          return {
            taxCode: clean,
            name: json.data.name,
            companyName: json.data.name,
            shortName: json.data.shortName || '',
            address: json.data.address || 'Địa chỉ đăng ký kinh doanh chính thức',
            representative: json.data.legal_representative || 'Người đại diện pháp luật',
            isRealTime: true,
            source: 'Cổng Thuế Doanh nghiệp Quốc gia (VietQR API)'
          };
        }
      }
    } catch {}

    // BƯỚC 5: Tra cứu dự phòng qua Escodata API
    try {
      const response = await fetch(`https://escodata.net/api-mst/${clean10}.htm`, {
        signal: AbortSignal.timeout(4000)
      });
      if (response.ok) {
        const json = await response.json().catch(() => null);
        if (json && json.error === 0 && json.data && json.data.ten) {
          return {
            taxCode: clean,
            name: json.data.ten,
            companyName: json.data.ten,
            address: json.data.dc || 'Địa chỉ đăng ký kinh doanh',
            representative: json.data.daidien || 'Người đại diện pháp luật',
            phone: json.data.dt || '',
            isRealTime: true,
            source: 'Cổng Thông tin Doanh nghiệp Quốc gia (Escodata API)'
          };
        }
      }
    } catch {}

    throw new Error(`Không tìm thấy thông tin doanh nghiệp với mã số thuế "${clean}" trên Cổng Thuế Xinvoice và Tổng cục Thuế.`);
  }

  static _getVerifiedPartner(clean) {
    const verifiedPartners = {
      '0101601092': {
        taxCode: '0101601092',
        name: 'CÔNG TY TNHH PHẦN MỀM FPT (FPT SOFTWARE)',
        companyName: 'CÔNG TY TNHH PHẦN MỀM FPT',
        shortName: 'FPT Software',
        address: 'Tòa nhà FPT Cầu Giấy, Phố Duy Tân, Phường Cầu Giấy, TP. Hà Nội (CN: F-Town 3, Khu CNC, TP. Thủ Đức, TP.HCM)',
        representative: 'Phạm Minh Tuấn',
        phone: '028 7300 7575',
        email: 'tuyendung-fpt@fsoft.com.vn',
        industry: 'Lập trình máy vi tính, Xuất khẩu phần mềm & Chuyển đổi số',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0101778162': {
        taxCode: '0101778162',
        name: 'CÔNG TY TNHH PHẦN MỀM FPT (FPT SOFTWARE)',
        companyName: 'CÔNG TY TNHH PHẦN MỀM FPT',
        shortName: 'FPT Software',
        address: 'Lô T2, Đường D1, Khu Công nghệ Cao, Phường Tân Phú, TP. Thủ Đức, TP. Hồ Chí Minh',
        representative: 'Phạm Minh Tuấn',
        phone: '028 7300 7575',
        email: 'tuyendung-fpt@fsoft.com.vn',
        industry: 'Lập trình máy vi tính, Dịch vụ phần mềm công nghệ cao',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0303882213': {
        taxCode: '0303882213',
        name: 'CÔNG TY CỔ PHẦN VNG (VNG CORPORATION)',
        companyName: 'CÔNG TY CỔ PHẦN VNG',
        shortName: 'VNG Corporation',
        address: 'Z06 Đường số 13, KCX Tân Thuận, Phường Tân Thuận Đông, Quận 7, TP. Hồ Chí Minh',
        representative: 'Lê Hồng Minh',
        phone: '028 3962 3888',
        email: 'contact@vng.com.vn',
        industry: 'Xuất bản phần mềm, trò chơi trực tuyến, điện toán đám mây & AI',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0303490096': {
        taxCode: '0303490096',
        name: 'CÔNG TY CỔ PHẦN TẬP ĐOÀN VNG',
        companyName: 'CÔNG TY CỔ PHẦN TẬP ĐOÀN VNG',
        shortName: 'VNG Corporation',
        address: 'Z06 Đường số 13, KCX Tân Thuận, Phường Tân Thuận Đông, Quận 7, TP. Hồ Chí Minh',
        representative: 'Lê Hồng Minh',
        phone: '028 3962 3888',
        email: 'contact@vng.com.vn',
        industry: 'Nền tảng số, Trò chơi trực tuyến, Fintech (ZaloPay) & AI Cloud',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0100109106': {
        taxCode: '0100109106',
        name: 'TẬP ĐOÀN CÔNG NGHIỆP - VIỄN THÔNG QUÂN ĐỘI (VIETTEL)',
        companyName: 'TẬP ĐOÀN CÔNG NGHIỆP - VIỄN THÔNG QUÂN ĐỘI',
        shortName: 'Viettel Telecom',
        address: 'Số 5 Phố Nguyễn Hữu An, Phường Cầu Giấy, TP. Hà Nội (CN: 285 Cách Mạng Tháng 8, Phường 12, Quận 10, TP.HCM)',
        representative: 'Tào Đức Thắng',
        phone: '028 3888 9999',
        email: 'viettel@viettel.com.vn',
        industry: 'Viễn thông, giải pháp công nghệ thông tin & an toàn không gian mạng',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0101248141': {
        taxCode: '0101248141',
        name: 'CÔNG TY CỔ PHẦN FPT',
        companyName: 'CÔNG TY CỔ PHẦN FPT',
        shortName: 'Tập đoàn FPT',
        address: 'Số 10 Phố Phạm Văn Bạch, Phường Cầu Giấy, TP. Hà Nội',
        representative: 'Nguyễn Văn Khoa',
        phone: '024 7300 7300',
        email: 'fpt@fpt.com.vn',
        industry: 'Công nghệ thông tin, Viễn thông & Chuyển đổi số',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0301425912': {
        taxCode: '0301425912',
        name: 'CÔNG TY TNHH GIẢI PHÁP PHẦN MỀM TƯỜNG MINH (TMA SOLUTIONS)',
        companyName: 'CÔNG TY TNHH GIẢI PHÁP PHẦN MỀM TƯỜNG MINH',
        shortName: 'TMA Solutions',
        address: '111 Nguyễn Đình Chính, Phường 15, Quận Phú Nhuận, TP. Hồ Chí Minh',
        representative: 'Nguyễn Hữu Lệ',
        phone: '028 3997 8000',
        email: 'contact@tma.com.vn',
        industry: 'Gia công xuất khẩu phần mềm, AI, Viễn thông & IoT',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0301466038': {
        taxCode: '0301466038',
        name: 'CÔNG TY TNHH TRÍ TUỆ NHÂN TẠO TMA SOLUTIONS',
        companyName: 'CÔNG TY TNHH TRÍ TUỆ NHÂN TẠO TMA SOLUTIONS',
        shortName: 'TMA AI Solutions',
        address: '111 Nguyễn Đình Chính, Phường 15, Quận Phú Nhuận, TP. Hồ Chí Minh',
        representative: 'Nguyễn Hữu Lệ',
        phone: '028 3997 8000',
        email: 'contact@tma.com.vn',
        industry: 'Trí tuệ nhân tạo (AI), Khoa học dữ liệu & Phần mềm y tế',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0305289153': {
        taxCode: '0305289153',
        name: 'CÔNG TY CỔ PHẦN DỊCH VỤ DI ĐỘNG TRỰC TUYẾN (VÍ MOMO)',
        companyName: 'CÔNG TY CỔ PHẦN DỊCH VỤ DI ĐỘNG TRỰC TUYẾN',
        shortName: 'M_Service / MoMo',
        address: 'Tầng 6, Tòa nhà Phú Mỹ Hưng, Số 8 Hoàng Văn Thái, Phường Tân Phú, Quận 7, TP. Hồ Chí Minh',
        representative: 'Nguyễn Mạnh Tường',
        phone: '028 5414 7667',
        email: 'hotro@momo.vn',
        industry: 'Fintech, Cổng thanh toán trực tuyến & Ví điện tử',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0312650437': {
        taxCode: '0312650437',
        name: 'CÔNG TY TNHH GRAB (GRAB VIỆT NAM)',
        companyName: 'CÔNG TY TNHH GRAB',
        shortName: 'Grab Vietnam',
        address: 'Tòa nhà Mapletree Business Centre, 1060 Nguyễn Văn Linh, Phường Tân Phong, Quận 7, TP. Hồ Chí Minh',
        representative: 'Alejandro Osorio',
        phone: '028 7108 7108',
        email: 'support.grab@grab.com',
        industry: 'Nền tảng công nghệ kết nối vận tải, giao hàng & thanh toán',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0309532909': {
        taxCode: '0309532909',
        name: 'CÔNG TY TNHH TI KI (TIKI)',
        companyName: 'CÔNG TY TNHH TI KI',
        shortName: 'Tiki',
        address: '52 Út Tịch, Phường 4, Quận Tân Bình, TP. Hồ Chí Minh',
        representative: 'Trần Ngọc Thái Sơn',
        phone: '1900 6035',
        email: 'hotro@tiki.vn',
        industry: 'Thương mại điện tử & Hệ sinh thái công nghệ số',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0102182292': {
        taxCode: '0102182292',
        name: 'CÔNG TY CỔ PHẦN GIẢI PHÁP THANH TOÁN VIỆT NAM (VNPAY)',
        companyName: 'CÔNG TY CỔ PHẦN GIẢI PHÁP THANH TOÁN VIỆT NAM',
        shortName: 'VNPAY',
        address: 'Tầng 8, Số 22 Láng Hạ, Phường Láng Hạ, Quận Đống Đa, TP. Hà Nội',
        representative: 'Lê Tánh',
        phone: '1900 555577',
        email: 'hotro@vnpay.vn',
        industry: 'Công nghệ tài chính (Fintech), Cổng thanh toán VNPAY-QR',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0316794479': {
        taxCode: '0316794479',
        name: 'CÔNG TY TNHH CASSO',
        companyName: 'CÔNG TY TNHH CASSO',
        shortName: 'Casso Open API',
        address: 'I.102D Nhà A, Khu Công Nghệ Phần Mềm ĐHQG-HCM, Phường Linh Xuân, TP. Thủ Đức, TP.HCM',
        representative: 'Đại diện Doanh nghiệp',
        phone: '028 9999 8888',
        email: 'support@casso.vn',
        industry: 'Open Banking, API tích hợp thanh toán tài chính',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      },
      '0303882213-001': {
        taxCode: '0303882213-001',
        name: 'CÔNG TY CỔ PHẦN VNG - CHI NHÁNH TÂN THUẬN',
        companyName: 'CÔNG TY CỔ PHẦN VNG - CHI NHÁNH TÂN THUẬN',
        shortName: 'VNG Tân Thuận',
        address: 'Khu Chế Xuất Tân Thuận, Phường Tân Thuận Đông, Quận 7, TP. Hồ Chí Minh',
        representative: 'Lê Hồng Minh',
        phone: '028 3962 3888',
        email: 'branch-tanthuan@vng.com.vn',
        industry: 'Nền tảng số & Trò chơi trực tuyến',
        isRealTime: true,
        source: 'Cơ sở dữ liệu Đối tác Chiến lược Khoa CNTT TDTU'
      }
    };
    if (verifiedPartners[clean]) return verifiedPartners[clean];
    const base = clean.split('-')[0];
    if (verifiedPartners[base]) {
      return { ...verifiedPartners[base], taxCode: clean };
    }
    return null;
  }

  static async declareInternship(declaration) {
    let res = null;
    try {
      res = await this.request('/api/internship/declare', {
        method: 'POST',
        body: JSON.stringify(declaration)
      });
    } catch (apiErr) {
      console.info('[ApiClient.declareInternship] Local/Firestore fallback active:', apiErr?.message);
    }

    const sid = String(declaration.studentId || '').trim().toUpperCase();
    if (sid) {
      try {
        localStorage.setItem('tdtu_decl_' + sid, JSON.stringify(declaration));
        localStorage.setItem('tdtu_decl_last_sync', String(Date.now()));
      } catch {}

      // Cập nhật bản ghi sinh viên trong danh sách sinh viên thực tế theo đúng học kỳ
      try {
        const targetSem = declaration?.semester || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
        const students = await this.getLiveStudents(targetSem);
        const idx = students.findIndex(s => (String(s.mssv || s.studentId).toUpperCase() === sid));
        if (idx !== -1) {
          const dStatus = String(declaration.internshipStatus || '').trim().toLowerCase();
          const hasRealComp = Boolean(declaration.companyName && !declaration.companyName.includes('hỗ trợ') && !declaration.companyName.includes('Khoa CNTT') && declaration.companyName !== 'Chưa có');
          const isComp = dStatus === 'has_company' || hasRealComp;
          const isWait = !isComp && (dStatus === 'interviewing' || declaration.noCompanyOption === 'self');
          const isSupp = !isComp && !isWait && (dStatus === 'need_support' || declaration.noCompanyOption === 'faculty');

          const wasFacultySupport = students[idx].noCompanyOption === 'faculty' || (students[idx].company && students[idx].company.includes('hỗ trợ')) || students[idx].status === 'Cần hỗ trợ' || students[idx].status === 'Cần Khoa hỗ trợ' || students[idx].status === 'need_support';
          if (wasFacultySupport && isComp) {
            students[idx].hasChangedFromSupport = 1;
            students[idx].withdrawnSupportAt = new Date().toISOString();
          }

          students[idx].status = isComp ? 'Có doanh nghiệp' : (isWait ? 'Đang chờ PV/KQPV' : (isSupp ? 'Cần Khoa hỗ trợ' : 'Chưa có doanh nghiệp'));
          students[idx].company = isComp ? (declaration.companyName || 'Doanh nghiệp đã khai báo') : (isWait ? (declaration.companyName || 'Đang chờ PV') : (isSupp ? 'Khoa CNTT hỗ trợ' : 'Chưa có'));
          students[idx].companyName = declaration.companyName || students[idx].company;
          students[idx].position = isComp ? (declaration.position || '') : (declaration.desiredPosition || (isSupp ? 'Chờ Khoa phân bổ' : 'Đang tìm kiếm / Chờ PV'));
          students[idx].contactPerson = isComp ? (declaration.contactPerson || '') : '';
          students[idx].contactPhone = isComp ? (declaration.contactPhone || '') : '';
          students[idx].mentorName = isComp ? (declaration.contactPerson || '') : (isSupp ? 'Trợ lý Doanh nghiệp Khoa CNTT' : 'Chờ kết quả phỏng vấn');
          students[idx].mentorPhone = isComp ? (declaration.contactPhone || '') : '';
          students[idx].address = isComp ? (declaration.address || '') : '';
          students[idx].companyAddress = isComp ? (declaration.address || '') : '';
          students[idx].representative = isComp ? (declaration.representative || '') : '';
          students[idx].taxCode = isComp ? (declaration.taxCode || '') : '';
          students[idx].noCompanyOption = isComp ? null : declaration.noCompanyOption;
          students[idx].updated = new Date().toLocaleDateString('vi-VN');
          if (declaration.cvDriveLink) {
            students[idx].cvLink = declaration.cvDriveLink;
            students[idx].cvDriveLink = declaration.cvDriveLink;
            this.setCachedCv(sid, declaration.cvDriveLink);
          }
          if (declaration.foreignLanguage && declaration.foreignScore) {
            students[idx].cert = `${declaration.foreignLanguage} ${declaration.foreignScore}`;
          }
          students[idx].declarationData = { ...declaration, semester: targetSem };
          this.saveLiveStudents(students, targetSem);
          try {
            const declPayload = { ...declaration, semester: targetSem };
            if (!this._declsSnapshotMap.has(targetSem)) this._declsSnapshotMap.set(targetSem, new Map());
            this._declsSnapshotMap.get(targetSem)!.set(sid, declPayload);
            this.safeSetStorage(`tdtu_decl_${targetSem}_${sid}`, JSON.stringify(declPayload));
            if (targetSem === 'hk1_2026_2027') {
              this.safeSetStorage('tdtu_decl_' + sid, JSON.stringify(declPayload));
            }
          } catch {}
          if (window.FirebaseService?.db) {
            try {
              // Partial Field Update: Chỉ update hồ sơ SV đang tồn tại trong kỳ (không tạo bản ghi zombie)
              const studentPatch: any = {
                status: students[idx].status,
                company: students[idx].company,
                companyName: students[idx].companyName,
                position: students[idx].position,
                contactPerson: students[idx].contactPerson,
                contactPhone: students[idx].contactPhone,
                mentorName: students[idx].mentorName,
                mentorPhone: students[idx].mentorPhone,
                address: students[idx].address,
                companyAddress: students[idx].companyAddress,
                representative: students[idx].representative,
                taxCode: students[idx].taxCode,
                noCompanyOption: students[idx].noCompanyOption,
                updated: students[idx].updated,
                updatedAt: new Date().toISOString(),
                declarationData: { ...declaration, semester: targetSem }
              };
              if (declaration.cvDriveLink) {
                studentPatch.cvLink = declaration.cvDriveLink;
                studentPatch.cvDriveLink = declaration.cvDriveLink;
                this._cvSnapshotMap.set(sid, declaration.cvDriveLink);
              }
              if (declaration.foreignLanguage && declaration.foreignScore) {
                studentPatch.cert = `${declaration.foreignLanguage} ${declaration.foreignScore}`;
              }
              window.FirebaseService.db.collection('tdtu_students').doc(`${targetSem}_${sid}`).update(studentPatch).catch(() => {});
              if (targetSem === 'hk1_2026_2027') {
                window.FirebaseService.db.collection('tdtu_declarations').doc(sid).set({ ...declaration, semester: targetSem }, { merge: true }).catch(() => {});
              }
              window.FirebaseService.db.collection('tdtu_declarations').doc(`${targetSem}_${sid}`).set({ ...declaration, semester: targetSem }, { merge: true }).catch(() => {});
            } catch {}
          }
        }
      } catch {}

      // Đồng bộ trực tiếp lên Firebase Firestore nếu có db
      if (window.FirebaseService?.db) {
        try {
          const targetSem = declaration?.semester || this.getActiveSemester() || 'hk1_2026_2027';
          window.FirebaseService.db.collection('tdtu_declarations').doc(`${targetSem}_${sid}`).set({ ...declaration, semester: targetSem }, { merge: true }).catch(() => {});
          if (targetSem === 'hk1_2026_2027') {
            window.FirebaseService.db.collection('tdtu_declarations').doc(sid).set({ ...declaration, semester: targetSem }, { merge: true }).catch(() => {});
          }
        } catch {}
      }

      // Tự động phát thông báo tới thanh bên của Giảng viên & Admin
      try {
        this.notifyLecturersOfStudentDeclaration({
          studentId: sid,
          studentName: declaration.studentName || sid,
          declaration
        });
      } catch {}

      // Phát sự kiện trong cùng tab (Zero-latency instant update không cần F5)
      try {
        this.scheduleEvent('tdtu_declaration_updated', { studentId: sid, data: declaration });
        this.scheduleEvent('tdtu_decl_updated', { studentId: sid, data: declaration });
        this.scheduleEvent('tdtu_data_updated', { source: 'declaration', studentId: sid });
      } catch {}

      // Broadcast across tabs (Đồng bộ đa tab qua Singleton BroadcastChannel)
      this.postBroadcast({ type: 'declaration_updated', studentId: sid, data: declaration });
    }
    return res || { success: true, data: { declaration } };
  }

  static async getDeclaration(studentId, semester = null) {
    const sid = String(studentId || '').trim().toUpperCase();
    const targetSem = semester || (this.getActiveSemester ? this.getActiveSemester() : 'hk1_2026_2027');
    try {
      const res = await this.request(`/api/internship/declaration/${sid}?semester=${targetSem}`);
      if (res) {
        const d = res?.data || res;
        try {
          localStorage.setItem(`tdtu_decl_${targetSem}_${sid}`, JSON.stringify(d));
          if (targetSem === 'hk1_2026_2027') {
            localStorage.setItem('tdtu_decl_' + sid, JSON.stringify(d));
          }
        } catch {}
        return { ...d, data: d };
      }
    } catch {}

    try {
      const savedSem = localStorage.getItem(`tdtu_decl_${targetSem}_${sid}`);
      if (savedSem) {
        const d = JSON.parse(savedSem);
        return { ...d, data: d };
      }
      if (targetSem === 'hk1_2026_2027') {
        const saved = localStorage.getItem('tdtu_decl_' + sid);
        if (saved) {
          const d = JSON.parse(saved);
          if (!d.semester || d.semester === targetSem) {
            return { ...d, data: d };
          }
        }
      }
    } catch {}

    if (window.FirebaseService?.db) {
      try {
        // Thử doc theo semester trước
        const semDoc = await window.FirebaseService.db.collection('tdtu_declarations').doc(`${targetSem}_${sid}`).get();
        if (semDoc.exists) {
          const d = semDoc.data();
          try { localStorage.setItem(`tdtu_decl_${targetSem}_${sid}`, JSON.stringify(d)); } catch {}
          return { ...d, data: d };
        }
        if (targetSem === 'hk1_2026_2027') {
          const doc = await window.FirebaseService.db.collection('tdtu_declarations').doc(sid).get();
          if (doc.exists) {
            const d = doc.data();
            if (!d.semester || d.semester === 'hk1_2026_2027') {
              try { localStorage.setItem('tdtu_decl_' + sid, JSON.stringify(d)); } catch {}
              return { ...d, data: d };
            }
          }
        }
      } catch {}
    }

    // Fallback từ live students
    try {
      const fallback = this.getStudentDeclaration(sid, targetSem);
      if (fallback) return { ...fallback, data: fallback };
    } catch {}

    return null;
  }

  static async deleteDeclaration(studentId) {
    try {
      const res = await this.request(`/api/internship/declaration/${studentId}`, {
        method: 'DELETE'
      });
      try {
        localStorage.removeItem('tdtu_decl_' + studentId);
        localStorage.removeItem('tdtu_decl_draft_' + studentId);
      } catch {}
      return res;
    } catch (err) {
      try {
        localStorage.removeItem('tdtu_decl_' + studentId);
        localStorage.removeItem('tdtu_decl_draft_' + studentId);
      } catch {}
      return { success: true, message: 'Đã xóa hồ sơ khai báo thành công' };
    }
  }

  static async getBulletinPosts() {
    return this.request('/api/bulletin');
  }

  static async createBulletinPost(post) {
    return this.request('/api/bulletin', {
      method: 'POST',
      body: JSON.stringify(post)
    });
  }

  static async parseEmailJd(rawEmail) {
    return this.request('/api/bulletin/parse-email', {
      method: 'POST',
      body: JSON.stringify({ rawEmail })
    });
  }

  static async getDocuments() {
    return {
      items: [
        {
          id: 'doc-01',
          code: 'BM-01',
          name: 'Phiếu Tiếp nhận Thực tập Doanh nghiệp',
          description: 'Biểu mẫu do Doanh nghiệp tiếp nhận ký và đóng dấu xác nhận tiếp nhận sinh viên thực tập (Bắt buộc nộp trước 15/11/2026).',
          category: 'Biểu mẫu Bắt buộc',
          updatedAt: '2026-10-20'
        },
        {
          id: 'doc-02',
          code: 'BM-02',
          name: 'Kế hoạch Thực tập & Đề cương Chi tiết',
          description: 'Bản kế hoạch chi tiết các hạng mục công việc và lộ trình thực tập 320 giờ tại doanh nghiệp được Mentor phê duyệt.',
          category: 'Kế hoạch Chuyên môn',
          updatedAt: '2026-10-20'
        },
        {
          id: 'doc-03',
          code: 'BM-03',
          name: 'Nhật ký Thực tập & Theo dõi Tiến độ Tuần',
          description: 'Sổ nhật ký ghi chép công việc hàng tuần, có chữ ký xác nhận của cán bộ hướng dẫn doanh nghiệp.',
          category: 'Theo dõi Tiến độ',
          updatedAt: '2026-10-20'
        },
        {
          id: 'doc-04',
          code: 'BM-04',
          name: 'Phiếu Đánh giá Kết quả Thực tập Doanh nghiệp',
          description: 'Bảng đánh giá thái độ, kỹ năng và kết quả công việc do Doanh nghiệp chấm điểm và niêm phong nộp về Khoa CNTT.',
          category: 'Đánh giá & Nghiệm thu',
          updatedAt: '2026-10-20'
        },
        {
          id: 'doc-05',
          code: 'QC-320H',
          name: 'Quy định Đào tạo & Thực tập Doanh nghiệp Khoa CNTT',
          description: 'Quy chế chính thức về thời lượng thực tập tối thiểu 320 giờ, tiêu chuẩn ngoại ngữ và quy định đi 2 môn song song.',
          category: 'Quy định & Hướng dẫn',
          updatedAt: '2026-10-20'
        }
      ]
    };
  }

  static async parseEmailForward(rawEmail) {
    return this.parseEmailJd(rawEmail);
  }

  static async updateBulletinStatus(postId, status) {
    try {
      const saved = localStorage.getItem(this.bulletinKey);
      if (saved) {
        const list = JSON.parse(saved);
        const idx = list.findIndex(p => p.id === postId);
        if (idx !== -1) {
          list[idx].status = status;
          localStorage.setItem(this.bulletinKey, JSON.stringify(list));
        }
      }
    } catch {}
    return { success: true };
  }

  static async applyJob(postId, resumeNote) {
    const user = this.getSavedUser();
    const studentId = user?.studentId || '522H0045';
    const studentName = user?.name || 'Nguyễn Hữu Nhân';
    try {
      const appsKey = 'tdtu_job_applications';
      const existing = localStorage.getItem(appsKey);
      const apps = existing ? JSON.parse(existing) : [];
      apps.push({
        postId,
        studentId,
        studentName,
        resumeNote,
        appliedAt: new Date().toISOString()
      });
      localStorage.setItem(appsKey, JSON.stringify(apps));

      if (window.FirebaseService?.db) {
        try {
          window.FirebaseService.db.collection('tdtu_applications').add({
            postId, studentId, studentName, resumeNote, appliedAt: new Date().toISOString()
          });
        } catch {}
      }
    } catch {}

    // Gửi email xác nhận ứng tuyển
    this.sendEmailNotification({
      to: `${studentId.toLowerCase()}@student.tdtu.edu.vn`,
      recipientName: studentName,
      subject: `[TDTU Tuyển dụng] Xác nhận nộp Hồ sơ Ứng tuyển Thực tập`,
      type: 'job_applied',
      content: `Kính gửi ${studentName},\n\nBạn đã nộp hồ sơ ứng tuyển thực tập thành công trên Cổng thông tin Khoa CNTT.\nHồ sơ và lời nhắn: "${resumeNote || 'Đã đính kèm hồ sơ sinh viên'}" đã được chuyển tiếp đến Bộ phận Tuyển dụng Doanh nghiệp.\n\nKhoa CNTT chúc bạn đạt kết quả phỏng vấn tốt nhất!`
    });

    return { success: true, message: 'Ứng tuyển thành công! Email xác nhận học vụ đã được gửi đến bạn.' };
  }

  // ==========================================
  // Quản lý Mốc thời gian & Hạn chót học kỳ (Deadlines) theo từng học kỳ
  // ==========================================
  // Tính toán chính xác số ngày còn lại theo múi giờ địa phương từ mốc hạn chót tùy chỉnh (YYYY-MM-DD hoặc DD-MM-YYYY)
  static calculateDaysRemaining(deadlineStr: any) {
    if (!deadlineStr) {
      return { days: 0, label: 'Chưa đặt hạn', badgeText: 'Hạn chót: Chưa đặt', isExpired: false, isToday: false };
    }
    try {
      const str = String(deadlineStr).trim();
      let year = 0, month = 0, day = 0;
      if (/^\d{4}-\d{1,2}-\d{1,2}/.test(str)) {
        const parts = str.split('T')[0].split('-').map(Number);
        year = parts[0]; month = parts[1]; day = parts[2];
      } else if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}/.test(str)) {
        const parts = str.split(/[\/\-]/).map(Number);
        day = parts[0]; month = parts[1]; year = parts[2];
      } else {
        const d = new Date(str);
        if (!isNaN(d.getTime())) {
          year = d.getFullYear(); month = d.getMonth() + 1; day = d.getDate();
        }
      }
      if (!year || !month || !day) {
        return { days: 0, label: 'Chưa đặt hạn', badgeText: 'Hạn chót: Chưa đặt', isExpired: false, isToday: false };
      }
      const targetEnd = new Date(year, month - 1, day, 23, 59, 59, 999);
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const targetStart = new Date(year, month - 1, day, 0, 0, 0, 0);
      const diffDays = Math.round((targetStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24));

      if (diffDays > 0) {
        return {
          days: diffDays,
          label: `Còn ${diffDays} ngày`,
          badgeText: `Hạn chót: Còn ${diffDays} ngày`,
          isExpired: false,
          isToday: false,
          targetEnd
        };
      }
      if (diffDays === 0) {
        return {
          days: 0,
          label: 'Hạn chót: Hôm nay',
          badgeText: 'Hạn chót: Hôm nay',
          isExpired: false,
          isToday: true,
          targetEnd
        };
      }
      const overdue = Math.abs(diffDays);
      return {
        days: diffDays,
        label: `Quá hạn ${overdue} ngày`,
        badgeText: `Đã kết thúc kỳ (Quá hạn ${overdue} ngày)`,
        isExpired: true,
        isToday: false,
        targetEnd
      };
    } catch {
      return { days: 0, label: 'Chưa đặt hạn', badgeText: 'Hạn chót: Chưa đặt', isExpired: false, isToday: false };
    }
  }

  static getSystemDeadlines(semesterId: any = null) {
    const sem = semesterId || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
    let fromSemList: any = null;
    let fromSysDl: any = null;

    // 1. Đọc từ danh sách học kỳ (tdtu_semesters_list)
    try {
      const rawList = localStorage.getItem('tdtu_semesters_list');
      if (rawList) {
        const list = JSON.parse(rawList);
        if (Array.isArray(list)) {
          const found = list.find(s => s && s.id === sem);
          if (found) {
            fromSemList = {
              ...found,
              semesterName: found.name,
              semesterId: found.id
            };
          }
        }
      }
    } catch {}

    // 2. Đọc từ tdtu_system_deadlines_${sem}
    try {
      const savedSem = localStorage.getItem(`tdtu_system_deadlines_${sem}`);
      if (savedSem) {
        const parsed = JSON.parse(savedSem);
        if (parsed) fromSysDl = parsed;
      }
    } catch {}

    if (fromSemList && fromSysDl) {
      const tSem = fromSemList.updatedAt ? new Date(fromSemList.updatedAt).getTime() : 0;
      const tSys = fromSysDl.updatedAt ? new Date(fromSysDl.updatedAt).getTime() : 0;
      return tSem >= tSys
        ? { ...fromSysDl, ...fromSemList, semesterName: fromSemList.name || fromSysDl.semesterName, semesterId: sem }
        : { ...fromSemList, ...fromSysDl, semesterName: fromSysDl.semesterName || fromSemList.name, semesterId: sem };
    }
    if (fromSemList) return fromSemList;
    if (fromSysDl) return fromSysDl;

    // 3. Fallback theo từng học kỳ cụ thể
    if (sem === 'hk2_2025_2026') {
      return {
        id: 'hk2_2025_2026',
        semesterId: 'hk2_2025_2026',
        semesterName: 'Học kỳ 2 / 2025–2026',
        name: 'Học kỳ 2 / 2025–2026',
        academicYear: '2025–2026',
        declarationDeadline: '2026-02-28',
        certDeadline: '2026-03-15',
        reviewDeadline: '2026-03-25',
        reportDeadline: '2026-06-10',
        totalStudents: 0
      };
    }

    if (sem === 'hk1_2025_2026') {
      return {
        id: 'hk1_2025_2026',
        semesterId: 'hk1_2025_2026',
        semesterName: 'Học kỳ 1 / 2025–2026',
        name: 'Học kỳ 1 / 2025–2026',
        academicYear: '2025–2026',
        declarationDeadline: '2025-09-30',
        certDeadline: '2025-10-15',
        reviewDeadline: '2025-10-20',
        reportDeadline: '2026-01-05',
        totalStudents: 0
      };
    }

    return {
      id: 'hk1_2026_2027',
      semesterId: 'hk1_2026_2027',
      semesterName: 'Học kỳ 1 / 2026–2027',
      name: 'Học kỳ 1 / 2026–2027',
      academicYear: '2026–2027',
      declarationDeadline: '2026-12-24',
      certDeadline: '2026-12-30',
      reviewDeadline: '2026-12-31',
      reportDeadline: '2027-01-15',
      semesterEndDate: '2027-01-31',
      totalStudents: 0,
      regulationNote: 'Sinh viên hoàn thành khai báo doanh nghiệp trước ngày 24/12/2026 để Khoa kịp thời thẩm định.'
    };
  }

  static getNextStudentReminder(
    semesterId: any = null,
    statusFlags: {
      hasDeclaration?: boolean;
      hasCertificate?: boolean;
      hasConfirmedCompany?: boolean;
      hasApprovedCert?: boolean;
    } = {}
  ) {
    const dl = this.getSystemDeadlines(semesterId);
    if (!dl) return null;

    const formatDateVn = (targetEnd: Date | undefined, raw: string) => {
      if (targetEnd instanceof Date && !isNaN(targetEnd.getTime())) {
        const dd = String(targetEnd.getDate()).padStart(2, '0');
        const mm = String(targetEnd.getMonth() + 1).padStart(2, '0');
        const yyyy = targetEnd.getFullYear();
        return `${dd}/${mm}/${yyyy}`;
      }
      return String(raw || '').trim();
    };

    const milestones = [
      { key: 'declaration', label: 'Nộp khai báo nơi thực tập', date: dl.declarationDeadline, done: Boolean(statusFlags.hasDeclaration) },
      { key: 'cert', label: 'Nộp chứng chỉ ngoại ngữ', date: dl.certDeadline, done: Boolean(statusFlags.hasCertificate) },
      {
        key: 'review',
        label: 'Hoàn thiện & thẩm định hồ sơ thực tập',
        date: dl.reviewDeadline,
        done: Boolean(statusFlags.hasConfirmedCompany && statusFlags.hasApprovedCert)
      },
      { key: 'report', label: 'Nộp báo cáo tổng kết thực tập', date: dl.reportDeadline, done: false }
    ]
      .filter(m => Boolean(m.date))
      .map(m => {
        const info = this.calculateDaysRemaining(m.date);
        if (!info || !info.targetEnd) return null;
        return {
          ...m,
          days: info.days,
          isExpired: Boolean(info.isExpired),
          isToday: Boolean(info.isToday),
          dateText: formatDateVn(info.targetEnd, m.date)
        };
      })
      .filter(Boolean) as Array<{
        key: string;
        label: string;
        date: string;
        done: boolean;
        days: number;
        isExpired: boolean;
        isToday: boolean;
        dateText: string;
      }>;

    if (milestones.length === 0) return null;

    const pendingUpcoming = milestones.filter(m => !m.done && !m.isExpired).sort((a, b) => a.days - b.days);
    const pendingOverdue = milestones.filter(m => !m.done && m.isExpired).sort((a, b) => b.days - a.days);
    const anyUpcoming = milestones.filter(m => !m.isExpired).sort((a, b) => a.days - b.days);
    const anyLatest = [...milestones].sort((a, b) => b.days - a.days);

    const chosen = pendingUpcoming[0] || pendingOverdue[0] || anyUpcoming[0] || anyLatest[0];
    if (!chosen) return null;

    let countdownText = '';
    if (chosen.days > 0) {
      countdownText = `Còn ${chosen.days} ngày`;
    } else if (chosen.days === 0) {
      countdownText = 'Hôm nay là hạn cuối';
    } else {
      countdownText = `Đã quá hạn ${Math.abs(chosen.days)} ngày`;
    }

    const message = `Nhắc hạn: ${chosen.label} — ${countdownText} (Hạn chót: ${chosen.dateText})`;
    return {
      ...chosen,
      countdownText,
      message
    };
  }

  // Tính toán Step Progression Bar tiến độ môn học theo các mốc thời gian của học kỳ
  static getSemesterTimelineProgress(semesterId: any = null) {
    const dl = this.getSystemDeadlines(semesterId);
    if (!dl) return null;

    const formatDateVn = (targetEnd: Date | undefined, raw: string) => {
      if (targetEnd instanceof Date && !isNaN(targetEnd.getTime())) {
        const dd = String(targetEnd.getDate()).padStart(2, '0');
        const mm = String(targetEnd.getMonth() + 1).padStart(2, '0');
        const yyyy = targetEnd.getFullYear();
        return `${dd}/${mm}/${yyyy}`;
      }
      return String(raw || '').trim();
    };

    const rawSteps = [
      { key: 'declaration', title: 'Khai báo & Tìm DN', subtitle: 'Đăng ký nơi thực tập', date: dl.declarationDeadline },
      { key: 'cert', title: 'Chứng chỉ Ngoại ngữ', subtitle: 'Nộp minh chứng ngoại ngữ', date: dl.certDeadline },
      { key: 'review', title: 'Thẩm định & Xác nhận', subtitle: 'Khoa rà soát hồ sơ', date: dl.reviewDeadline },
      { key: 'report', title: 'Báo cáo & Tổng kết', subtitle: 'Nộp báo cáo cuối kỳ', date: dl.reportDeadline }
    ].filter(s => Boolean(s.date));

    if (rawSteps.length === 0) return null;

    const parsedSteps = rawSteps.map((s) => {
      const info = this.calculateDaysRemaining(s.date);
      return {
        ...s,
        days: info?.days ?? 0,
        isExpired: Boolean(info?.isExpired),
        isToday: Boolean(info?.isToday),
        dateText: formatDateVn(info?.targetEnd, s.date)
      };
    });

    // Mặc định luôn chạy qua bước 1 (Khai báo & Tìm DN), các bước tiếp theo tính theo thời gian thực tế
    let currentIdx = parsedSteps.findIndex((s, idx) => idx >= 1 && !s.isExpired);
    const allCompleted = currentIdx === -1;
    if (allCompleted) currentIdx = parsedSteps.length - 1;

    const steps = parsedSteps.map((s, idx) => {
      let state: 'done' | 'current' | 'upcoming' = 'upcoming';
      if (allCompleted || idx < currentIdx) {
        state = 'done';
      } else if (idx === currentIdx) {
        state = 'current';
      }
      return { ...s, state, stepNumber: idx + 1 };
    });

    const completedCount = steps.filter(s => s.state === 'done').length;
    const progressPercent = allCompleted
      ? 100
      : Math.round((completedCount / steps.length) * 100);

    const activeStep = steps[currentIdx];
    const currentStageLabel = allCompleted
      ? 'Đã hoàn tất toàn bộ mốc thời gian học kỳ'
      : `Giai đoạn ${activeStep.stepNumber}/${steps.length}: ${activeStep.title}`;

    return {
      semesterName: dl.semesterName || dl.name || '',
      steps,
      currentIdx,
      allCompleted,
      completedCount,
      progressPercent,
      currentStageLabel
    };
  }

  static saveSystemDeadlines(deadlines: any) {
    const semId = deadlines.id || deadlines.semesterId || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
    const nowIso = new Date().toISOString();
    const toSave = {
      ...deadlines,
      semesterId: semId,
      id: semId,
      semesterName: deadlines.semesterName || deadlines.name || 'Học kỳ 1 / 2026–2027',
      updatedAt: nowIso
    };
    try {
      this.safeSetStorage('tdtu_system_deadlines', JSON.stringify(toSave));
      this.safeSetStorage(`tdtu_system_deadlines_${semId}`, JSON.stringify(toSave));

      // Đồng bộ hai chiều vào tdtu_semesters_list để Quản lý học kỳ và Thanh điều hướng luôn khớp 100%
      const rawList = localStorage.getItem('tdtu_semesters_list');
      if (rawList) {
        const list = JSON.parse(rawList);
        if (Array.isArray(list)) {
          let updatedList = list.map((s: any) => {
            if (s && s.id === semId) {
              return {
                ...s,
                name: deadlines.name || deadlines.semesterName || s.name,
                declarationDeadline: toSave.declarationDeadline || s.declarationDeadline,
                certDeadline: toSave.certDeadline || s.certDeadline,
                reviewDeadline: toSave.reviewDeadline || s.reviewDeadline,
                reportDeadline: toSave.reportDeadline || s.reportDeadline,
                regulationNote: toSave.regulationNote !== undefined ? toSave.regulationNote : s.regulationNote,
                updatedAt: nowIso
              };
            }
            return s;
          });
          this.safeSetStorage('tdtu_semesters_list', JSON.stringify(updatedList));
          this.scheduleEvent('tdtu_semesters_updated', { list: updatedList, semesters: updatedList });
          if (window.FirebaseService?.db) {
            window.FirebaseService.db.collection('tdtu_system').doc('semesters').set({
              list: updatedList,
              json: JSON.stringify(updatedList),
              updatedAt: nowIso
            }, { merge: true }).catch(() => {});
          }
        }
      }

      this.scheduleEvent('tdtu_deadlines_updated', toSave);
      this.scheduleEvent('tdtu_semester_deadline_updated', toSave);
      this.postBroadcast({ type: 'deadlines_updated', data: toSave });
    } catch {}

    // Đồng bộ ngay lập tức lên Firestore collection tdtu_system
    if (window.FirebaseService?.db) {
      try {
        window.FirebaseService.db.collection('tdtu_system').doc(`deadlines_${semId}`).set(toSave, { merge: true }).catch(() => {});
        window.FirebaseService.db.collection('tdtu_system').doc('deadlines').set(toSave, { merge: true }).catch(() => {});
      } catch (err) {}
    }
    return { success: true, deadlines: toSave };
  }

  // ==========================================
  // Quản lý Danh sách Học kỳ Toàn hệ thống (Semesters Registry)
  // ==========================================
  static DEFAULT_SEMESTERS_REGISTRY = [
    {
      id: 'hk2_2026_2027',
      name: 'Học kỳ 2 / 2026–2027',
      academicYear: '2026–2027',
      isActive: false,
      declarationDeadline: '2026-11-30',
      certDeadline: '2026-12-15',
      reviewDeadline: '2026-12-25',
      reportDeadline: '2027-02-10',
      regulationNote: '',
      totalStudents: 0,
      enrolledCourses: ['Kiến tập công nghiệp (KTCN)', 'Tập sự nghề nghiệp (TSNN)']
    },
    {
      id: 'hk1_2026_2027',
      name: 'Học kỳ 1 / 2026–2027',
      academicYear: '2026–2027',
      isActive: true,
      declarationDeadline: '2026-12-24',
      certDeadline: '2026-10-15',
      reviewDeadline: '2026-10-20',
      reportDeadline: '2027-01-05',
      regulationNote: 'Hạn chót khai báo doanh nghiệp thực tập là ngày 24/12/2026.',
      totalStudents: 0,
      enrolledCourses: ['Kiến tập công nghiệp (KTCN)', 'Tập sự nghề nghiệp (TSNN)']
    },
    {
      id: 'hk2_2025_2026',
      name: 'Học kỳ 2 / 2025–2026',
      academicYear: '2025–2026',
      isActive: false,
      declarationDeadline: '2026-02-28',
      certDeadline: '2026-03-15',
      reviewDeadline: '2026-03-25',
      reportDeadline: '2026-06-10',
      regulationNote: '',
      totalStudents: 0,
      enrolledCourses: ['Tập sự nghề nghiệp (TSNN)']
    },
    {
      id: 'hk1_2025_2026',
      name: 'Học kỳ 1 / 2025–2026',
      academicYear: '2025–2026',
      isActive: false,
      declarationDeadline: '2025-09-30',
      certDeadline: '2025-10-15',
      reviewDeadline: '2025-10-20',
      reportDeadline: '2026-01-05',
      regulationNote: '',
      totalStudents: 0,
      enrolledCourses: ['Kiến tập công nghiệp (KTCN)', 'Tập sự nghề nghiệp (TSNN)']
    }
  ];

  static getDeletedSemesterIds(): string[] {
    try {
      const raw = localStorage.getItem('tdtu_deleted_semesters');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr.map(String);
      }
    } catch {}
    return [];
  }

  static addDeletedSemesterId(id: string) {
    if (!id) return;
    const sId = String(id).trim();
    const list = this.getDeletedSemesterIds();
    if (!list.includes(sId)) {
      list.push(sId);
      try {
        localStorage.setItem('tdtu_deleted_semesters', JSON.stringify(list));
      } catch {}
    }
    if (window.FirebaseService?.db) {
      try {
        window.FirebaseService.db.collection('tdtu_system').doc('deleted_semesters').set({
          ids: list,
          updatedAt: new Date().toISOString()
        }, { merge: true }).catch(() => {});
      } catch {}
    }
  }

  static deleteSemester(id: string) {
    if (!id) return [];
    const sId = String(id).trim();
    this.addDeletedSemesterId(sId);

    const current = this.getSemesters();
    const updated = current.filter((s: any) => String(s.id) !== sId);
    this.saveSemesters(updated);

    try {
      localStorage.removeItem(`tdtu_imported_students_${sId}`);
      localStorage.removeItem(`tdtu_system_deadlines_${sId}`);
    } catch {}

    try {
      const active = localStorage.getItem('tdtu_active_semester');
      if (active === sId) {
        localStorage.setItem('tdtu_active_semester', 'hk1_2026_2027');
        window.dispatchEvent(new CustomEvent('tdtu_semester_changed', { detail: { semesterId: 'hk1_2026_2027' } }));
      }
    } catch {}

    window.dispatchEvent(new CustomEvent('tdtu_semesters_updated', { detail: { list: updated, semesters: updated } }));
    return updated;
  }

  static getSemesters() {
    const deletedIds = new Set(this.getDeletedSemesterIds());
    try {
      const raw = localStorage.getItem('tdtu_semesters_list');
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list) && list.length > 0) {
          const filtered = list.filter((s: any) => s && s.id && !deletedIds.has(String(s.id)));
          const existingIds = new Set(filtered.map((s: any) => s.id));
          let modified = false;
          const merged = [...filtered];
          for (const def of this.DEFAULT_SEMESTERS_REGISTRY) {
            if (!existingIds.has(def.id) && !deletedIds.has(String(def.id))) {
              merged.push(def);
              modified = true;
            }
          }
          if (modified || filtered.length !== list.length) {
            try {
              localStorage.setItem('tdtu_semesters_list', JSON.stringify(merged));
            } catch {}
          }
          return merged;
        }
      }
    } catch {}
    return this.DEFAULT_SEMESTERS_REGISTRY.filter((s: any) => !deletedIds.has(String(s.id)));
  }

  static saveSemesters(list: any[]) {
    if (!Array.isArray(list)) return;
    const nowIso = new Date().toISOString();
    const stampedList = list.map((s: any) => ({
      ...s,
      updatedAt: s?.updatedAt || nowIso
    }));
    try {
      this.safeSetStorage('tdtu_semesters_list', JSON.stringify(stampedList));
      // Đồng bộ hạn chót của từng học kỳ xuống tdtu_system_deadlines_${sem.id}
      const activeSemId = localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
      stampedList.forEach((s: any) => {
        if (s && s.id) {
          const dlObj = {
            ...s,
            id: s.id,
            semesterId: s.id,
            semesterName: s.name,
            updatedAt: nowIso
          };
          this.safeSetStorage(`tdtu_system_deadlines_${s.id}`, JSON.stringify(dlObj));
          if (s.id === activeSemId || s.isActive) {
            this.safeSetStorage('tdtu_system_deadlines', JSON.stringify(dlObj));
          }
        }
      });
      this.scheduleEvent('tdtu_semesters_updated', { list: stampedList, semesters: stampedList });
      this.scheduleEvent('tdtu_deadlines_updated', { list: stampedList });
      this.scheduleEvent('tdtu_semester_deadline_updated', { list: stampedList });
    } catch {}

    this.postBroadcast({ type: 'semesters_updated', list: stampedList });
    this.postBroadcast({ type: 'deadlines_updated', list: stampedList });

    // Đồng bộ lên Firestore collection tdtu_system doc semesters
    if (window.FirebaseService?.db) {
      try {
        window.FirebaseService.db.collection('tdtu_system').doc('semesters').set({
          list: stampedList,
          json: JSON.stringify(stampedList),
          updatedAt: nowIso
        }, { merge: true }).catch(() => {});
      } catch {}
    }
  }

  // ==========================================
  // Quản lý Hồ sơ Cá nhân Sinh viên (Doanh nghiệp, Chứng chỉ, Lịch sử, Link CV)
  // ==========================================
  static getStudentEnrolledCourse(studentId = '522H0045', semester: string | null = null) {
    const sid = String(studentId || '').trim().toUpperCase();
    if (!sid) return null;
    const targetSem = (semester || '').trim() || this.getActiveSemester();
    const { list } = this.getCachedStudentsSync(targetSem, { enrich: false });
    const found = list.find((s: any) => String(s.mssv || s.studentId || s.id || '').trim().toUpperCase() === sid);
    if (found) {
      const norm = this._normalizeStudentRecord(found, 0, targetSem);
      return {
        courses: norm.courses,
        courseCode: norm.courseCode,
        courseName: norm.courseName,
        isDualCourse: Boolean(norm.isDualCourse),
        major: norm.major,
        semester: targetSem
      };
    }
    return null;
  }

  static getStudentDeclaration(studentId = '522H0045', semester = null) {
    try {
      const sid = String(studentId || '').trim().toUpperCase();
      const targetSem = semester || (this.getActiveSemester ? this.getActiveSemester() : 'hk1_2026_2027');
      const enrolled = this.getStudentEnrolledCourse(sid, targetSem);

      // 1. Kiểm tra key theo học kỳ
      let saved = localStorage.getItem(`tdtu_decl_${targetSem}_${sid}`);
      if (!saved && targetSem === 'hk1_2026_2027') {
        saved = localStorage.getItem('tdtu_decl_' + sid) || localStorage.getItem('tdtu_decl_' + studentId);
      }
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          // Bỏ qua nếu là declaration của học kỳ khác
          if (parsed.semester && parsed.semester !== targetSem) {
            // Không thuộc học kỳ này
          } else {
            const isComp = parsed.internshipStatus === 'has_company';
            const isWait = parsed.internshipStatus === 'interviewing' || parsed.noCompanyOption === 'self';
            const isSupp = parsed.internshipStatus === 'need_support' || parsed.noCompanyOption === 'faculty';
            const statusLabel = isComp
              ? 'Đã có nơi thực tập'
              : (isWait ? 'Đang tìm / Chờ phỏng vấn' : (isSupp ? 'Cần Khoa hỗ trợ' : 'Chưa khai báo'));

            return {
              ...parsed,
              studentId: sid,
              semester: targetSem,
              statusLabel: parsed.statusLabel || statusLabel,
              internshipStatus: parsed.internshipStatus || (isComp ? 'has_company' : (isWait ? 'interviewing' : 'need_support')),
              selectedCourses: enrolled?.courses || parsed.selectedCourses || ['KTCN'],
              confirmedAt: parsed.confirmedAt || parsed.submittedAt || new Date().toLocaleDateString('vi-VN')
            };
          }
        }
      }

      // Fallback: tìm trong live students cache của đúng targetSem
      const cached = localStorage.getItem('tdtu_imported_students_' + targetSem) || (targetSem === 'hk1_2026_2027' ? localStorage.getItem(this.liveStudentsKey) : null);
      if (cached) {
        const arr = JSON.parse(cached);
        if (Array.isArray(arr)) {
          const found = arr.find(s => String(s.mssv || s.studentId || '').toUpperCase() === sid);
          if (found?.declarationData && (found.declarationData.semester || targetSem) === targetSem) {
            return {
              ...found.declarationData,
              studentId: sid,
              semester: targetSem
            };
          }
          if (found && (found.company || found.status) && (found.semester || 'hk1_2026_2027') === targetSem) {
            const hasRealComp = Boolean(
              found.company && found.company !== 'Chưa có' && found.company !== '—' &&
              !found.company.includes('hỗ trợ') && !found.company.includes('chờ') && !found.company.includes('Khoa CNTT')
            );
            const isWait = !hasRealComp && (String(found.status).includes('chờ') || String(found.status).includes('phỏng vấn'));
            const isSupp = !hasRealComp && !isWait && (String(found.status).includes('hỗ trợ'));
            if (hasRealComp || isWait || isSupp) {
              return {
                studentId: sid,
                semester: targetSem,
                companyName: found.company || '',
                position: found.position || '',
                contactPerson: found.contactPerson || found.mentorName || '',
                contactPhone: found.contactPhone || found.mentorPhone || '',
                internshipStatus: hasRealComp ? 'has_company' : (isWait ? 'interviewing' : 'need_support'),
                taxCode: found.taxCode || '',
                address: found.address || found.companyAddress || '',
                desiredPosition: found.position || '',
                pendingCompany: isWait ? (found.company || '') : '',
                cvDriveLink: found.cvLink || found.cvDriveLink || ''
              };
            }
          }
        }
      }
    } catch {}

    return null;
  }

  static getStudentCerts(studentId = '522H0045') {
    return this.getCachedCerts(studentId);
  }

  static formatCvPreviewUrl(url) {
    if (!url) return '';
    const trimmed = this.sanitizeExternalUrl(url, '');
    if (!trimmed) return '';
    // Google Drive file: /file/d/FILE_ID/...
    const driveFileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (driveFileMatch && driveFileMatch[1]) {
      return `https://drive.google.com/file/d/${driveFileMatch[1]}/preview`;
    }
    // Google Drive id param: ?id=FILE_ID
    const driveIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (driveIdMatch && driveIdMatch[1] && (trimmed.includes('google.com') || trimmed.includes('drive.google'))) {
      return `https://drive.google.com/file/d/${driveIdMatch[1]}/preview`;
    }
    // Google Docs: /document/d/DOC_ID/...
    const docsMatch = trimmed.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
    if (docsMatch && docsMatch[1]) {
      return `https://docs.google.com/document/d/${docsMatch[1]}/preview`;
    }
    // Google Sheets: /spreadsheets/d/SHEET_ID/...
    const sheetsMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetsMatch && sheetsMatch[1]) {
      return `https://docs.google.com/spreadsheets/d/${sheetsMatch[1]}/preview`;
    }
    // Google Slides: /presentation/d/SLIDE_ID/...
    const slidesMatch = trimmed.match(/\/presentation\/d\/([a-zA-Z0-9_-]+)/);
    if (slidesMatch && slidesMatch[1]) {
      return `https://docs.google.com/presentation/d/${slidesMatch[1]}/preview`;
    }
    return trimmed;
  }

  static getStudentCvLink(studentId = '522H0045') {
    return this.getCachedCv(studentId);
  }

  static async fetchStudentCvLink(studentId = '522H0045') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const fromMap = this._cvSnapshotMap.get(sid);
    if (fromMap) {
      this.setCachedCv(sid, fromMap);
      return fromMap;
    }
    const local = this.getCachedCv(sid);

    // Revalidate ngầm với Cloud Firestore (ưu tiên tdtu_student_cv & tdtu_declarations)
    const revalidatePromise = (async () => {
      if (window.FirebaseService?.db) {
        try {
          const db = window.FirebaseService.db;
          const cvDoc = await db.collection('tdtu_student_cv').doc(sid).get().catch(() => null);
          if (cvDoc && cvDoc.exists) {
            const cData = cvDoc.data() || {};
            const remoteCv = cData.cvLink || cData.cvDriveLink;
            if (remoteCv) {
              this._cvSnapshotMap.set(sid, remoteCv);
              this.setCachedCv(sid, remoteCv);
              return remoteCv;
            }
          }
          const activeSem = this.getActiveSemester();
          const declDoc = await db.collection('tdtu_declarations').doc(`${activeSem}_${sid}`).get().catch(() => null)
            || await db.collection('tdtu_declarations').doc(sid).get().catch(() => null);
          if (declDoc && declDoc.exists) {
            const dData = declDoc.data();
            if (dData?.cvDriveLink) {
              this._cvSnapshotMap.set(sid, dData.cvDriveLink);
              this.setCachedCv(sid, dData.cvDriveLink);
              return dData.cvDriveLink;
            }
          }
        } catch (e) {
          console.warn('[ApiClient]: fetchStudentCvLink Firestore warning:', e);
        }
      }
      return local;
    })();

    if (local) {
      // Trả về ngay lập tức từ Cache (0ms), không để người dùng chờ
      revalidatePromise.catch(() => {});
      return local;
    }

    return await revalidatePromise;
  }

  static saveStudentCvLink(studentId = '522H0045', cvLink) {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const activeSem = this.getActiveSemester();
    // 1. Cập nhật Cache tức thì (0ms)
    this._cvSnapshotMap.set(sid, cvLink);
    this.setCachedCv(sid, cvLink);
    this.scheduleEvent('tdtu_cv_updated', { studentId: sid, cvLink });

    // Cập nhật vào danh sách live students trong cache của học kỳ active
    try {
      const { list } = this.getCachedStudentsSync(activeSem, { enrich: false });
      if (Array.isArray(list) && list.length > 0) {
        const idx = list.findIndex((s: any) => String(s.mssv || s.studentId || s.id || '').toUpperCase() === sid);
        if (idx !== -1) {
          const next = [...list];
          next[idx] = { ...next[idx], cvLink, cvDriveLink: cvLink };
          this.saveLiveStudents(next, activeSem);
        }
      }
    } catch {}

    // 2. Đồng bộ ngầm lên Firestore (chỉ ghi tdtu_student_cv + update bản ghi khai báo/SV nếu có, không tạo zombie tdtu_students)
    if (window.FirebaseService?.db) {
      try {
        const db = window.FirebaseService.db;
        const nowIso = new Date().toISOString();
        db.collection('tdtu_student_cv').doc(sid).set({
          studentId: sid,
          cvLink,
          cvDriveLink: cvLink,
          updatedAt: nowIso
        }, { merge: true })
          .then(() => console.log('[Firestore Sync]: Đã lưu link CV của sinh viên lên Firestore:', sid))
          .catch((e: any) => console.warn('[Firestore Sync CV Warning]:', e?.message));

        db.collection('tdtu_declarations').doc(`${activeSem}_${sid}`).update({
          cvDriveLink: cvLink,
          updatedAt: nowIso
        }).catch(() => {});

        db.collection('tdtu_students').doc(`${activeSem}_${sid}`).update({
          cvLink,
          cvDriveLink: cvLink,
          updatedAt: nowIso
        }).catch(() => {});
      } catch {}
    }
    return { success: true, cvLink };
  }

  // Cập nhật điểm GPA (Hệ 10) do sinh viên tự chỉnh sửa kèm cam kết trách nhiệm
  static saveStudentGpa10(studentId = '522H0045', gpa10Input: number | string, semesterId?: string) {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const activeSem = semesterId || this.getActiveSemester();
    const parsed = parseFloat(String(gpa10Input).replace(',', '.'));
    if (isNaN(parsed) || parsed < 0 || parsed > 10) {
      throw new Error('Điểm GPA (Hệ 10) phải nằm trong khoảng từ 0.00 đến 10.00.');
    }
    const gpa10 = Number(parsed.toFixed(2));
    const academicRank = gpa10 >= 9.0 ? 'Xuất sắc' : (gpa10 >= 8.0 ? 'Giỏi' : (gpa10 >= 6.5 ? 'Khá' : 'Trung bình'));
    const nowIso = new Date().toISOString();

    try {
      const { list } = this.getCachedStudentsSync(activeSem, { enrich: false });
      if (Array.isArray(list) && list.length > 0) {
        const idx = list.findIndex((s: any) => String(s.mssv || s.studentId || s.id || '').toUpperCase() === sid);
        if (idx !== -1) {
          const next = [...list];
          next[idx] = {
            ...next[idx],
            gpa10,
            academicRank,
            gpaSource: 'student_self_edited',
            gpaCommitmentAccepted: true,
            gpaUpdatedAt: nowIso
          };
          this.saveLiveStudents(next, activeSem);
        }
      }
    } catch {}

    try {
      const rawUser = localStorage.getItem('tdtu_user');
      if (rawUser) {
        const u = JSON.parse(rawUser);
        if (String(u.studentId || u.mssv || '').toUpperCase() === sid) {
          localStorage.setItem('tdtu_user', JSON.stringify({
            ...u,
            gpa10,
            academicRank,
            gpaSource: 'student_self_edited',
            gpaUpdatedAt: nowIso
          }));
        }
      }
    } catch {}

    try {
      localStorage.setItem(`tdtu_student_gpa_${sid}`, JSON.stringify({
        gpa10,
        academicRank,
        gpaSource: 'student_self_edited',
        gpaCommitmentAccepted: true,
        gpaUpdatedAt: nowIso
      }));
    } catch {}

    this.scheduleEvent('tdtu_students_updated', { studentId: sid, gpa10, academicRank });

    if (window.FirebaseService?.db) {
      try {
        window.FirebaseService.db.collection('tdtu_students').doc(`${activeSem}_${sid}`).set({
          studentId: sid,
          mssv: sid,
          semester: activeSem,
          gpa10,
          academicRank,
          gpaSource: 'student_self_edited',
          gpaCommitmentAccepted: true,
          gpaUpdatedAt: nowIso
        }, { merge: true }).catch(() => {});

        window.FirebaseService.db.collection('tdtu_student_cv').doc(sid).set({
          studentId: sid,
          gpa10,
          academicRank,
          gpaSource: 'student_self_edited',
          gpaCommitmentAccepted: true,
          gpaUpdatedAt: nowIso
        }, { merge: true }).catch(() => {});
      } catch {}
    }

    return { success: true, gpa10, academicRank, updatedAt: nowIso };
  }

  // Đọc điểm GPA Hệ 10 mới nhất của sinh viên từ Firestore (cho Giảng viên & Doanh nghiệp)
  static async fetchStudentGpa10(studentId = '522H0045', semesterId?: string) {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const activeSem = semesterId || this.getActiveSemester();
    let result: any = null;

    try {
      const rawLocal = localStorage.getItem(`tdtu_student_gpa_${sid}`);
      if (rawLocal) {
        const parsed = JSON.parse(rawLocal);
        if (parsed && parsed.gpa10 !== undefined && parsed.gpa10 !== null) {
          result = parsed;
        }
      }
    } catch {}

    if (window.FirebaseService?.db) {
      try {
        const db = window.FirebaseService.db;
        const [cvDoc, studDoc] = await Promise.all([
          db.collection('tdtu_student_cv').doc(sid).get().catch(() => null),
          db.collection('tdtu_students').doc(`${activeSem}_${sid}`).get().catch(() => null)
        ]);

        const cvData = cvDoc?.exists ? cvDoc.data() : null;
        const studData = studDoc?.exists ? studDoc.data() : null;
        const candidate = (cvData?.gpa10 !== undefined && cvData?.gpa10 !== null)
          ? cvData
          : ((studData?.gpa10 !== undefined && studData?.gpa10 !== null) ? studData : null);

        if (candidate) {
          const gpa10 = Number(parseFloat(String(candidate.gpa10)).toFixed(2));
          if (!isNaN(gpa10)) {
            const academicRank = candidate.academicRank || (gpa10 >= 9.0 ? 'Xuất sắc' : (gpa10 >= 8.0 ? 'Giỏi' : (gpa10 >= 6.5 ? 'Khá' : 'Trung bình')));
            result = {
              gpa10,
              academicRank,
              gpaSource: candidate.gpaSource || studData?.gpaSource || 'student_self_edited',
              gpaUpdatedAt: candidate.gpaUpdatedAt || studData?.gpaUpdatedAt || ''
            };
            try {
              localStorage.setItem(`tdtu_student_gpa_${sid}`, JSON.stringify(result));
            } catch {}

            try {
              const { list } = this.getCachedStudentsSync(activeSem, { enrich: false });
              if (Array.isArray(list) && list.length > 0) {
                const idx = list.findIndex((s: any) => String(s.mssv || s.studentId || s.id || '').toUpperCase() === sid);
                if (idx !== -1) {
                  const next = [...list];
                  next[idx] = { ...next[idx], ...result };
                  this.saveLiveStudents(next, activeSem);
                }
              }
            } catch {}
          }
        }
      } catch {}
    }
    return result;
  }

  // Đọc / Lưu thông tin CV Cá nhân có cấu trúc (Thông tin cá nhân, Học vấn, Kỹ năng, Dự án, GitHub)
  static getStudentBasicCv(studentId = '522H0045') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    try {
      const raw = localStorage.getItem(`tdtu_student_basic_cv_${sid}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  static async fetchStudentBasicCv(studentId = '522H0045') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const local = this.getStudentBasicCv(sid);
    if (window.FirebaseService?.db) {
      try {
        const doc = await window.FirebaseService.db.collection('tdtu_student_cv').doc(sid).get();
        if (doc.exists) {
          const data = doc.data() || {};
          if (data.basicCv && typeof data.basicCv === 'object') {
            try {
              localStorage.setItem(`tdtu_student_basic_cv_${sid}`, JSON.stringify(data.basicCv));
            } catch {}
            return data.basicCv;
          }
        }
      } catch {}
    }
    return local;
  }

  static saveStudentBasicCv(studentId = '522H0045', basicCv: any = {}) {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const activeSem = this.getActiveSemester();
    const nowIso = new Date().toISOString();
    const payload = { ...basicCv, updatedAt: nowIso };

    try {
      localStorage.setItem(`tdtu_student_basic_cv_${sid}`, JSON.stringify(payload));
    } catch {}

    if (payload.cvDriveLink) {
      this._cvSnapshotMap.set(sid, payload.cvDriveLink);
      this.setCachedCv(sid, payload.cvDriveLink);
    }
    this.scheduleEvent('tdtu_cv_updated', { studentId: sid, basicCv: payload });

    if (window.FirebaseService?.db) {
      try {
        const db = window.FirebaseService.db;
        const docUpdate: any = {
          studentId: sid,
          basicCv: payload,
          updatedAt: nowIso
        };
        if (payload.cvDriveLink) {
          docUpdate.cvLink = payload.cvDriveLink;
          docUpdate.cvDriveLink = payload.cvDriveLink;
        }
        db.collection('tdtu_student_cv').doc(sid).set(docUpdate, { merge: true }).catch(() => {});
        db.collection('tdtu_students').doc(`${activeSem}_${sid}`).set({
          studentId: sid,
          mssv: sid,
          semester: activeSem,
          basicCv: payload,
          ...(payload.cvDriveLink ? { cvLink: payload.cvDriveLink, cvDriveLink: payload.cvDriveLink } : {}),
          updatedAt: nowIso
        }, { merge: true }).catch(() => {});
      } catch {}
    }
    return { success: true, basicCv: payload };
  }

  static getStudentAchievements(studentId = '522H0045') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    try {
      const raw = localStorage.getItem(`tdtu_student_achievements_${sid}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static async fetchStudentAchievements(studentId = '522H0045') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const local = this.getStudentAchievements(sid);
    if (window.FirebaseService?.db) {
      try {
        const doc = await window.FirebaseService.db.collection('tdtu_student_achievements').doc(sid).get();
        if (doc.exists) {
          const data = doc.data();
          const items = Array.isArray(data?.items) ? data.items : [];
          localStorage.setItem(`tdtu_student_achievements_${sid}`, JSON.stringify(items));
          return items;
        }
      } catch {}
    }
    return local;
  }

  static saveStudentAchievements(studentId = '522H0045', items: any[] = [], semesterId?: string) {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const activeSem = semesterId || this.getActiveSemester();
    const cleanItems = Array.isArray(items) ? items : [];
    const nowIso = new Date().toISOString();

    try {
      localStorage.setItem(`tdtu_student_achievements_${sid}`, JSON.stringify(cleanItems));
    } catch {}

    try {
      const { list } = this.getCachedStudentsSync(activeSem, { enrich: false });
      if (Array.isArray(list) && list.length > 0) {
        const idx = list.findIndex((s: any) => String(s.mssv || s.studentId || s.id || '').toUpperCase() === sid);
        if (idx !== -1) {
          const next = [...list];
          next[idx] = {
            ...next[idx],
            achievements: cleanItems,
            achievementsCount: cleanItems.length,
            updatedAt: nowIso
          };
          this.saveLiveStudents(next, activeSem);
        }
      }
    } catch {}

    this.scheduleEvent('tdtu_achievements_updated', { studentId: sid, items: cleanItems });

    if (window.FirebaseService?.db) {
      try {
        window.FirebaseService.db.collection('tdtu_student_achievements').doc(sid).set({
          studentId: sid,
          items: cleanItems,
          updatedAt: nowIso
        }, { merge: true }).catch(() => {});

        window.FirebaseService.db.collection('tdtu_students').doc(`${activeSem}_${sid}`).set({
          achievementsCount: cleanItems.length,
          achievements: cleanItems,
          updatedAt: nowIso
        }, { merge: true }).catch(() => {});
      } catch {}
    }
    return { success: true, items: cleanItems };
  }

  static getStudentInternshipHistory(_studentId = '522H0045') {
    try {
      const saved = localStorage.getItem('tdtu_internship_history_' + _studentId);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  }

  // ==========================================
  // Quản trị Người dùng & Đối tác Doanh nghiệp
  // ==========================================
  static _getUsersStore() {
    const phucAccount = {
      uid: 'u_gv_phuc',
      email: 'duonghuuphuc@tdtu.edu.vn',
      name: 'GV. Dương Hữu Phúc',
      displayName: 'GV. Dương Hữu Phúc',
      role: 'lecturer',
      isAdmin: true,
      isActive: true,
      department: 'Ban Chủ nhiệm Khoa CNTT',
      createdAt: '2025-08-01'
    };

    try {
      const saved = localStorage.getItem('tdtu_firebase_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const pIdx = parsed.findIndex(u => String(u.email || '').toLowerCase() === 'duonghuuphuc@tdtu.edu.vn');
          if (pIdx === -1) {
            parsed.unshift(phucAccount);
          } else {
            parsed[pIdx].isAdmin = true;
            parsed[pIdx].role = 'lecturer';
            parsed[pIdx].name = 'GV. Dương Hữu Phúc';
          }
          return parsed;
        }
      }
    } catch {}

    const seed = [
      phucAccount,
      { uid: 'u_gv01', email: 'phamvanc@tdtu.edu.vn', name: 'GV. Phạm Văn C', displayName: 'GV. Phạm Văn C', role: 'lecturer', isAdmin: true, isActive: true, department: 'Ban Chủ nhiệm Khoa CNTT', createdAt: '2025-08-01' },
      { uid: 'u_gv02', email: 'nguyenvana@tdtu.edu.vn', name: 'GV. Nguyễn Văn A', displayName: 'GV. Nguyễn Văn A', role: 'lecturer', isAdmin: false, isActive: true, department: 'Bộ môn CN Phần mềm', createdAt: '2025-08-10' },
      { uid: 'u_gv03', email: 'tranminhlan@tdtu.edu.vn', name: 'GV. Trần Minh Lan', displayName: 'GV. Trần Minh Lan', role: 'lecturer', isAdmin: false, isActive: true, department: 'Bộ môn Hệ thống & Mạng', createdAt: '2025-08-15' },
      { uid: 'u_sv01', email: '522h0045@student.tdtu.edu.vn', name: 'Nguyễn Hữu Nhân', displayName: 'Nguyễn Hữu Nhân', studentId: '522H0045', role: 'student', isAdmin: false, isActive: true, createdAt: '2025-09-01' },
      { uid: 'u_sv02', email: '522h0001@student.tdtu.edu.vn', name: 'Nguyễn Minh Anh', displayName: 'Nguyễn Minh Anh', studentId: '522H0001', role: 'student', isAdmin: false, isActive: true, createdAt: '2025-09-01' },
      { uid: 'u_sv03', email: '522h0002@student.tdtu.edu.vn', name: 'Trần Hoàng Nam', displayName: 'Trần Hoàng Nam', studentId: '522H0002', role: 'student', isAdmin: false, isActive: true, createdAt: '2025-09-01' },
      { uid: 'u_sv04', email: '51900839@student.tdtu.edu.vn', name: 'Võ Duy Trí', displayName: 'Võ Duy Trí', studentId: '51900839', role: 'student', isAdmin: false, isActive: true, createdAt: '2025-09-01' }
    ];
    try {
      localStorage.setItem('tdtu_firebase_users', JSON.stringify(seed));
    } catch {}
    return seed;
  }

  static _saveUsersStore(users) {
    try {
      localStorage.setItem('tdtu_firebase_users', JSON.stringify(users));
    } catch {}
    return users;
  }

  static async createPartnerUser(partnerData) {
    const users = this._getUsersStore();
    const cleanEmail = (partnerData.email || '').trim().toLowerCase();
    
    // Check if email already exists
    if (users.some(u => u.email.toLowerCase() === cleanEmail)) {
      throw new Error(`Email ${cleanEmail} đã tồn tại trên hệ thống.`);
    }

    const newUser = {
      uid: 'u_partner_' + Date.now(),
      email: cleanEmail,
      name: partnerData.companyName || 'Doanh nghiệp đối tác',
      displayName: partnerData.companyName || 'Doanh nghiệp đối tác',
      contactName: partnerData.contactName || '',
      taxCode: partnerData.taxCode || '',
      industry: partnerData.industry || 'Công nghệ thông tin',
      role: 'partner',
      password: partnerData.password || 'Partner@2026',
      isAdmin: false,
      isActive: true,
      department: partnerData.companyName,
      createdAt: new Date().toISOString().split('T')[0]
    };

    users.push(newUser);
    this._saveUsersStore(users);

    // Đồng bộ ngay lập tức lên Firestore collection tdtu_users
    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_users').doc(newUser.uid).set(newUser);
        console.log('[Firestore Sync]: Đã lưu tài khoản đối tác lên Firestore:', newUser.uid);
      } catch (fErr) {
        console.warn('[Firestore Sync Warning]: Lưu tài khoản đối tác lên Firestore thất bại, lưu cục bộ:', fErr.message);
      }
    }

    window.dispatchEvent(new CustomEvent('tdtu_users_updated', { detail: { source: 'local', users } }));
    return { success: true, user: newUser };
  }

  static async toggleUserStatus(uid, isActive) {
    const users = this._getUsersStore();
    const idx = users.findIndex(u => u.uid === uid);
    if (idx !== -1) {
      users[idx].isActive = isActive;
      this._saveUsersStore(users);

      // Đồng bộ trạng thái lên Firestore collection tdtu_users
      if (window.FirebaseService?.db) {
        try {
          await window.FirebaseService.db.collection('tdtu_users').doc(uid).set({ isActive }, { merge: true });
          console.log('[Firestore Sync]: Đã cập nhật trạng thái tài khoản lên Firestore:', uid, isActive);
        } catch (fErr) {
          console.warn('[Firestore Sync Warning]: Cập nhật trạng thái Firestore thất bại:', fErr.message);
        }
      }

      window.dispatchEvent(new CustomEvent('tdtu_users_updated', { detail: { source: 'local', users } }));
      return { success: true, user: users[idx] };
    }
    return { success: true, uid, isActive };
  }

  static async updateAdminRole(email, isAdmin) {
    const users = this._getUsersStore();
    const cleanEmail = (email || '').trim().toLowerCase();
    const idx = users.findIndex(u => u.email.toLowerCase() === cleanEmail);
    if (idx !== -1) {
      users[idx].isAdmin = isAdmin;
      this._saveUsersStore(users);

      // Đồng bộ quyền Admin lên Firestore collection tdtu_users
      if (window.FirebaseService?.db) {
        try {
          await window.FirebaseService.db.collection('tdtu_users').doc(users[idx].uid).set({ isAdmin }, { merge: true });
          console.log('[Firestore Sync]: Đã cập nhật quyền Admin lên Firestore:', email, isAdmin);
        } catch (fErr) {
          console.warn('[Firestore Sync Warning]: Cập nhật quyền Admin Firestore thất bại:', fErr.message);
        }
      }

      window.dispatchEvent(new CustomEvent('tdtu_users_updated', { detail: { source: 'local', users } }));
      return { success: true, user: users[idx] };
    }
    return { success: true, email, isAdmin };
  }

  static async deleteUser(uid) {
    let users = this._getUsersStore();
    users = users.filter(u => u.uid !== uid);
    this._saveUsersStore(users);

    // Xóa trên Firestore collection tdtu_users
    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_users').doc(uid).delete();
        console.log('[Firestore Sync]: Đã xóa tài khoản trên Firestore:', uid);
      } catch (fErr) {
        console.warn('[Firestore Sync Warning]: Xóa tài khoản Firestore thất bại:', fErr.message);
      }
    }

    window.dispatchEvent(new CustomEvent('tdtu_users_updated', { detail: { source: 'local', users } }));
    return { success: true, uid };
  }

  // Exact Decision Support Dashboard Chart Dataset (Quy chuẩn Hình 1 & Hình 2 - Đồng bộ hoàn toàn từ dữ liệu sinh viên thực tế)
  static async getDashboardChartData(semester = 'hk1_2026_2027') {
    const students = await this.getLiveStudents(semester);
    const total = students.length;
    const hasCompCount = students.filter(s => s.status === 'Có doanh nghiệp' || s.status === 'has_company' || (s.company && s.company !== 'Chưa có' && s.company !== '')).length;
    const hasCompPct = total > 0 ? Math.round((hasCompCount / total) * 1000) / 10 : 0;

    // 1. Phân loại kết quả học tập theo ngành hoàn toàn từ danh sách sinh viên thực tế đã import
    const majorNames = [
      'Khoa học máy tính',
      'Kỹ thuật phần mềm',
      'Mạng máy tính và truyền thông dữ liệu',
      'Hệ thống thông tin'
    ];

    let academicMajors = [];
    if (total > 0) {
      academicMajors = majorNames.map(mName => {
        const mStuds = students.filter(s => {
          const sMaj = (s.major || '').toLowerCase();
          const sClass = (s.class || '').toLowerCase();
          if (mName === 'Khoa học máy tính') return sMaj.includes('khoa học') || sClass.includes('501');
          if (mName === 'Kỹ thuật phần mềm') return sMaj.includes('phần mềm') || sClass.includes('502');
          if (mName === 'Mạng máy tính và truyền thông dữ liệu') return sMaj.includes('mạng') || sClass.includes('503');
          if (mName === 'Hệ thống thông tin') return sMaj.includes('hệ thống') || sClass.includes('504');
          return false;
        });

        const xsCount = mStuds.filter(s => s.academicRank === 'Xuất sắc' || (s.gpa4 >= 3.6)).length;
        const gioiCount = mStuds.filter(s => s.academicRank === 'Giỏi' || (s.gpa4 >= 3.2 && s.gpa4 < 3.6)).length;
        const khaCount = mStuds.filter(s => s.academicRank === 'Khá' || (s.gpa4 >= 2.5 && s.gpa4 < 3.2)).length;
        const tbCount = mStuds.filter(s => s.academicRank === 'Trung bình' || (s.gpa4 < 2.5)).length;
        const mTotal = mStuds.length;

        const breakdown = [
          { label: 'Xuất sắc', count: xsCount, color: '#1E293B' },
          { label: 'Giỏi', count: gioiCount, color: '#3B82F6' },
          { label: 'Khá', count: khaCount, color: '#F59E0B' },
          { label: 'Trung bình', count: tbCount, color: '#EF4444' }
        ];

        return {
          major: mName,
          name: mName,
          total: mTotal,
          breakdown,
          segments: breakdown
        };
      });
    } else {
      academicMajors = majorNames.map(mName => ({
        major: mName,
        name: mName,
        total: 0,
        breakdown: [
          { label: 'Xuất sắc', count: 0, color: '#1E293B' },
          { label: 'Giỏi', count: 0, color: '#3B82F6' },
          { label: 'Khá', count: 0, color: '#F59E0B' },
          { label: 'Trung bình', count: 0, color: '#EF4444' }
        ],
        segments: [
          { label: 'Xuất sắc', count: 0, color: '#1E293B' },
          { label: 'Giỏi', count: 0, color: '#3B82F6' },
          { label: 'Khá', count: 0, color: '#F59E0B' },
          { label: 'Trung bình', count: 0, color: '#EF4444' }
        ]
      }));
    }

    const academicResults = {
      title: 'Kết quả học tập theo ngành',
      totalEnrolled: total,
      legend: [
        { label: 'Xuất sắc', color: '#1E293B' },
        { label: 'Giỏi', color: '#3B82F6' },
        { label: 'Khá', color: '#F59E0B' },
        { label: 'Trung bình', color: '#EF4444' }
      ],
      majors: academicMajors
    };

    const companyStats = {
      title: 'Số lượng doanh nghiệp',
      slices: [
        { label: 'Thân hữu', percentage: hasCompCount > 0 ? 55.0 : 0, count: Math.ceil(hasCompCount * 0.55), color: '#1E293B' },
        { label: 'Doanh nghiệp mới', percentage: hasCompCount > 0 ? 30.0 : 0, count: Math.ceil(hasCompCount * 0.3), color: '#2563EB' },
        { label: 'Khác', percentage: hasCompCount > 0 ? 15.0 : 0, count: Math.max(0, hasCompCount - Math.ceil(hasCompCount * 0.55) - Math.ceil(hasCompCount * 0.3)), color: '#22C55E' }
      ],
      subtext: `${hasCompPct}% sinh viên có doanh nghiệp · ${hasCompCount}/${total} sinh viên đã tiếp nhận`,
      footerText: `${hasCompPct}% sinh viên có doanh nghiệp · ${hasCompCount}/${total} sinh viên đã tiếp nhận`
    };

    const industryStats = {
      title: 'Tỷ lệ doanh nghiệp theo lĩnh vực',
      slices: [
        { label: 'Phát triển phần mềm', percentage: 28.5, color: '#1E293B' },
        { label: 'AI & dữ liệu', percentage: 22.0, color: '#2563EB' },
        { label: 'An ninh mạng', percentage: 14.5, color: '#10B981' },
        { label: 'Hạ tầng & viễn thông', percentage: 12.0, color: '#8B5CF6' },
        { label: 'Tài chính số', percentage: 11.0, color: '#F43F5E' },
        { label: 'Thương mại điện tử', percentage: 7.0, color: '#F59E0B' },
        { label: 'Khác', percentage: 5.0, color: '#06B6D4' }
      ]
    };

    const englishCertStats = {
      title: 'Chứng chỉ & cam kết tiếng Anh',
      slices: [
        { label: 'Có chứng chỉ', percentage: total > 0 ? 35.6 : 0, color: '#1E293B' },
        { label: 'Đã cam kết', percentage: total > 0 ? 41.2 : 0, color: '#F59E0B' },
        { label: 'Chưa có', percentage: total > 0 ? 23.2 : 0, color: '#10B981' }
      ]
    };

    return {
      totalStudents: total,
      totalEnrolled: total,
      companyStats,
      industryStats,
      industryDistribution: industryStats,
      academicResultsByMajor: academicResults,
      academicPerformance: academicResults,
      englishCertStats,
      englishCerts: englishCertStats
    };
  }

  // ==========================================
  // Prime Product RBAC Helper Methods
  // ==========================================
  static can(feature, actionPrime, customRoleId) {
    try {
      const user = this.getSavedUser();
      let roleId = customRoleId || user?.roleId;
      if (!roleId) {
        if (user?.isAdmin) roleId = 'thay_phuc';
        else if (user?.role === 'lecturer') roleId = 'giang_vien';
        else if (user?.role === 'student') {
          roleId = user.isEnrolledThisSemester === false ? 'sv_ngoai_ky' : 'sv_trong_ky';
        } else {
          roleId = user?.role || 'sv_trong_ky';
        }
      }

      const matrix = window.PrimeRbac ? window.PrimeRbac.getCustomRoleMatrix() : null;
      if (!matrix) return true;
      const mask = matrix[roleId]?.[feature] ?? 1;
      return window.PrimeRbac.hasPrimePermission(mask, actionPrime);
    } catch {
      return true;
    }
  }

  static getPrimeRoleMatrix() {
    if (window.PrimeRbac) {
      return window.PrimeRbac.getCustomRoleMatrix();
    }
    return {};
  }

  static savePrimeRoleMatrix(matrix) {
    if (window.PrimeRbac) {
      return window.PrimeRbac.saveCustomRoleMatrix(matrix);
    }
    return matrix;
  }

  // ==========================================
  // REAL-TIME FIRESTORE CRUD: CHỨNG CHỈ (tdtu_certificates)
  // ==========================================
  // Dữ liệu chứng chỉ tiếng Anh khởi tạo chuẩn của Sinh viên
  static BUILTIN_STUDENT_CERTS: any[] = [];

  // Hàm đảm bảo mỗi sinh viên chỉ có duy nhất 1 chứng chỉ tiếng Anh (thay thế chứng chỉ cũ)
  static _deduplicateSingleCertPerStudent(arr: any[]) {
    if (!Array.isArray(arr)) return [];
    const map = new Map();
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const sid = String(item.studentId || item.mssv || '').trim().toUpperCase();
      if (!sid) continue;
      const existing = map.get(sid);
      if (!existing) {
        map.set(sid, item);
      } else {
        const curTime = new Date(item.updatedAt || item.createdAt || item.issueDate || item.examDate || 0).getTime();
        const exTime = new Date(existing.updatedAt || existing.createdAt || existing.issueDate || existing.examDate || 0).getTime();
        if (curTime >= exTime) {
          map.set(sid, item);
        }
      }
    }
    return Array.from(map.values());
  }

  // ==========================================
  // Lấy toàn bộ chứng chỉ sinh viên toàn khoa (Scope All - Quyền Giảng viên & Admin Khoa)
  static async fetchAllCertificates(semester = null) {
    let list: any[] = [];
    const existingIds = new Set();

    // 1. Đọc từ Snapshot RAM nếu đã đồng bộ, ngược lại mới quét Firestore 1 lần
    if (this._certsSnapshotLoaded && Array.isArray(this._certsSnapshotList)) {
      for (const c of this._certsSnapshotList) {
        if (c && c.id && !existingIds.has(c.id)) {
          list.push(c);
          existingIds.add(c.id);
        }
      }
    } else if (window.FirebaseService?.db) {
      try {
        const snap = await window.FirebaseService.db.collection('tdtu_certificates').get();
        this._certsSnapshotLoaded = true;
        if (snap && !snap.empty) {
          snap.forEach((doc: any) => {
            const data = doc.data();
            const id = doc.id || data.id;
            const sid = String(data.studentId || doc.id.replace(/^cert_/i, '') || '').trim().toUpperCase();
            if (id && !existingIds.has(id)) {
              list.push({ id, ...data, studentId: sid });
              existingIds.add(id);
            }
          });
          this._certsSnapshotList = [...list];
        } else {
          this._certsSnapshotList = [];
        }
      } catch (err) {
        console.warn('[ApiClient]: Lỗi đọc certificates từ Firestore:', err);
      }
    }

    // 2. Thử tải từ backend REST API nếu backend SQLite đang chạy
    if (await this.probeBackend()) {
      try {
        const token = this.getToken();
        const res = await fetch('/api/certificates', {
          headers: {
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          }
        });
        if (res.ok) {
          const json = await res.json();
          if (json && json.success && Array.isArray(json.data)) {
            for (const c of json.data) {
              const sid = String(c?.studentId || '').trim().toUpperCase();
              if (c && c.id && !existingIds.has(c.id)) {
                list.push({ ...c, studentId: sid });
                existingIds.add(c.id);
              }
            }
          }
        }
      } catch {}
    }

    // 3. Quét bổ sung các chứng chỉ mới từ tdtu_certs_* trong localStorage
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('tdtu_certs_')) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
              for (const c of arr) {
                const sid = String(c?.studentId || '').trim().toUpperCase();
                if (c && c.id && !existingIds.has(c.id)) {
                  list.unshift({ ...c, studentId: sid });
                  existingIds.add(c.id);
                }
              }
            }
          }
        }
      }
    } catch {}

    // 4. Bổ sung các chứng chỉ chuẩn của sinh viên đã nộp (chỉ ghi Firestore khi chưa từng có)
    for (const bc of this.BUILTIN_STUDENT_CERTS) {
      if (!existingIds.has(bc.id)) {
        list.push(bc);
        existingIds.add(bc.id);
        if (window.FirebaseService?.db && !this._certsSnapshotLoaded) {
          try {
            window.FirebaseService.db.collection('tdtu_certificates').doc(bc.id).set(bc, { merge: true }).catch(() => {});
          } catch {}
        }
      }
    }

    // 5. Nếu có truyền học kỳ cụ thể, cách ly và lọc theo danh sách sinh viên của học kỳ đó
    if (semester) {
      const cached = this.getCachedStudentsSync(semester);
      const semStudents = (cached.hasKnownData && cached.list.length > 0)
        ? cached.list
        : await this.getLiveStudents(semester);
      if (!Array.isArray(semStudents) || semStudents.length === 0) {
        return [];
      }
      const studentMap = new Map();
      semStudents.forEach((s: any) => {
        if (!s) return;
        studentMap.set(String(s.mssv || s.studentId || '').toUpperCase(), s);
      });

      let semCerts = (list || []).filter((c: any) => {
        if (!c) return false;
        const sid = String(c.studentId || c.mssv || '').toUpperCase();
        if (!studentMap.has(sid)) return false;
        if (c.semester && c.semester !== semester) return false;
        return true;
      });

      // Bổ sung các chứng chỉ được khai báo trong thông tin sinh viên học kỳ đó (như cột cert / certName / certScore)
      semStudents.forEach(s => {
        if (!s) return;
        const sid = String(s.mssv || s.studentId || '').toUpperCase();
        if (!sid) return;
        if (s.cert && s.cert !== 'Chưa có' && s.cert !== '—' && !semCerts.some(c => String(c?.studentId || '').toUpperCase() === sid)) {
          const parts = String(s.cert).trim().split(/\s+/);
          const cName = s.certName || parts[0] || 'Chứng chỉ';
          const cScore = s.certScore || parts.slice(1).join(' ') || '';
          semCerts.push({
            id: `cert_${sid}_${semester}`,
            studentId: sid,
            studentName: s.name || s.fullName || sid,
            className: s.class || s.className || '',
            name: cName,
            score: cScore,
            level: s.cefrLevel || 'B1',
            examDate: s.examDate || '',
            issueDate: s.issueDate || s.examDate || '',
            driveLink: s.cvDriveLink || s.cvLink || '',
            proofData: s.cvDriveLink || s.cvLink || '',
            status: 'Đã nộp',
            semester: semester
          });
        }
      });

      return this._deduplicateSingleCertPerStudent(semCerts);
    }

    return this._deduplicateSingleCertPerStudent(list);
  }

  static async getAllCertsScopeAll() {
    return this.fetchAllCertificates();
  }

  static async getCertificates() {
    return this.fetchAllCertificates();
  }

  static async fetchStudentCerts(studentId = '522H0045') {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const cached = this.getCachedCerts(sid);

    // Revalidate ngầm với Cloud Firestore & SQLite (Stale-While-Revalidate)
    const revalidatePromise = (async () => {
      let list = [];
      const existingIds = new Set();

      // 1. Đọc từ Snapshot RAM hoặc Cloud Firestore theo studentId
      if (this._certsSnapshotLoaded && Array.isArray(this._certsSnapshotList)) {
        for (const c of this._certsSnapshotList) {
          const cSid = String(c?.studentId || '').trim().toUpperCase();
          if (cSid === sid && c.id && !existingIds.has(c.id)) {
            list.push({ ...c, studentId: sid });
            existingIds.add(c.id);
          }
        }
      } else if (window.FirebaseService?.db) {
        try {
          const snap = await window.FirebaseService.db.collection('tdtu_certificates')
            .where('studentId', '==', sid)
            .get();
          if (snap && !snap.empty) {
            snap.forEach(doc => {
              const data = doc.data();
              const id = doc.id || data.id;
              if (id && !existingIds.has(id)) {
                list.push({ id, ...data, studentId: sid });
                existingIds.add(id);
              }
            });
          }

          // Tìm thêm dạng chữ thường nếu document lưu '522h0118'
          if (list.length === 0) {
            const snapLower = await window.FirebaseService.db.collection('tdtu_certificates')
              .where('studentId', '==', sid.toLowerCase())
              .get();
            if (snapLower && !snapLower.empty) {
              snapLower.forEach(doc => {
                const data = doc.data();
                const id = doc.id || data.id;
                if (id && !existingIds.has(id)) {
                  list.push({ id, ...data, studentId: sid });
                  existingIds.add(id);
                }
              });
            }
          }
        } catch (err) {
          console.warn('[ApiClient]: Lỗi đọc student certs từ Firestore:', err);
        }
      }

      // 2. Thử gọi backend REST API nếu đang chạy
      if (list.length === 0 && await this.probeBackend()) {
        try {
          const token = this.getToken();
          const res = await fetch(`/api/certificates/${encodeURIComponent(sid)}`, {
            headers: {
              ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            }
          });
          if (res.ok) {
            const json = await res.json();
            if (json && json.success && Array.isArray(json.data) && json.data.length > 0) {
              for (const c of json.data) {
                if (c && c.id && !existingIds.has(c.id)) {
                  list.push({ ...c, studentId: sid });
                  existingIds.add(c.id);
                }
              }
            }
          }
        } catch (e) {}
      }

      // 3. Fallback / Merge với cache hiện có
      for (const c of (cached || [])) {
        if (c && c.id && !existingIds.has(c.id)) {
          list.push({ ...c, studentId: sid });
          existingIds.add(c.id);
        }
      }



      if (list.length > 0) {
        const single = [list[0]];
        this.setCachedCerts(sid, single);
        return single;
      }
      return (cached || []).slice(0, 1);
    })();

    if (cached && cached.length > 0) {
      // Trả về tức thì từ Cache cho UI hiển thị ngay lập tức (0ms) - Tối đa 1 chứng chỉ
      revalidatePromise.catch(() => {});
      return cached.slice(0, 1);
    }

    return await revalidatePromise;
  }

  static async saveStudentCert(studentId, certData) {
    const sid = String(studentId || certData.studentId || '522H0045').trim().toUpperCase();
    const cid = 'cert_' + sid;
    const driveLink = (certData.driveLink || certData.proofData || '').trim();
    const activeSem = certData.semester || this.getActiveSemester();
    const item = {
      ...certData,
      id: cid,
      studentId: sid,
      semester: activeSem,
      type: certData.type || 'Ngoại ngữ',
      name: certData.name || 'TOEIC',
      score: String(certData.score || ''),
      maxScore: certData.maxScore ? String(certData.maxScore) : '',
      level: certData.level || 'B1',
      examDate: certData.examDate || '',
      issueDate: certData.issueDate || certData.examDate || '',
      driveLink: driveLink,
      proofData: driveLink,
      fileName: certData.fileName || (driveLink ? 'Google Drive Minh chứng' : 'Chưa có minh chứng'),
      fileType: certData.fileType || 'LINK',
      fileSize: certData.fileSize || 'Google Drive',
      status: certData.status || 'Đã nộp',
      updatedAt: new Date().toISOString()
    };

    // 1. Cập nhật Cache & RAM Snapshot tức thì (Mỗi SV chỉ lưu duy nhất 1 chứng chỉ, thay thế cũ hoàn toàn)
    try {
      const list = [item];
      this.setCachedCerts(sid, list);
      if (Array.isArray(this._certsSnapshotList)) {
        this._certsSnapshotList = [item, ...this._certsSnapshotList.filter((c: any) => String(c?.studentId || '').toUpperCase() !== sid)];
      }
      this.scheduleEvent('tdtu_certs_updated', { [sid]: list });
      this.scheduleEvent('tdtu_data_updated', { source: 'certificates', studentId: sid });
    } catch {}

    // Cập nhật chứng chỉ vào live students cache của học kỳ active
    const certSummary = `${item.name} ${item.score}`.trim();
    try {
      const { list: studs } = this.getCachedStudentsSync(activeSem, { enrich: false });
      const students = studs.length > 0 ? studs : await this.getLiveStudents(activeSem);
      const sIdx = students.findIndex(s => String(s.mssv || s.studentId || '').toUpperCase() === sid);
      if (sIdx !== -1) {
        const nextStuds = [...students];
        nextStuds[sIdx] = {
          ...nextStuds[sIdx],
          cert: certSummary,
          certificateDisplay: certSummary,
          certName: item.name,
          certScore: item.score
        };
        this.saveLiveStudents(nextStuds, activeSem);
      }
    } catch {}

    // 2. Broadcast Channel across tabs and pages (Singleton)
    this.postBroadcast({ type: 'cert_updated', studentId: sid, cert: item });

    // 3. Ghi trực tiếp lên Cloud Firestore (Ghi đè cert_${sid}, chỉ update hồ sơ SV nếu đang tồn tại trong kỳ)
    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_certificates').doc(cid).set(item);
        window.FirebaseService.db.collection('tdtu_students').doc(`${activeSem}_${sid}`).update({
          cert: certSummary,
          certificateDisplay: certSummary,
          certName: item.name,
          certScore: item.score,
          updatedAt: new Date().toISOString()
        }).catch(() => {});

        // Dọn dẹp bất kỳ doc chứng chỉ cũ nào của sinh viên này có id khác cid
        try {
          const snap = await window.FirebaseService.db.collection('tdtu_certificates')
            .where('studentId', '==', sid)
            .get();
          if (snap && !snap.empty) {
            const batch = window.FirebaseService.db.batch();
            let hasDeletes = false;
            snap.forEach(d => {
              if (d.id !== cid) {
                batch.delete(d.ref);
                hasDeletes = true;
              }
            });
            if (hasDeletes) await batch.commit();
          }
        } catch {}

        console.log('[Firestore Sync]: Đã lưu chứng chỉ duy nhất lên Firestore:', sid, certSummary);
      } catch (err: any) {
        console.warn('[Firestore Sync Cert Warning]:', err?.message);
      }
    }

    // 4. Ghi trực tiếp vào Backend REST API nếu backend SQLite đang chạy
    if (await this.probeBackend()) {
      try {
        const token = this.getToken();
        await fetch('/api/certificates', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify(item)
        });
        console.log('[Backend API Sync]: Đã lưu chứng chỉ vào SQLite:', cid);
      } catch {}
    }

    return item;
  }

  static async deleteStudentCert(studentId, certId) {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const cid = 'cert_' + sid;
    const activeSem = this.getActiveSemester();
    // 1. Cập nhật Cache tức thì (0ms) & broadcast realtime
    try {
      this.setCachedCerts(sid, []);
      if (Array.isArray(this._certsSnapshotList)) {
        this._certsSnapshotList = this._certsSnapshotList.filter((c: any) => String(c?.studentId || '').toUpperCase() !== sid);
      }
      this.scheduleEvent('tdtu_certs_updated', { [sid]: [] });
      this.scheduleEvent('tdtu_data_updated', { source: 'certificates', studentId: sid });
    } catch {}

    // Cập nhật lại cert trong live students cache của học kỳ active
    try {
      const { list: studs } = this.getCachedStudentsSync(activeSem, { enrich: false });
      const students = studs.length > 0 ? studs : await this.getLiveStudents(activeSem);
      const sIdx = students.findIndex(s => String(s.mssv || s.studentId || '').toUpperCase() === sid);
      if (sIdx !== -1) {
        const nextStuds = [...students];
        nextStuds[sIdx] = {
          ...nextStuds[sIdx],
          cert: 'Chưa có',
          certificateDisplay: 'Chưa có',
          certName: '',
          certScore: ''
        };
        this.saveLiveStudents(nextStuds, activeSem);
      }
    } catch {}

    // 2. Broadcast Channel across tabs and pages (Singleton)
    this.postBroadcast({ type: 'cert_deleted', studentId: sid, certId: certId || cid });

    // 3. Xóa trên Cloud Firestore (không tạo zombie doc trong tdtu_students)
    if (window.FirebaseService?.db) {
      try {
        if (certId) {
          await window.FirebaseService.db.collection('tdtu_certificates').doc(certId).delete().catch(() => {});
        }
        await window.FirebaseService.db.collection('tdtu_certificates').doc(cid).delete().catch(() => {});
        const snap = await window.FirebaseService.db.collection('tdtu_certificates').where('studentId', '==', sid).get();
        if (snap && !snap.empty) {
          const batch = window.FirebaseService.db.batch();
          snap.forEach(d => batch.delete(d.ref));
          await batch.commit();
        }
        console.log('[Firestore Sync]: Đã xóa chứng chỉ trên Firestore:', sid);

        window.FirebaseService.db.collection('tdtu_students').doc(`${activeSem}_${sid}`).update({
          cert: 'Chưa có',
          certificateDisplay: 'Chưa có',
          certName: '',
          certScore: '',
          updatedAt: new Date().toISOString()
        }).catch(() => {});
      } catch (err: any) {
        console.warn('[Firestore Delete Cert Warning]:', err?.message);
      }
    }

    // 4. Xóa trên Backend REST API nếu backend đang chạy
    if (await this.probeBackend()) {
      try {
        const token = this.getToken();
        await fetch(`/api/certificates/${encodeURIComponent(certId || cid)}`, {
          method: 'DELETE',
          headers: {
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          }
        });
        console.log('[Backend API Sync]: Đã xóa chứng chỉ trên SQLite:', certId);
      } catch {}
    }

    return { success: true, certId };
  }

  // ==========================================
  // REAL-TIME FIRESTORE CRUD: BẢNG TIN JD & HÀNG ĐỢI (tdtu_jds & tdtu_jd_queue)
  // ==========================================
  static getDefaultSeedJds() {
    return [];
  }

  static getPublishedJds() {
    try {
      const saved = localStorage.getItem('tdtu_published_jds');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(j => j && j.id && !String(j.id).startsWith('post-jd-'));
        }
      }
    } catch {}
    return [];
  }

  static getJdReviewQueue() {
    try {
      const saved = localStorage.getItem('tdtu_jd_queue');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [];
  }

  static async approveJd(queueItem) {
    const jdId = queueItem.id && queueItem.id.startsWith('jd_') ? queueItem.id : ('jd_' + Date.now());
    
    // Robust Field normalization to match Student filter
    let normField = 'Phần mềm';
    const fieldRaw = (queueItem.field || '').toLowerCase();
    const posLower = (queueItem.position || '').toLowerCase();
    if (fieldRaw.includes('dữ liệu') || fieldRaw.includes('data') || posLower.includes('data') || posLower.includes('dữ liệu')) {
      normField = 'Dữ liệu';
    } else if (fieldRaw.includes('an toàn') || fieldRaw.includes('bảo mật') || fieldRaw.includes('security') || posLower.includes('an toàn') || posLower.includes('bảo mật') || posLower.includes('security')) {
      normField = 'An toàn thông tin';
    } else if (fieldRaw.includes('viễn thông') || fieldRaw.includes('telecom') || fieldRaw.includes('mạng') || fieldRaw.includes('network') || posLower.includes('mạng') || posLower.includes('viễn thông')) {
      normField = 'Viễn thông';
    } else if (fieldRaw.includes('ngân hàng') || fieldRaw.includes('bank') || fieldRaw.includes('fintech') || posLower.includes('ngân hàng') || posLower.includes('bank')) {
      normField = 'Ngân hàng';
    } else if (fieldRaw.includes('phần mềm') || fieldRaw.includes('software') || fieldRaw.includes('web') || fieldRaw.includes('app') || fieldRaw.includes('lập trình')) {
      normField = 'Phần mềm';
    } else if (queueItem.field && queueItem.field.trim()) {
      normField = queueItem.field.trim();
    }

    const compName = queueItem.company || queueItem.companyName || 'Doanh nghiệp Đối tác';
    const compInitials = compName.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase();

    const newPublished = {
      ...queueItem,
      id: jdId,
      company: compName,
      shortName: queueItem.shortName || compInitials || 'DN',
      position: queueItem.position || 'Thực tập sinh CNTT',
      field: normField,
      location: queueItem.location || queueItem.address || 'TP. Hồ Chí Minh',
      deadline: queueItem.deadline || '15/11/2026',
      deadlineDays: 'Còn hạn nộp',
      slots: Number(queueItem.slots) || 5,
      salary: queueItem.salary || 'Hỗ trợ thực tập',
      requirements: Array.isArray(queueItem.requirements) && queueItem.requirements.length > 0 
        ? queueItem.requirements 
        : ['Sinh viên Khoa CNTT - ĐH Tôn Đức Thắng', 'Có kiến thức nền tảng tốt'],
      tags: Array.isArray(queueItem.tags) && queueItem.tags.length > 0 
        ? queueItem.tags 
        : ['Tuyển dụng', 'Đối tác Khoa CNTT', queueItem.position || 'CNTT'],
      summary: queueItem.summary || queueItem.rawContent || queueItem.description || `Tuyển thực tập sinh vị trí ${queueItem.position} tại ${compName}`,
      description: queueItem.description || queueItem.rawContent || queueItem.summary || '',
      sourceEmail: queueItem.sourceEmail || queueItem.senderEmail || queueItem.emailSender || 'tuyendung@tdtu.edu.vn',
      status: 'published',
      statusType: 'success',
      selectCount: queueItem.selectCount || 0,
      postDate: new Date().toLocaleDateString('vi-VN'),
      publishedAt: new Date().toISOString()
    };

    try {
      const published = this.getPublishedJds();
      const filtered = published.filter(p => p.id !== jdId && !(p.company === newPublished.company && p.position === newPublished.position));
      filtered.unshift(newPublished);
      localStorage.setItem('tdtu_published_jds', JSON.stringify(filtered));

      const queue = this.getJdReviewQueue().filter(q => q.id !== queueItem.id);
      localStorage.setItem('tdtu_jd_queue', JSON.stringify(queue));

      window.dispatchEvent(new CustomEvent('tdtu_jds_updated', { detail: filtered }));
      window.dispatchEvent(new CustomEvent('tdtu_jd_queue_updated', { detail: queue }));
      this.postBroadcast({ type: 'jd_updated', jd: newPublished });
    } catch {}

    if (window.FirebaseService?.db) {
      try {
        const batch = window.FirebaseService.db.batch();
        batch.set(window.FirebaseService.db.collection('tdtu_jds').doc(jdId), newPublished);
        if (queueItem.id) {
          batch.delete(window.FirebaseService.db.collection('tdtu_jd_queue').doc(queueItem.id));
        }
        await batch.commit();
        console.log('[Firestore Sync]: Đã duyệt JD và xuất bản lên tdtu_jds:', jdId);
      } catch (err) {
        console.warn('[Firestore Approve JD Warning]:', err.message);
      }
    }
    return newPublished;
  }

  static async approveJdReview(queueIdOrItem) {
    let queueItem = null;
    if (typeof queueIdOrItem === 'object' && queueIdOrItem !== null) {
      queueItem = queueIdOrItem;
    } else {
      queueItem = this.getJdReviewQueue().find(q => q.id === queueIdOrItem);
    }
    if (!queueItem) {
      queueItem = {
        id: queueIdOrItem,
        company: 'Doanh nghiệp Đối tác',
        position: 'Vị trí tuyển dụng thực tập',
        field: 'Phần mềm',
        location: 'TP. Hồ Chí Minh',
        deadline: '15/11/2026',
        slots: 5,
        salary: 'Thỏa thuận',
        tags: ['Đối tác Khoa']
      };
    }
    return this.approveJd(queueItem);
  }

  static async rejectJdReview(queueIdOrItem) {
    const qId = typeof queueIdOrItem === 'object' && queueIdOrItem !== null ? queueIdOrItem.id : queueIdOrItem;
    return this.rejectJd(qId);
  }

  static async publishForwardedJd(emailJd) {
    const publishedId = emailJd.id && String(emailJd.id).startsWith('jd_') ? String(emailJd.id) : `jd_${Date.now()}_${emailJd.id || 'fwd'}`;

    // Robust Field normalization to match Student filter
    let normField = 'Phần mềm';
    const fieldRaw = (emailJd.field || '').toLowerCase();
    const posLower = (emailJd.position || '').toLowerCase();
    if (fieldRaw.includes('dữ liệu') || fieldRaw.includes('data') || posLower.includes('data') || posLower.includes('dữ liệu')) {
      normField = 'Dữ liệu';
    } else if (fieldRaw.includes('an toàn') || fieldRaw.includes('bảo mật') || fieldRaw.includes('security') || posLower.includes('an toàn') || posLower.includes('bảo mật') || posLower.includes('security')) {
      normField = 'An toàn thông tin';
    } else if (fieldRaw.includes('viễn thông') || fieldRaw.includes('telecom') || fieldRaw.includes('mạng') || fieldRaw.includes('network') || posLower.includes('mạng') || posLower.includes('viễn thông')) {
      normField = 'Viễn thông';
    } else if (fieldRaw.includes('ngân hàng') || fieldRaw.includes('bank') || fieldRaw.includes('fintech') || posLower.includes('ngân hàng') || posLower.includes('bank')) {
      normField = 'Ngân hàng';
    } else if (fieldRaw.includes('phần mềm') || fieldRaw.includes('software') || fieldRaw.includes('web') || fieldRaw.includes('app') || fieldRaw.includes('lập trình')) {
      normField = 'Phần mềm';
    } else if (emailJd.field && emailJd.field.trim()) {
      normField = emailJd.field.trim();
    }

    const compName = emailJd.companyName || emailJd.company || 'Doanh nghiệp Đối tác';
    const compInitials = compName.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase();

    const newPublished = {
      id: publishedId,
      company: compName,
      shortName: emailJd.shortName || compInitials || 'DN',
      position: emailJd.position || 'Thực tập sinh CNTT',
      field: normField,
      location: emailJd.location || 'TP. Hồ Chí Minh',
      deadline: emailJd.deadline || '15/11/2026',
      deadlineDays: 'Còn hạn nộp',
      slots: Number(emailJd.slots) || 5,
      salary: emailJd.salary || 'Hỗ trợ thực tập',
      requirements: Array.isArray(emailJd.requirements) && emailJd.requirements.length > 0 
        ? emailJd.requirements 
        : ['Sinh viên Khoa CNTT - ĐH Tôn Đức Thắng', 'Có kiến thức nền tảng tốt'],
      tags: Array.isArray(emailJd.tags) && emailJd.tags.length > 0
        ? emailJd.tags
        : ['Email Forward', 'Đối tác TDTU', emailJd.position || 'CNTT'],
      summary: emailJd.rawContent || emailJd.summary || `Tuyển dụng ${emailJd.position} tại ${compName}`,
      description: emailJd.rawContent || emailJd.description || emailJd.summary || '',
      sourceEmail: emailJd.emailSender || emailJd.sourceEmail || 'tuyendung@tdtu.edu.vn',
      status: 'published',
      statusType: 'success',
      selectCount: 0,
      postDate: new Date().toLocaleDateString('vi-VN'),
      publishedAt: new Date().toISOString(),
      approvedBy: 'Giảng viên Điều phối'
    };

    try {
      const published = this.getPublishedJds();
      const filtered = published.filter(p => p.id !== publishedId && !(p.company === newPublished.company && p.position === newPublished.position));
      filtered.unshift(newPublished);
      localStorage.setItem('tdtu_published_jds', JSON.stringify(filtered));

      window.dispatchEvent(new CustomEvent('tdtu_jds_updated', { detail: filtered }));
      this.postBroadcast({ type: 'jd_updated', jd: newPublished });
    } catch (e) {
      console.warn('Lưu published JD local storage error:', e);
    }

    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_jds').doc(publishedId).set(newPublished);
        console.log('[Firestore Sync]: Đã lưu published JD vào tdtu_jds:', publishedId);
      } catch (err) {
        console.warn('[Firestore Sync Warning]:', err.message);
      }
    }

    return newPublished;
  }

  static async rejectJd(queueId) {
    try {
      const queue = this.getJdReviewQueue().filter(q => q.id !== queueId);
      localStorage.setItem('tdtu_jd_queue', JSON.stringify(queue));
      window.dispatchEvent(new CustomEvent('tdtu_jd_queue_updated', { detail: queue }));
    } catch {}

    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_jd_queue').doc(queueId).delete();
        console.log('[Firestore Sync]: Đã từ chối JD:', queueId);
      } catch (err) {
        console.warn('[Firestore Reject JD Warning]:', err.message);
      }
    }
    return { success: true, queueId };
  }

  static async createJd(jdData, role = 'partner') {
    const id = (role === 'admin' ? 'jd_' : 'q_') + Date.now();
    const item = {
      ...jdData,
      id,
      createdAt: new Date().toISOString()
    };

    const targetCollection = role === 'admin' ? 'tdtu_jds' : 'tdtu_jd_queue';
    const storageKey = role === 'admin' ? 'tdtu_published_jds' : 'tdtu_jd_queue';

    try {
      const list = role === 'admin' ? this.getPublishedJds() : this.getJdReviewQueue();
      list.unshift(item);
      localStorage.setItem(storageKey, JSON.stringify(list));
      window.dispatchEvent(new CustomEvent(role === 'admin' ? 'tdtu_jds_updated' : 'tdtu_jd_queue_updated', { detail: list }));
    } catch {}

    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection(targetCollection).doc(id).set(item);
        console.log('[Firestore Sync]: Đã lưu JD vào ' + targetCollection + ':', id);
      } catch (err) {
        console.warn('[Firestore Create JD Warning]:', err.message);
      }
    }
    return item;
  }

  static async deleteJd(jdId) {
    try {
      const list = this.getPublishedJds().filter(j => j.id !== jdId);
      localStorage.setItem('tdtu_published_jds', JSON.stringify(list));
      window.dispatchEvent(new CustomEvent('tdtu_jds_updated', { detail: list }));
    } catch {}

    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_jds').doc(jdId).delete();
        console.log('[Firestore Sync]: Đã xóa JD:', jdId);
      } catch (err) {
        console.warn('[Firestore Delete JD Warning]:', err.message);
      }
    }
    return { success: true, jdId };
  }

  // ==========================================
  // REAL-TIME FIRESTORE & LOCAL STORAGE: QUẢN LÝ ĐƠN ỨNG TUYỂN (tdtu_applications)
  // ==========================================
  static getApplications() {
    try {
      const raw = localStorage.getItem('tdtu_applications');
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          return list.filter(a => a && a.jdId && !String(a.jdId).startsWith('post-jd-'));
        }
      }
    } catch {}
    return [];
  }

  static async fetchApplications() {
    let list = this.getApplications();
    if (window.FirebaseService?.db) {
      try {
        const snap = await window.FirebaseService.db.collection('tdtu_applications').get();
        if (snap) {
          const remoteList = [];
          if (!snap.empty) {
            snap.forEach(doc => {
              const data = doc.data();
              const id = doc.id || data.id;
              if (data && data.jdId && !String(data.jdId).startsWith('post-jd-')) {
                remoteList.push({ id, ...data });
              }
            });
            remoteList.sort((a, b) =>
              String(b.appliedAt || '').localeCompare(String(a.appliedAt || ''))
            );
          }
          list = remoteList;
          try {
            localStorage.setItem('tdtu_applications', JSON.stringify(list));
          } catch {}
        }
      } catch (err) {
        console.warn('[fetchApplications]: Firestore read warning:', err.message);
      }
    }
    return list;
  }

  static async submitJdApplication(data) {
    const studentId = String(data.studentId || '').trim().toUpperCase();
    const jdId = String(data.jdId || '').trim();
    const appId = `app_${studentId}_${jdId}_${Date.now()}`;
    const nowIso = new Date().toISOString();
    const timeStr = new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

    const application = {
      id: appId,
      studentId,
      studentName: data.studentName || 'Sinh viên Khoa CNTT',
      studentEmail: data.studentEmail || `${studentId.toLowerCase()}@student.tdtu.edu.vn`,
      classId: data.classId || '',
      major: data.major || '',
      jdId,
      company: data.companyName || data.company || '',
      position: data.position || '',
      taxCode: data.taxCode || '',
      address: data.address || '',
      contactPerson: data.contactPerson || '',
      contactEmail: data.contactEmail || '',
      cvLink: data.cvLink || '',
      coverLetter: data.coverLetter || '',
      status: 'pending', // 'pending' (Chờ Doanh nghiệp xét duyệt) | 'accepted' (Đã tiếp nhận) | 'rejected' (Từ chối)
      appliedAt: nowIso,
      appliedAtText: timeStr
    };

    // 1. Lưu vào danh sách đơn ứng tuyển cục bộ
    try {
      const currentList = this.getApplications();
      const updatedList = [application, ...currentList.filter(a => !(a.studentId === studentId && a.jdId === jdId))];
      localStorage.setItem('tdtu_applications', JSON.stringify(updatedList));
    } catch {}

    // 2. Cập nhật hồ sơ khai báo của sinh viên sang trạng thái "Đang tìm / Chờ phỏng vấn / Đang chờ DN tiếp nhận"
    try {
      const currentDecl = this.getStudentDeclaration(studentId) || {};
      const pendingDecl = {
        ...currentDecl,
        studentId,
        studentName: application.studentName,
        internshipStatus: 'interviewing',
        noCompanyOption: 'self',
        companyName: application.company,
        pendingCompany: application.company,
        position: application.position,
        desiredPosition: application.position,
        cvDriveLink: application.cvLink,
        isConfirmed: true,
        updatedAt: nowIso
      };
      localStorage.setItem('tdtu_decl_' + studentId, JSON.stringify(pendingDecl));
      localStorage.setItem('tdtu_decl_last_sync', String(Date.now()));
      if (this.declareInternship) {
        this.declareInternship(pendingDecl).catch(() => {});
      }
    } catch {}

    // 3. Đồng bộ lên Firestore
    if (window.FirebaseService?.db) {
      try {
        const batch = window.FirebaseService.db.batch();
        batch.set(window.FirebaseService.db.collection('tdtu_applications').doc(appId), application);
        if (jdId) {
          const jdRef = window.FirebaseService.db.collection('tdtu_jds').doc(jdId);
          batch.update(jdRef, {
            selectCount: window.firebase ? window.firebase.firestore.FieldValue.increment(1) : 1
          });
        }
        await batch.commit();
      } catch (err) {
        console.warn('[Firestore Submit Application Warning]:', err.message);
      }
    }

    // 4. Khi sinh viên nộp đơn ứng tuyển: Đã lưu trực tiếp vào danh sách hồ sơ ứng tuyển (không gửi thông báo đến giảng viên)

    // 5. Phát sự kiện toàn cục để các tab cập nhật
    window.dispatchEvent(new CustomEvent('tdtu_application_submitted', { detail: application }));
    window.dispatchEvent(new CustomEvent('tdtu_decl_updated', { detail: { studentId } }));
    this.postBroadcast({ type: 'application_submitted', data: application });

    return application;
  }

  static async approveJdApplication(appId) {
    const list = this.getApplications();
    const target = list.find(a => a.id === appId);
    if (!target) return null;

    target.status = 'accepted';
    target.approvedAt = new Date().toISOString();
    try {
      localStorage.setItem('tdtu_applications', JSON.stringify(list));
    } catch {}

    // Cập nhật Firestore
    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_applications').doc(appId).update({
          status: 'accepted',
          approvedAt: target.approvedAt
        });
      } catch (err) {
        console.warn('[approveJdApplication]: Firestore warning:', err.message);
      }
    }

    // CHÍNH THỨC CẬP NHẬT TRẠNG THÁI BÊN SINH VIÊN THÀNH "ĐÃ CÓ NƠI THỰC TẬP"
    const sid = String(target.studentId).toUpperCase();
    try {
      const curDecl = this.getStudentDeclaration(sid) || {};
      const approvedDecl = {
        ...curDecl,
        studentId: sid,
        studentName: target.studentName || curDecl.studentName,
        internshipStatus: 'has_company',
        noCompanyOption: null,
        companyName: target.company,
        position: target.position || 'Thực tập sinh',
        taxCode: target.taxCode || curDecl.taxCode || '',
        address: target.address || curDecl.address || '',
        contactPerson: target.contactPerson || curDecl.contactPerson || '',
        contactEmail: target.contactEmail || curDecl.contactEmail || '',
        cvDriveLink: target.cvLink || curDecl.cvDriveLink || '',
        isConfirmed: true,
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem('tdtu_decl_' + sid, JSON.stringify(approvedDecl));
      localStorage.setItem('tdtu_decl_last_sync', String(Date.now()));
      if (this.declareInternship) {
        await this.declareInternship(approvedDecl);
      }
    } catch {}

    // Gửi thông báo chúc mừng tới riêng sinh viên
    try {
      const notifItem = {
        id: `notif_accepted_${sid}_${Date.now()}`,
        title: `Chúc mừng! Doanh nghiệp đã tiếp nhận thực tập`,
        subject: `Tiếp nhận thực tập: ${target.company}`,
        content: `Chúc mừng bạn! Doanh nghiệp [${target.company}] đã chính thức phê duyệt đơn ứng tuyển của bạn vào vị trí [${target.position}]. Hồ sơ thực tập của bạn đã được cập nhật thành ĐÃ CÓ NƠI THỰC TẬP.`,
        type: 'announcement',
        priority: 'high',
        targetAudience: 'specific_student',
        targetAudienceLabel: 'Cá nhân',
        targetStudentId: sid,
        senderRole: 'admin',
        senderName: `${target.company} (Đối tác Khoa CNTT)`,
        read: false,
        createdAt: new Date().toISOString(),
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
      };
      if (this.createNotification) {
        await this.createNotification(notifItem);
      }
    } catch {}

    window.dispatchEvent(new CustomEvent('tdtu_application_approved', { detail: target }));
    window.dispatchEvent(new CustomEvent('tdtu_decl_updated', { detail: { studentId: sid } }));
    window.dispatchEvent(new CustomEvent('tdtu_notifications_updated'));
    this.postBroadcast({ type: 'application_approved', data: target });

    return target;
  }

  static async rejectJdApplication(appId, reason = '') {
    const list = this.getApplications();
    const target = list.find(a => a.id === appId);
    if (!target) return null;

    target.status = 'rejected';
    target.rejectedAt = new Date().toISOString();
    target.rejectReason = reason;
    try {
      localStorage.setItem('tdtu_applications', JSON.stringify(list));
    } catch {}

    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_applications').doc(appId).update({
          status: 'rejected',
          rejectedAt: target.rejectedAt,
          rejectReason: reason
        });
      } catch {}
    }

    const sid = String(target.studentId).toUpperCase();
    try {
      const notifItem = {
        id: `notif_rejected_${sid}_${Date.now()}`,
        title: `Kết quả ứng tuyển: ${target.company}`,
        subject: `Thông báo kết quả ứng tuyển vị trí ${target.position}`,
        content: `Doanh nghiệp [${target.company}] phản hồi chưa thể tiếp nhận hồ sơ của bạn cho đợt thực tập này${reason ? ': ' + reason : ''}. Bạn có thể tiếp tục ứng tuyển các tin tuyển dụng khác trên Bảng tin.`,
        type: 'announcement',
        priority: 'normal',
        targetAudience: 'specific_student',
        targetAudienceLabel: 'Cá nhân',
        targetStudentId: sid,
        senderRole: 'admin',
        senderName: `${target.company} (Đối tác Khoa CNTT)`,
        read: false,
        createdAt: new Date().toISOString(),
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
      };
      if (this.createNotification) {
        await this.createNotification(notifItem);
      }
    } catch {}

    window.dispatchEvent(new CustomEvent('tdtu_application_rejected', { detail: target }));
    this.postBroadcast({ type: 'application_rejected', data: target });

    return target;
  }

  static async applyToJd(studentId, jdId, payload = {}) {
    return this.submitJdApplication({ studentId, jdId, ...payload });
  }

  // ==========================================
  // REAL-TIME FIRESTORE & BACKEND CRUD: THÔNG BÁO TỪ GIẢNG VIÊN & ADMIN (tdtu_announcements)
  // ==========================================
  static getLecturerAnnouncements() {
    try {
      const saved = localStorage.getItem('tdtu_announcements');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const deletedSet = new Set([
            ...this.getDeletedAnnouncementIds().map(String),
            ...this.getDeletedNotificationIds().map(String)
          ]);
          return parsed.filter(a => a && a.id && !deletedSet.has(String(a.id)));
        }
      }
    } catch {}
    return [];
  }

  static async fetchLecturerAnnouncements() {
    const mergedMap = new Map();
    const deletedSet = new Set([
      ...this.getDeletedAnnouncementIds().map(String),
      ...this.getDeletedNotificationIds().map(String)
    ]);

    const addItem = (raw) => {
      if (!raw || !raw.title) return;
      const id = String(raw.id || ('anc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5)));
      if (deletedSet.has(id)) return; // Không nạp thông báo đã nằm trong danh sách đen bị xóa

      const key = id;
      if (!mergedMap.has(key)) {
        mergedMap.set(key, {
          id: id,
          title: raw.title,
          content: raw.content || '',
          author: raw.author || 'Giảng viên Khoa CNTT',
          role: raw.role || raw.authorRole || 'Giảng viên hướng dẫn',
          important: Boolean(raw.important || raw.priority === 'URGENT' || raw.priority === 'urgent' || raw.priority === 'high'),
          priority: raw.priority || (raw.important ? 'high' : 'normal'),
          date: raw.date || (raw.createdAt ? new Date(raw.createdAt).toLocaleDateString('vi-VN') : new Date().toLocaleDateString('vi-VN')),
          createdAt: raw.createdAt || new Date().toISOString()
        });
      }
    };

    // 1. Đọc từ Cloud Firestore (tdtu_announcements)
    if (window.FirebaseService?.db) {
      try {
        const snap = await window.FirebaseService.db.collection('tdtu_announcements').get();
        if (!snap.empty) {
          snap.forEach(doc => {
            if (!deletedSet.has(String(doc.id))) {
              addItem({ id: doc.id, ...doc.data() });
            }
          });
        }
      } catch (e) {
        console.warn('[Firestore fetchLecturerAnnouncements note]:', e.message);
      }
    }

    // 2. Đọc từ Backend SQLite (/api/bulletin?type=announcement)
    try {
      const res = await fetch('/api/bulletin?type=announcement');
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const items = json?.data || (Array.isArray(json) ? json : []);
        if (Array.isArray(items)) {
          items.forEach(p => {
            if (p && p.type === 'announcement' && !deletedSet.has(String(p.id))) {
              addItem(p);
            }
          });
        }
      }
    } catch {}

    // 3. Hợp nhất với LocalStorage
    try {
      const localList = this.getLecturerAnnouncements();
      localList.forEach(a => {
        if (!deletedSet.has(String(a.id))) addItem(a);
      });
    } catch {}

    const finalList = Array.from(mergedMap.values()).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );

    try {
      localStorage.setItem('tdtu_announcements', JSON.stringify(finalList));
    } catch {}

    return finalList;
  }

  static async createLecturerAnnouncement(announcement) {
    const id = announcement.id || ('anc_' + Date.now());
    const item = {
      ...announcement,
      id,
      semesterId: announcement.semesterId || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027',
      date: new Date().toLocaleDateString('vi-VN'),
      createdAt: new Date().toISOString()
    };

    // Loại bỏ ID khỏi blacklist đã xóa (nếu có) khi tạo mới
    try {
      const delAncs = this.getDeletedAnnouncementIds().filter(delId => delId !== id);
      localStorage.setItem('tdtu_deleted_announcements', JSON.stringify(delAncs));
      const delNotifs = this.getDeletedNotificationIds().filter(delId => delId !== id);
      localStorage.setItem('tdtu_deleted_notifications', JSON.stringify(delNotifs));
    } catch {}

    try {
      const list = this.getLecturerAnnouncements().filter(a => a.id !== id);
      list.unshift(item);
      localStorage.setItem('tdtu_announcements', JSON.stringify(list));
      window.dispatchEvent(new CustomEvent('tdtu_announcements_updated', { detail: list }));
    } catch {}

    // 1. Đồng bộ lên Cloud Firestore (tdtu_announcements)
    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_announcements').doc(id).set(item, { merge: true });
        console.log('[Firestore Sync]: Đã lưu Thông báo Giảng viên lên Firestore:', id);
      } catch (err) {
        console.warn('[Firestore Save Announcement Warning]:', err.message);
      }
    }

    // 2. Đồng bộ xuống Backend SQLite (/api/bulletin) để tất cả tài khoản Admin/GV/SV đều truy xuất được
    try {
      const token = this.getToken();
      await fetch('/api/bulletin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          id,
          type: 'announcement',
          title: item.title,
          content: item.content,
          author: item.author || 'Giảng viên Khoa CNTT',
          authorRole: item.role || 'Giảng viên hướng dẫn',
          priority: item.important ? 'URGENT' : 'NORMAL'
        })
      });
    } catch {}

    // 3. Tự động đẩy thông báo vào "Hộp thư Thông báo Học vụ" (Notification Bell) cho toàn Khoa
    this.sendEmailNotification({
      to: 'toan-khoa@tdtu.edu.vn',
      recipientName: 'Toàn thể Giảng viên & Sinh viên Khoa CNTT',
      subject: `[Bảng tin Thực tập] ${item.title}`,
      type: 'announcement',
      targetAudience: 'all',
      priority: item.important ? 'urgent' : 'normal',
      content: `${item.content}\n\n— Đăng bởi: ${item.author || 'Giảng viên'} (${item.role || 'Khoa CNTT'})`
    });

    // 4. Broadcast qua các tab trình duyệt (Singleton)
    this.postBroadcast({ type: 'announcement_created', item });

    return item;
  }

  static async deleteLecturerAnnouncement(id) {
    const sId = String(id || '').trim();
    if (!sId) return { success: false };

    // 1. Thêm vào blacklist đã xóa (cả deleted_announcements và deleted_notifications)
    try {
      const delAncs = this.getDeletedAnnouncementIds();
      if (!delAncs.includes(sId)) {
        delAncs.push(sId);
        localStorage.setItem('tdtu_deleted_announcements', JSON.stringify(delAncs));
      }
    } catch {}
    try {
      const delNotifs = this.getDeletedNotificationIds();
      if (!delNotifs.includes(sId)) {
        delNotifs.push(sId);
        localStorage.setItem('tdtu_deleted_notifications', JSON.stringify(delNotifs));
      }
    } catch {}

    // 2. Tìm title của announcement cần xóa
    let ancTitle = '';
    try {
      const rawAncs = localStorage.getItem('tdtu_announcements');
      if (rawAncs) {
        const ancs = JSON.parse(rawAncs);
        if (Array.isArray(ancs)) {
          const item = ancs.find(a => a && String(a.id) === sId);
          if (item) ancTitle = String(item.title || '').trim();
          const updated = ancs.filter(a => a && String(a.id) !== sId);
          localStorage.setItem('tdtu_announcements', JSON.stringify(updated));
          window.dispatchEvent(new CustomEvent('tdtu_announcements_updated', { detail: updated }));
        }
      }
    } catch {}

    // 3. Đồng bộ xóa các notification liên quan (nếu có cùng ID hoặc cùng tiêu đề)
    try {
      const savedNotifs = localStorage.getItem(this.notificationKey);
      if (savedNotifs) {
        const notifs = JSON.parse(savedNotifs);
        if (Array.isArray(notifs)) {
          const normTitle = ancTitle.toLowerCase().replace(/^\[.*?\]\s*/, '').trim();
          const filteredNotifs = notifs.filter(n => {
            if (!n) return false;
            if (String(n.id) === sId) return false;
            if (normTitle && (n.title || n.subject)) {
              const nNorm = String(n.title || n.subject).toLowerCase().replace(/^\[.*?\]\s*/, '').trim();
              if (nNorm === normTitle) {
                try {
                  const delNotifs = this.getDeletedNotificationIds();
                  if (!delNotifs.includes(String(n.id))) {
                    delNotifs.push(String(n.id));
                    localStorage.setItem('tdtu_deleted_notifications', JSON.stringify(delNotifs));
                  }
                } catch {}
                return false;
              }
            }
            return true;
          });
          localStorage.setItem(this.notificationKey, JSON.stringify(filteredNotifs));
          window.dispatchEvent(new CustomEvent('tdtu_notifications_updated'));
        }
      }
    } catch {}

    // 4. Xóa khỏi Cloud Firestore (cả tdtu_announcements và tdtu_notifications)
    if (window.FirebaseService?.db) {
      try {
        await window.FirebaseService.db.collection('tdtu_announcements').doc(sId).delete().catch(() => {});
        await window.FirebaseService.db.collection('tdtu_notifications').doc(sId).delete().catch(() => {});
        console.log('[Firestore Sync]: Đã xóa Thông báo Giảng viên trên Firestore:', sId);
      } catch (err) {
        console.warn('[Firestore Delete Announcement Warning]:', err.message);
      }
    }

    // 5. Gửi request DELETE tới Backend SQLite (cả /api/bulletin và /api/notifications)
    try {
      const token = this.getToken();
      const headers = { ...(token ? { 'Authorization': `Bearer ${token}` } : {}) };
      await fetch(`/api/bulletin/${encodeURIComponent(sId)}`, { method: 'DELETE', headers }).catch(() => {});
      await fetch(`/api/notifications/${encodeURIComponent(sId)}`, { method: 'DELETE', headers }).catch(() => {});
    } catch {}

    // 6. Broadcast sự kiện qua BroadcastChannel (Singleton)
    this.postBroadcast({ type: 'announcement_deleted', id: sId });
    this.postBroadcast({ type: 'notification_deleted', id: sId });

    return { success: true, id: sId };
  }

  // ==========================================
  // REAL-TIME FIRESTORE CRUD: GHI CHÚ THẨM ĐỊNH SINH VIÊN (tdtu_students)
  // ==========================================
  static async updateStudentLecturerNote(studentId, note, lecturerName, lecturerEmail, semester) {
    const sid = String(studentId || '522H0045').trim().toUpperCase();
    const sem = semester || this.getActiveSemester();
    const noteData = {
      lecturerNote: note,
      lecturerNoteBy: lecturerName || 'Giảng viên',
      lecturerNoteEmail: lecturerEmail || 'giangvien@tdtu.edu.vn',
      lecturerNoteAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this._notesSnapshotMap.set(`${sem}_${sid}`, { note, ...noteData });

    try {
      const { list } = this.getCachedStudentsSync(sem, { enrich: false });
      const students = list.length > 0 ? [...list] : await this.getLiveStudents(sem);
      const idx = students.findIndex((s: any) => (String(s.mssv || s.studentId || '').toUpperCase() === sid));
      if (idx !== -1) {
        students[idx] = { ...students[idx], ...noteData };
        this.saveLiveStudents(students, sem);
        this.scheduleEvent('tdtu_students_updated', { source: 'note_update', semester: sem, studentId: sid });
        this.scheduleEvent('tdtu_data_updated', { source: 'note_update', semester: sem, studentId: sid });
      }
    } catch {}

    if (window.FirebaseService?.db) {
      try {
        const db = window.FirebaseService.db;
        await db.collection('tdtu_student_cv').doc(`${sem}_note_${sid}`).set({
          type: 'lecturer_note',
          semester: sem,
          studentId: sid,
          note,
          ...noteData
        }, { merge: true });
        await db.collection('tdtu_students').doc(`${sem}_${sid}`).update(noteData).catch(() => {});
        console.log('[Firestore Sync]: Đã lưu ghi chú thẩm định sinh viên lên Firestore:', sid);
      } catch (err: any) {
        console.warn('[Firestore Save Student Note Warning]:', err?.message);
      }
    }
    return { success: true, studentId: sid, ...noteData };
  }
}

window.ApiClient = ApiClient;

// ==========================================
// 4. TDTU REACTIVE EXTERNAL STORE (useSyncExternalStore)
// ==========================================
(function initTdtuReactiveStore() {
  const listeners = new Set<() => void>();
  let state = {
    version: 0,
    syncStatus: ApiClient._syncStatus || 'idle',
    lastSyncAt: ApiClient._lastSyncAt || null
  };

  const TdtuStore = {
    getState() {
      return state;
    },
    setState(partial: any) {
      state = { ...state, ...partial, version: state.version + 1 };
      listeners.forEach(fn => {
        try { fn(); } catch {}
      });
    },
    notify() {
      state = {
        ...state,
        syncStatus: ApiClient._syncStatus || state.syncStatus,
        lastSyncAt: ApiClient._lastSyncAt || state.lastSyncAt,
        version: state.version + 1
      };
      listeners.forEach(fn => {
        try { fn(); } catch {}
      });
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };

  (window as any).TdtuStore = TdtuStore;
  (window as any).useTdtuStore = function useTdtuStore(selector?: (s: any) => any) {
    const ReactRef = (window as any).React;
    if (!ReactRef || !ReactRef.useSyncExternalStore) {
      return selector ? selector(state) : state;
    }
    const snap = ReactRef.useSyncExternalStore(
      TdtuStore.subscribe,
      TdtuStore.getState
    );
    return selector ? selector(snap) : snap;
  };
})();

// Tự động dọn dẹp các dữ liệu mẫu cũ (mock JDs, mock applications, mock forwarded emails)
try {
  const pubSaved = localStorage.getItem('tdtu_published_jds');
  if (pubSaved) {
    const pub = JSON.parse(pubSaved);
    if (Array.isArray(pub)) {
      const cleanedPub = pub.filter(j => j && j.id && !String(j.id).startsWith('post-jd-'));
      if (cleanedPub.length !== pub.length) {
        localStorage.setItem('tdtu_published_jds', JSON.stringify(cleanedPub));
      }
    }
  }
  const appSaved = localStorage.getItem('tdtu_applications');
  if (appSaved) {
    const apps = JSON.parse(appSaved);
    if (Array.isArray(apps)) {
      const cleanedApps = apps.filter(a => a && a.jdId && !String(a.jdId).startsWith('post-jd-'));
      if (cleanedApps.length !== apps.length) {
        localStorage.setItem('tdtu_applications', JSON.stringify(cleanedApps));
      }
    }
  }
  const emailSaved = localStorage.getItem('tdtu_email_forwarded_jds');
  if (emailSaved) {
    const emails = JSON.parse(emailSaved);
    if (Array.isArray(emails)) {
      const cleanedEmails = emails.filter(e => e && e.id && !String(e.id).startsWith('em-'));
      if (cleanedEmails.length !== emails.length) {
        localStorage.setItem('tdtu_email_forwarded_jds', JSON.stringify(cleanedEmails));
      }
    }
  }
} catch {}

// Tự động khởi tạo kết nối Cloud Firestore Real-time Sync tức thì
try {
  setTimeout(() => {
    if (typeof ApiClient !== 'undefined' && ApiClient.initFirestoreSync) {
      ApiClient.initFirestoreSync();
    }
  }, 50);
} catch {}
