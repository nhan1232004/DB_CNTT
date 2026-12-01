// Bulletin Page Component - Chuẩn hóa thiết kế theo TDTU Enterprise Design System
// 1. Màu sắc giao diện: Trắng (#ffffff), Xanh dương (#003087), Đỏ (#dc2626)
// 2. Màu chữ: Chỉ Đen (#1f2937) và Đỏ (#dc2626)
// 3. Phông chữ: Body 11px-13px, Tiêu đề in đậm (font-bold)
// 4. Bố cục: Cân đối, chuẩn doanh nghiệp, văn bản mô tả căn đều (justify)
// 5. Tuyệt đối không dùng Emoji, sử dụng SVG vector chuyên nghiệp

const BulletinPage = ({ currentUser, activeSemester, onSemesterChange, onNavigateTab }) => {
  const isStudent = currentUser?.role === 'student';
  const isAdmin = Boolean(currentUser?.isAdmin);
  const isLecturer = currentUser?.role === 'lecturer';
  const isPartner = currentUser?.role === 'partner';

  const isEnrolledStudent = React.useMemo(() => {
    if (!isStudent) return false;
    if (currentUser?.isEnrolledThisSemester === false) return false;
    const cleanSid = String(currentUser?.studentId || currentUser?.mssv || '').toUpperCase();
    if (cleanSid === '52100999') return false;
    if (window.PrimeRbac?.getUserRoleKey && window.PrimeRbac.getUserRoleKey(currentUser) === 'sv_ngoai_ky') return false;
    try {
      const sem = localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
      const raw = localStorage.getItem(`tdtu_imported_students_${sem}`) || (sem === 'hk1_2026_2027' ? (localStorage.getItem('tdtu_live_students_clean') || localStorage.getItem('tdtu_live_students')) : null);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length > 0) {
          return arr.some((s: any) => String(s.mssv || s.studentId).toUpperCase() === cleanSid);
        } else if (sem !== 'hk1_2026_2027') {
          return false;
        }
      } else if (sem !== 'hk1_2026_2027') {
        return false;
      }
    } catch {}
    return true;
  }, [isStudent, currentUser]);

  // Sub-tab cho Giảng viên: 'review' | 'manage'
  const [lecturerSubTab, setLecturerSubTab] = React.useState('review');

  // Search & Filter State
  const [searchQuery, setSearchQuery] = React.useState('');
  const [fieldFilter, setFieldFilter] = React.useState('all');
  const [validityFilter, setValidityFilter] = React.useState('valid');
  const [sortBy, setSortBy] = React.useState('deadline');

  // Selected JD for detail modal
  const [selectedJdModal, setSelectedJdModal] = React.useState(null);
  const [notification, setNotification] = React.useState(null);

  // Modal Ứng tuyển JD cho Sinh viên (Form popup xác nhận CV & Cover letter)
  const [applyingJd, setApplyingJd] = React.useState(null);
  const [applyForm, setApplyForm] = React.useState({
    cvOption: 'existing',
    newCvLink: '',
    saveCvToProfile: true,
    coverLetter: ''
  });
  const [studentSavedCv, setStudentSavedCv] = React.useState('');
  const [submittingApply, setSubmittingApply] = React.useState(false);

  // Danh sách đơn ứng tuyển (Applications)
  const [applications, setApplications] = React.useState(() => window.ApiClient?.getApplications ? window.ApiClient.getApplications() : []);
  const [appStatusFilter, setAppStatusFilter] = React.useState('all');
  const [viewingAppDetail, setViewingAppDetail] = React.useState(null);

  // Email Parser & Create Modal State
  const [isEmailModalOpen, setIsEmailModalOpen] = React.useState(false);
  const [rawEmailText, setRawEmailText] = React.useState('');
  const [parsingEmail, setParsingEmail] = React.useState(false);

  // Dữ liệu Bảng tin JD, Hàng đợi Duyệt & Thông báo Giảng viên
  const [publishedJds, setPublishedJds] = React.useState(() => window.ApiClient?.getPublishedJds ? window.ApiClient.getPublishedJds() : []);
  const [reviewQueue, setReviewQueue] = React.useState(() => window.ApiClient?.getJdReviewQueue ? window.ApiClient.getJdReviewQueue() : []);
  const [announcements, setAnnouncements] = React.useState([]);
  const [showBroadcastModal, setShowBroadcastModal] = React.useState(false);

  // Modal Đăng thông báo mới từ Giảng viên / Admin
  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = React.useState(false);
  const [newAnnouncement, setNewAnnouncement] = React.useState({
    title: '',
    content: '',
    priority: 'normal',
    pinned: false
  });
  const [savingAnnouncement, setSavingAnnouncement] = React.useState(false);

  // Mục "Việc tìm người" (Task ngắn hạn kiểu Freelancer)
  const [announcementViewMode, setAnnouncementViewMode] = React.useState('gallery'); // 'gallery' | 'list'
  const [announcementsExpanded, setAnnouncementsExpanded] = React.useState(false);
  const [studentSectionTab, setStudentSectionTab] = React.useState('jds');
  const [freelanceJobs, setFreelanceJobs] = React.useState(() => {
    try {
      const raw = localStorage.getItem('tdtu_freelance_jobs');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [freelanceSearch, setFreelanceSearch] = React.useState('');
  const [freelancePriorityFilter, setFreelancePriorityFilter] = React.useState('all');
  const [isCreateFreelanceOpen, setIsCreateFreelanceOpen] = React.useState(false);
  const [savingFreelance, setSavingFreelance] = React.useState(false);
  const [newFreelanceJob, setNewFreelanceJob] = React.useState({
    title: '',
    description: '',
    requirements: '',
    deadline: '',
    priority: 'normal',
    compensation: '',
    label: '',
    colorMode: 'preset', // 'preset' | 'custom'
    gradientId: 'blue',
    customColor: '#003087'
  });

  const FREELANCE_GRADIENTS = [
    { id: 'blue', name: 'TDTU Blue', bg: 'linear-gradient(135deg, #ffffff 0%, #ebf3ff 100%)', border: '#bfdbfe', accent: '#003087' },
    { id: 'red', name: 'Emergency Red', bg: 'linear-gradient(135deg, #ffffff 0%, #fef2f2 100%)', border: '#fecaca', accent: '#dc2626' },
    { id: 'amber', name: 'Sunset Amber', bg: 'linear-gradient(135deg, #ffffff 0%, #fffbeb 100%)', border: '#fde68a', accent: '#d97706' },
    { id: 'emerald', name: 'Emerald Mint', bg: 'linear-gradient(135deg, #ffffff 0%, #ecfdf5 100%)', border: '#a7f3d0', accent: '#059669' },
    { id: 'violet', name: 'Royal Violet', bg: 'linear-gradient(135deg, #ffffff 0%, #f5f3ff 100%)', border: '#ddd6fe', accent: '#7c3aed' },
    { id: 'cyan', name: 'Ocean Cyan', bg: 'linear-gradient(135deg, #ffffff 0%, #ecfeff 100%)', border: '#a5f3fc', accent: '#0891b2' },
    { id: 'rose', name: 'Rose Pink', bg: 'linear-gradient(135deg, #ffffff 0%, #fdf2f8 100%)', border: '#fbcfe8', accent: '#db2777' },
    { id: 'slate', name: 'Slate Pro', bg: 'linear-gradient(135deg, #ffffff 0%, #f1f5f9 100%)', border: '#cbd5e1', accent: '#334155' }
  ];
  const [selectedFreelanceJob, setSelectedFreelanceJob] = React.useState(null);
  const [applyingFreelanceJob, setApplyingFreelanceJob] = React.useState(null);
  const [freelanceApplyForm, setFreelanceApplyForm] = React.useState({
    contact: '',
    note: ''
  });
  const [inspectingStudentProfile, setInspectingStudentProfile] = React.useState(null);
  const [confirmSelectApplicantModal, setConfirmSelectApplicantModal] = React.useState(null);

  const handleOpenStudentProfileModal = ({ studentId, studentName, classId = '', cvLink = '' }) => {
    const sid = String(studentId || '').trim().toUpperCase();
    if (!sid) return;
    const cachedAch = window.ApiClient?.getStudentAchievements ? window.ApiClient.getStudentAchievements(sid) : [];
    let foundStudent = null;
    try {
      const activeSem = activeSemester || window.ApiClient?.getActiveSemester?.() || 'hk1_2026_2027';
      const cached = window.ApiClient?.getCachedStudentsSync?.(activeSem, { enrich: false });
      if (Array.isArray(cached?.list)) {
        foundStudent = cached.list.find(s => String(s.mssv || s.studentId || '').toUpperCase() === sid) || null;
      }
    } catch {}
    const resolvedCv = cvLink || foundStudent?.cvLink || foundStudent?.cvDriveLink || (window.ApiClient?.getStudentCvLink ? window.ApiClient.getStudentCvLink(sid) : '');
    const cachedBasicCv = foundStudent?.basicCv || (window.ApiClient?.getStudentBasicCv ? window.ApiClient.getStudentBasicCv(sid) : null);

    setInspectingStudentProfile({
      studentId: sid,
      studentName: studentName || foundStudent?.fullName || foundStudent?.name || sid,
      classId: classId || foundStudent?.className || foundStudent?.class || '',
      major: foundStudent?.major || '',
      gpa10: foundStudent?.gpa10 ?? null,
      academicRank: foundStudent?.academicRank || '',
      cvLink: resolvedCv,
      basicCv: cachedBasicCv,
      achievements: Array.isArray(cachedAch) ? cachedAch : [],
      loading: Boolean(window.ApiClient?.fetchStudentAchievements)
    });

    if (!resolvedCv && window.ApiClient?.fetchStudentCvLink) {
      window.ApiClient.fetchStudentCvLink(sid).then(remoteCv => {
        if (remoteCv) {
          setInspectingStudentProfile(prev => (prev && prev.studentId === sid)
            ? { ...prev, cvLink: remoteCv }
            : prev
          );
        }
      }).catch(() => {});
    }

    if (window.ApiClient?.fetchStudentBasicCv) {
      window.ApiClient.fetchStudentBasicCv(sid).then(freshCv => {
        if (freshCv) {
          setInspectingStudentProfile(prev => (prev && prev.studentId === sid)
            ? { ...prev, basicCv: freshCv, cvLink: prev.cvLink || freshCv.cvDriveLink || '' }
            : prev
          );
        }
      }).catch(() => {});
    }

    if (window.ApiClient?.fetchStudentAchievements) {
      window.ApiClient.fetchStudentAchievements(sid).then(list => {
        setInspectingStudentProfile(prev => (prev && prev.studentId === sid)
          ? { ...prev, achievements: Array.isArray(list) ? list : prev.achievements, loading: false }
          : prev
        );
      }).catch(() => {
        setInspectingStudentProfile(prev => (prev && prev.studentId === sid) ? { ...prev, loading: false } : prev);
      });
    }

    if (window.ApiClient?.fetchStudentGpa10) {
      const sem = activeSemester || window.ApiClient?.getActiveSemester?.() || 'hk1_2026_2027';
      window.ApiClient.fetchStudentGpa10(sid, sem).then(gpaInfo => {
        if (gpaInfo && gpaInfo.gpa10 !== undefined && gpaInfo.gpa10 !== null) {
          setInspectingStudentProfile(prev => (prev && prev.studentId === sid)
            ? { ...prev, gpa10: gpaInfo.gpa10, academicRank: gpaInfo.academicRank || prev.academicRank }
            : prev
          );
        }
      }).catch(() => {});
    }
  };

  React.useEffect(() => {
    const loadData = async () => {
      if (window.ApiClient) {
        const localJds = window.ApiClient.getPublishedJds();
        setPublishedJds(localJds);
        setReviewQueue(window.ApiClient.getJdReviewQueue());

        // Đồng bộ dữ liệu JD thực tế từ Firestore nếu có
        if ((window as any).FirebaseService?.db) {
          try {
            const snap = await (window as any).FirebaseService.db.collection('tdtu_jds').get();
            if (snap) {
              const remoteJds: any[] = [];
              if (!snap.empty) {
                snap.forEach((doc: any) => {
                  const data = doc.data();
                  const id = doc.id || data.id;
                  if (id && !String(id).startsWith('post-jd-')) {
                    remoteJds.push({ id, ...data });
                  }
                });
              }
              setPublishedJds(remoteJds);
              try { localStorage.setItem('tdtu_published_jds', JSON.stringify(remoteJds)); } catch {}
            }
          } catch {}

          // Đồng bộ danh sách "Việc tìm người" từ Firestore nếu có
          try {
            const fSnap = await (window as any).FirebaseService.db.collection('tdtu_freelance_jobs').get();
            if (fSnap) {
              const remoteJobs: any[] = [];
              if (!fSnap.empty) {
                fSnap.forEach((doc: any) => {
                  const data = doc.data();
                  remoteJobs.push({ id: doc.id || data.id, ...data });
                });
              }
              remoteJobs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
              setFreelanceJobs(remoteJobs);
              try { localStorage.setItem('tdtu_freelance_jobs', JSON.stringify(remoteJobs)); } catch {}
            }
          } catch {}
        }

        // Hợp nhất thông báo học vụ hệ thống (tdtu_notifications) và thông báo giảng viên
        const sysNotifs = (window.ApiClient.getNotifications ? window.ApiClient.getNotifications(currentUser) : []) || [];
        // Lọc bỏ các thông báo cập nhật hồ sơ cá nhân của sinh viên (chỉ dành riêng cho thanh bên của GV/Admin)
        const filteredSysNotifs = sysNotifs.filter(n => n && n.type !== 'student_declaration_update' && n.type !== 'declaration' && !n.metadata?.isStudentDeclaration);
        const normSysNotifs = filteredSysNotifs.map(n => ({
          id: n.id,
          title: n.title || n.subject || 'Thông báo học vụ',
          content: n.content || '',
          priority: n.priority || 'normal',
          date: n.timestamp || n.time || (n.createdAt ? new Date(n.createdAt).toLocaleDateString('vi-VN') : '01/09/2026'),
          author: n.senderName || 'Ban Quản trị Khoa CNTT',
          authorRole: n.senderRole === 'admin' ? 'Ban Quản trị Khoa' : 'Giảng viên',
          targetAudience: n.targetAudienceLabel || n.targetAudience || 'Toàn trường',
          isBroadcast: true
        }));

        let lecturerAncs = window.ApiClient.getLecturerAnnouncements ? window.ApiClient.getLecturerAnnouncements() : [];
        if (window.ApiClient.fetchLecturerAnnouncements) {
          try {
            const remoteAncs = await window.ApiClient.fetchLecturerAnnouncements();
            if (Array.isArray(remoteAncs)) lecturerAncs = remoteAncs;
          } catch {}
        }

        const seenIds = new Set();
        const seenTitles = new Set();
        const merged = [];
        const deletedNotifs = new Set(window.ApiClient?.getDeletedNotificationIds ? window.ApiClient.getDeletedNotificationIds().map(String) : []);
        const deletedAncs = new Set(window.ApiClient?.getDeletedAnnouncementIds ? window.ApiClient.getDeletedAnnouncementIds().map(String) : []);

        for (const item of [...normSysNotifs, ...lecturerAncs]) {
          if (!item || !item.id) continue;
          const sId = String(item.id);
          if (deletedNotifs.has(sId) || deletedAncs.has(sId)) continue;

          // Phân luồng và cách ly thông báo theo học kỳ đang chọn
          const sem = item.semesterId || item.semester;
          const curSem = activeSemester || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
          if (sem && sem !== curSem) continue;
          if (!sem && curSem !== 'hk1_2026_2027') continue;

          // Chuẩn hóa tiêu đề để chống trùng lặp giữa thông báo bảng tin & thông báo hệ thống
          const normTitle = String(item.title || item.subject || '').trim().toLowerCase().replace(/^\[.*?\]\s*/, '');
          if (seenIds.has(sId) || (normTitle && seenTitles.has(normTitle))) {
            continue;
          }
          seenIds.add(sId);
          if (normTitle) seenTitles.add(normTitle);
          merged.push(item);
        }
        setAnnouncements(merged);

        // Tải danh sách đơn ứng tuyển
        if (window.ApiClient?.fetchApplications) {
          try {
            const apps = await window.ApiClient.fetchApplications();
            if (Array.isArray(apps)) setApplications(apps);
          } catch {}
        } else if (window.ApiClient?.getApplications) {
          setApplications(window.ApiClient.getApplications());
        }
      }
    };
    loadData();

    const handleJds = (e) => { if (e.detail) setPublishedJds(e.detail); else loadData(); };
    const handleQueue = (e) => { if (e.detail) setReviewQueue(e.detail); else loadData(); };
    const handleAncs = () => { loadData(); };
    const handleStorage = () => { loadData(); };
    const handleApps = () => {
      if (window.ApiClient?.getApplications) {
        setApplications(window.ApiClient.getApplications());
      }
    };
    const handleAppsUpdate = (e) => {
      if (e && e.detail && Array.isArray(e.detail)) {
        setApplications(e.detail);
      } else {
        handleApps();
      }
    };

    let bc = null;
    try {
      bc = new BroadcastChannel('tdtu_realtime_sync');
      bc.onmessage = (msg) => {
        if (!msg.data || 
            msg.data.type === 'announcements_updated' || 
            msg.data.type === 'announcement_deleted' ||
            msg.data.type === 'notification_deleted' ||
            msg.data.type === 'jd_updated' || 
            msg.data.type === 'notification_sent' ||
            msg.data.type === 'application_submitted' ||
            msg.data.type === 'application_approved' ||
            msg.data.type === 'application_rejected' ||
            msg.data.type === 'freelance_jobs_updated') {
          loadData();
        }
      };
    } catch {}

    window.addEventListener('tdtu_jds_updated', handleJds);
    window.addEventListener('tdtu_jd_queue_updated', handleQueue);
    window.addEventListener('tdtu_announcements_updated', handleAncs);
    window.addEventListener('tdtu_notification_sent', loadData);
    window.addEventListener('tdtu_notification_received', loadData);
    window.addEventListener('tdtu_notifications_updated', loadData);
    window.addEventListener('tdtu_applications_updated', handleAppsUpdate);
    window.addEventListener('tdtu_application_submitted', handleApps);
    window.addEventListener('tdtu_application_approved', handleApps);
    window.addEventListener('tdtu_application_rejected', handleApps);
    window.addEventListener('tdtu_semester_changed', loadData);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleStorage);
    return () => {
      window.removeEventListener('tdtu_jds_updated', handleJds);
      window.removeEventListener('tdtu_jd_queue_updated', handleQueue);
      window.removeEventListener('tdtu_announcements_updated', handleAncs);
      window.removeEventListener('tdtu_notification_sent', loadData);
      window.removeEventListener('tdtu_notification_received', loadData);
      window.removeEventListener('tdtu_notifications_updated', loadData);
      window.removeEventListener('tdtu_applications_updated', handleAppsUpdate);
      window.removeEventListener('tdtu_application_submitted', handleApps);
      window.removeEventListener('tdtu_application_approved', handleApps);
      window.removeEventListener('tdtu_application_rejected', handleApps);
      window.removeEventListener('tdtu_semester_changed', loadData);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleStorage);
      if (bc) { try { bc.close(); } catch {} }
    };
  }, [currentUser, activeSemester]);

  // Mở Popup Form xác nhận Ứng tuyển vị trí thực tập
  const handleOpenApplyModal = (jd) => {
    if (!isEnrolledStudent) {
      alert('Bạn chưa có tên trong danh sách đăng ký học phần thực tập học kỳ này nên không thể nộp hồ sơ ứng tuyển.');
      return;
    }
    const studentId = String(currentUser?.studentId || '522H0045').toUpperCase();
    let savedCv = '';
    if (window.ApiClient?.getCachedCv) {
      savedCv = window.ApiClient.getCachedCv(studentId);
    }
    if (!savedCv && window.ApiClient?.getStudentCvLink) {
      savedCv = window.ApiClient.getStudentCvLink(studentId);
    }
    setStudentSavedCv(savedCv || '');
    setApplyForm({
      cvOption: savedCv ? 'existing' : 'new',
      newCvLink: '',
      saveCvToProfile: true,
      coverLetter: `Kính gửi Ban Tuyển dụng ${jd.company},\n\nEm tên là ${currentUser?.fullName || currentUser?.name || 'Nguyễn Hữu Nhân'}, sinh viên khoa Công nghệ Thông tin - Trường Đại học Tôn Đức Thắng (MSSV: ${studentId}).\n\nEm rất quan tâm và mong muốn được ứng tuyển vào vị trí "${jd.position}" trong đợt thực tập tốt nghiệp này. Với nền tảng kiến thức đã tích lũy và tinh thần trách nhiệm cao, em tin rằng mình sẽ hoàn thành tốt các nhiệm vụ được giao và đóng góp tích cực cho Quý công ty.\n\nKính mong Quý công ty xem xét hồ sơ và tạo cơ hội để em được tham gia phỏng vấn tiếp nhận thực tập.\n\nEm xin chân thành cảm ơn!`
    });
    setApplyingJd(jd);
    setSelectedJdModal(null);
  };

  // Nộp Hồ sơ Ứng tuyển Thực tập tới Doanh nghiệp
  const handleSubmitApplication = async (e) => {
    if (e) e.preventDefault();
    if (!applyingJd) return;

    const studentId = String(currentUser?.studentId || '522H0045').toUpperCase();
    const effectiveCv = applyForm.cvOption === 'existing' ? studentSavedCv : applyForm.newCvLink.trim();

    if (!effectiveCv) {
      alert('Vui lòng cung cấp đường link Google Drive chia sẻ CV của bạn để nộp hồ sơ ứng tuyển.');
      return;
    }

    if (!effectiveCv.startsWith('http://') && !effectiveCv.startsWith('https://')) {
      alert('Đường link CV không hợp lệ. Vui lòng nhập link bắt đầu bằng https://');
      return;
    }

    setSubmittingApply(true);
    try {
      if (applyForm.cvOption === 'new' && applyForm.saveCvToProfile && window.ApiClient?.saveStudentCvLink) {
        window.ApiClient.saveStudentCvLink(studentId, effectiveCv);
      }

      let studentClass = currentUser?.classId || currentUser?.className || '';
      let studentMajor = currentUser?.major || '';
      if (!studentClass || !studentMajor) {
        try {
          const raw = localStorage.getItem('tdtu_imported_students_hk1_2026_2027') || localStorage.getItem('tdtu_live_students_clean');
          if (raw) {
            const arr = JSON.parse(raw);
            const found = arr.find((s) => String(s.mssv || s.studentId).toUpperCase() === studentId);
            if (found) {
              if (!studentClass) studentClass = found.class || found.className || '';
              if (!studentMajor) studentMajor = found.major || '';
            }
          }
        } catch {}
      }

      if (window.ApiClient?.submitJdApplication) {
        await window.ApiClient.submitJdApplication({
          studentId,
          studentName: currentUser?.fullName || currentUser?.name || 'Nguyễn Hữu Nhân',
          studentEmail: currentUser?.email || `${studentId.toLowerCase()}@student.tdtu.edu.vn`,
          classId: studentClass,
          major: studentMajor,
          jdId: applyingJd.id,
          companyName: applyingJd.company,
          position: applyingJd.position,
          taxCode: applyingJd.taxCode || '',
          address: applyingJd.address || '',
          contactPerson: applyingJd.contact?.split('·')[0]?.trim() || '',
          contactEmail: applyingJd.contact?.split('·')[1]?.trim() || applyingJd.sourceEmail || '',
          cvLink: effectiveCv,
          coverLetter: applyForm.coverLetter.trim()
        });
      }

      setNotification({
        type: 'success',
        text: `Đã gửi hồ sơ ứng tuyển tới [${applyingJd.company}] thành công! Yêu cầu đang được chuyển đến Doanh nghiệp để xét duyệt tiếp nhận.`
      });
      setApplyingJd(null);

      if (window.ApiClient?.fetchApplications) {
        const fresh = await window.ApiClient.fetchApplications();
        setApplications(fresh);
      }
    } catch (err) {
      alert('Lỗi gửi hồ sơ ứng tuyển: ' + err.message);
    } finally {
      setSubmittingApply(false);
    }
  };

  // Phê duyệt tiếp nhận thực tập (Doanh nghiệp hoặc Giảng viên/Admin đại diện duyệt)
  const handleApproveApplication = async (app) => {
    if (!window.confirm(`Xác nhận phê duyệt tiếp nhận sinh viên ${app.studentName} (${app.studentId}) vào vị trí thực tập tại ${app.company}?`)) return;
    try {
      if (window.ApiClient?.approveJdApplication) {
        await window.ApiClient.approveJdApplication(app.id);
        setNotification({
          type: 'success',
          text: `Đã phê duyệt tiếp nhận thành công! Hệ thống đã cập nhật trạng thái "Đã có nơi TT" cho sinh viên ${app.studentName}.`
        });
        const fresh = window.ApiClient.getApplications ? window.ApiClient.getApplications() : [];
        setApplications(fresh);
      }
    } catch (err) {
      alert('Lỗi phê duyệt: ' + err.message);
    }
  };

  // Từ chối đơn ứng tuyển
  const handleRejectApplication = async (app) => {
    const reason = prompt(`Nhập lý do từ chối hồ sơ của sinh viên ${app.studentName} (tùy chọn):`, 'Chưa phù hợp với yêu cầu đợt tuyển này');
    if (reason === null) return;
    try {
      if (window.ApiClient?.rejectJdApplication) {
        await window.ApiClient.rejectJdApplication(app.id, reason);
        setNotification({
          type: 'success',
          text: `Đã gửi kết quả từ chối hồ sơ tới sinh viên ${app.studentName}.`
        });
        const fresh = window.ApiClient.getApplications ? window.ApiClient.getApplications() : [];
        setApplications(fresh);
      }
    } catch (err) {
      alert('Lỗi từ chối: ' + err.message);
    }
  };

  const handleSelectAsInternship = (jd) => {
    handleOpenApplyModal(jd);
  };

  const handleApproveReview = async (item: any) => {
    try {
      if ((window as any).ApiClient?.approveJdReview) {
        await (window as any).ApiClient.approveJdReview(item);
      } else if ((window as any).ApiClient?.approveJd) {
        await (window as any).ApiClient.approveJd(item);
      }
      setNotification({
        type: 'success',
        text: `Đã phê duyệt và xuất bản tin tuyển dụng của [${item.company}] lên Bảng tin sinh viên!`
      });
      if ((window as any).ApiClient?.getPublishedJds) {
        setPublishedJds((window as any).ApiClient.getPublishedJds());
      }
      if ((window as any).ApiClient?.getJdReviewQueue) {
        setReviewQueue((window as any).ApiClient.getJdReviewQueue());
      }
    } catch (e: any) {
      alert('Lỗi duyệt: ' + e.message);
    }
  };

  const handleRejectReview = async (item: any) => {
    try {
      if ((window as any).ApiClient?.rejectJdReview) {
        await (window as any).ApiClient.rejectJdReview(item);
      } else if ((window as any).ApiClient?.rejectJd) {
        await (window as any).ApiClient.rejectJd(item.id);
      }
      setNotification({
        type: 'success',
        text: `Đã từ chối tin tuyển dụng của [${item.company}].`
      });
      if ((window as any).ApiClient?.getJdReviewQueue) {
        setReviewQueue((window as any).ApiClient.getJdReviewQueue());
      }
    } catch (e: any) {
      alert('Lỗi từ chối: ' + e.message);
    }
  };

  const handleParseEmail = async () => {
    if (!rawEmailText.trim()) return;
    setParsingEmail(true);
    try {
      let companyName = 'Doanh nghiệp Đối tác';
      const lines = rawEmailText.split('\n');
      for (const line of lines) {
        if (line.toLowerCase().includes('công ty') || line.toLowerCase().includes('tập đoàn') || line.toLowerCase().includes('company')) {
          companyName = line.replace(/công ty|tnhh|cổ phần|cp|tập đoàn/gi, '').trim() || companyName;
          break;
        }
      }

      const newQueueItem = {
        id: 'JD_' + Date.now(),
        company: isPartner ? (currentUser?.companyName || currentUser?.name || companyName) : companyName,
        taxCode: currentUser?.taxCode || '0101778115',
        position: 'Thực tập sinh Công nghệ Thông tin',
        senderEmail: currentUser?.email || 'forwarded-partner@tdtu.edu.vn',
        emailDate: new Date().toLocaleDateString('vi-VN'),
        field: currentUser?.field || 'Phần mềm',
        slots: 2,
        salary: '4.500.000 VNĐ/tháng',
        summary: rawEmailText.slice(0, 160) + '...',
        pdfFile: 'JD_Attached_' + (companyName.replace(/\s+/g, '')) + '.pdf',
        status: 'Chờ duyệt'
      };

      if (window.ApiClient?.createJd) {
        await window.ApiClient.createJd(newQueueItem, isPartner ? 'partner' : 'lecturer');
      }

      setIsEmailModalOpen(false);
      setRawEmailText('');
      setNotification({
        type: 'success',
        text: isPartner
          ? `Tin tuyển dụng từ [${companyName}] đã được gửi tới Khoa CNTT để phê duyệt.`
          : 'Đã thêm JD vào hàng đợi duyệt.'
      });
    } catch (err) {
      setNotification({
        type: 'error',
        text: err?.message || 'Không thể bóc tách nội dung email.'
      });
    } finally {
      setParsingEmail(false);
    }
  };

  const handleCreateAnnouncement = async (e) => {
    if (e) e.preventDefault();
    if (!newAnnouncement.title.trim() || !newAnnouncement.content.trim()) {
      alert('Vui lòng nhập Tiêu đề và Nội dung thông báo.');
      return;
    }
    setSavingAnnouncement(true);
    try {
      if (window.ApiClient?.createLecturerAnnouncement) {
        await window.ApiClient.createLecturerAnnouncement({
          ...newAnnouncement,
          semesterId: activeSemester || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027',
          author: currentUser?.name || 'Giảng viên Khoa CNTT',
          authorRole: currentUser?.department || (isAdmin ? 'Ban Quản trị Khoa CNTT' : 'Giảng viên Hướng dẫn')
        });
      }
      try {
        const bc = new BroadcastChannel('tdtu_realtime_sync');
        bc.postMessage({ type: 'new_announcement', announcement: { ...newAnnouncement, author: currentUser?.name || 'Giảng viên Khoa CNTT', date: new Date().toLocaleDateString('vi-VN') } });
        bc.close();
      } catch {}
      window.dispatchEvent(new CustomEvent('tdtu_announcements_updated', { detail: { ...newAnnouncement, author: currentUser?.name || 'Giảng viên Khoa CNTT', date: new Date().toLocaleDateString('vi-VN') } }));

      setNotification({ type: 'success', text: 'Đã đăng thông báo mới thành công lên Bảng tin!' });
      setIsAnnouncementModalOpen(false);
      setNewAnnouncement({ title: '', content: '', priority: 'normal', pinned: false });
    } catch (err) {
      alert('Lỗi đăng thông báo: ' + err.message);
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const handleDeleteAnnouncement = async (id) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa thông báo này?')) return;
    try {
      // 1. Cập nhật state UI ngay lập tức
      setAnnouncements(prev => prev.filter(a => String(a.id) !== String(id)));

      // 2. Xóa triệt để ở cả 2 dịch vụ (Lecturer Announcements & System Notifications)
      if (window.ApiClient?.deleteLecturerAnnouncement) {
        await window.ApiClient.deleteLecturerAnnouncement(id);
      }
      if (window.ApiClient?.deleteNotification) {
        await window.ApiClient.deleteNotification(id, currentUser);
      }

      setNotification({ type: 'success', text: 'Đã xóa thông báo vĩnh viễn thành công.' });
    } catch (err) {
      alert('Lỗi xóa thông báo: ' + (err?.message || err));
    }
  };

  // --- HANDLERS CHO MỤC "VIỆC TÌM NGƯỜI" ---
  const persistFreelanceJobs = (nextJobs) => {
    setFreelanceJobs(nextJobs);
    try {
      localStorage.setItem('tdtu_freelance_jobs', JSON.stringify(nextJobs));
    } catch {}
    try {
      const bc = new BroadcastChannel('tdtu_realtime_sync');
      bc.postMessage({ type: 'freelance_jobs_updated' });
      bc.close();
    } catch {}
  };

  const getFreelancePriorityMeta = (priority) => {
    if (priority === 'urgent') {
      return {
        label: 'Khẩn cấp',
        badgeClass: 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]',
        cardAccent: 'border-l-4 border-l-[#dc2626]'
      };
    }
    if (priority === 'priority') {
      return {
        label: 'Ưu tiên',
        badgeClass: 'bg-[#ebf3ff] text-[#003087] border-[#bfdbfe]',
        cardAccent: 'border-l-4 border-l-[#003087]'
      };
    }
    return {
      label: 'Bình thường',
      badgeClass: 'bg-[#f8fafc] text-[#4b5563] border-[#e5e7eb]',
      cardAccent: ''
    };
  };

  const getFreelanceDeadlineInfo = (deadlineStr) => {
    if (!deadlineStr) return { text: 'Không giới hạn', badgeText: '', isExpired: false };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(deadlineStr + 'T00:00:00');
    if (isNaN(target.getTime())) {
      return { text: deadlineStr, badgeText: '', isExpired: false };
    }
    const diffDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    const formatted = target.toLocaleDateString('vi-VN');
    if (diffDays < 0) return { text: formatted, badgeText: 'Đã hết hạn', isExpired: true };
    if (diffDays === 0) return { text: formatted, badgeText: 'Hạn hôm nay', isExpired: false };
    return { text: formatted, badgeText: `Còn ${diffDays} ngày`, isExpired: false };
  };

  const getFreelanceCardStyle = (job) => {
    if (job?.colorMode === 'custom' && job?.customColor) {
      const hex = job.customColor;
      return {
        background: `linear-gradient(135deg, #ffffff 0%, ${hex}18 100%)`,
        borderColor: `${hex}55`,
        borderLeftWidth: '4px',
        borderLeftColor: hex
      };
    }
    const preset = FREELANCE_GRADIENTS.find(g => g.id === job?.gradientId) || FREELANCE_GRADIENTS[0];
    return {
      background: preset.bg,
      borderColor: preset.border,
      borderLeftWidth: '4px',
      borderLeftColor: preset.accent
    };
  };

  const formatFreelancePostedDate = (createdAt) => {
    if (!createdAt) return new Date().toLocaleDateString('vi-VN');
    try {
      return new Date(createdAt).toLocaleDateString('vi-VN');
    } catch {
      return '—';
    }
  };

  const handleCreateFreelanceJob = async (e) => {
    if (e) e.preventDefault();
    if (!newFreelanceJob.title.trim() || !newFreelanceJob.description.trim() || !newFreelanceJob.deadline) {
      alert('Vui lòng nhập đầy đủ Tên job, Mô tả công việc và Thời hạn.');
      return;
    }
    setSavingFreelance(true);
    try {
      const curSem = activeSemester || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
      const jobId = `fl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const jobItem = {
        id: jobId,
        title: newFreelanceJob.title.trim(),
        description: newFreelanceJob.description.trim(),
        requirements: newFreelanceJob.requirements.trim(),
        deadline: newFreelanceJob.deadline,
        priority: newFreelanceJob.priority || 'normal',
        compensation: newFreelanceJob.compensation.trim(),
        label: newFreelanceJob.label.trim() || (newFreelanceJob.priority === 'urgent' ? 'Emergency / Khẩn' : ''),
        colorMode: newFreelanceJob.colorMode || 'preset',
        gradientId: newFreelanceJob.gradientId || 'blue',
        customColor: newFreelanceJob.customColor || '#003087',
        status: 'open',
        authorName: currentUser?.fullName || currentUser?.name || (isPartner ? 'Doanh nghiệp Đối tác' : 'Giảng viên Khoa CNTT'),
        authorRole: isPartner ? 'Doanh nghiệp' : (isAdmin ? 'Ban Quản trị Khoa' : 'Giảng viên'),
        semesterId: curSem,
        createdAt: Date.now(),
        applicants: []
      };

      if ((window as any).FirebaseService?.db) {
        try {
          await (window as any).FirebaseService.db.collection('tdtu_freelance_jobs').doc(jobId).set(jobItem);
        } catch {}
      }

      persistFreelanceJobs([jobItem, ...freelanceJobs]);
      setIsCreateFreelanceOpen(false);
      setNewFreelanceJob({
        title: '',
        description: '',
        requirements: '',
        deadline: '',
        priority: 'normal',
        compensation: '',
        label: '',
        colorMode: 'preset',
        gradientId: 'blue',
        customColor: '#003087'
      });
      setNotification({ type: 'success', text: `Đã đăng việc "${jobItem.title}" lên mục Việc tìm người!` });
      if (!isStudent) setLecturerSubTab('freelance');
    } catch (err) {
      alert('Lỗi đăng việc: ' + (err?.message || err));
    } finally {
      setSavingFreelance(false);
    }
  };

  const handleToggleFreelanceStatus = async (job) => {
    const nextStatus = job.status === 'closed' ? 'open' : 'closed';
    const updated = freelanceJobs.map(item =>
      item.id === job.id ? { ...item, status: nextStatus } : item
    );
    if ((window as any).FirebaseService?.db) {
      try {
        await (window as any).FirebaseService.db.collection('tdtu_freelance_jobs').doc(job.id).update({ status: nextStatus });
      } catch {}
    }
    persistFreelanceJobs(updated);
    if (selectedFreelanceJob?.id === job.id) {
      setSelectedFreelanceJob({ ...job, status: nextStatus });
    }
    setNotification({
      type: 'success',
      text: nextStatus === 'closed' ? `Đã đóng việc "${job.title}".` : `Đã mở lại việc "${job.title}".`
    });
  };

  const handleDeleteFreelanceJob = async (jobId) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa việc tìm người này?')) return;
    if ((window as any).FirebaseService?.db) {
      try {
        await (window as any).FirebaseService.db.collection('tdtu_freelance_jobs').doc(jobId).delete();
      } catch {}
    }
    persistFreelanceJobs(freelanceJobs.filter(j => j.id !== jobId));
    if (selectedFreelanceJob?.id === jobId) setSelectedFreelanceJob(null);
    setNotification({ type: 'success', text: 'Đã xóa việc tìm người thành công.' });
  };

  const handleOpenFreelanceApply = (job) => {
    setApplyingFreelanceJob(job);
    setFreelanceApplyForm({
      contact: currentUser?.email || currentUser?.phone || '',
      note: ''
    });
  };

  const handleSubmitFreelanceApply = async (e) => {
    if (e) e.preventDefault();
    if (!applyingFreelanceJob) return;
    if (applyingFreelanceJob.status === 'closed' || applyingFreelanceJob.selectedApplicant) {
      setNotification({ type: 'error', text: 'Công việc này đã đóng hoặc đã chọn được sinh viên thực hiện.' });
      setApplyingFreelanceJob(null);
      return;
    }
    if (!freelanceApplyForm.contact.trim()) {
      alert('Vui lòng nhập thông tin liên hệ (Email / SĐT / Zalo) để người đăng liên hệ.');
      return;
    }

    const sid = String(currentUser?.studentId || currentUser?.mssv || '522H0045').toUpperCase();
    const sname = currentUser?.fullName || currentUser?.name || 'Sinh viên TDTU';
    const existingApplicants = Array.isArray(applyingFreelanceJob.applicants) ? applyingFreelanceJob.applicants : [];
    if (existingApplicants.some(a => String(a.studentId).toUpperCase() === sid)) {
      setNotification({ type: 'error', text: 'Bạn đã đăng ký nhận việc này rồi.' });
      setApplyingFreelanceJob(null);
      return;
    }

    const newApplicant = {
      studentId: sid,
      studentName: sname,
      contact: freelanceApplyForm.contact.trim(),
      note: freelanceApplyForm.note.trim(),
      appliedAt: Date.now()
    };
    const nextApplicants = [...existingApplicants, newApplicant];
    const updated = freelanceJobs.map(item =>
      item.id === applyingFreelanceJob.id ? { ...item, applicants: nextApplicants } : item
    );

    if ((window as any).FirebaseService?.db) {
      try {
        await (window as any).FirebaseService.db.collection('tdtu_freelance_jobs').doc(applyingFreelanceJob.id).update({
          applicants: nextApplicants
        });
      } catch {}
    }

    persistFreelanceJobs(updated);
    setApplyingFreelanceJob(null);
    setNotification({ type: 'success', text: `Đã gửi đăng ký nhận việc "${applyingFreelanceJob.title}" thành công!` });
  };

  // Xác nhận chọn 1 sinh viên cho task -> tự động đóng task không nhận thêm người nữa
  const handleSelectFreelanceApplicant = async (job, applicant) => {
    if (!job || !applicant) return;
    setConfirmSelectApplicantModal(null);

    const selectedInfo = {
      studentId: applicant.studentId,
      studentName: applicant.studentName,
      contact: applicant.contact || '',
      selectedAt: Date.now(),
      selectedBy: currentUser?.fullName || currentUser?.name || (isPartner ? 'Doanh nghiệp Đối tác' : 'Giảng viên')
    };

    const updated = freelanceJobs.map(item =>
      item.id === job.id ? { ...item, status: 'closed', selectedApplicant: selectedInfo } : item
    );

    if ((window as any).FirebaseService?.db) {
      try {
        await (window as any).FirebaseService.db.collection('tdtu_freelance_jobs').doc(job.id).update({
          status: 'closed',
          selectedApplicant: selectedInfo
        });
      } catch {}
    }

    if ((window as any).ApiClient?.addNotification) {
      try {
        (window as any).ApiClient.addNotification({
          title: 'Được chọn nhận việc ngắn hạn',
          message: `Bạn đã được ${selectedInfo.selectedBy} xác nhận chọn thực hiện công việc "${job.title}".`,
          type: 'success',
          targetType: 'specific_student',
          targetStudentId: applicant.studentId
        });
      } catch {}
    }

    persistFreelanceJobs(updated);
    if (selectedFreelanceJob?.id === job.id) {
      setSelectedFreelanceJob({ ...job, status: 'closed', selectedApplicant: selectedInfo });
    }
    setNotification({
      type: 'success',
      text: `Đã chọn ${applicant.studentName} (${applicant.studentId}). Công việc "${job.title}" đã tự động đóng!`
    });
  };

  const filteredFreelanceJobs = freelanceJobs.filter(job => {
    const curSem = activeSemester || localStorage.getItem('tdtu_active_semester') || 'hk1_2026_2027';
    if (job.semesterId && job.semesterId !== curSem) return false;
    if (freelancePriorityFilter !== 'all' && job.priority !== freelancePriorityFilter) return false;
    if (freelanceSearch.trim()) {
      const q = freelanceSearch.toLowerCase();
      const matchTitle = String(job.title || '').toLowerCase().includes(q);
      const matchDesc = String(job.description || '').toLowerCase().includes(q);
      const matchComp = String(job.compensation || '').toLowerCase().includes(q);
      if (!matchTitle && !matchDesc && !matchComp) return false;
    }
    return true;
  });

  const filteredJds = publishedJds.filter(jd => {
    if (fieldFilter !== 'all' && jd.field !== fieldFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchCompany = jd.company.toLowerCase().includes(q);
      const matchPos = jd.position.toLowerCase().includes(q);
      const matchTag = jd.tags.some(t => t.toLowerCase().includes(q));
      if (!matchCompany && !matchPos && !matchTag) return false;
    }
    return true;
  });

  const renderAnnouncementsBox = (canManage) => (
    <div className="bg-white rounded-xl border border-[#e5e7eb] p-4 sm:p-6 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#e5e7eb] pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[#ebf3ff] text-[#003087] flex items-center justify-center font-bold text-sm shrink-0 border border-[#bfdbfe]">
            <svg className="w-5 h-5 text-[#003087]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 className="text-[15.5px] sm:text-[16px] font-bold text-[#003087] text-left">
              Thông báo & Hướng dẫn chính thức từ Khoa CNTT
            </h2>
            {announcements.length > 0 && (
              <p className="text-[12px] text-[#4b5563]">
                Ghim mặc định {Math.min(3, announcements.length)}/{announcements.length} thông báo mới nhất
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center bg-[#f8fafc] border border-[#e5e7eb] p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setAnnouncementViewMode('gallery')}
              title="Chế độ Gallery (Lưới)"
              className={`px-2.5 py-1.5 rounded text-[12px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                announcementViewMode === 'gallery'
                  ? 'bg-[#003087] text-white shadow-xs'
                  : 'text-[#4b5563] hover:text-[#003087]'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
              <span>Gallery</span>
            </button>
            <button
              type="button"
              onClick={() => setAnnouncementViewMode('list')}
              title="Chế độ List (Danh sách)"
              className={`px-2.5 py-1.5 rounded text-[12px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                announcementViewMode === 'list'
                  ? 'bg-[#003087] text-white shadow-xs'
                  : 'text-[#4b5563] hover:text-[#003087]'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              <span>List</span>
            </button>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={() => setShowBroadcastModal(true)}
              title="Phát thông báo học vụ tới Toàn trường, Giảng viên hoặc Nhóm sinh viên"
              className="w-full sm:w-auto px-5 py-2.5 min-h-[38px] bg-[#003087] hover:bg-[#002266] text-white text-[13px] font-bold rounded-lg transition shadow-xs flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
              </svg>
              <span>Phát thông báo học vụ</span>
            </button>
          )}
        </div>
      </div>

      {announcements.length === 0 ? (
        <div className="text-center py-6 text-[14.5px] text-[#1f2937] font-semibold">
          Chưa có thông báo nào từ Giảng viên trong đợt này.
        </div>
      ) : (() => {
        const visibleAnnouncements = announcementsExpanded ? announcements : announcements.slice(0, 3);
        const hiddenCount = Math.max(0, announcements.length - 3);
        return (
          <div className="space-y-4">
            {announcementViewMode === 'gallery' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleAnnouncements.map((anc, idx) => (
                  <div
                    key={anc.id}
                    className={`p-4 rounded-xl border transition flex flex-col justify-between ${
                      anc.priority === 'high' ? 'bg-[#fef2f2] border-[#fecaca]' : 'bg-[#f8fafc] border-[#e5e7eb]'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {idx < 3 && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#003087] text-white">
                              Ghim #{idx + 1}
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded text-[12px] font-bold ${
                            anc.priority === 'high'
                              ? 'bg-white text-[#dc2626] border border-[#fecaca]'
                              : 'bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]'
                          }`}>
                            {anc.priority === 'high' ? 'Khẩn' : 'Chính thức'}
                          </span>
                          {anc.targetAudience && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#f1f5f9] text-[#4b5563] border border-[#e2e8f0]">
                              {anc.targetAudience}
                            </span>
                          )}
                        </div>
                        <span className="text-[12.5px] text-[#1f2937] font-mono shrink-0">{anc.date || '01/09/2026'}</span>
                      </div>
                      <h3 className={`text-[13.5px] font-bold line-clamp-2 ${anc.priority === 'high' ? 'text-[#dc2626]' : 'text-[#1f2937]'}`}>
                        {anc.title}
                      </h3>
                      <p className="text-[13px] text-[#4b5563] leading-relaxed line-clamp-3 text-justify">
                        {anc.content}
                      </p>
                    </div>
                    <div className="pt-2.5 mt-3 border-t border-[#e5e7eb] flex items-center justify-between text-[12.5px] text-[#1f2937]">
                      <span className="font-semibold truncate max-w-[200px]">{anc.author} · {anc.authorRole}</span>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAnnouncement(anc.id)}
                          className="text-[#dc2626] font-bold hover:underline cursor-pointer"
                          title="Xóa thông báo"
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-[#e5e7eb] border border-[#e5e7eb] rounded-xl overflow-hidden bg-white">
                {visibleAnnouncements.map((anc, idx) => (
                  <div
                    key={anc.id}
                    className={`p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                      anc.priority === 'high' ? 'bg-[#fef2f2]/70 hover:bg-[#fef2f2]' : 'hover:bg-[#f8fafc]'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {idx < 3 && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#003087] text-white">
                            Ghim #{idx + 1}
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded text-[11.5px] font-bold ${
                          anc.priority === 'high'
                            ? 'bg-white text-[#dc2626] border border-[#fecaca]'
                            : 'bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]'
                        }`}>
                          {anc.priority === 'high' ? 'Khẩn' : 'Chính thức'}
                        </span>
                        {anc.targetAudience && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#f1f5f9] text-[#4b5563] border border-[#e2e8f0]">
                            {anc.targetAudience}
                          </span>
                        )}
                        <h3 className={`text-[13.5px] font-bold truncate ${anc.priority === 'high' ? 'text-[#dc2626]' : 'text-[#1f2937]'}`}>
                          {anc.title}
                        </h3>
                      </div>
                      <p className="text-[12.5px] text-[#4b5563] line-clamp-1">{anc.content}</p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 text-[12px] text-[#4b5563]">
                      <span className="font-semibold truncate max-w-[180px]">{anc.author}</span>
                      <span className="font-mono text-[#1f2937]">{anc.date || '01/09/2026'}</span>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAnnouncement(anc.id)}
                          className="text-[#dc2626] font-bold hover:underline cursor-pointer"
                          title="Xóa thông báo"
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {hiddenCount > 0 && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setAnnouncementsExpanded(prev => !prev)}
                  className="px-4 py-2 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] hover:bg-[#ebf3ff] hover:border-[#003087] text-[#003087] text-[12.5px] font-bold transition flex items-center gap-2 cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={announcementsExpanded ? 'M5 15l7-7 7 7' : 'M19 9l-7 7-7-7'} />
                  </svg>
                  <span>{announcementsExpanded ? 'Thu gọn (chỉ hiện 3 thông báo mới nhất)' : `Xem thêm ${hiddenCount} thông báo cũ hơn`}</span>
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );

  return (
    <div className="space-y-6 w-full pb-12">
      {/* 1. Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[30px] font-bold text-[#1f2937] text-left">
            {isStudent 
              ? 'Bảng tin cơ hội thực tập doanh nghiệp' 
              : isPartner 
                ? 'Đăng & Quản lý Tin tuyển dụng đối tác'
                : 'Quản trị JD & Cơ hội thực tập'}
          </h1>
        </div>

        {(isAdmin || isLecturer || isPartner) && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {(isAdmin || isLecturer) && (
              <button
                type="button"
                onClick={() => setIsEmailModalOpen(true)}
                className="w-full sm:w-auto px-4 py-2.5 bg-[#003087] hover:bg-[#002266] text-white rounded-lg text-[13.5px] font-bold shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <span>Dán Email Forward (Parser)</span>
              </button>
            )}
            {isPartner && (
              <button
                type="button"
                onClick={() => setIsEmailModalOpen(true)}
                className="w-full sm:w-auto px-4 py-2.5 bg-[#003087] hover:bg-[#002266] text-white rounded-lg text-[13.5px] font-bold shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                </svg>
                <span>Đăng tin tuyển dụng mới</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsCreateFreelanceOpen(true)}
              className="w-full sm:w-auto px-4 py-2.5 bg-white hover:bg-[#ebf3ff] text-[#003087] border border-[#003087] rounded-lg text-[13.5px] font-bold shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <svg className="w-4 h-4 text-[#003087] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <span>Đăng việc tìm người</span>
            </button>
          </div>
        )}

      </div>

      {/* Global Toast Notification */}
      {notification && (
        <div className={`p-4 rounded-xl text-[12.5px] font-bold flex items-center justify-between border shadow-xs ${
          notification.type === 'success'
            ? 'bg-[#ebf3ff] text-[#003087] border-[#bfdbfe]'
            : 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]'
        }`}>
          <span>{notification.text}</span>
          <button onClick={() => setNotification(null)} className="font-bold underline ml-4 cursor-pointer">
            Đóng
          </button>
        </div>
      )}

      {/* 3. STUDENT VIEW: BẢNG TIN JD */}
      {isStudent && (
        <div className="space-y-6">
          {/* Lịch sử đơn ứng tuyển của Sinh viên */}
          {(() => {
            const sid = String(currentUser?.studentId || '522H0045').toUpperCase();
            const myApps = applications.filter(a => String(a.studentId).toUpperCase() === sid);
            if (myApps.length === 0) return null;
                    return (
              <div className="bg-white border border-[#e5e7eb] rounded-2xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-[#e5e7eb] pb-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[15.5px] font-bold text-[#1f2937]">Đơn ứng tuyển thực tập của bạn</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#ebf3ff] text-[#003087]">
                      {myApps.length} đơn
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                  {myApps.map(app => {
                    const isAccepted = app.status === 'accepted';
                    const isRejected = app.status === 'rejected';
                    return (
                      <div key={app.id} className={`p-4 rounded-xl border space-y-2.5 ${
                        isAccepted ? 'bg-emerald-50/70 border-emerald-300' : (isRejected ? 'bg-rose-50/70 border-rose-200' : 'bg-[#f8fafc] border-[#cbd5e1]')
                      }`}>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-[14px] text-[#1f2937]">{app.position}</div>
                            <div className="text-xs font-semibold text-[#003087]">{app.company}</div>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                            isAccepted
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : isRejected
                                ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                : 'bg-amber-100 text-amber-800 border border-amber-300'
                          }`}>
                            {isAccepted ? '✓ Đã tiếp nhận' : (isRejected ? '✕ Chưa tiếp nhận' : '⏳ Chờ DN xét duyệt')}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[#4b5563] flex items-center justify-between pt-1 border-t border-slate-200">
                          <span>Nộp: {app.appliedAtText || (app.appliedAt ? new Date(app.appliedAt).toLocaleDateString('vi-VN') : '—')}</span>
                          {app.cvLink && (
                            <a href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(app.cvLink) : app.cvLink} target="_blank" rel="noopener noreferrer" className="text-[#003087] font-bold hover:underline inline-flex items-center gap-0.5">
                              <span>Xem CV</span>
                              <span>↗</span>
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Chuyển đổi giữa Thực tập doanh nghiệp & Việc tìm người (Task ngắn) */}
          <div className="flex overflow-x-auto no-scrollbar border-b border-[#e5e7eb] text-[14px] font-bold gap-6">
            <button
              type="button"
              onClick={() => setStudentSectionTab('jds')}
              className={`pb-3 px-2 border-b-2 transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                studentSectionTab === 'jds'
                  ? 'border-[#003087] text-[#003087]'
                  : 'border-transparent text-[#1f2937] hover:text-[#003087]'
              }`}
            >
              <span>Thực tập doanh nghiệp</span>
              <span className="px-2 py-0.5 rounded-full bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] text-[12px] font-bold">
                {filteredJds.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStudentSectionTab('freelance')}
              className={`pb-3 px-2 border-b-2 transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                studentSectionTab === 'freelance'
                  ? 'border-[#003087] text-[#003087]'
                  : 'border-transparent text-[#1f2937] hover:text-[#003087]'
              }`}
            >
              <span>Việc tìm người (Task ngắn)</span>
              <span className="px-2 py-0.5 rounded-full bg-[#fef2f2] text-[#dc2626] border border-[#fecaca] text-[12px] font-bold">
                {filteredFreelanceJobs.filter(j => j.status !== 'closed').length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStudentSectionTab('announcements')}
              className={`pb-3 px-2 border-b-2 transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                studentSectionTab === 'announcements'
                  ? 'border-[#003087] text-[#003087]'
                  : 'border-transparent text-[#1f2937] hover:text-[#003087]'
              }`}
            >
              <span>Thông báo</span>
              <span className="px-2 py-0.5 rounded-full bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] text-[12px] font-bold">
                {announcements.length}
              </span>
            </button>
          </div>

          {studentSectionTab === 'jds' && (
            <div className="space-y-6">
              {/* Spotlight "Việc tìm người" hiển thị nhanh trên Student-side */}
              {(() => {
                const openFreelance = filteredFreelanceJobs.filter(j => j.status !== 'closed');
                if (openFreelance.length === 0) return null;
                    return (
                  <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#fef2f2] text-[#dc2626] border border-[#fecaca]">
                          Việc tìm người
                        </span>
                        <h3 className="text-[14.5px] font-bold text-[#003087]">
                          Task ngắn hạn đang mở ({openFreelance.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStudentSectionTab('freelance')}
                        className="text-[12.5px] font-bold text-[#003087] hover:underline cursor-pointer shrink-0"
                      >
                        Xem tất cả →
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {openFreelance.slice(0, 3).map(job => {
                        const pMeta = getFreelancePriorityMeta(job.priority);
                        const dInfo = getFreelanceDeadlineInfo(job.deadline);
                        const cardStyle = getFreelanceCardStyle(job);
                    return (
                          <div
                            key={job.id}
                            style={cardStyle}
                            onClick={() => setSelectedFreelanceJob(job)}
                            className="rounded-xl border p-3.5 shadow-2xs hover:shadow-sm transition cursor-pointer flex flex-col justify-between space-y-2"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${pMeta.badgeClass}`}>
                                    {pMeta.label}
                                  </span>
                                  {job.label && (
                                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/90 text-[#1f2937] border border-[#cbd5e1]">
                                      {job.label}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] font-bold text-[#dc2626]">
                                  {dInfo.badgeText || dInfo.text}
                                </span>
                              </div>
                              <div className="font-bold text-[13.5px] text-[#1f2937] line-clamp-1">
                                {job.title}
                              </div>
                            </div>
                            <div className="flex items-center justify-between text-[11.5px] text-[#4b5563] pt-1 border-t border-black/5">
                              <span className="font-bold text-[#003087] truncate max-w-[140px]">
                                {job.compensation || 'Trao đổi'}
                              </span>
                              <span>Đăng: {formatFreelancePostedDate(job.createdAt)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Filter Bar */}
          <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm..." style={{ paddingLeft: "44px" }} className="w-full pr-4 py-2.5 rounded-xl border border-[#cbd5e1] bg-white text-[14.5px] text-[#1f2937] font-medium outline-none focus:ring-2 focus:ring-[#003087]"
              />
              <svg className="w-4 h-4 text-[#1f2937]/50 absolute left-3 top-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto shrink-0">
              <select
                value={fieldFilter}
                onChange={(e) => setFieldFilter(e.target.value)}
                className="w-full sm:w-auto max-w-full px-3 py-2 rounded-lg border border-[#e5e7eb] bg-white text-[14px] font-semibold text-[#1f2937] focus:border-[#003087] outline-none cursor-pointer"
              >
                <option value="all">Lĩnh vực: Tất cả</option>
                <option value="Phần mềm">Phần mềm</option>
                <option value="Dữ liệu">Dữ liệu</option>
                <option value="Ngân hàng">Ngân hàng</option>
                <option value="Viễn thông">Viễn thông</option>
                <option value="An toàn thông tin">An toàn thông tin</option>
              </select>

              <div className="flex items-center bg-[#f8fafc] border border-[#e5e7eb] p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setValidityFilter('valid')}
                  className={`px-3 py-1.5 rounded text-[13.5px] font-bold transition cursor-pointer ${
                    validityFilter === 'valid'
                      ? 'bg-[#003087] text-white shadow-xs'
                      : 'text-[#4b5563] hover:text-[#003087]'
                  }`}
                >
                  Còn hạn
                </button>
                <button
                  type="button"
                  onClick={() => setValidityFilter('all')}
                  className={`px-3 py-1.5 rounded text-[13.5px] font-bold transition cursor-pointer ${
                    validityFilter === 'all'
                      ? 'bg-[#003087] text-white shadow-xs'
                      : 'text-[#4b5563] hover:text-[#003087]'
                  }`}
                >
                  Tất cả
                </button>
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full sm:w-auto max-w-full px-3 py-2 rounded-lg border border-[#e5e7eb] bg-white text-[14px] font-semibold text-[#1f2937] focus:border-[#003087] outline-none cursor-pointer"
              >
                <option value="deadline">Hạn nộp gần nhất</option>
                <option value="newest">Mới nhất</option>
              </select>
            </div>
          </div>

          <div className="text-[14.5px] font-bold text-[#1f2937] px-1">
            Hiển thị {filteredJds.length} cơ hội thực tập đang mở
          </div>

          {/* Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredJds.length === 0 ? (
              <div className="col-span-full bg-white border border-[#e5e7eb] rounded-xl p-10 text-center space-y-3 shadow-xs">
                <div className="font-bold text-[#1f2937] text-[15px]">
                  Chưa có tin tuyển dụng thực tập nào
                </div>
                <p className="text-[13.5px] text-[#4b5563] max-w-md mx-auto text-justify">
                  Chưa có tin tuyển dụng phù hợp.
                </p>
              </div>
            ) : (
              filteredJds.map(jd => {
                const tags = Array.isArray(jd.tags) ? jd.tags : [];
                const visibleTags = tags.slice(0, 3);
                const extraTagsCount = Math.max(0, tags.length - 3);
                return (
                <div
                  key={jd.id}
                  className="bg-white border border-[#e5e7eb] border-t-4 border-t-[#003087] rounded-xl p-5 shadow-xs hover:border-[#003087] hover:shadow-md hover:-translate-y-0.5 transition-all flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-[#ebf3ff] text-[#003087] font-bold text-[13px] flex items-center justify-center shrink-0 border border-[#bfdbfe]">
                          {jd.shortName || 'DN'}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-bold text-[13.5px] text-[#1f2937] leading-tight truncate" title={jd.company}>
                            {jd.company}
                          </h3>
                          <div className="text-[12px] text-[#4b5563] font-medium flex items-center gap-1 mt-0.5 truncate">
                            <svg className="w-3.5 h-3.5 text-[#003087] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                            <span className="truncate">{jd.location}</span>
                          </div>
                        </div>
                      </div>

                      <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] whitespace-nowrap shrink-0">
                        {jd.field}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-[15.5px] font-bold text-[#003087] leading-snug line-clamp-2">
                        {jd.position}
                      </h4>
                      {jd.description && (
                        <p className="text-[12.5px] text-[#4b5563] leading-relaxed line-clamp-2 mt-1.5">
                          {jd.description}
                        </p>
                      )}
                    </div>

                    {tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {visibleTags.map(tag => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-md text-[11.5px] font-semibold bg-[#f8fafc] text-[#334155] border border-[#e2e8f0]"
                          >
                            {tag}
                          </span>
                        ))}
                        {extraTagsCount > 0 && (
                          <span className="px-2 py-0.5 rounded-md text-[11.5px] font-bold bg-[#f1f5f9] text-[#475569] border border-[#e2e8f0]">
                            +{extraTagsCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#e5e7eb] space-y-3">
                    <div className="flex items-center justify-between text-[13px]">
                      <div>
                        <span className="text-[11px] uppercase font-bold text-[#64748b] block">
                          HẠN NỘP
                        </span>
                        <span className="font-bold text-[#1f2937]">
                          {jd.deadline}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-[#fef2f2] text-[#dc2626] border border-[#fecaca]">
                        {jd.deadlineDays}
                      </span>
                    </div>

                    {isEnrolledStudent ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedJdModal(jd)}
                          className="px-3.5 py-2 rounded-lg border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[12.5px] font-bold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <span>Xem chi tiết</span>
                          <span>→</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenApplyModal(jd)}
                          className="px-3.5 py-2 rounded-lg bg-[#003087] hover:bg-[#002266] text-white text-[12.5px] font-bold transition flex items-center justify-center cursor-pointer whitespace-nowrap"
                        >
                          Ứng tuyển ngay
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedJdModal(jd)}
                        className="w-full px-4 py-2 rounded-lg border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[13px] font-bold transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <span>Xem chi tiết JD</span>
                        <span>→</span>
                      </button>
                    )}
                  </div>
                </div>
                );
              })
            )}
          </div>
            </div>
          )}

          {/* Tab Việc tìm người (Freelancer-style Task Board cho Sinh viên) */}
          {studentSectionTab === 'freelance' && (
            <div className="space-y-5">
              {/* Filter Bar Việc tìm người */}
              <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={freelanceSearch}
                    onChange={(e) => setFreelanceSearch(e.target.value)}
                    placeholder="Tìm tên job, mô tả công việc, thù lao..."
                    style={{ paddingLeft: "44px" }}
                    className="w-full pr-4 py-2.5 rounded-xl border border-[#cbd5e1] bg-white text-[14px] text-[#1f2937] font-medium outline-none focus:ring-2 focus:ring-[#003087]"
                  />
                  <svg className="w-4 h-4 text-[#1f2937]/50 absolute left-3 top-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>

                <select
                  value={freelancePriorityFilter}
                  onChange={(e) => setFreelancePriorityFilter(e.target.value)}
                  className="w-full md:w-auto px-3 py-2.5 rounded-lg border border-[#e5e7eb] bg-white text-[13.5px] font-semibold text-[#1f2937] focus:border-[#003087] outline-none cursor-pointer"
                >
                  <option value="all">Mức độ ưu tiên: Tất cả</option>
                  <option value="urgent">Khẩn cấp</option>
                  <option value="priority">Ưu tiên</option>
                  <option value="normal">Bình thường</option>
                </select>
              </div>

              <div className="text-[14px] font-bold text-[#1f2937] px-1">
                Hiển thị {filteredFreelanceJobs.length} công việc ngắn hạn
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredFreelanceJobs.length === 0 ? (
                  <div className="col-span-full bg-white border border-[#e5e7eb] rounded-xl p-10 text-center space-y-2 shadow-xs">
                    <div className="font-bold text-[#1f2937] text-[15px]">
                      Chưa có công việc "Việc tìm người" nào phù hợp
                    </div>
                    <p className="text-[13.5px] text-[#4b5563] max-w-md mx-auto">
                      Các task ngắn hạn, dự án hỗ trợ từ Giảng viên hoặc Doanh nghiệp sẽ hiển thị tại đây.
                    </p>
                  </div>
                ) : (
                  filteredFreelanceJobs.map(job => {
                    const pMeta = getFreelancePriorityMeta(job.priority);
                    const dInfo = getFreelanceDeadlineInfo(job.deadline);
                    const cardStyle = getFreelanceCardStyle(job);
                    const sid = String(currentUser?.studentId || currentUser?.mssv || '522H0045').toUpperCase();
                    const hasApplied = Array.isArray(job.applicants) && job.applicants.some(a => String(a.studentId).toUpperCase() === sid);
                    const isSelectedMe = Boolean(job.selectedApplicant && String(job.selectedApplicant.studentId).toUpperCase() === sid);
                    const isClosed = job.status === 'closed' || Boolean(job.selectedApplicant);

                    return (
                      <div
                        key={job.id}
                        style={cardStyle}
                        className="border rounded-xl p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${pMeta.badgeClass}`}>
                                {pMeta.label}
                              </span>
                              {job.label && (
                                <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${
                                  job.label.toLowerCase().includes('emergency') || job.label.toLowerCase().includes('khẩn')
                                    ? 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]'
                                    : 'bg-white/90 text-[#1f2937] border-[#cbd5e1]'
                                }`}>
                                  {job.label}
                                </span>
                              )}
                            </div>
                            <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${
                              isClosed
                                ? 'bg-slate-100 text-slate-600 border-slate-300'
                                : dInfo.isExpired
                                  ? 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]'
                                  : 'bg-white/90 text-[#003087] border-[#bfdbfe]'
                            }`}>
                              {isClosed ? 'Đã đóng' : (dInfo.badgeText || dInfo.text)}
                            </span>
                          </div>

                          <div>
                            <h3 className="text-[15.5px] font-bold text-[#1f2937] leading-snug">
                              {job.title}
                            </h3>
                            <div className="text-[12px] text-[#4b5563] font-semibold mt-1 flex items-center justify-between gap-2 flex-wrap">
                              <span>Người đăng: {job.authorName}</span>
                              <span>Ngày đăng: {formatFreelancePostedDate(job.createdAt)}</span>
                            </div>
                          </div>

                          <p className="text-[13px] text-[#1f2937] leading-relaxed line-clamp-3 text-justify">
                            {job.description}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-black/10 space-y-3">
                          <div className="flex items-center justify-between text-[13px]">
                            <div>
                              <span className="text-[11px] uppercase font-bold text-[#4b5563] block">
                                THÙ LAO
                              </span>
                              <span className={`font-bold ${job.compensation ? 'text-[#003087]' : 'text-[#4b5563]'}`}>
                                {job.compensation || 'Không thù lao / Trao đổi'}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[11px] uppercase font-bold text-[#4b5563] block">
                                DEADLINE
                              </span>
                              <span className="font-bold text-[#1f2937]">
                                {dInfo.text}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedFreelanceJob(job)}
                              className="px-3 py-2 rounded-lg border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[12.5px] font-bold transition cursor-pointer"
                            >
                              Chi tiết
                            </button>
                            <button
                              type="button"
                              disabled={isClosed || hasApplied}
                              onClick={() => handleOpenFreelanceApply(job)}
                              className={`px-3 py-2 rounded-lg text-[12.5px] font-bold transition cursor-pointer ${
                                isSelectedMe
                                  ? 'bg-emerald-600 text-white border border-emerald-700 cursor-default'
                                  : hasApplied
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 cursor-default'
                                    : isClosed
                                      ? 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
                                      : 'bg-[#003087] hover:bg-[#002266] text-white'
                              }`}
                            >
                              {isSelectedMe ? 'Đã được chọn' : (hasApplied ? (isClosed ? 'Đã ứng tuyển (Đóng)' : 'Đã ứng tuyển') : (isClosed ? 'Đã đóng' : 'Nhận việc'))}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Tab Thông báo (Đồng bộ Gallery/List view & Ghim 3 thông báo mới nhất) */}
          {studentSectionTab === 'announcements' && renderAnnouncementsBox(false)}
        </div>
      )}

      {/* 4. LECTURER & ADMIN VIEW: DUYỆT & QUẢN LÝ JD */}
      {!isStudent && (
        <div className="space-y-6">
          <div className="flex overflow-x-auto no-scrollbar border-b border-[#e5e7eb] text-[13.5px] sm:text-[14.5px] font-bold gap-4 sm:gap-6">
            <button
              type="button"
              onClick={() => setLecturerSubTab('review')}
              className={`pb-3 px-2 border-b-2 transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                lecturerSubTab === 'review'
                  ? 'border-[#003087] text-[#003087]'
                  : 'border-transparent text-[#1f2937] hover:text-[#003087]'
              }`}
            >
              <span>Hàng đợi duyệt JD</span>
              <span className="w-5 h-5 rounded-full bg-[#fef2f2] text-[#dc2626] border border-[#fecaca] text-[12.5px] font-bold flex items-center justify-center">
                {reviewQueue.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLecturerSubTab('manage')}
              className={`pb-3 px-2 border-b-2 transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                lecturerSubTab === 'manage'
                  ? 'border-[#003087] text-[#003087]'
                  : 'border-transparent text-[#1f2937] hover:text-[#003087]'
              }`}
            >
              <span>Quản lý JD đã đăng</span>
              <span className="px-2 py-0.5 rounded-full bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] text-[12.5px] font-bold">
                {publishedJds.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLecturerSubTab('applications')}
              className={`pb-3 px-2 border-b-2 transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                lecturerSubTab === 'applications'
                  ? 'border-[#003087] text-[#003087]'
                  : 'border-transparent text-[#1f2937] hover:text-[#003087]'
              }`}
            >
              <span>Hồ sơ SV ứng tuyển</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[12.5px] font-bold">
                {applications.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLecturerSubTab('freelance')}
              className={`pb-3 px-2 border-b-2 transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                lecturerSubTab === 'freelance'
                  ? 'border-[#003087] text-[#003087]'
                  : 'border-transparent text-[#1f2937] hover:text-[#003087]'
              }`}
            >
              <span>Việc tìm người</span>
              <span className="px-2 py-0.5 rounded-full bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] text-[12.5px] font-bold">
                {filteredFreelanceJobs.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLecturerSubTab('announcements')}
              className={`pb-3 px-2 border-b-2 transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                lecturerSubTab === 'announcements'
                  ? 'border-[#003087] text-[#003087]'
                  : 'border-transparent text-[#1f2937] hover:text-[#003087]'
              }`}
            >
              <span>Thông báo</span>
              <span className="px-2 py-0.5 rounded-full bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] text-[12.5px] font-bold">
                {announcements.length}
              </span>
            </button>
          </div>

          {/* SubTab 1: Hàng đợi duyệt */}
          {lecturerSubTab === 'review' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {reviewQueue.length === 0 ? (
                  <div className="col-span-full bg-white border border-[#e5e7eb] rounded-xl p-10 text-center space-y-3 shadow-xs">
                    <div className="font-bold text-[#1f2937] text-[15px]">
                      Hàng đợi duyệt tin tuyển dụng hiện đang trống
                    </div>
                    <p className="text-[13.5px] text-[#4b5563] text-justify max-w-md mx-auto">
                      Không có JD chờ duyệt.
                    </p>
                  </div>
                ) : (
                  reviewQueue.map(item => (
                    <div
                      key={item.id}
                      className="bg-white border border-[#e5e7eb] rounded-xl p-5 shadow-xs space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-2 text-[14.5px]">
                        <div className="flex items-center justify-between">
                          <span className="px-2.5 py-0.5 bg-[#fef2f2] text-[#dc2626] border border-[#fecaca] font-bold text-[12.5px] rounded-full">
                            Chờ duyệt
                          </span>
                          <span className="text-[14px] text-[#1f2937] font-mono">
                            {item.receiveDate || 'Hôm nay'}
                          </span>
                        </div>

                        <h3 className="font-bold text-[15px] text-[#1f2937] mt-1">
                          {item.position}
                        </h3>
                        <div className="text-[13px] font-bold text-[#003087]">
                          {item.company}
                        </div>

                        <div className="text-[13.5px] sm:text-[14px] text-[#1f2937] space-y-1 pt-1">
                          <div className="break-all">Email gửi: <strong className="font-mono">{item.senderEmail}</strong></div>
                          <div>Chỉ tiêu: <strong className="text-[#003087] font-bold">{item.slots} sinh viên</strong> · Trợ cấp: <strong>{item.salary}</strong></div>
                        </div>

                        <p className="text-[13.5px] text-[#4b5563] line-clamp-3 pt-1 text-justify">
                          {item.summary}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#e5e7eb]">
                        {(isAdmin || isLecturer) ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRejectReview(item)}
                              className="px-4 py-2 border border-[#dc2626] text-[#dc2626] text-[13px] font-bold rounded-lg hover:bg-[#fef2f2] transition cursor-pointer"
                            >
                              Từ chối
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApproveReview(item)}
                              className="flex-1 py-2 bg-[#003087] hover:bg-[#002266] text-white text-[13px] font-bold rounded-lg transition shadow-xs flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <span>Duyệt & Xuất bản</span>
                            </button>
                          </>
                        ) : (
                          <div className="text-[13px] text-[#1f2937] font-semibold py-1 text-center w-full">
                            Chỉ Giảng viên hoặc Quản trị viên mới có thẩm quyền duyệt xuất bản
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SubTab 2: Quản lý JD đã đăng */}
          {lecturerSubTab === 'manage' && (
            <div className="bg-white border border-[#e5e7eb] rounded-xl shadow-xs overflow-hidden space-y-4 p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[14.5px]">
                  <span className="px-3 py-1.5 bg-[#003087] text-white rounded-lg font-bold">
                    Đang đăng ({publishedJds.length})
                  </span>
                  <span className="px-3 py-1.5 bg-white border border-[#e5e7eb] text-[#1f2937] rounded-lg font-bold">
                    Hết hạn (0)
                  </span>
                </div>

                <div className="text-[14.5px] text-[#1f2937] font-semibold">
                  Học kỳ đào tạo: HK1 2026–2027
                </div>
              </div>

              {/* Mobile Card List (< 768px) */}
              <div className="md:hidden divide-y divide-[#e5e7eb]">
                {publishedJds.length === 0 ? (
                  <div className="p-8 text-center text-[#1f2937] font-semibold">
                    Chưa có tin tuyển dụng nào được đăng.
                  </div>
                ) : (
                  publishedJds.map(jd => (
                    <div key={`m-pubjd-${jd.id}`} className="p-4 space-y-2.5 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-[#1f2937] text-[14.5px] leading-snug">{jd.company}</div>
                          <div className="text-[13.5px] text-[#003087] font-semibold mt-0.5">{jd.position}</div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] shrink-0">
                          Đang nhận hồ sơ
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#4b5563]">
                        <span>Đăng: <strong className="text-[#1f2937]">{jd.postDate || '01/09/2026'}</strong></span>
                        <span>Hạn: <strong className="text-[#1f2937]">{jd.deadline}</strong></span>
                        <span>Lượt chọn: <strong className="font-mono text-[#003087]">{jd.selectCount || 0}</strong></span>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedJdModal(jd)}
                          className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] text-[13px] font-bold cursor-pointer"
                        >
                          Xem trước
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Lưu trữ tin tuyển dụng ${jd.position}?`)) {
                              setPublishedJds(publishedJds.filter(item => item.id !== jd.id));
                            }
                          }}
                          className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#fef2f2] text-[#dc2626] border border-[#fecaca] text-[13px] font-bold cursor-pointer"
                        >
                          Lưu trữ
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Tablet & Desktop Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-[14.5px]">
                  <thead className="bg-[#f8fafc] text-[#1f2937] font-bold border-b border-[#e5e7eb]">
                    <tr>
                      <th className="py-3 px-4">Công ty / Vị trí</th>
                      <th className="py-3 px-4">Ngày đăng</th>
                      <th className="py-3 px-4">Hạn nộp</th>
                      <th className="py-3 px-4">Trạng thái</th>
                      <th className="py-3 px-4 text-center">Lượt sinh viên chọn</th>
                      <th className="py-3 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5e7eb]">
                    {publishedJds.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="py-10 text-center text-[#1f2937] font-semibold">
                          Chưa có tin tuyển dụng nào được đăng.
                        </td>
                      </tr>
                    ) : (
                      publishedJds.map(jd => (
                        <tr key={jd.id} className="hover:bg-[#f8fafc] transition">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-[#1f2937]">
                              {jd.company}
                            </div>
                            <div className="text-[14px] text-[#003087] font-semibold">
                              {jd.position}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-[#1f2937]">
                            {jd.postDate || '01/09/2026'}
                          </td>

                          <td className="py-3.5 px-4 font-bold text-[#1f2937]">
                            {jd.deadline}
                          </td>

                          <td className="py-3.5 px-4">
                            <span className="px-2.5 py-1 rounded-full text-[14px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
                              Đang nhận hồ sơ
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <span className="font-bold text-[#003087] font-mono text-[14px]">
                              {jd.selectCount || 0}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedJdModal(jd)}
                                className="text-[#003087] hover:underline font-bold cursor-pointer"
                              >
                                Xem trước
                              </button>
                              <span className="text-[#e5e7eb]">·</span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`Lưu trữ tin tuyển dụng ${jd.position}?`)) {
                                    setPublishedJds(publishedJds.filter(item => item.id !== jd.id));
                                  }
                                }}
                                className="text-[#dc2626] hover:underline font-bold cursor-pointer"
                              >
                                Lưu trữ
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SubTab 3: Quản lý & Phê duyệt Đơn ứng tuyển của Sinh viên */}
          {lecturerSubTab === 'applications' && (
            <div className="space-y-4">
              <div className="flex items-center justify-end gap-3">
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold text-[#4b5563]">Bộ lọc:</span>
                  <select
                    value={appStatusFilter}
                    onChange={(e) => setAppStatusFilter(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-[#cbd5e1] rounded-lg text-xs font-bold text-[#003087] outline-none cursor-pointer"
                  >
                    <option value="all">Tất cả ({applications.length})</option>
                    <option value="pending">Chờ xét duyệt ({applications.filter(a => !a.status || a.status === 'pending' || a.status === 'submitted').length})</option>
                    <option value="accepted">Đã tiếp nhận ({applications.filter(a => a.status === 'accepted').length})</option>
                    <option value="rejected">Từ chối ({applications.filter(a => a.status === 'rejected').length})</option>
                  </select>
                </div>
              </div>

              <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden shadow-xs">
                {/* Mobile Card List (< 768px) */}
                {(() => {
                  const filteredApps = applications.filter(a => {
                    if (appStatusFilter === 'all') return true;
                    if (appStatusFilter === 'pending') {
                      return !a.status || a.status === 'pending' || a.status === 'submitted';
                    }
                    return a.status === appStatusFilter;
                  });
                    return (
                    <div className="md:hidden divide-y divide-[#e5e7eb]">
                      {filteredApps.length === 0 ? (
                        <div className="p-8 text-center text-slate-400 text-sm">
                          Không có đơn ứng tuyển nào phù hợp với bộ lọc hiện tại.
                        </div>
                      ) : (
                        filteredApps.map((app, idx) => {
                          const isPending = !app.status || app.status === 'pending' || app.status === 'submitted';
                          const isAccepted = app.status === 'accepted';
                          const isRejected = app.status === 'rejected';
                    return (
                            <div key={`m-app-${app.id || idx}`} className="p-4 space-y-2.5 bg-white">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-[#1f2937] text-[14.5px] leading-snug">{app.studentName}</div>
                                  <div className="flex items-center gap-1.5 mt-0.5 text-[12px] text-[#4b5563]">
                                    <span className="font-mono font-bold text-[#003087]">{app.studentId}</span>
                                    {app.classId && <span>· Lớp {app.classId}</span>}
                                  </div>
                                </div>
                                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                                  isAccepted
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : isRejected
                                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                                      : 'bg-amber-100 text-amber-800 border-amber-300'
                                }`}>
                                  {isAccepted ? '✓ Đã tiếp nhận' : (isRejected ? '✕ Đã từ chối' : '⏳ Chờ duyệt')}
                                </span>
                              </div>

                              <div className="bg-[#f8fafc] border border-[#e2e8f0] rounded-lg px-3 py-2">
                                <div className="font-bold text-[#003087] text-[13px]">{app.position}</div>
                                <div className="text-[12px] text-[#4b5563]">{app.company}</div>
                              </div>

                              {app.coverLetter && (
                                <p className="text-[12px] text-[#4b5563] italic line-clamp-2">
                                  "{app.coverLetter}"
                                </p>
                              )}

                              <div className="flex items-center justify-between gap-2 flex-wrap text-[11.5px] text-[#64748b]">
                                <span>{app.appliedAtText || (app.appliedAt ? new Date(app.appliedAt).toLocaleString('vi-VN') : '—')}</span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenStudentProfileModal({ studentId: app.studentId, studentName: app.studentName, classId: app.classId, cvLink: app.cvLink })}
                                    className="min-h-[38px] px-3 py-1.5 bg-white border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] rounded-lg text-[12px] font-bold cursor-pointer"
                                  >
                                    Hồ sơ & Thành tựu
                                  </button>
                                  {app.cvLink && (
                                    <a
                                      href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(app.cvLink) : app.cvLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="min-h-[38px] px-3 py-1.5 bg-[#003087] text-white rounded-lg text-[12px] font-bold inline-flex items-center gap-1"
                                    >
                                      <span>Mở CV</span>
                                      <span>↗</span>
                                    </a>
                                  )}
                                </div>
                              </div>

                              {isPending && (
                                <div className="grid grid-cols-2 gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => handleApproveApplication(app)}
                                    className="min-h-[44px] px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[13px] font-bold transition shadow-2xs cursor-pointer"
                                  >
                                    ✓ Tiếp nhận
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRejectApplication(app)}
                                    className="min-h-[44px] px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-[13px] font-bold transition cursor-pointer"
                                  >
                                    ✕ Từ chối
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })()}

                {/* Tablet & Desktop Table (md+) */}
                <div className="hidden md:block overflow-x-auto scroll-shadow-x">
                  <table className="w-full text-left text-xs text-[#1f2937] min-w-[960px]">
                    <thead className="bg-[#f8fafc] text-xs font-bold uppercase text-[#1f2937] border-b border-[#e5e7eb]">
                      <tr>
                        <th className="py-3.5 px-4 w-12 text-center">STT</th>
                        <th className="py-3.5 px-4">Sinh viên</th>
                        <th className="py-3.5 px-4">Vị trí & Doanh nghiệp</th>
                        <th className="py-3.5 px-4 text-center">Hồ sơ CV</th>
                        <th className="py-3.5 px-4">Thư ngỏ (Cover letter)</th>
                        <th className="py-3.5 px-4">Thời gian nộp</th>
                        <th className="py-3.5 px-4 text-center">Trạng thái</th>
                        <th className="py-3.5 px-4 text-center">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {applications
                        .filter(a => {
                          if (appStatusFilter === 'all') return true;
                          if (appStatusFilter === 'pending') {
                            return !a.status || a.status === 'pending' || a.status === 'submitted';
                          }
                          return a.status === appStatusFilter;
                        })
                        .length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-slate-400">
                            Không có đơn ứng tuyển nào phù hợp với bộ lọc hiện tại.
                          </td>
                        </tr>
                      ) : (
                        applications
                          .filter(a => {
                            if (appStatusFilter === 'all') return true;
                            if (appStatusFilter === 'pending') {
                              return !a.status || a.status === 'pending' || a.status === 'submitted';
                            }
                            return a.status === appStatusFilter;
                          })
                          .map((app, idx) => {
                            const isPending = !app.status || app.status === 'pending' || app.status === 'submitted';
                            const isAccepted = app.status === 'accepted';
                            const isRejected = app.status === 'rejected';

                    return (
                              <tr key={app.id || idx} className="hover:bg-slate-50 transition">
                                <td className="py-3.5 px-4 text-center text-slate-400 font-mono text-[11px]">
                                  {idx + 1}
                                </td>
                                <td className="py-3.5 px-4">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenStudentProfileModal({ studentId: app.studentId, studentName: app.studentName, classId: app.classId, cvLink: app.cvLink })}
                                    className="text-left group cursor-pointer"
                                    title="Bấm để xem hồ sơ và thành tựu của sinh viên"
                                  >
                                    <div className="font-bold text-[#1f2937] group-hover:text-[#003087] group-hover:underline text-[13px]">{app.studentName}</div>
                                    <div className="flex items-center gap-1.5 mt-0.5 text-[11.5px] text-[#4b5563]">
                                      <span className="font-mono font-bold text-[#003087]">{app.studentId}</span>
                                      {app.classId && <span>· Lớp {app.classId}</span>}
                                      <span className="text-[#003087] font-semibold">· Xem thành tựu</span>
                                    </div>
                                  </button>
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="font-bold text-[#003087]">{app.position}</div>
                                  <div className="text-[11.5px] text-[#4b5563]">{app.company}</div>
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  {app.cvLink ? (
                                    <a
                                      href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(app.cvLink) : app.cvLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-2.5 py-1 bg-[#003087] hover:bg-[#002266] text-white rounded-md text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs"
                                    >
                                      <span>Mở CV</span>
                                      <span>↗</span>
                                    </a>
                                  ) : (
                                    <span className="text-slate-400 text-[11px]">Không có</span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 max-w-xs">
                                  {app.coverLetter ? (
                                    <p className="text-[11.5px] text-[#4b5563] line-clamp-2 italic" title={app.coverLetter}>
                                      "{app.coverLetter}"
                                    </p>
                                  ) : (
                                    <span className="text-slate-400 text-[11px]">Không có</span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-[11px] text-[#4b5563] whitespace-nowrap">
                                  {app.appliedAtText || (app.appliedAt ? new Date(app.appliedAt).toLocaleString('vi-VN') : '—')}
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border inline-block ${
                                    isAccepted
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : isRejected
                                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                                        : 'bg-amber-100 text-amber-800 border-amber-300'
                                  }`}>
                                    {isAccepted ? '✓ Đã tiếp nhận' : (isRejected ? '✕ Đã từ chối' : '⏳ Chờ duyệt')}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  {isPending ? (
                                    <div className="flex items-center justify-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleApproveApplication(app)}
                                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-bold transition shadow-2xs cursor-pointer whitespace-nowrap"
                                        title="Phê duyệt tiếp nhận thực tập cho sinh viên"
                                      >
                                        ✓ Tiếp nhận
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRejectApplication(app)}
                                        className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                                        title="Từ chối hồ sơ ứng tuyển này"
                                      >
                                        ✕ Từ chối
                                      </button>
                                    </div>
                                  ) : isAccepted ? (
                                    <span className="text-emerald-700 font-bold text-[11px]">
                                      Đã duyệt nơi TT
                                    </span>
                                  ) : (
                                    <span className="text-rose-600 text-[11px]" title={app.rejectReason}>
                                      Đã phản hồi
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SubTab 4: Quản lý mục Việc tìm người (Task ngắn kiểu Freelancer) */}
          {lecturerSubTab === 'freelance' && (
            <div className="space-y-4">
              <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-[15.5px] font-bold text-[#003087]">
                    Danh sách Việc tìm người (Task ngắn hạn)
                  </h3>
                  <p className="text-[12.5px] text-[#4b5563]">
                    Đăng và theo dõi các công việc ngắn hạn, dự án hỗ trợ hoặc freelance dành cho sinh viên.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateFreelanceOpen(true)}
                  className="px-4 py-2.5 bg-[#003087] hover:bg-[#002266] text-white rounded-lg text-[13px] font-bold transition shadow-xs flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                  <span>Thêm việc tìm người</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredFreelanceJobs.length === 0 ? (
                  <div className="col-span-full bg-white border border-[#e5e7eb] rounded-xl p-10 text-center space-y-2 shadow-xs">
                    <div className="font-bold text-[#1f2937] text-[15px]">
                      Chưa có bài đăng Việc tìm người nào
                    </div>
                    <p className="text-[13.5px] text-[#4b5563] max-w-md mx-auto">
                      Nhấn nút "Thêm việc tìm người" để tạo công việc ngắn hạn mới cho sinh viên.
                    </p>
                  </div>
                ) : (
                  filteredFreelanceJobs.map(job => {
                    const pMeta = getFreelancePriorityMeta(job.priority);
                    const dInfo = getFreelanceDeadlineInfo(job.deadline);
                    const cardStyle = getFreelanceCardStyle(job);
                    const applicantsCount = Array.isArray(job.applicants) ? job.applicants.length : 0;
                    const isClosed = job.status === 'closed';

                    return (
                      <div
                        key={job.id}
                        style={cardStyle}
                        className="border rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${pMeta.badgeClass}`}>
                                {pMeta.label}
                              </span>
                              {job.label && (
                                <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${
                                  job.label.toLowerCase().includes('emergency') || job.label.toLowerCase().includes('khẩn')
                                    ? 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]'
                                    : 'bg-white/90 text-[#1f2937] border-[#cbd5e1]'
                                }`}>
                                  {job.label}
                                </span>
                              )}
                            </div>
                            <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${
                              isClosed
                                ? 'bg-slate-100 text-slate-600 border-slate-300'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}>
                              {isClosed ? 'Đã đóng' : 'Đang mở'}
                            </span>
                          </div>

                          <h4 className="font-bold text-[15px] text-[#1f2937] leading-snug">
                            {job.title}
                          </h4>

                          <p className="text-[13px] text-[#4b5563] line-clamp-3 text-justify">
                            {job.description}
                          </p>

                          <div className="text-[12.5px] space-y-1 pt-1">
                            <div className="flex justify-between">
                              <span className="text-[#4b5563]">Ngày đăng:</span>
                              <span className="font-bold text-[#1f2937]">{formatFreelancePostedDate(job.createdAt)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#4b5563]">Deadline:</span>
                              <span className="font-bold text-[#1f2937]">{dInfo.text} {dInfo.badgeText ? `(${dInfo.badgeText})` : ''}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#4b5563]">Thù lao:</span>
                              <span className="font-bold text-[#003087]">{job.compensation || 'Không thù lao'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#4b5563]">Sinh viên nhận việc:</span>
                              <span className="font-bold text-[#dc2626]">{applicantsCount} SV</span>
                            </div>
                            {job.selectedApplicant && (
                              <div className="flex justify-between items-center pt-1 text-emerald-700">
                                <span>Đã chọn SV:</span>
                                <span className="font-bold">{job.selectedApplicant.studentName} ({job.selectedApplicant.studentId})</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#e5e7eb] flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedFreelanceJob(job)}
                            className="flex-1 px-3 py-2 rounded-lg border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[12px] font-bold transition cursor-pointer"
                          >
                            Xem ({applicantsCount})
                          </button>
                          {job.selectedApplicant ? (
                            <span className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12px] font-bold">
                              Đã giao việc
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleFreelanceStatus(job)}
                              className="px-3 py-2 rounded-lg border border-[#cbd5e1] text-[#1f2937] hover:bg-slate-50 text-[12px] font-bold transition cursor-pointer"
                            >
                              {isClosed ? 'Mở lại' : 'Đóng'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteFreelanceJob(job.id)}
                            className="px-3 py-2 rounded-lg border border-[#fecaca] text-[#dc2626] hover:bg-[#fef2f2] text-[12px] font-bold transition cursor-pointer"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* SubTab 5: Thông báo Khoa CNTT (đồng bộ với Student-side) */}
          {lecturerSubTab === 'announcements' && renderAnnouncementsBox(isLecturer || isAdmin)}
        </div>
      )}

      {/* 5. MODAL: JD Detail Modal */}
      {selectedJdModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-4xl w-full max-h-[94dvh] overflow-y-auto safe-bottom overflow-hidden">
            {/* Modal Header */}
            <div className="bg-[#f8fafc] border-b border-[#e5e7eb] px-5 sm:px-7 py-4 sm:py-5 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#ebf3ff] text-[#003087] font-bold text-base flex items-center justify-center border border-[#bfdbfe] shrink-0 shadow-2xs">
                  {selectedJdModal.shortName || 'DN'}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
                      {selectedJdModal.field}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#fef2f2] text-[#dc2626] border border-[#fecaca]">
                      Hạn nộp: {selectedJdModal.deadline} ({selectedJdModal.deadlineDays})
                    </span>
                  </div>
                  <h3 className="text-[17px] sm:text-[19px] font-bold text-[#1f2937] leading-snug">
                    {selectedJdModal.position}
                  </h3>
                  <div className="text-[13px] sm:text-[14px] font-semibold text-[#003087] break-words mt-0.5">
                    {selectedJdModal.company} · {selectedJdModal.location}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJdModal(null)}
                className="text-[#1f2937] hover:text-[#dc2626] p-1.5 font-bold shrink-0 cursor-pointer rounded-lg hover:bg-white transition"
              >
                ✕
              </button>
            </div>

            {/* Modal Body (2-column layout trên Desktop) */}
            <div className="p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
              {/* Cột trái: Nội dung chi tiết công việc */}
              <div className="lg:col-span-2 space-y-4">
                {Array.isArray(selectedJdModal.tags) && selectedJdModal.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedJdModal.tags.map(t => (
                      <span key={t} className="px-2.5 py-1 bg-[#f8fafc] text-[#334155] font-semibold rounded-lg text-[12px] border border-[#e2e8f0]">
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                <div className="p-4 rounded-xl border border-[#e5e7eb] border-l-4 border-l-[#003087] bg-white space-y-1.5">
                  <h4 className="font-bold text-[#003087] uppercase tracking-wider text-[12.5px]">
                    Mô tả công việc
                  </h4>
                  <p className="text-[13.5px] text-[#1f2937] leading-relaxed whitespace-pre-line">
                    {selectedJdModal.description}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-[#e5e7eb] border-l-4 border-l-[#0052cc] bg-white space-y-1.5">
                  <h4 className="font-bold text-[#003087] uppercase tracking-wider text-[12.5px]">
                    Yêu cầu ứng viên
                  </h4>
                  <p className="text-[13.5px] text-[#1f2937] leading-relaxed whitespace-pre-line">
                    {selectedJdModal.requirements}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-[#e5e7eb] border-l-4 border-l-emerald-600 bg-emerald-50/30 space-y-1.5">
                  <h4 className="font-bold text-emerald-800 uppercase tracking-wider text-[12.5px]">
                    Quyền lợi & Trợ cấp
                  </h4>
                  <p className="text-[13.5px] text-[#1f2937] leading-relaxed whitespace-pre-line">
                    {selectedJdModal.benefits}
                  </p>
                </div>
              </div>

              {/* Cột phải: Thông tin doanh nghiệp & Nút ứng tuyển */}
              <div className="space-y-4">
                <div className="p-4 bg-[#f8fafc] rounded-xl border border-[#e5e7eb] space-y-3">
                  <div className="font-bold text-[#003087] text-[14px] border-b border-[#e5e7eb] pb-2">
                    Thông tin doanh nghiệp
                  </div>
                  <div className="space-y-2.5 text-[13px] text-[#1f2937]">
                    <div>
                      <span className="text-[11px] font-bold uppercase text-[#64748b] block">Mã số thuế</span>
                      <strong className="font-mono text-[#1f2937]">{selectedJdModal.taxCode || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase text-[#64748b] block">Liên hệ tuyển dụng</span>
                      <strong className="break-words">{selectedJdModal.contact || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase text-[#64748b] block">Địa chỉ làm việc</span>
                      <strong className="leading-snug block">{selectedJdModal.address || selectedJdModal.location || '—'}</strong>
                    </div>
                  </div>
                </div>

                {isStudent && isEnrolledStudent && (
                  <button
                    type="button"
                    onClick={() => handleOpenApplyModal(selectedJdModal)}
                    className="w-full px-5 py-3 bg-[#003087] hover:bg-[#002266] text-white rounded-xl text-[14px] font-bold shadow-xs transition cursor-pointer"
                  >
                    Ứng tuyển ngay →
                  </button>
                )}
                {isStudent && !isEnrolledStudent && (
                  <div className="w-full px-4 py-2.5 bg-gray-100 text-gray-600 rounded-xl text-[13px] font-semibold border border-gray-200 text-center">
                    Chỉ xem tin (Sinh viên ngoài kỳ)
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-7 py-3.5 bg-[#f8fafc] border-t border-[#e5e7eb]">
              <button
                type="button"
                onClick={() => setSelectedJdModal(null)}
                className="px-4 py-2 border border-[#cbd5e1] bg-white rounded-lg font-bold text-[13.5px] text-[#1f2937] hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>

              {isStudent && isEnrolledStudent && (
                <button
                  type="button"
                  onClick={() => handleOpenApplyModal(selectedJdModal)}
                  className="px-5 py-2 bg-[#003087] hover:bg-[#002266] text-white rounded-lg text-[13.5px] font-bold shadow-xs cursor-pointer"
                >
                  Ứng tuyển ngay
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. MODAL: Email Forward Parser */}
      {isEmailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-3xl w-full p-4 sm:p-7 space-y-4 max-h-[94dvh] overflow-y-auto safe-bottom">
            <div className="flex items-start justify-between gap-2 border-b border-[#e5e7eb] pb-3">
              <div className="min-w-0">
                <h3 className="text-[15.5px] sm:text-[16px] font-bold text-[#1f2937]">
                  {isPartner ? 'Đăng tin tuyển dụng thực tập sinh mới' : 'Dán nội dung Email Forward nhận từ Doanh nghiệp'}
                </h3>
                <p className="text-[13px] sm:text-[14px] text-[#1f2937] text-justify mt-0.5">
                  {isPartner 
                    ? 'Mô tả vị trí, yêu cầu và quyền lợi.'
                    : 'Hệ thống tự động trích xuất Tên công ty, Vị trí, Yêu cầu, Trợ cấp và Hạn nộp.'}
                </p>
              </div>
              <button onClick={() => setIsEmailModalOpen(false)} className="text-[#1f2937] hover:text-[#dc2626] font-bold shrink-0 cursor-pointer">✕</button>
            </div>

            <textarea
              rows={8}
              value={rawEmailText}
              onChange={(e) => setRawEmailText(e.target.value)}
              placeholder="---------- Forwarded message ---------\\nFrom: hr@doanhnghiep.com\\nSubject: Thông báo Tuyển dụng Thực tập sinh...\\n\\nKính gửi Khoa CNTT Trường ĐH Tôn Đức Thắng..."
              className="w-full p-3 rounded-lg border border-[#e5e7eb] bg-white text-[13.5px] sm:text-[14.5px] font-mono outline-none focus:border-[#003087] text-[#1f2937]"
            ></textarea>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsEmailModalOpen(false)}
                className="w-full sm:w-auto px-4 py-2 border border-[#e5e7eb] rounded-lg text-[14px] font-bold text-[#1f2937] hover:bg-[#f8fafc] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleParseEmail}
                disabled={parsingEmail || !rawEmailText.trim()}
                className="w-full sm:w-auto px-5 py-2 bg-[#003087] text-white rounded-lg text-[14px] font-bold hover:bg-[#002266] disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {parsingEmail ? 'Đang trích xuất...' : 'Phân tích & Thêm vào hàng đợi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. MODAL: Đăng thông báo mới */}
      {isAnnouncementModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-3xl w-full p-4 sm:p-7 space-y-4 max-h-[94dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between gap-2 border-b border-[#e5e7eb] pb-3">
              <h3 className="text-[15.5px] sm:text-[16px] font-bold text-[#1f2937]">
                Đăng Thông báo & Hướng dẫn Mới
              </h3>
              <button
                type="button"
                onClick={() => setIsAnnouncementModalOpen(false)}
                className="text-[#1f2937] hover:text-[#dc2626] font-bold shrink-0 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateAnnouncement} className="space-y-4 text-[14px]">
              <div>
                <label className="block text-[13.5px] font-bold text-[#1f2937] uppercase mb-1">
                  Tiêu đề thông báo *
                </label>
                <input
                  type="text"
                  value={newAnnouncement.title}
                  onChange={e => setNewAnnouncement({ ...newAnnouncement, title: e.target.value })}
                  placeholder="VD: Thông báo hướng dẫn nộp phiếu tiếp nhận thực tập đợt 1..."
                  className="w-full px-3 py-2 bg-white border border-[#e5e7eb] rounded-lg font-medium text-[#1f2937] outline-none focus:border-[#003087]"
                  required
                />
              </div>

              <div>
                <label className="block text-[13.5px] font-bold text-[#1f2937] uppercase mb-1">
                  Mức độ ưu tiên
                </label>
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-[#1f2937]">
                    <input
                      type="radio"
                      name="anc_priority"
                      checked={newAnnouncement.priority === 'normal'}
                      onChange={() => setNewAnnouncement({ ...newAnnouncement, priority: 'normal' })}
                      className="accent-[#003087]"
                    />
                    <span>Chính thức</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-[#dc2626]">
                    <input
                      type="radio"
                      name="anc_priority"
                      checked={newAnnouncement.priority === 'high'}
                      onChange={() => setNewAnnouncement({ ...newAnnouncement, priority: 'high' })}
                      className="accent-[#dc2626]"
                    />
                    <span>Khẩn cấp</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer sm:ml-auto font-semibold text-[#1f2937]">
                    <input
                      type="checkbox"
                      checked={newAnnouncement.pinned}
                      onChange={e => setNewAnnouncement({ ...newAnnouncement, pinned: e.target.checked })}
                      className="accent-[#003087]"
                    />
                    <span>Ghim đầu trang</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[13.5px] font-bold text-[#1f2937] uppercase mb-1">
                  Nội dung chi tiết *
                </label>
                <textarea
                  rows={4}
                  value={newAnnouncement.content}
                  onChange={e => setNewAnnouncement({ ...newAnnouncement, content: e.target.value })}
                  placeholder="Nhập nội dung thông báo gửi tới toàn thể sinh viên..."
                  className="w-full px-3 py-2 bg-white border border-[#e5e7eb] rounded-lg font-medium text-[#1f2937] outline-none focus:border-[#003087]"
                  required
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 pt-3 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setIsAnnouncementModalOpen(false)}
                  className="w-full sm:w-auto px-5 py-2.5 border border-[#e5e7eb] rounded-lg font-bold text-[12.5px] text-[#1f2937] hover:bg-[#f8fafc] cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={savingAnnouncement}
                  className="w-full sm:w-auto px-6 py-2.5 bg-[#003087] hover:bg-[#002266] text-white rounded-lg font-bold text-[12.5px] transition shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {savingAnnouncement ? 'Đang lưu...' : 'Đăng thông báo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. MODAL: Apply Modal - Chọn CV & Viết Cover Letter nộp Doanh nghiệp */}
      {applyingJd && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-2xl w-full p-4 sm:p-7 space-y-4 sm:space-y-5 max-h-[94dvh] overflow-y-auto safe-bottom">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-[#e5e7eb] pb-4">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
                  Đơn ứng tuyển thực tập doanh nghiệp
                </span>
                <h3 className="text-[17px] font-bold text-[#1f2937] mt-1.5">
                  Ứng tuyển: {applyingJd.position}
                </h3>
                <div className="text-xs font-semibold text-[#003087] mt-0.5">
                  Doanh nghiệp tiếp nhận: <strong>{applyingJd.company}</strong> · Khu vực: {applyingJd.location}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setApplyingJd(null)}
                className="text-[#4b5563] hover:text-[#dc2626] font-bold text-lg p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitApplication} className="space-y-4 text-xs">
              {/* Box 1: Chọn nguồn CV */}
              <div className="bg-[#f8fafc] border border-[#cbd5e1] rounded-xl p-4 space-y-3">
                <label className="block text-[13px] font-bold text-[#1f2937] uppercase">
                  1. Chọn hồ sơ CV nộp cho Doanh nghiệp *
                </label>

                {/* Option A: Sử dụng CV đã lưu trong hồ sơ */}
                <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                  applyForm.cvOption === 'existing'
                    ? 'bg-[#ebf3ff]/60 border-[#003087]'
                    : 'bg-white border-[#e2e8f0] hover:bg-slate-50'
                } ${!studentSavedCv ? 'opacity-60 cursor-not-allowed' : ''}`}>
                  <input
                    type="radio"
                    name="cvOption"
                    value="existing"
                    disabled={!studentSavedCv}
                    checked={applyForm.cvOption === 'existing'}
                    onChange={() => setApplyForm({ ...applyForm, cvOption: 'existing' })}
                    className="accent-[#003087] mt-1"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[#1f2937] text-[13px]">
                      Sử dụng CV hiện tại đã lưu trong hồ sơ cá nhân
                    </div>
                    {studentSavedCv ? (
                      <div className="flex flex-wrap items-center gap-2 mt-1 min-w-0">
                        <span className="font-mono text-[11.5px] text-[#003087] truncate max-w-full sm:max-w-sm">
                          {studentSavedCv}
                        </span>
                        <a
                          href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(studentSavedCv) : studentSavedCv}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#003087] font-bold hover:underline shrink-0 text-[11px]"
                        >
                          Xem thử CV ↗
                        </a>
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-600 mt-0.5">
                        (Bạn chưa lưu link CV trong hồ sơ. Vui lòng chọn gắn link CV mới bên dưới)
                      </div>
                    )}
                  </div>
                </label>

                {/* Option B: Gắn link CV Google Drive mới */}
                <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                  applyForm.cvOption === 'new'
                    ? 'bg-[#ebf3ff]/60 border-[#003087]'
                    : 'bg-white border-[#e2e8f0] hover:bg-slate-50'
                }`}>
                  <input
                    type="radio"
                    name="cvOption"
                    value="new"
                    checked={applyForm.cvOption === 'new'}
                    onChange={() => setApplyForm({ ...applyForm, cvOption: 'new' })}
                    className="accent-[#003087] mt-1"
                  />
                  <div className="flex-1 space-y-2">
                    <div className="font-bold text-[#1f2937] text-[13px]">
                      Gắn đường link Google Drive của CV mới
                    </div>
                    {applyForm.cvOption === 'new' && (
                      <div className="space-y-2 pt-1">
                        <input
                          type="url"
                          value={applyForm.newCvLink}
                          onChange={(e) => setApplyForm({ ...applyForm, newCvLink: e.target.value })}
                          placeholder="https://drive.google.com/file/d/..."
                          className="w-full px-3 py-2 bg-white border border-[#cbd5e1] rounded-lg font-mono text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                          required={applyForm.cvOption === 'new'}
                        />
                        <label className="flex items-center gap-2 text-[11.5px] text-[#4b5563] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applyForm.saveCvToProfile}
                            onChange={(e) => setApplyForm({ ...applyForm, saveCvToProfile: e.target.checked })}
                            className="accent-[#003087]"
                          />
                          <span>Đồng thời lưu làm CV mặc định cho hồ sơ cá nhân của tôi</span>
                        </label>
                      </div>
                    )}
                  </div>
                </label>
              </div>

              {/* Box 2: Cover Letter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[13px] font-bold text-[#1f2937] uppercase">
                    2. Thư ngỏ / Lời nhắn gửi tới Nhà tuyển dụng (Cover Letter)
                  </label>
                  <span className="text-[11px] text-[#4b5563]">Có thể chỉnh sửa</span>
                </div>
                <textarea
                  rows={6}
                  value={applyForm.coverLetter}
                  onChange={(e) => setApplyForm({ ...applyForm, coverLetter: e.target.value })}
                  placeholder="Kính gửi Ban Tuyển dụng..."
                  className="w-full p-3 bg-white border border-[#cbd5e1] rounded-xl text-xs text-[#1f2937] font-normal leading-relaxed outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              {/* Thông tin giải thích luồng trạng thái */}
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[12px] text-amber-900 leading-relaxed flex items-start gap-2.5">
                <span className="text-base leading-none">📌</span>
                <div>
                  Hồ sơ sẽ được gửi tới doanh nghiệp xét duyệt.
                </div>
              </div>

              {/* Modal Buttons */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 pt-3 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setApplyingJd(null)}
                  className="w-full sm:w-auto px-5 py-2.5 border border-[#cbd5e1] text-[#1f2937] hover:bg-slate-50 rounded-xl font-bold text-xs transition cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={submittingApply}
                  className="w-full sm:w-auto px-6 py-2.5 bg-[#003087] hover:bg-[#002266] text-white rounded-xl font-bold text-xs transition shadow-xs disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submittingApply ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Đang nộp hồ sơ...</span>
                    </>
                  ) : (
                    <span>Xác nhận gửi hồ sơ ứng tuyển</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Phát thông báo Học vụ / Phân quyền cho Giảng viên & Admin */}
      {window.AdminNotificationModal && (
        <window.AdminNotificationModal
          isOpen={showBroadcastModal}
          onClose={() => setShowBroadcastModal(false)}
          currentUser={currentUser}
          activeSemester={activeSemester}
          onNotificationSent={() => {
            if (window.ApiClient) {
              setAnnouncements(window.ApiClient.getLecturerAnnouncements());
              if (window.ApiClient.fetchLecturerAnnouncements) {
                window.ApiClient.fetchLecturerAnnouncements().then(res => {
                  if (Array.isArray(res)) setAnnouncements(res);
                });
              }
            }
          }}
        />
      )}

      {/* 8. MODAL: Tạo mới "Việc tìm người" (Task ngắn kiểu Freelancer) */}
      {isCreateFreelanceOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-xl w-full p-5 sm:p-6 space-y-4 max-h-[94dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] pb-3">
              <div>
                <h2 className="text-[17px] font-bold text-[#003087]">
                  Đăng Việc tìm người (Task ngắn hạn)
                </h2>
                <p className="text-[12px] text-[#4b5563]">
                  Điền thông tin ngắn gọn để sinh viên nhận việc nhanh chóng.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateFreelanceOpen(false)}
                className="text-[#1f2937] hover:text-[#dc2626] font-bold cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateFreelanceJob} className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                  Tên job <span className="text-[#dc2626]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newFreelanceJob.title}
                  onChange={(e) => setNewFreelanceJob({ ...newFreelanceJob, title: e.target.value })}
                  placeholder="VD: Thiết kế Landing Page sự kiện Khoa CNTT"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] text-[13.5px] text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                  Mô tả công việc <span className="text-[#dc2626]">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  value={newFreelanceJob.description}
                  onChange={(e) => setNewFreelanceJob({ ...newFreelanceJob, description: e.target.value })}
                  placeholder="Mô tả ngắn gọn yêu cầu đầu ra, kỹ năng cần có..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] text-[13.5px] text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                  Yêu cầu công việc
                </label>
                <textarea
                  rows={3}
                  value={newFreelanceJob.requirements}
                  onChange={(e) => setNewFreelanceJob({ ...newFreelanceJob, requirements: e.target.value })}
                  placeholder="VD: Biết React/Tailwind, có laptop cá nhân, giao tiếp tốt..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] text-[13.5px] text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                    Thời hạn <span className="text-[#dc2626]">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={newFreelanceJob.deadline}
                    onChange={(e) => setNewFreelanceJob({ ...newFreelanceJob, deadline: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] text-[13.5px] text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                  />
                </div>

                <div>
                  <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                    Mức độ ưu tiên
                  </label>
                  <select
                    value={newFreelanceJob.priority}
                    onChange={(e) => setNewFreelanceJob({ ...newFreelanceJob, priority: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] bg-white text-[13.5px] font-semibold text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087] cursor-pointer"
                  >
                    <option value="normal">Bình thường</option>
                    <option value="priority">Ưu tiên</option>
                    <option value="urgent">Khẩn cấp</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                  Thù lao (nếu có)
                </label>
                <input
                  type="text"
                  value={newFreelanceJob.compensation}
                  onChange={(e) => setNewFreelanceJob({ ...newFreelanceJob, compensation: e.target.value })}
                  placeholder="VD: 500.000đ, 1.000.000đ / task, hoặc để trống nếu không có"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] text-[13.5px] text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1.5">
                  Nhãn / Label cho task
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {['Emergency (Khẩn)', 'Lập trình', 'Thiết kế UI/UX', 'Dữ liệu / AI', 'Hỗ trợ sự kiện'].map(presetLabel => (
                    <button
                      key={presetLabel}
                      type="button"
                      onClick={() => setNewFreelanceJob({ ...newFreelanceJob, label: presetLabel })}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold border transition cursor-pointer ${
                        newFreelanceJob.label === presetLabel
                          ? 'bg-[#003087] text-white border-[#003087]'
                          : 'bg-[#f8fafc] text-[#1f2937] border-[#cbd5e1] hover:border-[#003087]'
                      }`}
                    >
                      {presetLabel}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={newFreelanceJob.label}
                  onChange={(e) => setNewFreelanceJob({ ...newFreelanceJob, label: e.target.value })}
                  placeholder="Hoặc nhập nhãn tùy chỉnh (VD: Frontend React, Khẩn cấp...)"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-[13px] text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1.5">
                  Màu sắc bản tin (8 Gradient có sẵn hoặc Color Picker)
                </label>
                <div className="p-3 rounded-xl border border-[#e5e7eb] bg-[#f8fafc] space-y-3">
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                    {FREELANCE_GRADIENTS.map(preset => {
                      const isSelected = newFreelanceJob.colorMode === 'preset' && newFreelanceJob.gradientId === preset.id;
                    return (
                        <button
                          key={preset.id}
                          type="button"
                          title={preset.name}
                          onClick={() => setNewFreelanceJob({ ...newFreelanceJob, colorMode: 'preset', gradientId: preset.id })}
                          style={{ background: preset.bg, borderColor: isSelected ? preset.accent : preset.border }}
                          className={`h-9 rounded-lg border-2 flex items-center justify-center transition cursor-pointer ${
                            isSelected ? 'ring-2 ring-offset-1 ring-[#003087] scale-105' : 'hover:scale-105'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full"
                            style={{ backgroundColor: preset.accent }}
                          />
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#e5e7eb]">
                    <div className="flex items-center gap-2.5">
                      <label className="text-[12px] font-semibold text-[#4b5563]">
                        Chọn màu tùy ý:
                      </label>
                      <input
                        type="color"
                        value={newFreelanceJob.customColor}
                        onChange={(e) => setNewFreelanceJob({
                          ...newFreelanceJob,
                          colorMode: 'custom',
                          customColor: e.target.value
                        })}
                        className="w-9 h-7 p-0.5 rounded border border-[#cbd5e1] bg-white cursor-pointer"
                      />
                      <span className="text-[11.5px] font-mono text-[#1f2937]">
                        {newFreelanceJob.colorMode === 'custom' ? newFreelanceJob.customColor : 'Đang dùng Gradient mẫu'}
                      </span>
                    </div>
                    <div
                      style={getFreelanceCardStyle(newFreelanceJob)}
                      className="px-3 py-1 rounded-lg border text-[11.5px] font-bold text-[#1f2937]"
                    >
                      Xem trước
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-3 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setIsCreateFreelanceOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#cbd5e1] text-[#1f2937] hover:bg-slate-50 text-[13px] font-bold cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={savingFreelance}
                  className="px-5 py-2.5 rounded-xl bg-[#003087] hover:bg-[#002266] text-white text-[13px] font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {savingFreelance ? 'Đang đăng...' : 'Đăng việc tìm người'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 9. MODAL: Chi tiết Việc tìm người & Danh sách Sinh viên nhận việc */}
      {selectedFreelanceJob && (() => {
        const pMeta = getFreelancePriorityMeta(selectedFreelanceJob.priority);
        const dInfo = getFreelanceDeadlineInfo(selectedFreelanceJob.deadline);
        const applicants = Array.isArray(selectedFreelanceJob.applicants) ? selectedFreelanceJob.applicants : [];
                    return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
            <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-2xl w-full p-5 sm:p-6 space-y-4 max-h-[94dvh] overflow-y-auto safe-bottom">
              <div className="flex items-start justify-between gap-3 border-b border-[#e5e7eb] pb-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${pMeta.badgeClass}`}>
                      {pMeta.label}
                    </span>
                    {selectedFreelanceJob.label && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-bold bg-[#fef2f2] text-[#dc2626] border border-[#fecaca]">
                        {selectedFreelanceJob.label}
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-bold bg-[#f8fafc] text-[#1f2937] border border-[#e5e7eb]">
                      Ngày đăng: {formatFreelancePostedDate(selectedFreelanceJob.createdAt)}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
                      Deadline: {dInfo.text} {dInfo.badgeText ? `(${dInfo.badgeText})` : ''}
                    </span>
                  </div>
                  <h2 className="text-[18px] font-bold text-[#1f2937]">
                    {selectedFreelanceJob.title}
                  </h2>
                  <p className="text-[12.5px] text-[#4b5563] font-semibold">
                    Người đăng: {selectedFreelanceJob.authorName} ({selectedFreelanceJob.authorRole})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFreelanceJob(null)}
                  className="text-[#1f2937] hover:text-[#dc2626] font-bold cursor-pointer p-1"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-3 text-[13.5px] text-[#1f2937]">
                <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e5e7eb] flex items-center justify-between">
                  <span className="font-bold text-[#4b5563]">Thù lao:</span>
                  <span className="font-bold text-[#003087] text-[14.5px]">
                    {selectedFreelanceJob.compensation || 'Không thù lao / Trao đổi'}
                  </span>
                </div>

                <div>
                  <h4 className="font-bold text-[#003087] mb-1">Mô tả công việc</h4>
                  <p className="whitespace-pre-line leading-relaxed text-justify">
                    {selectedFreelanceJob.description}
                  </p>
                </div>

                {selectedFreelanceJob.requirements && (
                  <div>
                    <h4 className="font-bold text-[#003087] mb-1">Yêu cầu công việc</h4>
                    <p className="whitespace-pre-line leading-relaxed text-justify">
                      {selectedFreelanceJob.requirements}
                    </p>
                  </div>
                )}

                {selectedFreelanceJob.selectedApplicant && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                    <div className="text-[12.5px] font-bold text-emerald-800 uppercase">
                      Đã xác nhận chọn sinh viên thực hiện (Task đã đóng)
                    </div>
                    <div className="text-[13.5px] font-bold text-[#1f2937]">
                      {selectedFreelanceJob.selectedApplicant.studentName} ({selectedFreelanceJob.selectedApplicant.studentId})
                    </div>
                    <div className="text-[12.5px] text-emerald-700 font-medium">
                      Liên hệ: {selectedFreelanceJob.selectedApplicant.contact || '—'} · Người chọn: {selectedFreelanceJob.selectedApplicant.selectedBy || '—'}
                    </div>
                  </div>
                )}

                {!isStudent && (
                  <div className="pt-3 border-t border-[#e5e7eb] space-y-2.5">
                    <h4 className="font-bold text-[#003087]">
                      Sinh viên đã đăng ký nhận việc ({applicants.length})
                    </h4>
                    {applicants.length === 0 ? (
                      <div className="text-[13px] text-[#4b5563] italic">
                        Chưa có sinh viên nào đăng ký nhận việc này.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {applicants.map((app, idx) => {
                          const isChosen = selectedFreelanceJob.selectedApplicant &&
                            String(selectedFreelanceJob.selectedApplicant.studentId).toUpperCase() === String(app.studentId).toUpperCase();
                          const canSelectThis = !selectedFreelanceJob.selectedApplicant && selectedFreelanceJob.status !== 'closed';
                    return (
                            <div key={idx} className={`p-3 rounded-xl border space-y-1.5 ${isChosen ? 'border-emerald-300 bg-emerald-50/70' : 'border-[#e5e7eb] bg-[#f8fafc]'}`}>
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-bold text-[#1f2937]">
                                  {app.studentName} ({app.studentId})
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[11.5px] text-[#4b5563]">
                                    {app.appliedAt ? new Date(app.appliedAt).toLocaleDateString('vi-VN') : ''}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenStudentProfileModal({ studentId: app.studentId, studentName: app.studentName })}
                                    className="px-2.5 py-1 rounded-lg border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[11.5px] font-bold transition cursor-pointer"
                                  >
                                    Xem thành tựu
                                  </button>
                                  {isChosen && (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold">
                                      Đã được chọn
                                    </span>
                                  )}
                                  {canSelectThis && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmSelectApplicantModal({ job: selectedFreelanceJob, applicant: app })}
                                      className="px-3 py-1 rounded-lg bg-[#003087] hover:bg-[#002266] text-white text-[11.5px] font-bold transition cursor-pointer"
                                    >
                                      Chọn sinh viên này
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="text-[12.5px] text-[#003087] font-semibold">
                                Liên hệ: {app.contact}
                              </div>
                              {app.note && (
                                <div className="text-[12.5px] text-[#4b5563]">
                                  Ghi chú: {app.note}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setSelectedFreelanceJob(null)}
                  className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-[#1f2937] hover:bg-slate-50 text-[13px] font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 10. MODAL: Sinh viên đăng ký nhận việc nhanh */}
      {applyingFreelanceJob && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-md w-full p-5 sm:p-6 space-y-4 safe-bottom">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] pb-3">
              <div>
                <h2 className="text-[16px] font-bold text-[#003087]">
                  Đăng ký nhận việc
                </h2>
                <p className="text-[12.5px] text-[#4b5563] font-semibold line-clamp-1">
                  {applyingFreelanceJob.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApplyingFreelanceJob(null)}
                className="text-[#1f2937] hover:text-[#dc2626] font-bold cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitFreelanceApply} className="space-y-3.5">
              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                  Thông tin liên hệ (Email / SĐT / Zalo) <span className="text-[#dc2626]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={freelanceApplyForm.contact}
                  onChange={(e) => setFreelanceApplyForm({ ...freelanceApplyForm, contact: e.target.value })}
                  placeholder="VD: 522H0045@student.tdtu.edu.vn / 090..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] text-[13px] text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                  Lời nhắn / Kinh nghiệm liên quan
                </label>
                <textarea
                  rows={3}
                  value={freelanceApplyForm.note}
                  onChange={(e) => setFreelanceApplyForm({ ...freelanceApplyForm, note: e.target.value })}
                  placeholder="Giới thiệu ngắn kỹ năng hoặc link sản phẩm mẫu..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] text-[13px] text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setApplyingFreelanceJob(null)}
                  className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-[#1f2937] hover:bg-slate-50 text-[13px] font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#003087] hover:bg-[#002266] text-white text-[13px] font-bold cursor-pointer"
                >
                  Xác nhận nhận việc
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 11. MODAL: XEM HỒ SƠ & THÀNH TỰU SINH VIÊN (DÀNH CHO GIẢNG VIÊN & NHÀ TUYỂN DỤNG) */}
      {inspectingStudentProfile && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-2xl w-full p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto safe-bottom">
            <div className="flex items-start justify-between gap-3 border-b border-[#e5e7eb] pb-3">
              <div>
                <h3 className="text-[17px] font-bold text-[#003087]">
                  Hồ sơ & Thành tựu Sinh viên
                </h3>
                <p className="text-[13px] text-[#1f2937] font-semibold mt-0.5">
                  {inspectingStudentProfile.studentName} ({inspectingStudentProfile.studentId})
                  {inspectingStudentProfile.classId ? ` · Lớp ${inspectingStudentProfile.classId}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingStudentProfile(null)}
                className="text-[#1f2937] hover:text-[#dc2626] font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e5e7eb]">
                <div className="text-[11px] font-bold uppercase text-[#4b5563]">Điểm GPA (Hệ 10)</div>
                <div className="font-black text-[#003087] text-[16px] mt-0.5">
                  {inspectingStudentProfile.gpa10 !== null && inspectingStudentProfile.gpa10 !== undefined
                    ? `${inspectingStudentProfile.gpa10} / 10.0`
                    : 'Chưa có dữ liệu'}
                  {inspectingStudentProfile.academicRank ? ` (${inspectingStudentProfile.academicRank})` : ''}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e5e7eb] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase text-[#4b5563]">Hồ sơ CV trực tuyến</div>
                  <div className="text-xs text-[#1f2937] mt-0.5 font-semibold">
                    {inspectingStudentProfile.cvLink ? 'Đã đính kèm Google Drive CV' : 'Chưa cập nhật link CV'}
                  </div>
                </div>
                {inspectingStudentProfile.cvLink && (
                  <a
                    href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(inspectingStudentProfile.cvLink) : inspectingStudentProfile.cvLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-[#003087] text-white text-xs font-bold shrink-0"
                  >
                    Mở CV ↗
                  </a>
                )}
              </div>
            </div>

            {/* Form CV đơn giản Sinh viên đã nhập */}
            <div className="space-y-2">
              <h4 className="text-[14px] font-bold text-[#003087]">
                Thông tin CV Sinh viên đã nhập
              </h4>
              {inspectingStudentProfile.basicCv ? (
                <div className="rounded-xl border border-[#cbd5e1] bg-[#f8fafc] overflow-hidden text-xs">
                  <div className="p-3.5 bg-white border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#1f2937] text-[13.5px]">
                        {inspectingStudentProfile.basicCv.fullName}
                        {inspectingStudentProfile.basicCv.targetPosition ? ` · ${inspectingStudentProfile.basicCv.targetPosition}` : ''}
                      </div>
                      <div className="text-[#4b5563] mt-0.5">
                        {inspectingStudentProfile.basicCv.email}
                        {inspectingStudentProfile.basicCv.phone ? ` · ${inspectingStudentProfile.basicCv.phone}` : ''}
                      </div>
                    </div>
                    {inspectingStudentProfile.basicCv.githubUrl && (
                      <a
                        href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(inspectingStudentProfile.basicCv.githubUrl) : inspectingStudentProfile.basicCv.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[11.5px] font-bold"
                      >
                        Repo GitHub ↗
                      </a>
                    )}
                  </div>
                  <div className="p-3.5 space-y-2">
                    {inspectingStudentProfile.basicCv.education && (
                      <div>
                        <strong className="text-[#003087]">Học vấn:</strong>{' '}
                        <span className="text-[#1f2937] whitespace-pre-line">{inspectingStudentProfile.basicCv.education}</span>
                      </div>
                    )}
                    {inspectingStudentProfile.basicCv.skills && (
                      <div>
                        <strong className="text-[#003087]">Kỹ năng chuyên môn:</strong>{' '}
                        <span className="text-[#1f2937] whitespace-pre-line">{inspectingStudentProfile.basicCv.skills}</span>
                      </div>
                    )}
                    {(Array.isArray(inspectingStudentProfile.basicCv.projectsList) && inspectingStudentProfile.basicCv.projectsList.length > 0) ? (
                      <div className="space-y-1.5 pt-1">
                        <strong className="text-[#003087] block">Dự án cá nhân ({inspectingStudentProfile.basicCv.projectsList.length}):</strong>
                        <div className="space-y-1.5">
                          {inspectingStudentProfile.basicCv.projectsList.map((proj, pIdx) => (
                            <div key={proj.id || pIdx} className="p-2.5 rounded-lg bg-white border border-[#e5e7eb] space-y-0.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-[#1f2937]">
                                  {proj.name || `Dự án ${pIdx + 1}`}
                                  {proj.role ? ` · ${proj.role}` : ''}
                                </span>
                                {proj.repoUrl && (
                                  <a
                                    href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(proj.repoUrl) : proj.repoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2 py-0.5 rounded border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[11px] font-bold"
                                  >
                                    Link Repo ↗
                                  </a>
                                )}
                              </div>
                              {proj.tech && <div className="text-[11.5px] text-[#003087] font-semibold">Công nghệ: {proj.tech}</div>}
                              {proj.description && <div className="text-[#4b5563] whitespace-pre-line">{proj.description}</div>}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : inspectingStudentProfile.basicCv.projects ? (
                      <div>
                        <strong className="text-[#003087]">Dự án cá nhân:</strong>{' '}
                        <span className="text-[#1f2937] whitespace-pre-line">{inspectingStudentProfile.basicCv.projects}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-xs text-[#4b5563]">
                  Sinh viên chưa điền Form CV cá nhân trên hệ thống.
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-[14.5px] font-bold text-[#003087]">
                  Thành tựu, Thành tích & Chứng chỉ bổ trợ ({inspectingStudentProfile.achievements.length})
                </h4>
                {inspectingStudentProfile.loading && (
                  <span className="text-xs text-[#4b5563]">Đang đồng bộ...</span>
                )}
              </div>

              {inspectingStudentProfile.achievements.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-[13px] text-[#4b5563]">
                  Sinh viên chưa khai báo thành tựu hoặc chứng chỉ bổ trợ nào.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {inspectingStudentProfile.achievements.map((ach, idx) => (
                    <div key={ach.id || idx} className="p-3.5 rounded-xl border border-[#e5e7eb] bg-[#f8fafc] space-y-1.5 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
                            {ach.category || 'Thành tựu'}
                          </span>
                          <span className="text-[11px] font-bold text-[#4b5563]">{ach.year || '—'}</span>
                        </div>
                        <div className="font-bold text-[#1f2937] text-[13.5px]">{ach.title}</div>
                        {ach.issuer && (
                          <div className="text-[12px] text-[#003087] font-semibold">Đơn vị cấp: {ach.issuer}</div>
                        )}
                        {ach.description && (
                          <p className="text-[12px] text-[#4b5563] leading-relaxed">{ach.description}</p>
                        )}
                      </div>
                      {ach.proofLink && (
                        <div className="pt-2 border-t border-[#e5e7eb]">
                          <a
                            href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(ach.proofLink) : ach.proofLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-[#003087] hover:underline"
                          >
                            Xem minh chứng ↗
                          </a>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-[#e5e7eb]">
              <button
                type="button"
                onClick={() => setInspectingStudentProfile(null)}
                className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-[#1f2937] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 12. MODAL POPUP: XÁC NHẬN CHỌN SINH VIÊN CHO VIỆC TÌM NGƯỜI */}
      {confirmSelectApplicantModal && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4 safe-bottom">
            <div className="flex items-start justify-between gap-3 border-b border-[#e5e7eb] pb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#003087]">
                  Xác nhận chọn sinh viên
                </h3>
                <p className="text-xs text-[#4b5563] mt-0.5">
                  Vui lòng kiểm tra trước khi giao việc
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSelectApplicantModal(null)}
                className="text-[#1f2937] hover:text-[#dc2626] font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-[13px] text-[#1f2937]">
              <div className="p-3.5 rounded-xl bg-[#ebf3ff] border border-[#bfdbfe] space-y-1">
                <div className="text-xs text-[#4b5563]">Sinh viên được chọn:</div>
                <div className="font-bold text-[#003087] text-[14.5px]">
                  {confirmSelectApplicantModal.applicant?.studentName} ({confirmSelectApplicantModal.applicant?.studentId})
                </div>
                <div className="text-xs text-[#1f2937]">
                  Công việc: <strong>{confirmSelectApplicantModal.job?.title}</strong>
                </div>
              </div>

              <p className="text-xs text-[#4b5563] leading-relaxed">
                Sau khi bấm <strong>Đồng ý</strong>, hệ thống sẽ xác nhận giao việc cho sinh viên này và <strong>tự động đóng công việc</strong>, không nhận thêm ứng tuyển mới.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e5e7eb]">
              <button
                type="button"
                onClick={() => setConfirmSelectApplicantModal(null)}
                className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-[#1f2937] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => handleSelectFreelanceApplicant(confirmSelectApplicantModal.job, confirmSelectApplicantModal.applicant)}
                className="px-5 py-2 rounded-xl bg-[#003087] hover:bg-[#002266] text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

window.BulletinPage = BulletinPage;
