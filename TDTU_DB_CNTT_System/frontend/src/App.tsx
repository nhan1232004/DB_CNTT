// App.jsx - Main Application Shell & RBAC Layout Router
// Tuân thủ nghiêm ngặt TDTU Enterprise Design System:
// Layout Chuẩn SaaS: Sidebar cố định bên trái, Header bên phải trên cùng, Content cuộn mượt mà

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('[TDTU Portal ErrorBoundary]:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white flex items-center justify-center p-6 text-[#1f2937]">
          <div className="bg-white p-8 rounded-2xl border border-[#e5e7eb] shadow-xl max-w-lg w-full text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#ebf3ff] text-[#003087] mx-auto flex items-center justify-center font-bold">
              <svg className="w-8 h-8 text-[#003087]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </div>
            <h2 className="text-[20px] font-bold text-[#1f2937]">Đang tải lại Cổng thông tin</h2>
            <p className="text-[12.5px] text-[#4b5563] leading-relaxed">
              Vui lòng tải lại trang.
            </p>
            {this.state.error && (
              <p className="text-[11px] text-red-500 font-mono bg-red-50 p-2 rounded-lg border border-red-100 text-left overflow-x-auto">
                {String(this.state.error?.message || this.state.error)}
              </p>
            )}
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  window.location.reload();
                }}
                className="px-5 py-2.5 bg-[#003087] hover:bg-[#002266] text-white rounded-lg text-[12.5px] font-bold transition shadow-xs cursor-pointer"
              >
                Tải lại trang
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

class TabErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
    this._retryInterval = null;
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.warn('[TDTU TabErrorBoundary caught]:', error, errorInfo);
  }
  componentDidMount() {
    this._retryInterval = setInterval(() => {
      if (this.state.hasError) {
        // Tự động kiểm tra và phục hồi nếu do script tải bất đồng bộ chậm
        this.setState({ hasError: false, error: null });
      }
    }, 2000);
  }
  componentWillUnmount() {
    if (this._retryInterval) clearInterval(this._retryInterval);
  }
  componentDidUpdate(prevProps) {
    if (prevProps.activeTab !== this.props.activeTab && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 max-w-xl mx-auto my-8 bg-white border border-[#e5e7eb] rounded-2xl shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#ebf3ff] text-[#003087] mx-auto flex items-center justify-center font-bold">
            <svg className="w-6 h-6 text-[#003087]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-[17px] font-bold text-[#1f2937]">Đang đồng bộ dữ liệu giao diện</h3>
          <p className="text-[12.5px] text-[#4b5563] leading-relaxed">
            Không tải được nội dung. Vui lòng thử lại.
          </p>
          {this.state.error && (
            <p className="text-[11px] text-red-500 font-mono bg-red-50 p-2 rounded-lg border border-red-100 text-left overflow-x-auto">
              {String(this.state.error?.message || this.state.error)}
            </p>
          )}
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, error: null })}
              className="px-4 py-2 bg-[#003087] hover:bg-[#002266] text-white rounded-lg text-[12px] font-bold transition shadow-xs cursor-pointer"
            >
              Thử lại mục này
            </button>
            <button
              type="button"
              onClick={() => this.props.onResetToDashboard && this.props.onResetToDashboard()}
              className="px-4 py-2 bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#1f2937] rounded-lg text-[12px] font-bold transition cursor-pointer"
            >
              Về Bảng điều khiển
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// App Main Router Component
// -------------------------------------------------------------
// Component: Popup Thông Báo Nổi Góc Dưới Bên Phải Màn Hình cho Sinh Viên
// Tự động kích hoạt khi Giảng viên đăng thông báo hoặc khi Sinh viên đăng nhập
// -------------------------------------------------------------
const StudentNotificationToast = ({ currentUser, onNavigateToBulletin }) => {
  const isStudent = currentUser?.role === 'student';
  const studentId = String(currentUser?.studentId || currentUser?.mssv || currentUser?.uid || '522H0045').trim().toUpperCase();
  const [activeAnnouncement, setActiveAnnouncement] = React.useState(null);

  React.useEffect(() => {
    if (!isStudent) return;

    const checkLatestAnnouncement = async () => {
      try {
        let list = [];
        if (window.ApiClient?.getLecturerAnnouncements) {
          list = window.ApiClient.getLecturerAnnouncements();
        }
        if ((!list || list.length === 0) && window.FirebaseService?.db) {
          try {
            const snap = await window.FirebaseService.db.collection('tdtu_announcements').orderBy('createdAt', 'desc').limit(5).get();
            if (!snap.empty) {
              list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            }
          } catch {}
        }
        if (Array.isArray(list) && list.length > 0) {
          const unread = list.find(a => {
            const aId = a.id || a.title;
            const dismissed = localStorage.getItem(`tdtu_dismissed_ann_${studentId}_${aId}`);
            if (dismissed) return false;
            // Cách ly thông báo theo học kỳ đang chọn
            const curSem = localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
            const aSem = a.semesterId || a.semester;
            if (aSem && aSem !== curSem) return false;
            if (!aSem && curSem !== 'hk1_2026_2027') return false;
            // Lọc phân luồng theo nhóm đối tượng
            const aud = a.targetAudience;
            if (!aud || aud === 'all' || aud === 'all_students') return true;
            if (aud === 'specific_student') return String(a.targetStudentId || '').toUpperCase() === studentId;
            if (aud === 'students_seeking' && (currentUser?.status === 'seeking' || currentUser?.status === 'Chưa có doanh nghiệp')) return true;
            if (aud === 'students_need_support' && (currentUser?.noCompanyOption === 'faculty' || currentUser?.status === 'Cần hỗ trợ' || currentUser?.status === 'Cần Khoa hỗ trợ')) return true;
            if (aud === 'students_by_major' && a.targetMajor && currentUser?.major) return currentUser.major.toLowerCase().includes(a.targetMajor.toLowerCase());
            return false;
          });
          if (unread) {
            setActiveAnnouncement(unread);
          }
        }
      } catch (err) {
        console.warn('Error checking student announcements:', err);
      }
    };

    // Kiểm tra ngay khi Sinh viên đăng nhập vào hệ thống
    const timer = setTimeout(checkLatestAnnouncement, 600);

    // Lắng nghe thông báo thời gian thực khi Giảng viên đăng hoặc xóa tin
    const handleRealtimeUpdate = () => {
      checkLatestAnnouncement();
    };

    window.addEventListener('tdtu_announcements_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_notifications_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_broadcast_notif', handleRealtimeUpdate);

    let bc = null;
    try {
      bc = new BroadcastChannel('tdtu_realtime_sync');
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'new_announcement' && msg.data?.announcement) {
          setActiveAnnouncement(msg.data.announcement);
        } else if (msg.data?.type === 'announcement_deleted' || msg.data?.type === 'notification_deleted') {
          setActiveAnnouncement(prev => (prev && String(prev.id) === String(msg.data.id)) ? null : prev);
          checkLatestAnnouncement();
        }
      };
    } catch {}

    return () => {
      clearTimeout(timer);
      window.removeEventListener('tdtu_announcements_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_notifications_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_broadcast_notif', handleRealtimeUpdate);
      if (bc) {
        try { bc.close(); } catch {}
      }
    };
  }, [isStudent, studentId]);

  if (!isStudent || !activeAnnouncement) return null;

  const handleDismiss = () => {
    try {
      const aId = activeAnnouncement.id || activeAnnouncement.title;
      localStorage.setItem(`tdtu_dismissed_ann_${studentId}_${aId}`, 'true');
    } catch {}
    setActiveAnnouncement(null);
  };

  const handleViewDetail = () => {
    handleDismiss();
    if (onNavigateToBulletin) {
      onNavigateToBulletin('bulletin');
    }
  };

  return (
    <div className="fixed bottom-20 left-3 right-3 md:left-auto md:bottom-6 md:right-6 z-50 sm:max-w-md sm:w-[420px] bg-white rounded-2xl shadow-2xl border-2 border-[#003087] p-4 sm:p-5 transition-all duration-300 animate-slideUp">
      {/* Toast Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#e5e7eb] mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-[#dc2626] animate-ping shrink-0" />
          <span className="text-[11px] sm:text-[11.5px] font-extrabold uppercase tracking-wider text-[#003087] bg-[#ebf3ff] border border-[#bfdbfe] px-2.5 py-1 rounded-full truncate">
            Thông báo từ Giảng viên / Khoa
          </span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="w-8 h-8 rounded-lg text-[#64748b] hover:text-[#dc2626] hover:bg-[#fee2e2] flex items-center justify-center font-bold text-sm transition cursor-pointer shrink-0"
          title="Đóng thông báo"
        >
          ✕
        </button>
      </div>

      {/* Toast Body */}
      <div className="space-y-2 mb-4">
        <h4 className="font-extrabold text-[15px] md:text-[16px] text-[#1f2937] leading-snug">
          {activeAnnouncement.title}
        </h4>
        <p className="text-[12.5px] text-[#4b5563] text-justify leading-relaxed line-clamp-3">
          {activeAnnouncement.content}
        </p>
      </div>

      {/* Toast Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#f1f5f9] text-[12px]">
        <div className="text-[#64748b] font-medium truncate max-w-full sm:max-w-[180px]">
          {activeAnnouncement.author || 'Khoa CNTT'} · {activeAnnouncement.date || 'Vừa đăng'}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={handleDismiss}
            className="px-3 py-1.5 text-[12.5px] font-bold text-[#64748b] hover:text-[#1f2937] cursor-pointer"
          >
            Đã hiểu
          </button>
          <button
            type="button"
            onClick={handleViewDetail}
            className="px-4 py-2 bg-[#003087] hover:bg-[#002266] text-white rounded-xl text-[12.5px] font-bold transition shadow-xs hover:shadow-md cursor-pointer flex items-center gap-1.5"
          >
            <span>Xem bảng tin</span>
            <span>→</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const AppInner = () => {
  const [currentUser, setCurrentUser] = React.useState(null);
  const [activeTab, setActiveTabState] = React.useState(() => {
    try {
      const path = window.location.pathname || '/';
      if (path !== '/' && path !== '/index.html' && window.ModuleRegistry?.resolveRouteByPath) {
        const resolved = window.ModuleRegistry.resolveRouteByPath(path);
        return resolved.found ? resolved.tabId : 'not_found';
      }
      const savedTab = sessionStorage.getItem('tdtu_last_active_tab');
      if (savedTab && window.ModuleRegistry?.getModuleById?.(savedTab)) {
        return savedTab;
      }
    } catch {}
    return 'dashboard';
  });
  const [authChecking, setAuthChecking] = React.useState(true);
  const [syncVersion, setSyncVersion] = React.useState(0);
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);
  const [activeSemester, setActiveSemester] = React.useState(() => {
    try {
      const saved = localStorage.getItem('tdtu_active_semester');
      if (saved) return saved;
      const list = window.ApiClient?.getSemesters?.() || [];
      const activeObj = Array.isArray(list) ? list.find(s => s && s.isActive) : null;
      if (activeObj?.id) return activeObj.id;
    } catch {}
    return 'hk1_2026_2027';
  });

  // Điều hướng SPA chuẩn với URL Deep-linking & Lịch sử trình duyệt (pushState / replaceState)
  const setActiveTab = React.useCallback((nextTab, options = {}) => {
    const targetTab = nextTab || 'dashboard';
    setActiveTabState(targetTab);
    setMobileSidebarOpen(false);
    try {
      if (targetTab !== 'not_found') {
        sessionStorage.setItem('tdtu_last_active_tab', targetTab);
      }
      const targetPath = window.ModuleRegistry?.getPathByTabId
        ? window.ModuleRegistry.getPathByTabId(targetTab)
        : (targetTab === 'dashboard' ? '/dashboard' : `/${targetTab}`);
      if (window.location.pathname !== targetPath) {
        if (options?.replace) {
          window.history.replaceState({ tab: targetTab }, '', targetPath);
        } else {
          window.history.pushState({ tab: targetTab }, '', targetPath);
        }
      }
    } catch {}
  }, []);

  const handleSemesterChange = React.useCallback((newSem) => {
    setActiveSemester(newSem);
    if (window.ApiClient?.setActiveSemester) {
      window.ApiClient.setActiveSemester(newSem, { broadcast: true, userSelected: true });
    } else {
      try {
        localStorage.setItem('tdtu_active_semester', newSem);
      } catch {}
      if (window.SyncManager?.broadcastSemesterChange) {
        window.SyncManager.broadcastSemesterChange(newSem);
      } else {
        window.dispatchEvent(new CustomEvent('tdtu_semester_changed', { detail: { semesterId: newSem } }));
      }
    }
  }, []);

  // Helper kiểm tra sinh viên có tên trong danh sách của học kỳ cụ thể hay không (Fail-Closed)
  const isStudentEnrolledInSemester = React.useCallback((sid, semId) => {
    if (!sid) return false;
    const cleanSid = String(sid).trim().toUpperCase();
    if (cleanSid === '52100999') return false;

    if (window.ApiClient?.isStudentEnrolledInSemester) {
      return window.ApiClient.isStudentEnrolledInSemester(cleanSid, semId, currentUser);
    }

    try {
      if (localStorage.getItem(`tdtu_students_cleared_empty_${semId}`) === 'true') return false;
      const raw = localStorage.getItem(`tdtu_imported_students_${semId}`);
      if (raw !== null) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          return arr.some(s => String(s.studentId || s.mssv || s.id || '').trim().toUpperCase() === cleanSid);
        }
      }
      if (semId === 'hk1_2026_2027') {
        const liveRaw = localStorage.getItem('tdtu_live_students_clean') || localStorage.getItem('tdtu_live_students');
        if (liveRaw !== null) {
          const liveArr = JSON.parse(liveRaw);
          if (Array.isArray(liveArr)) {
            return liveArr.some(s => String(s.studentId || s.mssv || s.id || '').trim().toUpperCase() === cleanSid);
          }
        }
        return Boolean(currentUser?.isEnrolledThisSemester === true);
      }
    } catch {}

    return false;
  }, [currentUser]);

  // Xác định học kỳ thực tế: Luôn đồng bộ chuẩn theo học kỳ activeSemester đang được chọn trên thanh điều hướng
  const effectiveSemester = activeSemester || 'hk1_2026_2027';

  // Đồng bộ URL Deep-linking 2 chiều (popstate Back/Forward) & Bảo vệ toàn vẹn phiên đăng nhập
  React.useEffect(() => {
    const syncRouteFromLocation = () => {
      try {
        const path = window.location.pathname || '/';
        if (window.ModuleRegistry?.resolveRouteByPath) {
          const resolved = window.ModuleRegistry.resolveRouteByPath(path);
          if (resolved.found) {
            setActiveTabState(resolved.tabId);
            sessionStorage.setItem('tdtu_last_active_tab', resolved.tabId);
          } else if (path !== '/' && path !== '/index.html') {
            setActiveTabState('not_found');
          }
        }
      } catch {}
    };

    window.addEventListener('popstate', syncRouteFromLocation);

    const handleStorageTamper = (e) => {
      if (e && (e.key === 'tdtu_auth_user' || e.key === 'tdtu_auth_token')) {
        const rawToken = localStorage.getItem('tdtu_auth_token');
        const rawData = localStorage.getItem('tdtu_auth_user');
        if (!rawToken || !rawData) {
          setCurrentUser(null);
          setActiveTab('dashboard', { replace: true });
          return;
        }
        const verified = window.ApiClient?.getSavedUser ? window.ApiClient.getSavedUser() : null;
        if (verified) {
          setCurrentUser(prev => {
            if (!prev) return verified;
            const pEmail = String(prev.email || '').toLowerCase().trim();
            const vEmail = String(verified.email || '').toLowerCase().trim();
            if (pEmail !== vEmail || prev.role !== verified.role) {
              window.ApiClient?.clearToken?.();
              return null;
            }
            return prev;
          });
        }
      }
    };
    window.addEventListener('storage', handleStorageTamper);

    if (window.ApiClient && window.ApiClient.initFirestoreSync) {
      window.ApiClient.initFirestoreSync();
    }

    const token = window.ApiClient?.getToken ? window.ApiClient.getToken() : null;
    const saved = window.ApiClient?.getSavedUser ? window.ApiClient.getSavedUser() : null;

    if (token && saved && saved.role && window.ApiClient?.isTdtuEmail?.(saved.email)) {
      window.ApiClient.getMe()
        .then(res => {
          const u = res?.user || (res?.role ? res : null);
          if (u && u.role && window.ApiClient?.isTdtuEmail?.(u.email) && u.email.toLowerCase() === saved.email.toLowerCase()) {
            let resolvedUser = u;
            if (u.role === 'student') {
              const curSem = window.ApiClient?.getActiveSemester?.() || 'hk1_2026_2027';
              const sid = String(u.studentId || u.mssv || '').toUpperCase();
              const liveEnrolled = sid === '52100999'
                ? false
                : (typeof window.ApiClient?.isStudentEnrolledInSemester === 'function'
                  ? window.ApiClient.isStudentEnrolledInSemester(sid, curSem, u)
                  : u.isEnrolledThisSemester !== false);
              resolvedUser = {
                ...u,
                isEnrolledThisSemester: liveEnrolled,
                roleId: liveEnrolled ? 'sv_trong_ky' : 'sv_ngoai_ky'
              };
              window.ApiClient?.setSavedUser?.(resolvedUser);
            }
            setCurrentUser(resolvedUser);
          } else {
            setCurrentUser(saved);
          }
        })
        .catch(() => {
          const recheck = window.ApiClient.getSavedUser() || saved;
          if (recheck && recheck.role && window.ApiClient?.isTdtuEmail?.(recheck.email)) {
            setCurrentUser(recheck);
          }
        })
        .finally(() => setAuthChecking(false));
    } else {
      if (window.ApiClient) window.ApiClient.clearToken();
      setCurrentUser(null);
      setAuthChecking(false);
    }

    const handleSemesterEvt = (e) => {
      if (e?.detail?.semesterId) {
        setActiveSemester(prev => (prev !== e.detail.semesterId ? e.detail.semesterId : prev));
        setSyncVersion(v => v + 1);
      }
    };
    const handleLiveDataSync = () => setSyncVersion(v => v + 1);
    window.addEventListener('tdtu_semester_changed', handleSemesterEvt);
    window.addEventListener('tdtu_data_updated', handleLiveDataSync);
    window.addEventListener('tdtu_students_updated', handleLiveDataSync);
    window.addEventListener('tdtu_semesters_updated', handleLiveDataSync);

    return () => {
      window.removeEventListener('popstate', syncRouteFromLocation);
      window.removeEventListener('storage', handleStorageTamper);
      window.removeEventListener('tdtu_semester_changed', handleSemesterEvt);
      window.removeEventListener('tdtu_data_updated', handleLiveDataSync);
      window.removeEventListener('tdtu_students_updated', handleLiveDataSync);
      window.removeEventListener('tdtu_semesters_updated', handleLiveDataSync);
    };
  }, [setActiveTab]);

  // Bảo vệ phân quyền chuyển tab nghiêm ngặt theo Ma trận Số nguyên tố (Prime RBAC)
  React.useEffect(() => {
    if (!currentUser) return;
    if (activeTab === 'not_found') return; // Giữ màn hình 404 khi truy cập URL không tồn tại
    
    const cleanEmail = String(currentUser.email || '').toLowerCase();
    const isAdmin = cleanEmail === 'duonghuuphuc@tdtu.edu.vn' || cleanEmail === 'phamvanc@tdtu.edu.vn' || (Boolean(currentUser.isAdmin) && cleanEmail !== 'nguyenvana@tdtu.edu.vn');
    const roleKey = window.PrimeRbac?.getUserRoleKey?.(currentUser) || (isAdmin ? 'thay_phuc' : (currentUser.role === 'student' ? 'sv_trong_ky' : 'giang_vien'));
    const isLecturer = roleKey === 'giang_vien' || (!isAdmin && currentUser.role === 'lecturer') || cleanEmail === 'nguyenvana@tdtu.edu.vn';
    const isFacultyStaff = isAdmin || roleKey === 'thay_phuc' || isLecturer;

    // Cả Admin & Giảng viên: Không vào declaration và profile -> Tự động chuyển về dashboard
    if (isFacultyStaff && (activeTab === 'declaration' || activeTab === 'profile')) {
      setActiveTab('dashboard', { replace: true });
      return;
    }

    // Giảng viên: Nếu đang ở các tab đã bỏ, tự động chuyển về dashboard
    if (isLecturer && ['declaration', 'profile', 'email_jd', 'semesters', 'import', 'export'].includes(activeTab)) {
      setActiveTab('dashboard', { replace: true });
      return;
    }

    // Kiểm tra sinh viên có tên trong danh sách kỳ học đang được kích hoạt hay không
    const isStudent = currentUser.role === 'student';
    let isStudentEnrolledInActiveSem = true;
    if (isStudent) {
      const sid = String(currentUser.studentId || currentUser.mssv || '').toUpperCase();
      isStudentEnrolledInActiveSem = sid === '52100999'
        ? false
        : isStudentEnrolledInSemester(sid, activeSemester);

      const expectedRoleId = isStudentEnrolledInActiveSem ? 'sv_trong_ky' : 'sv_ngoai_ky';
      if (currentUser.isEnrolledThisSemester !== isStudentEnrolledInActiveSem || currentUser.roleId !== expectedRoleId) {
        const syncedStudentUser = {
          ...currentUser,
          isEnrolledThisSemester: isStudentEnrolledInActiveSem,
          roleId: expectedRoleId
        };
        window.ApiClient?.setSavedUser?.(syncedStudentUser);
        setCurrentUser(syncedStudentUser);
      }
    }

    // Sinh viên không có trong danh sách kỳ đang kích hoạt: chuyển thành SV ngoài kỳ, chỉ xem được dashboard, profile và bulletin
    if (isStudent && !isStudentEnrolledInActiveSem) {
      if (!['dashboard', 'profile', 'bulletin', 'accounts'].includes(activeTab)) {
        setActiveTab('dashboard', { replace: true });
        return;
      }
    }

    const tabFeatureMap = {
      dashboard: 'dashboard',
      profile: 'profile',
      declaration: 'declaration',
      students: 'students',
      certs: 'certificates',
      bulletin: 'bulletin',
      email_jd: 'email_jd',
      semesters: 'semesters',
      import: 'import',
      export: 'export',
      documents: 'reporting',
      accounts: 'accounts'
    };

    const featKey = tabFeatureMap[activeTab];
    if (featKey === 'accounts') {
      return;
    }

    if (window.PrimeRbac?.checkUserPermission && featKey) {
      const hasRead = window.PrimeRbac.checkUserPermission(currentUser, featKey, 2);
      if (!hasRead) {
        setActiveTab('dashboard', { replace: true });
      }
    }
  }, [currentUser, activeTab, activeSemester, syncVersion, isStudentEnrolledInSemester, setActiveTab]);

  const handleLoginSuccess = (user, token) => {
    const candidate = user?.user || (user?.role ? user : null);
    if (!candidate || !candidate.role || !candidate.email || !window.ApiClient?.isTdtuEmail?.(candidate.email)) {
      if (window.ApiClient) window.ApiClient.clearToken();
      setCurrentUser(null);
      return;
    }
    if (token) window.ApiClient.setToken(token);
    window.ApiClient.setSavedUser(candidate);
    const verifiedUser = window.ApiClient.getSavedUser() || candidate;
    setCurrentUser(verifiedUser);
    setActiveTab('dashboard', { replace: true });
  };

  const handleLogout = () => {
    if (window.ApiClient) window.ApiClient.clearToken();
    try {
      sessionStorage.removeItem('tdtu_last_active_tab');
      window.history.replaceState(null, '', '/');
    } catch {}
    setCurrentUser(null);
    setMobileSidebarOpen(false);
    setActiveTabState('dashboard');
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-[#1f2937] text-xs px-4">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-[#003087] mr-3 shrink-0"></div>
        <span className="font-bold text-[#1f2937]">Đang kiểm tra phiên làm việc TDTU...</span>
      </div>
    );
  }

  // Nếu chưa đăng nhập, hiển thị trang đăng nhập chuyên nghiệp
  if (!currentUser) {
    return <window.LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  // Điều hướng nhanh cố định ở cạnh dưới cho Mobile (< 768px) phân theo Vai trò
  const navCleanEmail = String(currentUser.email || '').toLowerCase();
  const navIsAdmin = navCleanEmail === 'duonghuuphuc@tdtu.edu.vn' || navCleanEmail === 'phamvanc@tdtu.edu.vn' || (Boolean(currentUser.isAdmin) && navCleanEmail !== 'nguyenvana@tdtu.edu.vn');
  const navRoleKey = window.PrimeRbac?.getUserRoleKey?.(currentUser) || (navIsAdmin ? 'thay_phuc' : (currentUser.role === 'student' ? 'sv_trong_ky' : (currentUser.role === 'partner' ? 'partner' : 'giang_vien')));
  const navIsStudent = currentUser.role === 'student';
  const navIsPartner = currentUser.role === 'partner' || navRoleKey === 'partner';
  const navSid = String(currentUser.studentId || currentUser.mssv || '').toUpperCase();
  const navIsStudentEnrolled = navIsStudent ? (navSid !== '52100999' && isStudentEnrolledInSemester(navSid, activeSemester)) : false;

  const mobileBottomTabs = (() => {
    const icons = {
      dashboard: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>,
      declaration: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>,
      students: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>,
      certs: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>,
      bulletin: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg>,
      profile: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>,
      accounts: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>,
      menu: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" /></svg>,
    };
    if (navIsPartner) {
      return [
        { id: 'bulletin', label: 'Bảng tin', icon: icons.bulletin },
        { id: 'accounts', label: 'Tài khoản', icon: icons.accounts },
        { id: '__menu__', label: 'Menu', icon: icons.menu },
      ];
    }
    if (navIsStudent && navIsStudentEnrolled) {
      return [
        { id: 'dashboard', label: 'Tổng quan', icon: icons.dashboard },
        { id: 'declaration', label: 'Khai báo', icon: icons.declaration },
        { id: 'certs', label: 'Chứng chỉ', icon: icons.certs },
        { id: 'bulletin', label: 'Bảng tin', icon: icons.bulletin },
        { id: 'profile', label: 'Hồ sơ', icon: icons.profile },
      ];
    }
    if (navIsStudent && !navIsStudentEnrolled) {
      return [
        { id: 'dashboard', label: 'Tổng quan', icon: icons.dashboard },
        { id: 'bulletin', label: 'Bảng tin', icon: icons.bulletin },
        { id: 'profile', label: 'Hồ sơ', icon: icons.profile },
        { id: 'accounts', label: 'Tài khoản', icon: icons.accounts },
        { id: '__menu__', label: 'Menu', icon: icons.menu },
      ];
    }
    return [
      { id: 'dashboard', label: 'Tổng quan', icon: icons.dashboard },
      { id: 'students', label: 'Sinh viên', icon: icons.students },
      { id: 'certs', label: 'Chứng chỉ', icon: icons.certs },
      { id: 'bulletin', label: 'Bảng tin', icon: icons.bulletin },
      { id: '__menu__', label: 'Menu', icon: icons.menu },
    ];
  })();

  return (
    <div className="flex h-screen supports-[height:100dvh]:h-[100dvh] bg-white text-[#1f2937] overflow-hidden font-sans">
      {/* 1. SIDEBAR RESPONSIVE: DRAWER TRÊN MOBILE, ICON RAIL TRÊN TABLET, CỐ ĐỊNH TRÊN DESKTOP */}
      <window.Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        currentUser={currentUser}
        onLogout={handleLogout}
        activeSemester={activeSemester}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* 2. KHU VỰC NỘI DUNG CHÍNH (HEADER + SCROLLABLE BODY) */}
      <div className="flex-1 flex flex-col min-w-0 h-screen supports-[height:100dvh]:h-[100dvh] overflow-hidden">
        <window.Navbar
          currentUser={currentUser}
          activeSemester={activeSemester}
          onSemesterChange={handleSemesterChange}
          onNavigateTab={setActiveTab}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        />

        <main className="flex-1 overflow-y-auto overflow-x-hidden px-3 pt-3 pb-24 sm:px-5 sm:pt-4 md:px-6 md:py-5 bg-white w-full min-w-0">
          <div className="w-full min-w-0">
            <TabErrorBoundary key={activeTab} activeTab={activeTab} onResetToDashboard={() => setActiveTab('dashboard')}>
              {activeTab === 'not_found' && (
                <div className="p-8 max-w-xl mx-auto my-12 bg-white border border-[#e5e7eb] rounded-2xl shadow-sm text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#fef2f2] text-[#dc2626] mx-auto flex items-center justify-center font-extrabold text-xl">
                    404
                  </div>
                  <h3 className="text-[18px] font-bold text-[#1f2937]">Không tìm thấy trang yêu cầu (404 Not Found)</h3>
                  <p className="text-[12.5px] text-[#4b5563] leading-relaxed">
                    Đường dẫn URL <code className="px-1.5 py-0.5 bg-[#f1f5f9] rounded text-[#003087] font-mono">{typeof window !== 'undefined' ? window.location.pathname : ''}</code> không tồn tại trong Danh mục Phân hệ (Module Registry).
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('dashboard', { replace: true })}
                      className="px-5 py-2.5 bg-[#003087] hover:bg-[#002266] text-white rounded-lg text-[12.5px] font-bold transition shadow-xs cursor-pointer"
                    >
                      Quay về Bảng điều khiển (/dashboard)
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'dashboard' && (
                window.DashboardPage ? (
                  <window.DashboardPage
                    activeSemester={activeSemester}
                    onSemesterChange={handleSemesterChange}
                    currentUser={currentUser}
                    onNavigateTab={setActiveTab}
                  />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Bảng điều khiển...</div>
                )
              )}

              {activeTab === 'profile' && (
                window.ProfilePage ? (
                  <window.ProfilePage
                    currentUser={currentUser}
                    activeSemester={effectiveSemester}
                    onNavigateTab={setActiveTab}
                    onSemesterChange={handleSemesterChange}
                  />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Hồ sơ cá nhân...</div>
                )
              )}
              
              {activeTab === 'declaration' && (
                window.DeclarationPage ? (
                  <window.DeclarationPage
                    currentUser={currentUser}
                    activeSemester={effectiveSemester}
                    onNavigateTab={setActiveTab}
                  />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Khai báo thực tập...</div>
                )
              )}

              {activeTab === 'students' && (
                window.StudentsPage ? (
                  <window.StudentsPage
                    currentUser={currentUser}
                    activeSemester={effectiveSemester}
                    onSemesterChange={handleSemesterChange}
                  />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">
                    Đang tải trang Quản lý sinh viên...
                  </div>
                )
              )}

              {activeTab === 'certs' && currentUser?.role !== 'partner' && (
                window.CertificatesPage ? (
                  <window.CertificatesPage
                    currentUser={currentUser}
                    activeSemester={effectiveSemester}
                    onSemesterChange={handleSemesterChange}
                  />
                ) : (
                  <div className="p-12 text-center text-[#1f2937]">
                    <div className="w-8 h-8 border-3 border-[#003087] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                    <p className="text-xs font-bold">Đang nạp dữ liệu chứng chỉ ngoại ngữ...</p>
                  </div>
                )
              )}

              {activeTab === 'bulletin' && (
                window.BulletinPage ? (
                  <window.BulletinPage
                    currentUser={currentUser}
                    activeSemester={effectiveSemester}
                    onSemesterChange={handleSemesterChange}
                    onNavigateTab={setActiveTab}
                  />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Bảng tin & Tuyển dụng...</div>
                )
              )}

              {activeTab === 'email_jd' && (
                window.EmailJdPage ? (
                  <window.EmailJdPage currentUser={currentUser} onNavigateTab={setActiveTab} />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Duyệt Email JD...</div>
                )
              )}

              {activeTab === 'semesters' && (
                window.SemestersPage ? (
                  <window.SemestersPage
                    currentUser={currentUser}
                    activeSemester={activeSemester}
                    onSemesterChange={handleSemesterChange}
                    onNavigateTab={setActiveTab}
                  />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Quản lý học kỳ...</div>
                )
              )}

              {activeTab === 'import' && (
                window.ImportDataPage ? (
                  <window.ImportDataPage
                    currentUser={currentUser}
                    activeSemester={activeSemester}
                    onSemesterChange={handleSemesterChange}
                    onNavigateTab={setActiveTab}
                  />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Nhập file Excel...</div>
                )
              )}

              {activeTab === 'export' && (
                window.DocumentsPage ? (
                  <window.DocumentsPage currentUser={currentUser} activeSemester={activeSemester} onNavigateTab={setActiveTab} />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Xuất báo cáo...</div>
                )
              )}

              {activeTab === 'documents' && (
                window.DocumentsPage ? (
                  <window.DocumentsPage currentUser={currentUser} activeSemester={activeSemester} onNavigateTab={setActiveTab} />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Báo cáo & Quyết định...</div>
                )
              )}

              {activeTab === 'accounts' && (
                window.AccountsPage ? (
                  <window.AccountsPage currentUser={currentUser} onNavigateTab={setActiveTab} onSemesterChange={handleSemesterChange} activeSemester={effectiveSemester} />
                ) : (
                  <div className="p-8 text-center text-[#1f2937] font-bold">Đang tải Cài đặt hệ thống...</div>
                )
              )}
            </TabErrorBoundary>
          </div>
        </main>
      </div>

      {/* Popup thông báo nổi ở góc dưới bên phải màn hình khi Giảng viên đăng bài / Sinh viên đăng nhập */}
      <StudentNotificationToast
        currentUser={currentUser}
        onNavigateToBulletin={() => setActiveTab('bulletin')}
      />

      {/* Thanh điều hướng dưới cùng cho Mobile (< 768px) */}
      <nav
        aria-label="Điều hướng nhanh trên di động"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#e2e8f0] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] safe-bottom no-print"
      >
        <div className="flex items-stretch justify-around px-1 pt-1">
          {mobileBottomTabs.map((item) => {
            const isMenuBtn = item.id === '__menu__';
            const isActive = isMenuBtn ? mobileSidebarOpen : activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (isMenuBtn) {
                    setMobileSidebarOpen(true);
                  } else {
                    setMobileSidebarOpen(false);
                    setActiveTab(item.id);
                  }
                }}
                className={`relative flex-1 min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-lg transition cursor-pointer ${
                  isActive ? 'text-[#003087]' : 'text-[#64748b] hover:text-[#003087]'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-[#003087]" />
                )}
                <span className="shrink-0">{item.icon}</span>
                <span className={`text-[10.5px] leading-tight truncate max-w-full ${isActive ? 'font-extrabold' : 'font-semibold'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

const App = () => (
  <ErrorBoundary>
    <AppInner />
  </ErrorBoundary>
);

window.App = App;
