// Students List Page Component - Chuẩn hóa thiết kế theo TDTU Enterprise Design System
// 1. Màu sắc giao diện: Trắng (#ffffff), Xanh dương (#003087), Đỏ (#dc2626)
// 2. Màu chữ: Chỉ Đen (#1f2937) và Đỏ (#dc2626)
// 3. Phông chữ: Body 11px-13px, Tiêu đề in đậm (font-bold)
// 4. Bố cục: Cân đối, chuẩn doanh nghiệp, văn bản mô tả căn đều (justify)
// 5. Tuyệt đối không dùng Emoji, sử dụng SVG vector chuyên nghiệp

const StudentsPage = ({ currentUser, activeSemester = 'hk1_2026_2027', onSemesterChange, embedded = false }) => {
  const initialSyncCache = window.ApiClient?.getCachedStudentsSync
    ? window.ApiClient.getCachedStudentsSync(activeSemester)
    : { list: [], hasKnownData: false };
  const [students, setStudents] = React.useState(Array.isArray(initialSyncCache?.list) ? initialSyncCache.list : []);
  const [loading, setLoading] = React.useState(!initialSyncCache?.hasKnownData && (!initialSyncCache?.list || initialSyncCache.list.length === 0));
  const [syncing, setSyncing] = React.useState(false);
  const fetchSeqRef = React.useRef(0);
  const enrichedModalKeyRef = React.useRef('');
  
  // Filters
  const [search, setSearch] = React.useState('');
  const [majorFilter, setMajorFilter] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [classFilter, setClassFilter] = React.useState('');
  const [quickFilter, setQuickFilter] = React.useState('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);

  // Selected Row IDs for Export / Bulk Delete
  const [selectedIds, setSelectedIds] = React.useState([]);

  // Pagination
  const [pageSize, setPageSize] = React.useState(10);
  const [currentPage, setCurrentPage] = React.useState(1);

  // Student Detail Modal
  const [selectedStudent, setSelectedStudent] = React.useState(null);
  const [detailTab, setDetailTab] = React.useState('personal');
  const [internalNote, setInternalNote] = React.useState('');
  const [studentCerts, setStudentCerts] = React.useState([]);
  const [studentCertsLoading, setStudentCertsLoading] = React.useState(false);
  const [studentCvLink, setStudentCvLink] = React.useState('');
  const [studentBasicCv, setStudentBasicCv] = React.useState(null);
  const [studentAchievements, setStudentAchievements] = React.useState([]);
  const [noteSaved, setNoteSaved] = React.useState(false);

  const [semestersList, setSemestersList] = React.useState(() => {
    return window.ApiClient?.getSemesters ? window.ApiClient.getSemesters() : [
      { id: 'hk2_2026_2027', name: 'Học kỳ 2 / 2026–2027' },
      { id: 'hk1_2026_2027', name: 'Học kỳ 1 / 2026–2027' },
      { id: 'hk2_2025_2026', name: 'Học kỳ 2 / 2025–2026' },
      { id: 'hk1_2025_2026', name: 'Học kỳ 1 / 2025–2026' }
    ];
  });

  React.useEffect(() => {
    const handleSemUpdate = () => {
      if (window.ApiClient?.getSemesters) {
        setSemestersList(window.ApiClient.getSemesters());
      }
    };
    window.addEventListener('tdtu_semesters_updated', handleSemUpdate);
    window.addEventListener('storage', handleSemUpdate);
    let bc = null;
    try {
      bc = new BroadcastChannel('tdtu_realtime_sync');
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'semesters_updated') {
          handleSemUpdate();
        }
      };
    } catch {}
    return () => {
      window.removeEventListener('tdtu_semesters_updated', handleSemUpdate);
      window.removeEventListener('storage', handleSemUpdate);
      if (bc) {
        try { bc.close(); } catch {}
      }
    };
  }, []);

  const formatDateVN = (dateVal) => {
    if (!dateVal) return '—';
    try {
      const d = new Date(dateVal);
      if (!isNaN(d.getTime())) {
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        return `${day}-${month}-${year}`;
      }
      const parts = String(dateVal).split(/[-/]/);
      if (parts.length === 3) {
        if (parts[0].length === 4) return `${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[0]}`;
        return `${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[2]}`;
      }
    } catch {}
    return String(dateVal);
  };

  // Modal Import Excel Admin / Lecturer
  const [importModalOpen, setImportModalOpen] = React.useState(false);
  const [importSemester, setImportSemester] = React.useState(activeSemester);
  const [importMode, setImportMode] = React.useState('replace'); // 'replace' | 'append'
  const [importFileName, setImportFileName] = React.useState('');
  const [parsedRows, setParsedRows] = React.useState([]);
  const [importing, setImporting] = React.useState(false);
  const [importSuccess, setImportSuccess] = React.useState(null);
  const [importSummary, setImportSummary] = React.useState(null);

  React.useEffect(() => {
    if (activeSemester && !importModalOpen) {
      setImportSemester(activeSemester);
    }
  }, [activeSemester, importModalOpen]);

  // Modal CRUD Sinh viên (Thêm mới / Chỉnh sửa)
  const [crudModalOpen, setCrudModalOpen] = React.useState(false);
  const [editingStudentId, setEditingStudentId] = React.useState(null);
  const [crudForm, setCrudForm] = React.useState({
    studentId: '',
    fullName: '',
    className: '',
    major: 'Kỹ thuật phần mềm',
    birthDate: '',
    birthPlace: '',
    gender: 'Nam',
    phone: '',
    courseCode: 'KTCN',
    gpa10: '',
    gpa4: '',
    academicRank: 'Khá',
    status: 'Chưa có doanh nghiệp',
    companyName: '',
    position: ''
  });
  const [crudSaving, setCrudSaving] = React.useState(false);
  const [actionToast, setActionToast] = React.useState(null);

  const isAdmin = Boolean(
    (currentUser?.isAdmin || currentUser?.role === 'admin' || String(currentUser?.email || '').toLowerCase() === 'duonghuuphuc@tdtu.edu.vn') &&
    currentUser?.role !== 'lecturer' &&
    String(currentUser?.email || '').toLowerCase() !== 'phamvanc@tdtu.edu.vn'
  );
  const isLecturer = Boolean(currentUser?.role === 'lecturer' || String(currentUser?.email || '').toLowerCase() === 'phamvanc@tdtu.edu.vn');
  const isStaff = Boolean(isAdmin || isLecturer);

  // Helper kiểm tra tên doanh nghiệp thực sự hợp lệ (không phải chuỗi mặc định / rác)
  const isRealCompany = (name: any) => {
    if (!name || typeof name !== 'string') return false;
    const trimmed = name.trim();
    if (!trimmed || trimmed === '—' || trimmed === '-' || trimmed === 'null' || trimmed === 'undefined') return false;
    const lower = trimmed.toLowerCase();
    if (lower === 'chưa có' || lower === 'chưa có doanh nghiệp' || lower === 'chưa khai báo' || lower === 'doanh nghiệp đã khai báo' || lower === 'doanh nghiệp tiếp nhận' || lower === 'đã khai báo') return false;
    if (lower.includes('đang tìm') || lower.includes('chờ pv') || lower.includes('phỏng vấn') || lower.includes('chờ phỏng vấn')) return false;
    if (lower.includes('hỗ trợ') || lower.includes('khoa cntt')) return false;
    return true;
  };

  // Tải danh sách chứng chỉ và link CV thực tế khi mở Modal
  const selectedSid = String(selectedStudent?.studentId || selectedStudent?.mssv || '').trim().toUpperCase();
  React.useEffect(() => {
    if (!selectedStudent || !selectedSid) {
      enrichedModalKeyRef.current = '';
      setStudentCerts([]);
      setStudentCvLink('');
      setStudentBasicCv(null);
      setStudentAchievements([]);
      return;
    }
    const sid = selectedSid;
    const modalKey = `${activeSemester}_${sid}`;
    const shouldEnrichModal = enrichedModalKeyRef.current !== modalKey;
    enrichedModalKeyRef.current = modalKey;

    // 0. Tải thành tựu & chứng chỉ bổ trợ của sinh viên
    const cachedAch = Array.isArray(selectedStudent.achievements)
      ? selectedStudent.achievements
      : (window.ApiClient?.getStudentAchievements ? window.ApiClient.getStudentAchievements(sid) : []);
    setStudentAchievements(Array.isArray(cachedAch) ? cachedAch : []);
    if (window.ApiClient?.fetchStudentAchievements) {
      window.ApiClient.fetchStudentAchievements(sid).then(list => {
        if (Array.isArray(list)) setStudentAchievements(list);
      }).catch(() => {});
    }
    if (window.ApiClient?.fetchStudentGpa10) {
      window.ApiClient.fetchStudentGpa10(sid, activeSemester).then(gpaInfo => {
        if (gpaInfo && gpaInfo.gpa10 !== undefined && gpaInfo.gpa10 !== null) {
          setSelectedStudent(prev => prev && String(prev.studentId || prev.mssv || '').trim().toUpperCase() === sid
            ? { ...prev, ...gpaInfo }
            : prev
          );
          setStudents(prev => prev.map(item =>
            String(item.studentId || item.mssv || '').trim().toUpperCase() === sid
              ? { ...item, ...gpaInfo }
              : item
          ));
        }
      }).catch(() => {});
    }

    // 1. Tải link CV tức thời từ Cache (0ms)
    const cachedCv = selectedStudent.cvLink || selectedStudent.cvDriveLink || (window.ApiClient?.getCachedCv ? window.ApiClient.getCachedCv(sid) : (window.ApiClient?.getStudentCvLink ? window.ApiClient.getStudentCvLink(sid) : ''));
    if (cachedCv) {
      setStudentCvLink(cachedCv);
    }
    // Revalidate ngầm với Cloud Firestore
    if (window.ApiClient?.fetchStudentCvLink) {
      window.ApiClient.fetchStudentCvLink(sid).then(cv => {
        if (cv && cv !== cachedCv) setStudentCvLink(cv);
      });
    }
    const cachedBasicCv = selectedStudent.basicCv || (window.ApiClient?.getStudentBasicCv ? window.ApiClient.getStudentBasicCv(sid) : null);
    setStudentBasicCv(cachedBasicCv || null);
    if (window.ApiClient?.fetchStudentBasicCv) {
      window.ApiClient.fetchStudentBasicCv(sid).then(freshCv => {
        if (freshCv) setStudentBasicCv(freshCv);
      }).catch(() => {});
    }

    // Tự động làm giàu thông tin doanh nghiệp 1 lần duy nhất cho mỗi lần mở Modal (tránh vòng lặp render vô hạn)
    if (shouldEnrichModal && (!selectedStudent.taxCode || !selectedStudent.contactPerson || !selectedStudent.position || !selectedStudent.companyAddress)) {
      let decl = selectedStudent.declarationData;
      if (!decl) {
        try {
          const rawSem = localStorage.getItem(`tdtu_decl_${activeSemester}_${sid}`);
          if (rawSem) decl = JSON.parse(rawSem);
          else if (activeSemester === 'hk1_2026_2027') {
            const raw = localStorage.getItem('tdtu_decl_' + sid);
            if (raw) decl = JSON.parse(raw);
          }
        } catch {}
      }
      if (decl) {
        const isComp = decl.internshipStatus === 'has_company';
        setSelectedStudent((prev: any) => prev ? ({
          ...prev,
          status: isComp ? 'Có doanh nghiệp' : (decl.internshipStatus === 'need_support' ? 'Cần Khoa hỗ trợ' : (decl.internshipStatus === 'interviewing' ? 'Đang chờ PV/KQPV' : prev.status)),
          noCompanyOption: isComp ? null : (decl.noCompanyOption || prev.noCompanyOption),
          hasChangedFromSupport: Boolean(isComp && (decl.hasChangedFromSupport || prev.hasChangedFromSupport || prev.noCompanyOption === 'faculty' || String(prev.status || '').includes('hỗ trợ'))) ? 1 : prev.hasChangedFromSupport,
          companyName: decl.companyName || prev.companyName || prev.company,
          company: decl.companyName || prev.company,
          taxCode: decl.taxCode || prev.taxCode,
          position: decl.position || prev.position,
          companyAddress: decl.address || decl.companyAddress || prev.companyAddress,
          address: decl.address || prev.address,
          contactPerson: decl.contactPerson || decl.mentorName || decl.mentor || prev.contactPerson,
          mentorName: decl.contactPerson || decl.mentorName || decl.mentor || prev.mentorName,
          contactPhone: decl.contactPhone || decl.mentorPhone || prev.contactPhone,
          mentorPhone: decl.contactPhone || decl.mentorPhone || prev.mentorPhone,
          contactEmail: decl.contactEmail || decl.mentorEmail || prev.contactEmail,
          mentorEmail: decl.mentorEmail || decl.contactEmail || prev.mentorEmail,
          representative: decl.representative || prev.representative,
          declarationData: decl
        }) : null);
      } else if (window.FirebaseService?.db) {
        const db = window.FirebaseService.db;
        db.collection('tdtu_declarations').doc(`${activeSemester}_${sid}`).get()
          .then((semDoc: any) => semDoc?.exists ? semDoc : (activeSemester === 'hk1_2026_2027' ? db.collection('tdtu_declarations').doc(sid).get() : semDoc))
          .then((doc: any) => {
            if (doc?.exists) {
              const docData = doc.data();
              const isComp = docData.internshipStatus === 'has_company';
              setSelectedStudent((prev: any) => prev ? ({
                ...prev,
                status: isComp ? 'Có doanh nghiệp' : (docData.internshipStatus === 'need_support' ? 'Cần Khoa hỗ trợ' : (docData.internshipStatus === 'interviewing' ? 'Đang chờ PV/KQPV' : prev.status)),
                noCompanyOption: isComp ? null : (docData.noCompanyOption || prev.noCompanyOption),
                hasChangedFromSupport: Boolean(isComp && (docData.hasChangedFromSupport || prev.hasChangedFromSupport || prev.noCompanyOption === 'faculty' || String(prev.status || '').includes('hỗ trợ'))) ? 1 : prev.hasChangedFromSupport,
                companyName: docData.companyName || prev.companyName || prev.company,
                company: docData.companyName || prev.company,
                taxCode: docData.taxCode || prev.taxCode,
                position: docData.position || prev.position,
                companyAddress: docData.address || docData.companyAddress || prev.companyAddress,
                address: docData.address || prev.address,
                contactPerson: docData.contactPerson || docData.mentorName || docData.mentor || prev.contactPerson,
                mentorName: docData.contactPerson || docData.mentorName || docData.mentor || prev.mentorName,
                contactPhone: docData.contactPhone || docData.mentorPhone || prev.contactPhone,
                mentorPhone: docData.contactPhone || docData.mentorPhone || prev.mentorPhone,
                contactEmail: docData.contactEmail || docData.mentorEmail || prev.contactEmail,
                mentorEmail: docData.mentorEmail || docData.contactEmail || prev.mentorEmail,
                representative: docData.representative || prev.representative,
                declarationData: docData
              }) : null);
            }
          }).catch(() => {});
      }
    }

    // 2. Tải danh sách chứng chỉ tức thời từ Cache (0ms không cần chờ Spinner)
    let hasLoadedCertsFromCache = false;
    if (window.ApiClient?.getCachedCerts || window.ApiClient?.getStudentCerts) {
      const cachedCerts = window.ApiClient.getCachedCerts ? window.ApiClient.getCachedCerts(sid) : window.ApiClient.getStudentCerts(sid);
      if (Array.isArray(cachedCerts) && cachedCerts.length > 0) {
        setStudentCerts(cachedCerts);
        setStudentCertsLoading(false);
        hasLoadedCertsFromCache = true;
      }
    }
    if (!hasLoadedCertsFromCache) {
      setStudentCertsLoading(true);
    }

    // Revalidate ngầm với Cloud Firestore & SQLite
    if (window.ApiClient?.fetchStudentCerts) {
      window.ApiClient.fetchStudentCerts(sid)
        .then(data => {
          if (Array.isArray(data)) setStudentCerts(data);
        })
        .catch(() => {
          const fallback = window.ApiClient?.getCachedCerts ? window.ApiClient.getCachedCerts(sid) : [];
          setStudentCerts(fallback);
        })
        .finally(() => setStudentCertsLoading(false));
    } else {
      setStudentCertsLoading(false);
    }
  }, [selectedSid, activeSemester]);

  const handleOpenStudentDetail = async (sv) => {
    let enriched = { ...sv };
    const sid = String(sv.studentId || sv.mssv || '').trim().toUpperCase();
    let decl = sv.declarationData;

    try {
      if (!decl) {
        const saved = localStorage.getItem('tdtu_decl_' + sid);
        if (saved) decl = JSON.parse(saved);
      }
      if (!decl && window.FirebaseService?.db) {
        const doc = await window.FirebaseService.db.collection('tdtu_declarations').doc(sid).get();
        if (doc.exists) decl = doc.data();
      }
      if (!decl && window.FirebaseService?.db) {
        const sDoc = await window.FirebaseService.db.collection('tdtu_students').doc(sid).get();
        if (sDoc.exists) {
          const sData = sDoc.data();
          if (sData?.declarationData) decl = sData.declarationData;
          else if (sData?.companyName || sData?.company) decl = sData;
        }
      }
      if (decl) {
        const comp = decl.companyName || enriched.companyName || enriched.company;
        const hasRealComp = Boolean(
          comp && comp !== 'Chưa có' && comp !== '—' && !comp.includes('hỗ trợ') && !comp.includes('Khoa CNTT') && !comp.includes('chờ')
        );
        const isComp = decl.internshipStatus === 'has_company' || hasRealComp;
        const rawContact = decl.contactPerson || decl.mentorName || decl.mentor || enriched.contactPerson;
        const cleanContact = (isComp && rawContact && (rawContact.includes('Khoa CNTT') || rawContact.includes('Trợ lý'))) ? '' : rawContact;

        enriched = {
          ...enriched,
          companyName: decl.companyName || enriched.companyName || enriched.company,
          company: decl.companyName || enriched.company,
          taxCode: decl.taxCode || enriched.taxCode,
          position: decl.position || enriched.position,
          companyAddress: decl.address || decl.companyAddress || enriched.companyAddress,
          address: decl.address || enriched.address,
          contactPerson: cleanContact,
          mentorName: cleanContact,
          mentorPhone: isComp && cleanContact ? (decl.contactPhone || decl.mentorPhone || enriched.mentorPhone) : '',
          contactPhone: isComp && cleanContact ? (decl.contactPhone || decl.mentorPhone || enriched.contactPhone) : '',
          contactEmail: decl.contactEmail || decl.mentorEmail || enriched.contactEmail,
          mentorEmail: decl.mentorEmail || decl.contactEmail || enriched.mentorEmail,
          representative: decl.representative || enriched.representative,
          declarationData: decl,
          status: (isComp ? 'Có doanh nghiệp' : (decl.internshipStatus === 'need_support' ? 'Cần Khoa hỗ trợ' : (decl.internshipStatus === 'interviewing' ? 'Đang chờ PV/KQPV' : enriched.status))),
          noCompanyOption: isComp ? null : (decl.noCompanyOption || enriched.noCompanyOption),
          hasChangedFromSupport: Boolean(isComp && (decl.hasChangedFromSupport || enriched.hasChangedFromSupport || enriched.noCompanyOption === 'faculty' || String(enriched.status || '').includes('hỗ trợ'))) ? 1 : enriched.hasChangedFromSupport
        };
      }
    } catch (e) {
      console.warn('Error enriching student declaration:', e);
    }

    let cv = sv.cvLink || sv.cvDriveLink || enriched.cvLink || '';
    if (!cv && decl && decl.cvDriveLink) cv = decl.cvDriveLink;
    if (!cv && window.ApiClient?.getStudentCvLink) {
      cv = window.ApiClient.getStudentCvLink(sid);
    }
    setStudentCvLink(cv);
    enriched.cvLink = cv;

    setSelectedStudent(enriched);
    setStudents(prev => prev.map(item => (String(item.studentId || item.mssv || '').trim().toUpperCase() === sid) ? { ...item, ...enriched } : item));
    setDetailTab('personal');
    setInternalNote(enriched.lecturerNote || '');

    if (!cv && window.ApiClient?.fetchStudentCvLink) {
      window.ApiClient.fetchStudentCvLink(sid).then(remoteCv => {
        if (remoteCv) {
          setStudentCvLink(remoteCv);
          setSelectedStudent(prev => prev ? { ...prev, cvLink: remoteCv } : null);
        }
      }).catch(() => {});
    }
  };

  const handleSaveInternalNote = async () => {
    if (!selectedStudent) return;
    try {
      const sid = selectedStudent.mssv || selectedStudent.studentId;
      if (window.ApiClient?.updateStudentLecturerNote) {
        await window.ApiClient.updateStudentLecturerNote(sid, internalNote, currentUser?.name, currentUser?.email);
      }
      setSelectedStudent(prev => prev ? { ...prev, lecturerNote: internalNote } : null);
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 2500);
      fetchStudents();
    } catch (e) {
      alert('Lỗi lưu ghi chú: ' + e.message);
    }
  };

  const fetchStudents = async (options: any = {}) => {
    const reqSeq = ++fetchSeqRef.current;
    const forceRefresh = Boolean(options?.forceRefresh);
    try {
      const cached = !forceRefresh && window.ApiClient?.getCachedStudentsSync
        ? window.ApiClient.getCachedStudentsSync(activeSemester)
        : null;
      if (cached && cached.hasKnownData) {
        setStudents(Array.isArray(cached.list) ? cached.list : []);
        setLoading(false);
        setSyncing(!cached.isHydrated);
      } else {
        if (students.length === 0) setLoading(true);
        setSyncing(true);
      }

      // 1 lần truy vấn duy nhất (có Snapshot Cache + Single-flight deduplication & O(N) enrichment từ ApiClient)
      const list = window.ApiClient?.getLiveStudents
        ? await window.ApiClient.getLiveStudents(activeSemester, { forceRefresh })
        : [];
      if (reqSeq !== fetchSeqRef.current) return;

      const cleanList = (Array.isArray(list) ? list : []).filter((s: any) => {
        const sid = String(s?.studentId || s?.mssv || s?.id || '').trim();
        const sidLower = sid.toLowerCase();
        if (!sid || sid.startsWith('SV_') || sidLower.startsWith('stt') || sidLower.startsWith('số lượng') || sidLower.startsWith('mã số')) return false;
        return true;
      });

      setStudents(cleanList);
    } catch (err) {
      console.error('Error fetching students:', err);
    } finally {
      if (reqSeq === fetchSeqRef.current) {
        setLoading(false);
        setSyncing(false);
      }
    }
  };

  React.useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
    fetchStudents({ forceRefresh: false });

    let debounceTimer: any = null;
    const scheduleSync = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchStudents({ forceRefresh: false });
      }, 120);
    };

    const handleRealtimeUpdate = (e: any) => {
      const targetSem = e?.detail?.semester;
      if (targetSem && targetSem !== activeSemester) return;
      scheduleSync();
    };

    window.addEventListener('tdtu_students_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_data_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_decl_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_declarations_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_declaration_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_certs_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_cv_updated', handleRealtimeUpdate);
    window.addEventListener('tdtu_semester_changed', scheduleSync);
    window.addEventListener('storage', scheduleSync);

    let bc = null;
    try {
      bc = new BroadcastChannel('tdtu_realtime_sync');
      bc.onmessage = (msg) => {
        const targetSem = msg?.data?.semester;
        if (targetSem && targetSem !== activeSemester) return;
        scheduleSync();
      };
    } catch {}

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener('tdtu_students_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_data_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_decl_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_declarations_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_declaration_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_certs_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_cv_updated', handleRealtimeUpdate);
      window.removeEventListener('tdtu_semester_changed', scheduleSync);
      window.removeEventListener('storage', scheduleSync);
      if (bc) {
        try { bc.close(); } catch {}
      }
    };
  }, [activeSemester]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setCurrentPage(1);
  };

  const getInitials = (name = '') => {
    if (!name) return 'SV';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // Status Badge Renderer - Tối ưu màu sắc trực quan theo phản hồi người dùng
  const renderStatusBadge = (status, noCompanyOption, hasChangedFromSupport, companyName = '') => {
    const hasRealComp = isRealCompany(companyName);
    const sLower = String(status || '').trim().toLowerCase();
    // CHỈ công nhận "Đã có nơi" nếu có tên doanh nghiệp thực tế hợp lệ
    const isComp = hasRealComp || (sLower === 'has_company' && hasRealComp);
    const isSupport = !isComp && (noCompanyOption === 'faculty' || sLower.includes('hỗ trợ') || sLower === 'need_support');
    const isWait = !isComp && !isSupport && (sLower.includes('chờ pv') || sLower.includes('phỏng vấn') || sLower === 'interviewing' || noCompanyOption === 'self');

    if (isComp) {
      if (hasChangedFromSupport) {
        return (
          <span className="bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] px-3 py-1 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 shadow-2xs" title="Sinh viên trước đó nhờ Khoa hỗ trợ, nay đã tự tìm được nơi thực tập">
            <span className="w-2 h-2 rounded-full bg-[#003087]"></span>
            <span>Đã tự tìm được</span>
          </span>
        );
      }
      return (
        <span className="bg-[#f0fdf4] text-[#16a34a] border border-[#bbf7d0] px-3 py-1 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 shadow-2xs">
          <span className="w-2 h-2 rounded-full bg-[#16a34a]"></span>
          <span>Đã có nơi</span>
        </span>
      );
    }

    if (isSupport) {
      return (
        <span className="bg-[#fef2f2] text-[#dc2626] border border-[#fecaca] px-3 py-1 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 shadow-2xs">
          <span className="w-2 h-2 rounded-full bg-[#dc2626] animate-pulse"></span>
          <span>Cần hỗ trợ</span>
        </span>
      );
    }

    if (isWait) {
      return (
        <span className="bg-[#fffbeb] text-[#d97706] border border-[#fde68a] px-3 py-1 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 shadow-2xs">
          <span className="w-2 h-2 rounded-full bg-[#d97706]"></span>
          <span>Chờ phỏng vấn</span>
        </span>
      );
    }

    return (
      <span className="bg-[#f8fafc] text-[#475569] border border-[#cbd5e1] px-3 py-1 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 shadow-2xs">
        <span className="w-2 h-2 rounded-full bg-[#64748b]"></span>
        <span>Đang tìm nơi TT</span>
      </span>
    );
  };

  // Trích xuất danh sách lớp và ngành từ dữ liệu thực tế
  const availableClasses = React.useMemo(() => {
    const set = new Set();
    (students || []).forEach(s => {
      const c = s.class || s.className;
      if (c && typeof c === 'string') set.add(c.trim());
    });
    return Array.from(set).sort();
  }, [students]);

  const availableMajors = React.useMemo(() => {
    const set = new Set();
    (students || []).forEach(s => {
      const m = s.major;
      if (m && typeof m === 'string') set.add(m.trim());
    });
    return Array.from(set).sort();
  }, [students]);

  // Quick filter logic
  const filteredStudents = React.useMemo(() => {
    return students.filter(s => {
      if (quickFilter === 'need_support') {
        const isComp = s.status === 'has_company' || s.status === 'Đã có nơi' || s.status === 'Có doanh nghiệp';
        if (isComp) return false;
        if (s.noCompanyOption !== 'faculty' && s.status !== 'need_support' && s.status !== 'Cần hỗ trợ' && s.status !== 'Cần Khoa hỗ trợ') return false;
      } else if (quickFilter === 'has_company') {
        if (s.status !== 'has_company' && s.status !== 'Đã có nơi' && s.status !== 'Có doanh nghiệp') return false;
      } else if (quickFilter === 'no_company') {
        if (s.status === 'has_company' || s.status === 'Đã có nơi' || s.status === 'Có doanh nghiệp' || s.status === 'need_support' || s.status === 'Cần hỗ trợ' || s.status === 'Cần Khoa hỗ trợ' || s.noCompanyOption === 'faculty') return false;
      } else if (quickFilter === 'is_dual') {
        if (s.isDualCourse !== 1 && !s.courses?.includes('KTCN & TSNN')) return false;
      } else if (quickFilter === 'has_cert') {
        if (!s.certificateDisplay && !s.certName && !s.cert) return false;
      } else if (quickFilter === 'ktcn') {
        if (s.courseCode !== 'KTCN' && !s.courses?.includes('KTCN') && !s.courses?.includes('Kiến tập công nghiệp')) return false;
      } else if (quickFilter === 'tsnn') {
        if (s.courseCode !== 'TSNN' && !s.courses?.includes('TSNN') && !s.courses?.includes('Tập sự nghề nghiệp')) return false;
      }

      if (majorFilter && majorFilter !== 'all' && s.major !== majorFilter) return false;
      if (statusFilter && statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (classFilter && classFilter !== 'all' && (s.class !== classFilter && s.className !== classFilter)) return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const mssvMatch = (s.studentId || s.mssv || '').toLowerCase().includes(q);
        const nameMatch = (s.fullName || s.name || '').toLowerCase().includes(q);
        const compMatch = (s.companyName || s.company || '').toLowerCase().includes(q);
        if (!mssvMatch && !nameMatch && !compMatch) return false;
      }

      return true;
    });
  }, [students, quickFilter, majorFilter, statusFilter, classFilter, search]);

  const totalItems = filteredStudents.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const paginatedStudents = filteredStudents.slice(startIndex, startIndex + pageSize);

  const handleToggleSelect = (id) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedIds.length === paginatedStudents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(paginatedStudents.map(s => s.studentId || s.id || s.mssv));
    }
  };

  const getPaginationNumbers = (curr, total) => {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const delta = 1;
    const range = [];
    const rangeWithDots = [];
    for (let i = 1; i <= total; i++) {
      if (i === 1 || i === total || (i >= curr - delta && i <= curr + delta)) {
        range.push(i);
      }
    }
    let l;
    for (let i of range) {
      if (l) {
        if (i - l === 2) {
          rangeWithDots.push(l + 1);
        } else if (i - l !== 1) {
          rangeWithDots.push('...');
        }
      }
      rangeWithDots.push(i);
      l = i;
    }
    return rangeWithDots;
  };

  // Import Excel Handler
  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result;
        const XLSX = window.XLSX;
        if (!XLSX) {
          alert('Thư viện đọc file Excel chưa sẵn sàng.');
          return;
        }
        const wb = XLSX.read(bstr, { type: 'binary' });

        const studentMap = {};
        let ktcnCount = 0;
        let tsnnCount = 0;

        wb.SheetNames.forEach((sName, sIdx) => {
          const ws = wb.Sheets[sName];
          const rawData = XLSX.utils.sheet_to_json(ws);
          const lowerName = sName.toLowerCase();

          let defaultSheetCourse = 'KTCN';
          if (lowerName.includes('tsnn') || lowerName.includes('tập sự') || lowerName.includes('tap su')) {
            defaultSheetCourse = 'TSNN';
          } else if (lowerName.includes('ktcn') || lowerName.includes('kiến tập') || lowerName.includes('kien tap')) {
            defaultSheetCourse = 'KTCN';
          } else {
            defaultSheetCourse = sIdx === 1 ? 'KTCN' : 'TSNN';
          }

          rawData.forEach((row) => {
            const mssvRaw = row['Mã số'] || row['Mã số SV'] || row['Mã SV'] || row['Mã sinh viên'] || row.mssv || row.MSSV || row.studentId || row['Mã'] || '';
            const mssv = String(mssvRaw).trim();
            if (!mssv || mssv === 'Mã số' || mssv === 'MSSV' || mssv.toLowerCase().startsWith('stt') || mssv.toLowerCase().startsWith('số lượng')) return;

            let fullName = '';
            const hoLot = String(row['Họ lót'] || row['Họ'] || '').trim();
            const ten = String(row['Tên'] || '').trim();
            if (hoLot && ten) {
              fullName = `${hoLot} ${ten}`.trim();
            } else if (row['Họ và tên'] || row['Họ và Tên'] || row.fullName || row.name) {
              fullName = String(row['Họ và tên'] || row['Họ và Tên'] || row.fullName || row.name).trim();
            } else if (ten) {
              fullName = ten;
            } else {
              fullName = 'Sinh viên TDTU';
            }

            const className = String(row['Lớp'] || row.class || row['Lớp sinh hoạt'] || '20050401').trim();
            let major = String(row['Chuyên ngành'] || row['Ngành'] || row.major || '').trim();
            if (!major) {
              if (className.includes('501')) major = 'Khoa học máy tính';
              else if (className.includes('502')) major = 'Kỹ thuật phần mềm';
              else if (className.includes('503')) major = 'Mạng máy tính và truyền thông dữ liệu';
              else if (className.includes('504')) major = 'Hệ thống thông tin';
              else major = 'Khoa học máy tính';
            }

            let year = 'Năm 4';
            if (className.startsWith('19') || className.startsWith('18')) year = 'Năm 5 / Chuẩn bị tốt nghiệp';
            else if (className.startsWith('20') || className.startsWith('21')) year = 'Năm 4';
            else if (className.startsWith('22')) year = 'Năm 3';

            const tenMH = String(row['Tên MH'] || row['Môn học'] || row['Học phần'] || row['Học phần ĐK'] || row['Môn học đăng ký'] || row['Mã MH'] || row.courseCode || row.course || '').toLowerCase();
            let rowCourse = defaultSheetCourse;
            if (tenMH.includes('dự án') || tenMH.includes('tập sự') || tenMH.includes('tsnn') || tenMH.includes('504075') || tenMH.includes('504096')) {
              rowCourse = 'TSNN';
            } else if (tenMH.includes('kiến tập') || tenMH.includes('ktcn') || tenMH.includes('504074') || tenMH.includes('504095')) {
              rowCourse = 'KTCN';
            }

            const gpa4Raw = row['GPA (Hệ 4)'] || row.gpa4 || row.gpa || row.GPA || row['Điểm TB'];
            const gpa4Val = parseFloat(gpa4Raw);
            const finalGpa4 = !isNaN(gpa4Val) && gpa4Val > 0 ? gpa4Val : null;

            const gpa10Raw = row['GPA (Hệ 10)'] || row.gpa10 || row['Điểm TB Hệ 10'];
            const gpa10Val = parseFloat(gpa10Raw);
            const finalGpa10 = !isNaN(gpa10Val) && gpa10Val > 0
              ? gpa10Val
              : (finalGpa4 !== null ? Number((finalGpa4 * 2.5).toFixed(2)) : null);

            const academicRank = String(row['Xếp loại'] || row['Xếp loại học lực'] || row.academicRank || (finalGpa10 !== null ? (finalGpa10 >= 9.0 ? 'Xuất sắc' : (finalGpa10 >= 8.0 ? 'Giỏi' : (finalGpa10 >= 6.5 ? 'Khá' : 'Trung bình'))) : '—')).trim();

            let birthDateStr = '';
            const rawBirth = row['Ngày sinh'] || row.birthDate || row['NgaySinh'];
            if (rawBirth) {
              if (typeof rawBirth === 'number' || (!isNaN(rawBirth) && !String(rawBirth).includes('/') && !String(rawBirth).includes('-'))) {
                const serial = parseFloat(rawBirth);
                const utc_days = Math.floor(serial - 25569);
                const date_info = new Date(utc_days * 86400 * 1000);
                birthDateStr = date_info.toLocaleDateString('vi-VN');
              } else {
                birthDateStr = String(rawBirth).trim();
              }
            }

            const birthPlace = String(row['Nơi sinh'] || row.birthPlace || row['NoiSinh'] || '').trim();
            const phone = String(row.phone || row['Số điện thoại'] || row['Điện thoại'] || '—').trim();

            if (!studentMap[mssv]) {
              studentMap[mssv] = {
                stt: Object.keys(studentMap).length + 1,
                mssv,
                studentId: mssv,
                name: fullName,
                fullName,
                class: className,
                className,
                major,
                year,
                gpa: finalGpa4,
                gpa4: finalGpa4,
                gpa10: finalGpa10,
                academicRank,
                birthDate: birthDateStr,
                birthPlace,
                phone,
                courses: [rowCourse],
                courseCode: rowCourse,
                courseName: rowCourse === 'KTCN' ? 'Kiến tập Công nghiệp' : 'Tập sự Nghề nghiệp',
                isDualCourse: 0,
                status: 'Chưa có doanh nghiệp',
                companyName: 'Chưa có',
                updatedAt: new Date().toLocaleDateString('vi-VN')
              };
              if (rowCourse === 'KTCN') ktcnCount++;
              if (rowCourse === 'TSNN') tsnnCount++;
            } else {
              if (!studentMap[mssv].courses.includes(rowCourse)) {
                studentMap[mssv].courses.push(rowCourse);
                studentMap[mssv].isDualCourse = 1;
                studentMap[mssv].courseCode = 'KTCN & TSNN';
                studentMap[mssv].courseName = 'Thực tập Song song (KTCN + TSNN)';
                if (rowCourse === 'KTCN') ktcnCount++;
                if (rowCourse === 'TSNN') tsnnCount++;
              }
              if (!studentMap[mssv].gpa10 && finalGpa10) studentMap[mssv].gpa10 = finalGpa10;
              if (finalGpa4 && studentMap[mssv].gpa === 3.0) {
                studentMap[mssv].gpa = finalGpa4;
                studentMap[mssv].gpa4 = finalGpa4;
                studentMap[mssv].academicRank = academicRank;
              }
              if (birthDateStr && !studentMap[mssv].birthDate) studentMap[mssv].birthDate = birthDateStr;
              if (birthPlace && !studentMap[mssv].birthPlace) studentMap[mssv].birthPlace = birthPlace;
            }
          });
        });

        const mergedStudents = Object.values(studentMap);
        const dualCount = mergedStudents.filter(s => s.isDualCourse === 1).length;

        setParsedRows(mergedStudents);
        setImportSummary({
          totalUnique: mergedStudents.length,
          ktcnCount,
          tsnnCount,
          dualCount,
          sheets: wb.SheetNames
        });
      } catch (err) {
        alert('Lỗi khi đọc file Excel: ' + err.message);
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleExecuteImport = async () => {
    if (!parsedRows || parsedRows.length === 0) return;
    try {
      setImporting(true);
      const res = await window.ApiClient.importStudentsExcel(importSemester, parsedRows, importMode);
      if (importSemester && importSemester !== activeSemester && onSemesterChange) {
        onSemesterChange(importSemester);
      }
      setImportSuccess(`Đã import (${importMode === 'replace' ? 'Thay thế toàn bộ' : 'Gộp thêm'}) thành công ${res?.importedCount || parsedRows.length} sinh viên vào ${importSemester}!`);
      setTimeout(() => {
        setImportModalOpen(false);
        setImportSuccess(null);
        setParsedRows([]);
        setImportFileName('');
        fetchStudents();
      }, 1000);
    } catch (err) {
      alert('Lỗi import: ' + err.message);
    } finally {
      setImporting(false);
    }
  };

  // Mở Modal Thêm sinh viên mới
  const handleOpenAddStudent = () => {
    setEditingStudentId(null);
    setCrudForm({
      studentId: '',
      fullName: '',
      className: '22H50201',
      major: 'Kỹ thuật phần mềm',
      birthDate: '',
      birthPlace: 'TP. Hồ Chí Minh',
      gender: 'Nam',
      phone: '',
      courseCode: 'KTCN',
      gpa10: '7.80',
      gpa4: '3.12',
      academicRank: 'Khá',
      status: 'Chưa có doanh nghiệp',
      companyName: '',
      position: ''
    });
    setCrudModalOpen(true);
  };

  // Mở Modal Sửa sinh viên
  const handleOpenEditStudent = (sv) => {
    const sid = sv.studentId || sv.mssv;
    setEditingStudentId(sid);
    const cCode = sv.isDualCourse ? 'KTCN & TSNN' : (sv.courseCode || (sv.courses?.includes('TSNN') ? 'TSNN' : 'KTCN'));
    setCrudForm({
      studentId: sid,
      fullName: sv.fullName || sv.name || '',
      className: sv.className || sv.class || '',
      major: sv.major || '',
      birthDate: sv.birthDate || '',
      birthPlace: sv.birthPlace || '',
      gender: sv.gender || 'Nam',
      phone: sv.phone && sv.phone !== '—' ? sv.phone : '',
      courseCode: cCode,
      gpa10: sv.gpa10 != null ? String(sv.gpa10) : '',
      gpa4: (sv.gpa4 != null ? String(sv.gpa4) : (sv.gpa != null ? String(sv.gpa) : '')),
      academicRank: sv.academicRank || 'Khá',
      status: sv.status || 'Chưa có doanh nghiệp',
      companyName: sv.companyName && sv.companyName !== 'Chưa có' ? sv.companyName : (sv.company && sv.company !== 'Chưa có' ? sv.company : ''),
      position: sv.position && sv.position !== 'Chưa cập nhật' ? sv.position : ''
    });
    setCrudModalOpen(true);
  };

  // Lưu Thêm mới / Cập nhật Sinh viên
  const handleSaveCrudStudent = async (e) => {
    if (e) e.preventDefault();
    const sid = String(crudForm.studentId || '').trim().toUpperCase();
    const name = String(crudForm.fullName || '').trim();
    if (!sid || !name) {
      alert('Vui lòng nhập đầy đủ Mã số sinh viên (MSSV) và Họ tên.');
      return;
    }
    setCrudSaving(true);
    try {
      const gpa4Num = parseFloat(String(crudForm.gpa4).replace(',', '.')) || 0;
      const gpa10Num = parseFloat(String(crudForm.gpa10).replace(',', '.')) || (gpa4Num > 0 ? Number((gpa4Num * 2.5).toFixed(2)) : 0);
      const isDual = crudForm.courseCode === 'KTCN & TSNN';
      const courses = isDual ? ['KTCN', 'TSNN'] : [crudForm.courseCode || 'KTCN'];
      const payload = {
        studentId: sid,
        mssv: sid,
        fullName: name,
        name: name,
        className: crudForm.className || '',
        class: crudForm.className || '',
        major: crudForm.major || '',
        birthDate: crudForm.birthDate || '',
        birthPlace: crudForm.birthPlace || '',
        gender: crudForm.gender || 'Nam',
        phone: crudForm.phone || '—',
        courses,
        courseCode: crudForm.courseCode,
        courseName: isDual ? 'Thực tập Song song (KTCN + TSNN)' : (crudForm.courseCode === 'TSNN' ? 'Tập sự Nghề nghiệp' : 'Kiến tập Công nghiệp'),
        isDualCourse: isDual ? 1 : 0,
        gpa4: gpa4Num,
        gpa: gpa4Num,
        gpa10: gpa10Num,
        academicRank: crudForm.academicRank || (gpa4Num >= 3.6 ? 'Xuất sắc' : gpa4Num >= 3.2 ? 'Giỏi' : gpa4Num >= 2.5 ? 'Khá' : 'Trung bình'),
        status: crudForm.status || 'Chưa có doanh nghiệp',
        companyName: crudForm.companyName || (crudForm.status === 'need_support' ? 'Khoa CNTT hỗ trợ' : 'Chưa có'),
        company: crudForm.companyName || (crudForm.status === 'need_support' ? 'Khoa CNTT hỗ trợ' : 'Chưa có'),
        position: crudForm.position || 'Thực tập sinh',
        updatedAt: new Date().toLocaleDateString('vi-VN')
      };

      if (editingStudentId) {
        await window.ApiClient.updateStudent(editingStudentId, payload, activeSemester);
        setActionToast(`Đã cập nhật thông tin sinh viên ${name} (${sid}) thành công!`);
        if (selectedStudent && (selectedStudent.studentId === editingStudentId || selectedStudent.mssv === editingStudentId)) {
          setSelectedStudent(prev => ({ ...prev, ...payload }));
        }
      } else {
        await window.ApiClient.createStudent(payload, activeSemester);
        setActionToast(`Đã thêm mới sinh viên ${name} (${sid}) thành công!`);
      }
      setCrudModalOpen(false);
      setTimeout(() => setActionToast(null), 4000);
      fetchStudents();
    } catch (err) {
      alert('Lỗi lưu sinh viên: ' + err.message);
    } finally {
      setCrudSaving(false);
    }
  };

  // Xóa 1 sinh viên
  const handleDeleteSingleStudent = async (sv) => {
    const sid = sv.studentId || sv.mssv;
    const sname = sv.fullName || sv.name || sid;
    if (!window.confirm(`Bạn có chắc chắn muốn xóa sinh viên ${sname} (${sid}) khỏi danh sách?`)) return;
    try {
      await window.ApiClient.deleteStudent(sid, activeSemester);
      setSelectedIds(prev => prev.filter(id => id !== sid));
      if (selectedStudent && (selectedStudent.studentId === sid || selectedStudent.mssv === sid)) {
        setSelectedStudent(null);
      }
      setActionToast(`Đã xóa sinh viên ${sname} (${sid}) khỏi hệ thống.`);
      setTimeout(() => setActionToast(null), 3500);
      fetchStudents();
    } catch (err) {
      alert('Lỗi xóa sinh viên: ' + err.message);
    }
  };

  // Xóa hàng loạt sinh viên đã chọn
  const handleBulkDeleteStudents = async () => {
    if (!selectedIds || selectedIds.length === 0) return;
    if (!window.confirm(`Bạn có chắc chắn muốn xóa ${selectedIds.length} sinh viên đang chọn khỏi danh sách?`)) return;
    try {
      await window.ApiClient.bulkDeleteStudents(selectedIds, activeSemester);
      setActionToast(`Đã xóa ${selectedIds.length} sinh viên thành công.`);
      setSelectedIds([]);
      setTimeout(() => setActionToast(null), 3500);
      fetchStudents();
    } catch (err) {
      alert('Lỗi xóa hàng loạt: ' + err.message);
    }
  };

  // Xóa sạch toàn bộ dữ liệu để test bộ data mới từ bên ngoài
  const handleClearAllStudents = async () => {
    if (!window.confirm('CẢNH BÁO: Bạn có chắc chắn muốn xóa toàn bộ danh sách sinh viên hiện tại để nạp dữ liệu mới từ bên ngoài?')) return;
    try {
      await window.ApiClient.clearAllStudents(activeSemester);
      setSelectedIds([]);
      setStudents([]);
      setActionToast('Đã xóa sạch danh sách sinh viên. Bạn có thể Nhập file Excel mới hoặc Thêm sinh viên mới.');
      setTimeout(() => setActionToast(null), 4500);
      fetchStudents();
    } catch (err) {
      alert('Lỗi làm sạch dữ liệu: ' + err.message);
    }
  };

  // Tải file Excel mẫu chuẩn (kèm GPA & Học lực) để test Import
  const handleDownloadSampleExcel = () => {
    try {
      const XLSX = window.XLSX;
      if (!XLSX) {
        alert('Thư viện Excel đang tải, vui lòng thử lại.');
        return;
      }
      const wb = XLSX.utils.book_new();
      const sampleKTCN = [
        { 'STT': 1, 'Mã số': '522H0101', 'Họ lót': 'Nguyễn Hoàng', 'Tên': 'Bách', 'Phái': 'Nam', 'Ngày sinh': '15/05/2004', 'Nơi sinh': 'TP. Hồ Chí Minh', 'Lớp': '22H50201', 'Ngành': 'Kỹ thuật phần mềm', 'GPA (Hệ 10)': 8.5, 'Xếp loại': 'Giỏi', 'Số điện thoại': '0901234567' },
        { 'STT': 2, 'Mã số': '522H0102', 'Họ lót': 'Trần Thảo', 'Tên': 'My', 'Phái': 'Nữ', 'Ngày sinh': '20/08/2004', 'Nơi sinh': 'Đồng Nai', 'Lớp': '22H50101', 'Ngành': 'Khoa học máy tính', 'GPA (Hệ 10)': 9.1, 'Xếp loại': 'Xuất sắc', 'Số điện thoại': '0902345678' }
      ];
      const sampleTSNN = [
        { 'STT': 1, 'Mã số': '522H0101', 'Họ lót': 'Nguyễn Hoàng', 'Tên': 'Bách', 'Phái': 'Nam', 'Ngày sinh': '15/05/2004', 'Nơi sinh': 'TP. Hồ Chí Minh', 'Lớp': '22H50201', 'Ngành': 'Kỹ thuật phần mềm', 'GPA (Hệ 10)': 8.5, 'Xếp loại': 'Giỏi', 'Số điện thoại': '0901234567' },
        { 'STT': 2, 'Mã số': '522H0103', 'Họ lót': 'Lê Minh', 'Tên': 'Khôi', 'Phái': 'Nam', 'Ngày sinh': '10/11/2003', 'Nơi sinh': 'Long An', 'Lớp': '21H50301', 'Ngành': 'Mạng máy tính và truyền thông dữ liệu', 'GPA (Hệ 10)': 7.2, 'Xếp loại': 'Khá', 'Số điện thoại': '0903456789' }
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleKTCN), 'DSSV_KTCN');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleTSNN), 'DSSV_TSNN');
      XLSX.writeFile(wb, 'File_Mau_Import_DSSV_KTCN_TSNN_GPA.xlsx');
    } catch (err) {
      alert('Lỗi tạo file mẫu: ' + err.message);
    }
  };

  return (
    <div className="space-y-6 w-full pb-12">
      {/* Toast thông báo thao tác CRUD */}
      {actionToast && (
        <div className="p-4 rounded-xl bg-[#ebf3ff] border border-[#bfdbfe] text-[#003087] text-[14px] font-bold flex items-center justify-between shadow-xs animate-fadeIn">
          <span>✓ {actionToast}</span>
          <button type="button" onClick={() => setActionToast(null)} className="underline ml-4 cursor-pointer">Đóng</button>
        </div>
      )}

      {/* 1. Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className={`${embedded ? 'text-[22px] sm:text-[24px]' : 'text-[28px] sm:text-[30px]'} font-bold text-[#1f2937] text-left flex items-center gap-3 flex-wrap`}>
            <span>Danh sách sinh viên thực tập</span>
            <span className="px-3 py-1 rounded-full text-[13px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
              {totalItems} sinh viên
            </span>
            {syncing && (
              <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#f8fafc] text-[#4b5563] border border-[#e2e8f0]">
                Đang đồng bộ...
              </span>
            )}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => fetchStudents({ forceRefresh: true })}
            disabled={syncing}
            className="flex-1 sm:flex-initial px-3.5 py-2.5 min-h-[40px] sm:min-h-[42px] bg-white text-[#1f2937] border border-[#cbd5e1] hover:bg-[#f8fafc] rounded-lg text-[12.5px] sm:text-[13px] font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer shrink-0 disabled:opacity-60"
            title="Đồng bộ mới nhất danh sách sinh viên từ máy chủ"
          >
            <svg className={`w-4 h-4 text-[#003087] ${syncing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>Làm mới</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={handleOpenAddStudent}
              className="flex-1 sm:flex-initial px-4 sm:px-5 py-2.5 sm:min-w-[160px] min-h-[40px] sm:min-h-[42px] bg-[#003087] hover:bg-[#002266] text-white rounded-lg text-[12.5px] sm:text-[13px] font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer shrink-0"
              title="Thêm mới 1 sinh viên vào học kỳ hiện tại"
            >
              <svg className="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-white font-bold">Thêm sinh viên</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setImportSemester(activeSemester);
                setImportModalOpen(true);
              }}
              className="w-full sm:w-auto px-4 sm:px-5 py-2.5 sm:min-w-[140px] min-h-[40px] sm:min-h-[42px] bg-white text-[#003087] border border-[#003087] hover:bg-[#ebf3ff] rounded-lg text-[12.5px] sm:text-[13px] font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer shrink-0"
              title="Nhập danh sách sinh viên từ file Excel bên ngoài"
            >
              <svg className="w-4 h-4 text-[#003087] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              <span>Nhập DS sinh viên (Excel)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (!filteredStudents || filteredStudents.length === 0) {
                alert('Chưa có danh sách sinh viên để xuất Excel. Vui lòng nhập danh sách trước.');
                return;
              }
              window.ApiClient.exportStudentsExcel(filteredStudents, activeSemester);
            }}
            className="w-full sm:w-auto px-4 sm:px-5 py-2.5 sm:min-w-[140px] min-h-[40px] sm:min-h-[42px] bg-white text-[#1f2937] border border-[#cbd5e1] hover:bg-[#f8fafc] rounded-lg text-[12.5px] sm:text-[13px] font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer shrink-0"
            title="Xuất bảng sinh viên hiện tại ra file Excel (.xlsx)"
          >
            <svg className="w-4 h-4 text-[#003087] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span>Xuất DS sinh viên (Excel)</span>
          </button>

          {isAdmin && selectedIds.length > 0 && (
            <button
              type="button"
              onClick={handleBulkDeleteStudents}
              className="w-full sm:w-auto px-4 sm:px-5 py-2.5 sm:min-w-[140px] min-h-[38px] bg-[#fef2f2] text-[#dc2626] border border-[#fecaca] hover:bg-[#fee2e2] rounded-lg text-[12.5px] sm:text-[13px] font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer shrink-0"
              title="Xóa các sinh viên đang được đánh dấu"
            >
              <span>Xóa đã chọn ({selectedIds.length})</span>
            </button>
          )}

          {isAdmin && students.length > 0 && (
            <button
              type="button"
              onClick={handleClearAllStudents}
              className="w-full sm:w-auto px-3.5 py-2.5 bg-white text-[#dc2626] border border-[#fecaca] hover:bg-[#fef2f2] rounded-lg text-[12.5px] sm:text-[13px] font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer shrink-0"
              title="Xóa sạch toàn bộ danh sách để test import file Excel mới"
            >
              <span>Làm sạch DL</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Main Data Card with Compact Integrated Filters */}
      <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-xs overflow-hidden min-w-0">
        {/* Search & Filter Bar (Chuẩn tuyệt đối: Không đè chữ, Bộ lọc tinh gọn như thanh tìm kiếm) */}
        <div className="p-3.5 sm:p-5 border-b border-[#e2e8f0] flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-2 w-full lg:w-80 min-w-0">
            <form onSubmit={handleSearchSubmit} className="relative flex-1 flex items-center min-w-0">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#4b5563]">
                <svg className="w-5 h-5 text-[#4b5563]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </span>
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Tìm MSSV, tên, công ty..."
                style={{ paddingLeft: '44px' }}
                className="w-full pr-4 py-2.5 bg-[#f8fafc] border border-[#cbd5e1] rounded-xl text-[14.5px] font-medium text-[#1f2937] outline-none focus:bg-white focus:border-[#003087] focus:ring-2 focus:ring-[#003087]"
              />
            </form>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(prev => !prev)}
              className={`md:hidden shrink-0 min-h-[44px] px-3 py-2 rounded-xl border text-[12.5px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
                mobileFiltersOpen || quickFilter !== 'all' || majorFilter !== 'all' || classFilter !== 'all'
                  ? 'bg-[#ebf3ff] text-[#003087] border-[#93c5fd]'
                  : 'bg-[#f8fafc] text-[#334155] border-[#cbd5e1]'
              }`}
              aria-expanded={mobileFiltersOpen}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
              </svg>
              <span>Bộ lọc</span>
            </button>
          </div>

          <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2.5 w-full lg:w-auto justify-start lg:justify-end`}>
            {/* Bộ lọc trạng thái nhanh 8 lựa chọn (Hình 4: Tinh gọn chuẩn kiểu dáng thanh tìm kiếm) */}
            <select
              value={quickFilter}
              onChange={e => setQuickFilter(e.target.value)}
              className="w-full lg:w-auto max-w-full min-w-0 px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-[13.5px] sm:text-[14px] font-bold text-[#1f2937] outline-none cursor-pointer focus:border-[#003087] focus:ring-2 focus:ring-[#003087]"
            >
              <option value="all">Trạng thái: Tất cả sinh viên ({totalItems})</option>
              <option value="need_support">Cần hỗ trợ</option>
              <option value="no_company">Đang tìm / Chờ PV</option>
              <option value="has_company">Đã có nơi TT</option>
              <option value="is_dual">Học song song</option>
              <option value="has_cert">Đã nộp chứng chỉ</option>
              <option value="ktcn">Kiến tập (KTCN)</option>
              <option value="tsnn">Tập sự (TSNN)</option>
            </select>

            {/* Học kỳ */}
            <select
              value={activeSemester}
              onChange={e => onSemesterChange && onSemesterChange(e.target.value)}
              className="w-full lg:w-auto max-w-full min-w-0 px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-[13.5px] sm:text-[14px] font-semibold text-[#1f2937] outline-none cursor-pointer focus:border-[#003087]"
            >
              {semestersList.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name || s.id}
                </option>
              ))}
            </select>

            {/* Ngành */}
            <select
              value={majorFilter}
              onChange={e => setMajorFilter(e.target.value)}
              className="w-full lg:w-auto max-w-full min-w-0 px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-[13.5px] sm:text-[14px] font-semibold text-[#1f2937] outline-none cursor-pointer focus:border-[#003087]"
            >
              <option value="all">Tất cả ngành</option>
              {availableMajors.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            {/* Lớp */}
            <select
              value={classFilter}
              onChange={e => setClassFilter(e.target.value)}
              className="w-full lg:w-auto max-w-full min-w-0 px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-[13.5px] sm:text-[14px] font-semibold text-[#1f2937] outline-none cursor-pointer focus:border-[#003087]"
            >
              <option value="all">Tất cả lớp</option>
              {availableClasses.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            {(quickFilter !== 'all' || majorFilter !== 'all' || classFilter !== 'all' || search) && (
              <button
                type="button"
                onClick={() => {
                  setQuickFilter('all');
                  setMajorFilter('all');
                  setClassFilter('all');
                  setSearch('');
                }}
                className="w-full sm:col-span-2 lg:w-auto px-3 py-2.5 bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#1f2937] text-[13.5px] font-bold rounded-xl transition cursor-pointer"
              >
                Đặt lại
              </button>
            )}
          </div>
        </div>

        {/* Mobile Card List (< 768px) */}
        <div className="md:hidden divide-y divide-[#e5e7eb]">
          {paginatedStudents.length === 0 ? (
            <div className="p-8 text-center text-[#1f2937] font-semibold">
              Không tìm thấy sinh viên nào khớp với bộ lọc.
            </div>
          ) : (
            paginatedStudents.map((sv, idx) => {
              const id = sv.studentId || sv.id || `SV_${idx}`;
              const isChecked = selectedIds.includes(id);
              const displayName = sv.fullName || sv.name || "Sinh viên";
              const initials = getInitials(displayName);
              const cArr = Array.isArray(sv.courses) ? sv.courses.map((c: any) => String(c).toUpperCase()) : [];
              const cCode = String(sv.courseCode || sv.course_str || sv.courseName || '').toUpperCase();
              const isDual = Boolean(sv.isDualCourse || cArr.length > 1 || (cCode.includes('KTCN') && cCode.includes('TSNN')) || cCode.includes('SONG SONG'));
              const isTsnn = !isDual && (cArr.some((c: string) => c.includes('TSNN') || c.includes('TẬP SỰ')) || cCode.includes('TSNN') || cCode.includes('TẬP SỰ') || sv.tsnnEnrolled === 1);
              const courseLabel = isDual ? 'KTCN & TSNN' : isTsnn ? 'TSNN' : 'KTCN';

              const compStr = String(sv.companyName || sv.company || '').trim();
              const hasRealComp = Boolean(
                compStr && compStr !== 'Chưa có' && compStr !== '—' && compStr !== '-' &&
                !compStr.toLowerCase().includes('chưa có') &&
                !compStr.toLowerCase().includes('đang tìm') &&
                !compStr.toLowerCase().includes('hỗ trợ') &&
                !compStr.toLowerCase().includes('khoa cntt') &&
                !compStr.toLowerCase().includes('chờ')
              );
              const sLower = String(sv.status || '').trim().toLowerCase();
              const isComp = sLower === 'đã có nơi' || sLower === 'có doanh nghiệp' || sLower === 'has_company' || hasRealComp;
              const isSupport = !isComp && (sv.noCompanyOption === 'faculty' || sLower.includes('hỗ trợ') || sLower === 'need_support');
              const isWait = !isComp && !isSupport && (sLower.includes('chờ pv') || sLower.includes('phỏng vấn') || sLower === 'interviewing' || sv.noCompanyOption === 'self');
              const compDisplay = isSupport
                ? 'Khoa CNTT hỗ trợ điều phối'
                : isWait
                  ? (sv.pendingCompany || 'Đang tìm kiếm / Chờ PV')
                  : (sv.companyName || sv.company || 'Doanh nghiệp tiếp nhận');

              return (
                <div
                  key={`m-sv-${id}`}
                  className={`p-3.5 space-y-2.5 transition ${isChecked ? 'bg-[#ebf3ff]/40' : 'bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {isAdmin && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleSelect(id)}
                          aria-label={`Chọn sinh viên ${displayName}`}
                          className="w-5 h-5 rounded border-[#cbd5e1] text-[#003087] focus:ring-[#003087] shrink-0"
                        />
                      )}
                      {sv.avatarUrl || sv.photoURL || sv.avatar ? (
                        <img
                          src={sv.avatarUrl || sv.photoURL || sv.avatar}
                          alt={displayName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover border border-[#bfdbfe] shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-[#eff6ff] text-[#003087] flex items-center justify-center font-bold text-[12px] shrink-0 border border-[#bfdbfe]">
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => handleOpenStudentDetail(sv)}
                          className="font-bold text-[#1f2937] hover:text-[#003087] text-[14.5px] text-left leading-snug truncate block w-full cursor-pointer"
                        >
                          {displayName}
                        </button>
                        <div className="text-[12px] text-[#4b5563] font-medium flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-bold text-[#003087]">{sv.studentId || sv.mssv || '522H0001'}</span>
                          <span>·</span>
                          <span className="truncate">{sv.className || sv.class || sv.major || '—'}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenStudentDetail(sv)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] text-[12px] font-bold shrink-0 cursor-pointer"
                    >
                      Chi tiết
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full font-bold text-[11px] bg-[#eff6ff] text-[#003087] border border-[#bfdbfe]">
                      {courseLabel}
                    </span>
                    {renderStatusBadge(sv.status, sv.noCompanyOption, sv.hasChangedFromSupport, sv.companyName || sv.company)}
                    {(sv.certificateDisplay || sv.certName || sv.cert) && (
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#f8fafc] text-[#003087] border border-[#bfdbfe]">
                        {sv.certificateDisplay || (sv.certName ? `${sv.certName} ${sv.certScore || ''}` : sv.cert)}
                      </span>
                    )}
                  </div>

                  <div className="text-[12.5px] bg-[#f8fafc] border border-[#e2e8f0] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[#003087] truncate">{compDisplay}</div>
                      {(sv.position || sv.desiredPosition) && (
                        <div className="text-[11.5px] text-[#4b5563] truncate">
                          Vị trí: {sv.position || sv.desiredPosition}
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-[#64748b] shrink-0">
                      {formatDateVN(sv.updatedAt || sv.updated || '2026-09-22')}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Tablet & Desktop Table Content (md+) */}
        <div className="hidden md:block overflow-x-auto scroll-shadow-x">
          <table className="w-full text-left text-[14px] border-collapse table-fixed min-w-[1160px]">
            <thead>
              <tr className="bg-[#f8fafc] text-[#1f2937] text-[13.5px] uppercase tracking-wider font-bold border-b border-[#e5e7eb]">
                <th className="py-4 px-4 w-12 text-center md:sticky md:left-0 bg-[#f8fafc] z-10">
                  {isAdmin ? (
                    <input
                      type="checkbox"
                      checked={paginatedStudents.length > 0 && selectedIds.length === paginatedStudents.length}
                      onChange={handleSelectAll}
                      className="rounded border-[#cbd5e1] text-[#003087] focus:ring-[#003087]"
                    />
                  ) : (
                    <span className="text-[12px] font-bold text-[#64748b]">STT</span>
                  )}
                </th>
                <th className="py-4 px-3 w-28 md:sticky md:left-12 bg-[#f8fafc] z-10 md:shadow-[4px_0_6px_-2px_rgba(0,0,0,0.05)]">MSSV</th>
                <th className="py-4 px-3 w-56">HỌ VÀ TÊN</th>
                <th className="py-4 px-3 w-36 min-w-[130px] text-center">MÔN HỌC</th>
                <th className="py-4 px-3 w-40 text-center">TRẠNG THÁI</th>
                <th className="py-4 px-3 w-64">DOANH NGHIỆP</th>
                <th className="py-4 px-3 w-36 text-center">NGÀY CẬP NHẬT</th>
                <th className="py-4 px-4 w-24 text-center">CHI TIẾT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5e7eb]">
              {paginatedStudents.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-[#1f2937] font-semibold">
                    Không tìm thấy sinh viên nào khớp với bộ lọc.
                  </td>
                </tr>
              ) : (
                paginatedStudents.map((sv, idx) => {
                  const id = sv.studentId || sv.id || `SV_${idx}`;
                  const isChecked = selectedIds.includes(id);
                  const displayName = sv.fullName || sv.name || "Sinh viên";
                  const initials = getInitials(displayName);

                  return (
                    <tr 
                      key={id}
                      className={`hover:bg-[#f8fafc] transition ${
                        isChecked ? 'bg-[#ebf3ff]/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 text-center md:sticky md:left-0 bg-white z-10">
                        {isAdmin ? (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleSelect(id)}
                            className="rounded border-[#cbd5e1] text-[#003087] focus:ring-[#003087]"
                          />
                        ) : (
                          <span className="text-[12.5px] font-mono font-bold text-[#64748b]">
                            {(currentPage - 1) * pageSize + idx + 1}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 font-bold font-mono text-[#003087] text-[14px] md:sticky md:left-12 bg-white z-10 md:shadow-[4px_0_6px_-2px_rgba(0,0,0,0.05)]">
                        {sv.studentId || sv.mssv || '522H0001'}
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2.5">
                          {sv.avatarUrl || sv.photoURL || sv.avatar ? (
                            <img
                              src={sv.avatarUrl || sv.photoURL || sv.avatar}
                              alt={displayName}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-[#bfdbfe] shrink-0"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                if (e.currentTarget.nextElementSibling) {
                                  e.currentTarget.nextElementSibling.style.display = 'flex';
                                }
                              }}
                            />
                          ) : null}
                          <div 
                            style={{ display: (sv.avatarUrl || sv.photoURL || sv.avatar) ? 'none' : 'flex' }}
                            className="w-8 h-8 rounded-full bg-[#eff6ff] text-[#003087] flex items-center justify-center font-bold text-[11px] shrink-0 border border-[#bfdbfe]"
                          >
                            {initials}
                          </div>
                          <div>
                            <div className="font-bold text-[#1f2937] text-[14.5px] flex items-center gap-1.5 flex-wrap">
                              <span 
                                onClick={() => handleOpenStudentDetail(sv)}
                                className="hover:text-[#003087] hover:underline cursor-pointer transition"
                                title="Nhấn để xem chi tiết hồ sơ sinh viên"
                              >
                                {displayName}
                              </span>
                              {(sv.certificateDisplay || sv.certName || sv.cert) && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]" title="Chứng chỉ ngoại ngữ">
                                  <span>{sv.certificateDisplay || (sv.certName ? `${sv.certName} ${sv.certScore || ''}` : sv.cert)}</span>
                                </span>
                              )}
                            </div>
                            <div className="text-[13px] text-[#4b5563] font-medium">{sv.className || sv.class || sv.major || '—'}</div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {(() => {
                          const cArr = Array.isArray(sv.courses) ? sv.courses.map((c: any) => String(c).toUpperCase()) : [];
                          const cCode = String(sv.courseCode || sv.course_str || sv.courseName || '').toUpperCase();
                          const isDual = Boolean(sv.isDualCourse || cArr.length > 1 || (cCode.includes('KTCN') && cCode.includes('TSNN')) || cCode.includes('SONG SONG'));
                          const isTsnn = !isDual && (cArr.some((c: string) => c.includes('TSNN') || c.includes('TẬP SỰ')) || cCode.includes('TSNN') || cCode.includes('TẬP SỰ') || sv.tsnnEnrolled === 1);
                          
                          if (isDual) {
                            return (
                              <span className="px-3 py-1 rounded-full font-bold text-[12px] bg-[#f0fdfa] text-[#0d9488] border border-[#99f6e4] inline-flex items-center justify-center whitespace-nowrap shadow-2xs">
                                KTCN & TSNN
                              </span>
                            );
                          }
                          if (isTsnn) {
                            return (
                              <span className="px-3 py-1 rounded-full font-bold text-[12px] bg-[#eff6ff] text-[#0052cc] border border-[#bfdbfe] inline-flex items-center justify-center whitespace-nowrap shadow-2xs">
                                TSNN
                              </span>
                            );
                          }
                          return (
                            <span className="px-3 py-1 rounded-full font-bold text-[12px] bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] inline-flex items-center justify-center whitespace-nowrap shadow-2xs">
                              KTCN
                            </span>
                          );
                        })()}
                      </td>

                      <td className="py-3.5 px-3 text-center">
                        <div className="flex items-center justify-center">
                          {renderStatusBadge(sv.status, sv.noCompanyOption, sv.hasChangedFromSupport, sv.companyName || sv.company)}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-[#1f2937]">
                        {(() => {
                          const compStr = String(sv.companyName || sv.company || '').trim();
                          const hasRealComp = Boolean(
                            compStr && compStr !== 'Chưa có' && compStr !== '—' && compStr !== '-' &&
                            !compStr.toLowerCase().includes('chưa có') &&
                            !compStr.toLowerCase().includes('đang tìm') &&
                            !compStr.toLowerCase().includes('hỗ trợ') &&
                            !compStr.toLowerCase().includes('khoa cntt') &&
                            !compStr.toLowerCase().includes('chờ')
                          );
                          const sLower = String(sv.status || '').trim().toLowerCase();
                          const isComp = sLower === 'đã có nơi' || sLower === 'có doanh nghiệp' || sLower === 'has_company' || hasRealComp;
                          const isSupport = !isComp && (sv.noCompanyOption === 'faculty' || sLower.includes('hỗ trợ') || sLower === 'need_support');
                          const isWait = !isComp && !isSupport && (sLower.includes('chờ pv') || sLower.includes('phỏng vấn') || sLower === 'interviewing' || sv.noCompanyOption === 'self');

                          if (isSupport) {
                            return (
                              <>
                                <div className="font-bold text-[14.5px] text-[#003087] truncate">
                                  Khoa CNTT hỗ trợ điều phối
                                </div>
                                <div className="text-[13px] text-[#4b5563] truncate">
                                  Vị trí: {sv.desiredPosition || 'Chờ Khoa điều phối'}
                                </div>
                              </>
                            );
                          }

                          if (isWait) {
                            return (
                              <>
                                <div className="font-bold text-[14.5px] text-[#003087] truncate">
                                  {sv.pendingCompany || 'Đang tìm kiếm / Chờ PV'}
                                </div>
                                <div className="text-[13px] text-[#4b5563] truncate">
                                  Vị trí: {sv.desiredPosition || sv.position || 'Đang chờ phỏng vấn'}
                                </div>
                              </>
                            );
                          }

                          const rawContact = sv.contactPerson || sv.mentorName;
                          const cleanContact = rawContact && !rawContact.includes('Khoa CNTT') && !rawContact.includes('Trợ lý') ? rawContact : '';

                          return (
                            <>
                              <div className="font-bold text-[14.5px] text-[#003087] truncate">
                                {sv.companyName || sv.company || 'Doanh nghiệp tiếp nhận'}
                              </div>
                              {sv.position && sv.position !== 'Chưa cập nhật' && (
                                <div className="text-[13px] text-[#4b5563] truncate">
                                  Vị trí: {sv.position}
                                </div>
                              )}
                              {cleanContact && (
                                <div className="text-[13px] text-[#003087] font-semibold mt-0.5 truncate">
                                  Người hướng dẫn: {cleanContact}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </td>

                      <td className="py-3.5 px-3 text-[#4b5563] text-[13.5px] font-mono text-center whitespace-nowrap">
                        {formatDateVN(sv.updatedAt || sv.updated || '2026-09-22')}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleOpenStudentDetail(sv)}
                          className="w-9 h-9 mx-auto rounded-lg flex items-center justify-center bg-white hover:bg-[#ebf3ff] text-[#003087] hover:text-[#002266] border border-[#cbd5e1] hover:border-[#003087] transition cursor-pointer shadow-2xs hover:shadow-xs"
                          title="Xem hồ sơ chi tiết sinh viên"
                        >
                          {/* Icon con mắt xem hồ sơ trực tiếp, loại bỏ menu 3 chấm rườm rà */}
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer with Pagination */}
        <div className="p-3.5 sm:p-4 border-t border-[#e5e7eb] flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 text-[13px] text-[#4b5563]">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
            <span>
              Hiển thị <strong className="text-[#1f2937]">{totalItems === 0 ? 0 : startIndex + 1}–{endIndex}</strong> / <strong className="text-[#1f2937]">{totalItems}</strong> sinh viên
            </span>
            <span className="hidden sm:inline text-[#cbd5e1]">|</span>
            <div className="flex items-center gap-1.5">
              <span>Mỗi trang:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1 rounded border border-[#e5e7eb] bg-white text-[#1f2937] text-[13px] font-semibold focus:outline-none focus:border-[#003087]"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1 font-bold">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage(1)}
              className="px-2 py-1 rounded border border-[#e5e7eb] disabled:opacity-30 hover:bg-[#ebf3ff] text-[#003087] transition-colors cursor-pointer"
              title="Trang đầu"
            >
              «
            </button>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage(p => p - 1)}
              className="px-2.5 py-1 rounded border border-[#e5e7eb] disabled:opacity-30 hover:bg-[#ebf3ff] text-[#003087] transition-colors cursor-pointer"
              title="Trang trước"
            >
              ‹
            </button>

            {getPaginationNumbers(currentPage, totalPages).map((pNum, idx) => (
              pNum === '...' ? (
                <span key={`dots-${idx}`} className="px-2 py-1 text-[#1f2937] font-bold">...</span>
              ) : (
                <button
                  key={`page-${pNum}`}
                  type="button"
                  onClick={() => setCurrentPage(Number(pNum))}
                  className={`min-w-[28px] px-2 py-1 rounded font-bold text-[12px] transition-colors cursor-pointer ${
                    currentPage === Number(pNum)
                      ? 'bg-[#003087] text-white shadow-xs'
                      : 'border border-[#e5e7eb] hover:bg-[#ebf3ff] text-[#1f2937]'
                  }`}
                >
                  {pNum}
                </button>
              )
            ))}

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(p => p + 1)}
              className="px-2.5 py-1 rounded border border-[#e5e7eb] disabled:opacity-30 hover:bg-[#ebf3ff] text-[#003087] transition-colors cursor-pointer"
              title="Trang tiếp"
            >
              ›
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(totalPages)}
              className="px-2 py-1 rounded border border-[#e5e7eb] disabled:opacity-30 hover:bg-[#ebf3ff] text-[#003087] transition-colors cursor-pointer"
              title="Trang cuối"
            >
              »
            </button>
          </div>
        </div>
      </div>

      {/* 4. Student Detail Modal (Phóng to 150% max-w-6xl xl:max-w-7xl với cỡ chữ & ô thông tin thoáng rộng) */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-6 animate-fadeIn">
          <div className="bg-white w-full sm:w-[95vw] max-w-6xl xl:max-w-7xl rounded-t-2xl sm:rounded-3xl shadow-2xl border border-[#cbd5e1] overflow-hidden max-h-[95dvh] flex flex-col justify-between safe-bottom">
            {/* Modal Header */}
            <div className="px-4 py-3.5 sm:px-6 sm:py-5 md:px-8 md:py-6 border-b border-[#e5e7eb] flex items-center justify-between gap-2 bg-white shrink-0">
              <div className="min-w-0">
                <h3 className="font-extrabold text-[19px] sm:text-[24px] md:text-[26px] text-[#1f2937]">Hồ sơ sinh viên</h3>
                <div className="text-[12px] sm:text-[13.5px] md:text-[14px] text-[#4b5563] mt-1 font-medium truncate">
                  HK1 2026–2027 · Cập nhật gần nhất lúc {(() => {
                    const raw = selectedStudent.updatedAt || selectedStudent.updated;
                    if (!raw) return '11/09/2026, 15:20';
                    if (typeof raw === 'string' && raw.includes('T') && !isNaN(Date.parse(raw))) {
                      return new Date(raw).toLocaleString('vi-VN');
                    }
                    return raw;
                  })()}
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#f8fafc] hover:bg-[#fee2e2] text-[#1f2937] hover:text-[#dc2626] flex items-center justify-center font-bold text-lg sm:text-xl transition cursor-pointer border border-[#cbd5e1] shrink-0"
                title="Đóng cửa sổ"
              >
                ✕
              </button>
            </div>

            {/* Profile Avatar Bar */}
            <div className="px-4 py-3.5 sm:px-6 sm:py-5 md:px-8 md:py-6 bg-[#f8fafc] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-3 sm:gap-5 shrink-0">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-[#ebf3ff] text-[#003087] font-extrabold text-base sm:text-xl flex items-center justify-center border-2 border-[#bfdbfe] shadow-2xs shrink-0">
                  {getInitials(selectedStudent.fullName || selectedStudent.name)}
                </div>
                <div className="min-w-0">
                  <div className="text-[17px] sm:text-[22px] md:text-[24px] font-bold text-[#1f2937] tracking-tight break-words">
                    {selectedStudent.fullName || selectedStudent.name}
                  </div>
                  <div className="text-[12.5px] sm:text-[14px] md:text-[15px] text-[#4b5563] font-semibold mt-0.5 sm:mt-1 break-words">
                    <span className="font-mono text-[#003087] font-bold text-[14px] sm:text-[16px]">{selectedStudent.studentId || selectedStudent.mssv}</span>{selectedStudent.className || selectedStudent.class ? ` · Lớp ${selectedStudent.className || selectedStudent.class}` : ''} · Khoa CNTT
                  </div>
                </div>
              </div>

              <div className="sm:scale-105 sm:origin-right">
                {renderStatusBadge(selectedStudent.status, selectedStudent.noCompanyOption, selectedStudent.hasChangedFromSupport, selectedStudent.companyName || selectedStudent.company)}
              </div>
            </div>

            {/* Modal Tabs */}
            <div className="flex overflow-x-auto no-scrollbar border-b border-[#e5e7eb] px-4 sm:px-6 md:px-8 text-[13.5px] sm:text-[15px] font-bold shrink-0 bg-white gap-5 sm:gap-8">
              <button
                type="button"
                onClick={() => setDetailTab('personal')}
                className={`py-3 sm:py-4 border-b-2 font-bold cursor-pointer transition whitespace-nowrap shrink-0 ${
                  detailTab === 'personal'
                    ? 'border-[#003087] text-[#003087]'
                    : 'border-transparent text-[#4b5563] hover:text-[#003087]'
                }`}
              >
                Cá nhân & Học tập
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('company')}
                className={`py-3 sm:py-4 border-b-2 font-bold cursor-pointer transition whitespace-nowrap shrink-0 ${
                  detailTab === 'company'
                    ? 'border-[#003087] text-[#003087]'
                    : 'border-transparent text-[#4b5563] hover:text-[#003087]'
                }`}
              >
                Doanh nghiệp & Tiến độ
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('certs')}
                className={`py-3 sm:py-4 border-b-2 font-bold cursor-pointer transition whitespace-nowrap shrink-0 ${
                  detailTab === 'certs'
                    ? 'border-[#003087] text-[#003087]'
                    : 'border-transparent text-[#4b5563] hover:text-[#003087]'
                }`}
              >
                Chứng chỉ ({studentCerts.length})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('cv')}
                className={`py-3 sm:py-4 border-b-2 font-bold cursor-pointer transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  detailTab === 'cv'
                    ? 'border-[#003087] text-[#003087]'
                    : 'border-transparent text-[#4b5563] hover:text-[#003087]'
                }`}
              >
                <span>Hồ sơ CV</span>
                {(studentCvLink || selectedStudent.cvLink) && (
                  <span className="w-2 h-2 rounded-full bg-emerald-500" title="Đã có link CV trực tuyến"></span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('achievements')}
                className={`py-3 sm:py-4 border-b-2 font-bold cursor-pointer transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  detailTab === 'achievements'
                    ? 'border-[#003087] text-[#003087]'
                    : 'border-transparent text-[#4b5563] hover:text-[#003087]'
                }`}
              >
                <span>Thành tựu</span>
                <span className="px-1.5 py-0.5 rounded-full text-[11px] bg-[#ebf3ff] text-[#003087] font-bold">
                  {studentAchievements.length}
                </span>
              </button>
            </div>

            {/* Modal Body (Scrollable) */}
            <div className="p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8 overflow-y-auto flex-1 min-h-0">
              {detailTab === 'personal' && (
                <div className="space-y-8 animate-fadeIn">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6">
                    <div>
                      <div className="text-[13px] md:text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wide mb-1">Mã số sinh viên:</div>
                      <div className="text-[17px] md:text-[17.5px] font-extrabold font-mono text-[#003087]">
                        {selectedStudent.studentId || selectedStudent.mssv}
                      </div>
                    </div>
                    <div>
                      <div className="text-[13px] md:text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wide mb-1">Email sinh viên:</div>
                      <div className="text-[16px] md:text-[17px] font-semibold text-[#1f2937]">
                        {selectedStudent.email || `${selectedStudent.studentId || selectedStudent.mssv}@student.tdtu.edu.vn`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[13px] md:text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wide mb-1">Ngành đào tạo:</div>
                      <div className="text-[16px] md:text-[17px] font-semibold text-[#1f2937] leading-relaxed">
                        {selectedStudent.major || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[13px] md:text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wide mb-1">Lớp sinh hoạt:</div>
                      <div className="text-[16px] md:text-[17px] font-semibold font-mono text-[#1f2937]">
                        {selectedStudent.className || selectedStudent.class || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[13px] md:text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wide mb-1">Ngày sinh / Nơi sinh:</div>
                      <div className="text-[16px] md:text-[17px] font-semibold text-[#1f2937]">
                        {(selectedStudent.birthDate || selectedStudent.birthPlace) ? `${selectedStudent.birthDate || '—'} · ${selectedStudent.birthPlace || '—'}` : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[13px] md:text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wide mb-1">Môn học đăng ký:</div>
                      <div className="text-[16px] md:text-[17px] font-bold text-[#003087] leading-relaxed">
                        {(() => {
                          const cArr = Array.isArray(selectedStudent.courses) ? selectedStudent.courses.map((c: any) => String(c).toUpperCase()) : [];
                          const cCode = String(selectedStudent.courseCode || selectedStudent.course_str || selectedStudent.courseName || '').toUpperCase();
                          const isDual = Boolean(selectedStudent.isDualCourse) || cArr.length > 1 || (cCode.includes('KTCN') && cCode.includes('TSNN')) || cCode.includes('SONG SONG');
                          if (isDual) return 'Kiến tập công nghiệp & Tập sự nghề nghiệp (Song song)';
                          if (cArr.some((c: string) => c.includes('TSNN') || c.includes('TẬP SỰ')) || cCode.includes('TSNN') || cCode.includes('TẬP SỰ') || selectedStudent.tsnnEnrolled === 1) {
                            return 'Tập sự nghề nghiệp (TSNN)';
                          }
                          return 'Kiến tập công nghiệp (KTCN)';
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* GPA Metric Cards (Chỉ giữ lại Hệ 10 và Xếp loại học lực theo yêu cầu) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-[#e5e7eb]">
                    <div className="p-6 bg-[#ebf3ff] rounded-2xl border-2 border-[#bfdbfe] text-center shadow-2xs">
                      <div className="text-[36px] md:text-[40px] font-extrabold font-mono text-[#003087] leading-none mb-2">
                        {selectedStudent.gpa10 != null && Number(selectedStudent.gpa10) > 0
                          ? Number(selectedStudent.gpa10).toFixed(2)
                          : (selectedStudent.gpa4 && Number(selectedStudent.gpa4) > 0 ? (Number(selectedStudent.gpa4) * 2.5).toFixed(2) : '—')}
                      </div>
                      <div className="text-[14px] font-bold text-[#003087] uppercase tracking-wider">GPA Hệ 10</div>
                      {selectedStudent.gpaSource === 'student_self_edited' && (
                        <div className="text-[11px] font-semibold text-[#4b5563] mt-1">
                          Sinh viên tự cập nhật & cam kết
                        </div>
                      )}
                    </div>
                    <div className="p-6 bg-[#f8fafc] rounded-2xl border-2 border-[#cbd5e1] text-center shadow-2xs flex flex-col justify-center">
                      <div className="text-[30px] md:text-[34px] font-extrabold text-[#1f2937] leading-none mb-2">
                        {selectedStudent.academicRank || '—'}
                      </div>
                      <div className="text-[14px] font-bold text-[#4b5563] uppercase tracking-wider">Xếp loại học lực</div>
                    </div>
                  </div>
                </div>
              )}

              {detailTab === 'company' && (
                <div className="space-y-6 animate-fadeIn">
                  {(() => {
                    const sLower = String(selectedStudent.status || '').trim().toLowerCase();
                    const isComp = sLower === 'đã có nơi' || sLower === 'có doanh nghiệp' || sLower === 'has_company';
                    const isSupport = !isComp && (selectedStudent.noCompanyOption === 'faculty' || sLower.includes('hỗ trợ') || sLower === 'need_support');
                    const isWait = !isComp && !isSupport && (sLower.includes('chờ pv') || sLower.includes('phỏng vấn') || sLower === 'interviewing' || selectedStudent.noCompanyOption === 'self');

                    if (isSupport) {
                      return (
                        <div className="bg-[#fef2f2] p-7 rounded-2xl border-2 border-[#fecaca] space-y-5">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-4 border-b border-[#fecaca]">
                            <div>
                              <div className="text-[13px] font-bold text-[#dc2626] uppercase tracking-wide mb-1.5">Trạng thái điều phối:</div>
                              <div className="text-[18px] md:text-[20px] font-extrabold text-[#dc2626] leading-snug">
                                Khoa CNTT hỗ trợ kết nối doanh nghiệp
                              </div>
                            </div>
                            <div>
                              <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Vị trí mong muốn:</div>
                              <div className="text-[17px] font-bold text-[#1f2937]">
                                {selectedStudent.desiredPosition || selectedStudent.position || 'Chờ Khoa điều phối'}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                              <div className="text-[13px] font-bold text-[#003087] uppercase tracking-wide mb-1.5">Người hướng dẫn:</div>
                              <div className="text-[17px] font-extrabold text-[#003087]">
                                Trợ lý Doanh nghiệp Khoa CNTT
                              </div>
                            </div>
                            <div>
                              <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Ghi chú nguyện vọng:</div>
                              <div className="text-[15px] font-medium text-[#1f2937]">
                                {selectedStudent.supportNote || selectedStudent.declarationData?.supportNote || 'Sinh viên đề nghị Khoa hỗ trợ tìm kiếm doanh nghiệp tiếp nhận thực tập.'}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (isWait) {
                      return (
                        <div className="bg-[#fffbeb] p-7 rounded-2xl border-2 border-[#fde68a] space-y-5">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-4 border-b border-[#fde68a]">
                            <div>
                              <div className="text-[13px] font-bold text-[#b45309] uppercase tracking-wide mb-1.5">Trạng thái ứng tuyển:</div>
                              <div className="text-[18px] md:text-[20px] font-extrabold text-[#b45309] leading-snug">
                                {selectedStudent.pendingCompany || 'Đang tìm kiếm / Chờ phỏng vấn'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Vị trí đang phỏng vấn:</div>
                              <div className="text-[17px] font-bold text-[#1f2937]">
                                {selectedStudent.desiredPosition || selectedStudent.position || 'Đang chờ kết quả phỏng vấn'}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                              <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Người hướng dẫn:</div>
                              <div className="text-[16px] font-bold text-[#64748b]">
                                Chưa có (Đang chờ kết quả phỏng vấn)
                              </div>
                            </div>
                            <div>
                              <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Cam kết của sinh viên:</div>
                              <div className="text-[15px] font-medium text-[#1f2937]">
                                Đang tự ứng tuyển.
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="bg-[#f8fafc] p-7 rounded-2xl border-2 border-[#cbd5e1] space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-4 border-b border-[#e5e7eb]">
                          <div>
                            <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Tên công ty tiếp nhận:</div>
                            <div className="text-[18px] md:text-[20px] font-extrabold text-[#003087] leading-snug">
                              {selectedStudent.companyName || selectedStudent.company || selectedStudent.assignedCompany || selectedStudent.declarationData?.companyName || 'Chưa khai báo'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Mã số thuế (MST):</div>
                            <div className="text-[17px] font-mono font-bold text-[#1f2937]">
                              {selectedStudent.taxCode || selectedStudent.companyTaxCode || selectedStudent.declarationData?.taxCode || '—'}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-4 border-b border-[#e5e7eb]">
                          <div>
                            <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Vị trí thực tập:</div>
                            <div className="text-[17px] font-bold text-[#1f2937]">
                              {selectedStudent.position || selectedStudent.declarationData?.position || '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Địa chỉ trụ sở doanh nghiệp:</div>
                            <div className="text-[15.5px] font-semibold text-[#1f2937] leading-relaxed">
                              {selectedStudent.companyAddress || selectedStudent.address || selectedStudent.declarationData?.address || selectedStudent.declarationData?.companyAddress || '—'}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {(() => {
                            const rawMentor = selectedStudent.contactPerson || selectedStudent.mentorName || selectedStudent.mentor || selectedStudent.declarationData?.contactPerson;
                            const isAssistant = rawMentor && (rawMentor.includes('Khoa CNTT') || rawMentor.includes('Trợ lý'));
                            const displayMentor = isAssistant ? 'Đang cập nhật (Doanh nghiệp tiếp nhận)' : (rawMentor || 'Chưa cập nhật');
                            return (
                              <div>
                                <div className="text-[13px] font-bold text-[#003087] uppercase tracking-wide mb-1.5">Người hướng dẫn:</div>
                                <div className="text-[17px] font-extrabold text-[#003087]">
                                  {displayMentor}
                                </div>
                              </div>
                            );
                          })()}
                          <div>
                            <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wide mb-1.5">Liên hệ doanh nghiệp:</div>
                            <div className="text-[16px] font-mono font-bold text-[#1f2937]">
                              {selectedStudent.contactPhone || selectedStudent.mentorPhone || selectedStudent.declarationData?.contactPhone || '—'}
                              {(selectedStudent.contactEmail || selectedStudent.mentorEmail || selectedStudent.declarationData?.contactEmail) ? ` · ${selectedStudent.contactEmail || selectedStudent.mentorEmail || selectedStudent.declarationData?.contactEmail}` : ''}
                            </div>
                          </div>
                        </div>

                        {(selectedStudent.representative || selectedStudent.declarationData?.representative) && (
                          <div className="pt-3 border-t border-[#e5e7eb] text-[13.5px] text-[#4b5563]">
                            Đại diện pháp luật: <strong className="text-[#1f2937]">{selectedStudent.representative || selectedStudent.declarationData?.representative}</strong>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                </div>
              )}

              {detailTab === 'achievements' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-[15px] font-bold text-[#003087]">
                        Thành tựu, Thành tích & Chứng chỉ bổ trợ ({studentAchievements.length})
                      </h4>
                      <p className="text-[12.5px] text-[#4b5563]">
                        Các giải thưởng, học bổng, chứng chỉ chuyên môn do sinh viên khai báo & cam kết tính xác thực.
                      </p>
                    </div>
                  </div>
                  {studentAchievements.length === 0 ? (
                    <div className="p-8 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-sm text-[#4b5563]">
                      Sinh viên chưa khai báo thành tựu hoặc chứng chỉ bổ trợ nào.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {studentAchievements.map((ach, idx) => (
                        <div key={ach.id || idx} className="p-4 rounded-xl border border-[#e5e7eb] bg-[#f8fafc] space-y-2 flex flex-col justify-between">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
                                {ach.category || 'Thành tựu'}
                              </span>
                              <span className="text-[11.5px] font-bold text-[#4b5563]">{ach.year || '—'}</span>
                            </div>
                            <h5 className="text-[14px] font-bold text-[#1f2937]">{ach.title}</h5>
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
              )}

              {detailTab === 'certs' && (
                <div className="space-y-4 animate-fadeIn">
                  {studentCerts.length === 0 ? (
                    <div className="p-8 text-center text-[#4b5563] font-semibold text-[15px]">
                      Sinh viên chưa nộp chứng chỉ ngoại ngữ nào trong học kỳ này.
                    </div>
                  ) : (
                    studentCerts.map((cert) => (
                      <div
                        key={cert.id}
                        className="p-5 rounded-2xl border border-[#cbd5e1] bg-[#f8fafc] flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <div className="text-[16px] font-bold text-[#1f2937]">
                            {cert.name || cert.certType || 'Chứng chỉ ngoại ngữ'} — Điểm: <strong className="text-[#003087] font-mono">{cert.score || 'Hợp lệ'}</strong>
                          </div>
                          <div className="text-[13.5px] text-[#4b5563] mt-1 font-medium">
                            {cert.level ? `Cấp độ ${cert.level}` : ''}
                            {cert.examDate ? ` · Ngày thi: ${cert.examDate}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {cert.driveLink ? (
                            <a
                              href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(cert.driveLink) : cert.driveLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-5 py-2.5 rounded-xl bg-[#ebf3ff] text-[#003087] text-[13.5px] font-bold border border-[#bfdbfe] hover:bg-[#dbeafe] transition cursor-pointer"
                            >
                              Xem minh chứng Drive ↗
                            </a>
                          ) : null}
                          <span className="px-4 py-2 rounded-full text-[13px] font-bold border bg-[#ebf3ff] text-[#003087] border-[#bfdbfe]">
                            {cert.status || (cert.verified ? 'Đã thẩm định' : 'Hợp lệ')}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Tab Hồ sơ CV (Form CV đơn giản + Link CV sinh viên nộp) */}
              {detailTab === 'cv' && (
                <div className="space-y-5 animate-fadeIn">
                  {studentBasicCv ? (
                    <div className="rounded-2xl border border-[#cbd5e1] bg-[#f8fafc] overflow-hidden">
                      <div className="p-4 sm:p-5 bg-white border-b border-[#e5e7eb] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-bold uppercase text-[#003087] mb-0.5">Form CV Cá nhân Sinh viên đã nhập</div>
                          <h4 className="text-[17px] font-extrabold text-[#1f2937]">{studentBasicCv.fullName}</h4>
                          {studentBasicCv.targetPosition && (
                            <div className="text-[13px] font-bold text-[#003087] mt-0.5">{studentBasicCv.targetPosition}</div>
                          )}
                          <div className="text-xs text-[#4b5563] mt-1 flex flex-wrap gap-x-3 gap-y-1">
                            {studentBasicCv.email && <span>Email: <strong className="text-[#1f2937]">{studentBasicCv.email}</strong></span>}
                            {studentBasicCv.phone && <span>SĐT: <strong className="text-[#1f2937]">{studentBasicCv.phone}</strong></span>}
                          </div>
                        </div>
                        {studentBasicCv.githubUrl && (
                          <a
                            href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(studentBasicCv.githubUrl) : studentBasicCv.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3.5 py-2 rounded-xl bg-white border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-xs font-bold shrink-0 self-start sm:self-auto"
                          >
                            Repo GitHub ↗
                          </a>
                        )}
                      </div>
                      <div className="p-4 sm:p-5 space-y-3 text-[13px]">
                        {studentBasicCv.education && (
                          <div className="bg-white p-3.5 rounded-xl border border-[#e5e7eb]">
                            <div className="font-bold text-[#003087] uppercase text-[11px] mb-1">Học vấn</div>
                            <div className="text-[#1f2937] whitespace-pre-line">{studentBasicCv.education}</div>
                          </div>
                        )}
                        {studentBasicCv.skills && (
                          <div className="bg-white p-3.5 rounded-xl border border-[#e5e7eb]">
                            <div className="font-bold text-[#003087] uppercase text-[11px] mb-1">Kỹ năng chuyên môn</div>
                            <div className="text-[#1f2937] whitespace-pre-line">{studentBasicCv.skills}</div>
                          </div>
                        )}
                        {(Array.isArray(studentBasicCv.projectsList) && studentBasicCv.projectsList.length > 0) ? (
                          <div className="bg-white p-3.5 rounded-xl border border-[#e5e7eb] space-y-2.5">
                            <div className="font-bold text-[#003087] uppercase text-[11px]">
                              Dự án cá nhân ({studentBasicCv.projectsList.length})
                            </div>
                            <div className="space-y-2">
                              {studentBasicCv.projectsList.map((proj, pIdx) => (
                                <div key={proj.id || pIdx} className="p-3 rounded-lg bg-[#f8fafc] border border-[#e5e7eb] space-y-1">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="font-bold text-[#1f2937] text-[13px]">
                                      {proj.name || `Dự án ${pIdx + 1}`}
                                      {proj.role ? <span className="font-semibold text-[#4b5563]"> · {proj.role}</span> : ''}
                                    </div>
                                    {proj.repoUrl && (
                                      <a
                                        href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(proj.repoUrl) : proj.repoUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2.5 py-0.5 rounded bg-white border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[11.5px] font-bold"
                                      >
                                        Link Repo ↗
                                      </a>
                                    )}
                                  </div>
                                  {proj.tech && (
                                    <div className="text-[12px] text-[#003087] font-semibold">Công nghệ: {proj.tech}</div>
                                  )}
                                  {proj.description && (
                                    <div className="text-[12.5px] text-[#4b5563] whitespace-pre-line">{proj.description}</div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : studentBasicCv.projects ? (
                          <div className="bg-white p-3.5 rounded-xl border border-[#e5e7eb]">
                            <div className="font-bold text-[#003087] uppercase text-[11px] mb-1">Dự án cá nhân</div>
                            <div className="text-[#1f2937] whitespace-pre-line">{studentBasicCv.projects}</div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-xs text-[#4b5563]">
                      Sinh viên chưa điền Form CV cá nhân trên hệ thống.
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 bg-[#f8fafc] rounded-2xl border border-[#cbd5e1]">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-[#ebf3ff] text-[#003087] flex items-center justify-center shrink-0 border border-[#bfdbfe]">
                        <svg className="w-6 h-6 text-[#003087]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <div>
                        <div className="text-[16px] font-bold text-[#1f2937]">Hồ sơ CV Ứng tuyển của Sinh viên</div>
                        <div className="text-[13px] text-[#4b5563]">
                          {(studentCvLink || selectedStudent.cvLink) ? (
                            <span className="text-emerald-700 font-bold flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                              Đã nộp liên kết CV trực tuyến
                            </span>
                          ) : (
                            <span className="text-[#dc2626] font-bold">Chưa cập nhật liên kết CV</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {(studentCvLink || selectedStudent.cvLink) && (
                      <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => {
                            const link = studentCvLink || selectedStudent.cvLink;
                            navigator.clipboard.writeText(link);
                            alert('Đã sao chép đường link CV vào bộ nhớ tạm: ' + link);
                          }}
                          className="flex-1 sm:flex-initial px-4 py-2 bg-white border border-[#cbd5e1] hover:bg-[#f1f5f9] text-[#1f2937] rounded-xl text-[13px] font-bold transition cursor-pointer shadow-2xs"
                        >
                          Sao chép link
                        </button>
                        <a
                          href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(studentCvLink || selectedStudent.cvLink) : (studentCvLink || selectedStudent.cvLink)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 sm:flex-initial px-5 py-2 bg-[#003087] hover:bg-[#002266] text-white rounded-xl text-[13px] font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <span>Mở trên Drive</span>
                          <span>↗</span>
                        </a>
                      </div>
                    )}
                  </div>

                  {(studentCvLink || selectedStudent.cvLink) ? (
                    <div className="space-y-3">
                      {(() => {
                        const rawLink = studentCvLink || selectedStudent.cvLink || '';
                        const isGoogleDrive = rawLink.includes('drive.google.com') || rawLink.includes('docs.google.com');
                        if (!isGoogleDrive) {
                          return (
                            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[13px] font-medium flex items-center gap-2">
                              <span>⚠️</span>
                              <span>Chỉ xem trước được link Google Drive. Bấm "Mở trên Drive ↗" để mở.</span>
                            </div>
                          );
                        }
                        return (
                          <div className="w-full h-[360px] sm:h-[480px] md:h-[600px] rounded-2xl border-2 border-[#cbd5e1] overflow-hidden bg-white shadow-inner relative animate-fadeIn">
                            <iframe
                              src={window.ApiClient?.formatCvPreviewUrl ? window.ApiClient.formatCvPreviewUrl(rawLink) : rawLink}
                              title={`Review CV - ${selectedStudent.fullName || selectedStudent.name}`}
                              className="w-full h-full border-0"
                              allow="autoplay"
                            />
                          </div>
                        );
                      })()}
                      <p className="text-[12px] text-[#6b7280]">
                        * Nếu khung xem trước không hiển thị do chính sách bảo mật Google Drive của trình duyệt, giảng viên có thể nhấn nút <strong>"Mở trên Drive ↗"</strong> ở trên để đọc trực tiếp.
                      </p>
                    </div>
                  ) : (
                    <div className="py-20 text-center border-2 border-dashed border-[#cbd5e1] rounded-2xl bg-[#f8fafc] p-8">
                      <div className="w-16 h-16 rounded-full bg-[#ebf3ff] text-[#003087] flex items-center justify-center mx-auto mb-4 border border-[#bfdbfe]">
                        <svg className="w-8 h-8 text-[#003087]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <div className="text-[16px] font-bold text-[#1f2937] mb-1">Sinh viên chưa cập nhật CV</div>
                      <p className="text-[13.5px] text-[#4b5563] max-w-md mx-auto">
                        Sinh viên <strong>{selectedStudent.fullName || selectedStudent.name}</strong> (MSSV: <span className="font-mono font-bold text-[#003087]">{selectedStudent.studentId || selectedStudent.mssv}</span>) chưa cập nhật đường dẫn CV (Google Drive/PDF) trên hệ thống.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Actions (Phóng to 150%) */}
            <div className="px-4 py-3.5 sm:px-6 sm:py-5 md:px-8 md:py-6 border-t border-[#e5e7eb] bg-[#f8fafc] flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 sm:gap-4 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="flex-1 sm:flex-initial px-5 sm:px-6 py-2.5 sm:py-3 min-h-[42px] sm:min-h-[46px] border border-[#cbd5e1] rounded-xl text-[13.5px] sm:text-[14.5px] font-bold text-[#1f2937] hover:bg-white cursor-pointer transition"
                >
                  Đóng
                </button>

                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleOpenEditStudent(selectedStudent)}
                      className="flex-1 sm:flex-initial px-4 sm:px-6 py-2.5 sm:py-3 min-h-[42px] sm:min-h-[46px] bg-white border-2 border-[#003087] text-[#003087] hover:bg-[#ebf3ff] rounded-xl text-[13.5px] sm:text-[14.5px] font-bold cursor-pointer transition shadow-2xs"
                    >
                      Sửa thông tin & GPA
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSingleStudent(selectedStudent)}
                      className="w-full sm:w-auto px-4 sm:px-6 py-2.5 sm:py-3 min-h-[42px] sm:min-h-[46px] bg-[#fef2f2] border-2 border-[#fecaca] text-[#dc2626] hover:bg-[#fee2e2] rounded-xl text-[13.5px] sm:text-[14.5px] font-bold cursor-pointer transition shadow-2xs"
                    >
                      Xóa sinh viên
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="w-full sm:w-auto px-6 sm:px-8 py-2.5 sm:py-3 min-h-[42px] sm:min-h-[46px] bg-[#003087] hover:bg-[#002266] text-white rounded-xl text-[13.5px] sm:text-[14.5px] font-bold transition shadow-xs hover:shadow-md cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Modal Thêm mới / Chỉnh sửa Sinh viên (Full CRUD - Phóng to 150%) */}
      {isAdmin && crudModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-6 animate-fadeIn">
          <div className="bg-white w-full sm:w-[94vw] max-w-5xl rounded-t-2xl sm:rounded-3xl shadow-2xl border border-[#cbd5e1] p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6 max-h-[94dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between gap-2 border-b border-[#e5e7eb] pb-3 sm:pb-4">
              <div className="min-w-0">
                <h3 className="font-extrabold text-[18px] sm:text-[22px] md:text-[24px] text-[#1f2937] tracking-tight">
                  {editingStudentId ? `Chỉnh sửa hồ sơ sinh viên (${editingStudentId})` : 'Thêm sinh viên mới vào học kỳ'}
                </h3>
              </div>
              <button 
                type="button" 
                onClick={() => setCrudModalOpen(false)} 
                className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#f8fafc] hover:bg-[#fee2e2] text-[#1f2937] hover:text-[#dc2626] flex items-center justify-center font-bold text-lg sm:text-xl cursor-pointer border border-[#cbd5e1] shrink-0"
                title="Đóng"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveCrudStudent} className="space-y-5 text-[14px]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">MSSV *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingStudentId)}
                    value={crudForm.studentId}
                    onChange={e => setCrudForm({ ...crudForm, studentId: e.target.value })}
                    placeholder="VD: 522H0045"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-mono font-bold text-[#003087] disabled:bg-[#f1f5f9] text-[14.5px]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Họ và tên sinh viên *</label>
                  <input
                    type="text"
                    required
                    value={crudForm.fullName}
                    onChange={e => setCrudForm({ ...crudForm, fullName: e.target.value })}
                    placeholder="VD: Nguyễn Hữu Nhân"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-semibold text-[#1f2937] text-[14.5px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Lớp sinh hoạt</label>
                  <input
                    type="text"
                    value={crudForm.className}
                    onChange={e => setCrudForm({ ...crudForm, className: e.target.value })}
                    placeholder="VD: 22H50201"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-mono text-[#1f2937] text-[14.5px]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Chuyên ngành</label>
                  <select
                    value={crudForm.major}
                    onChange={e => setCrudForm({ ...crudForm, major: e.target.value })}
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-semibold text-[#1f2937] text-[14.5px]"
                  >
                    <option value="Kỹ thuật phần mềm">Kỹ thuật phần mềm</option>
                    <option value="Khoa học máy tính">Khoa học máy tính</option>
                    <option value="Mạng máy tính và truyền thông dữ liệu">Mạng máy tính và truyền thông dữ liệu</option>
                    <option value="Hệ thống thông tin">Hệ thống thông tin</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Học phần đăng ký</label>
                  <select
                    value={crudForm.courseCode}
                    onChange={e => setCrudForm({ ...crudForm, courseCode: e.target.value })}
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-bold text-[#003087] text-[14.5px]"
                  >
                    <option value="KTCN">Kiến tập công nghiệp (KTCN)</option>
                    <option value="TSNN">Tập sự nghề nghiệp (TSNN)</option>
                    <option value="KTCN & TSNN">Học song song (KTCN + TSNN)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">GPA (Hệ 10)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    value={crudForm.gpa10}
                    onChange={e => {
                      const g10 = e.target.value;
                      const num10 = parseFloat(g10);
                      const auto4 = !isNaN(num10) ? (num10 * 0.4).toFixed(2) : crudForm.gpa4;
                      const rank = !isNaN(num10) ? (num10 >= 9.0 ? 'Xuất sắc' : num10 >= 8.0 ? 'Giỏi' : num10 >= 6.5 ? 'Khá' : 'Trung bình') : crudForm.academicRank;
                      setCrudForm({ ...crudForm, gpa10: g10, gpa4: auto4, academicRank: rank });
                    }}
                    placeholder="VD: 8.25"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-mono font-bold text-[#003087] text-[14.5px]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Xếp loại học lực</label>
                  <select
                    value={crudForm.academicRank}
                    onChange={e => setCrudForm({ ...crudForm, academicRank: e.target.value })}
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-bold text-[#1f2937] text-[14.5px]"
                  >
                    <option value="Xuất sắc">Xuất sắc</option>
                    <option value="Giỏi">Giỏi</option>
                    <option value="Khá">Khá</option>
                    <option value="Trung bình">Trung bình</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Ngày sinh</label>
                  <input
                    type="text"
                    value={crudForm.birthDate}
                    onChange={e => setCrudForm({ ...crudForm, birthDate: e.target.value })}
                    placeholder="VD: 15/05/2004"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl text-[#1f2937] text-[14.5px]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Nơi sinh</label>
                  <input
                    type="text"
                    value={crudForm.birthPlace}
                    onChange={e => setCrudForm({ ...crudForm, birthPlace: e.target.value })}
                    placeholder="VD: TP. Hồ Chí Minh"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl text-[#1f2937] text-[14.5px]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Số điện thoại</label>
                  <input
                    type="text"
                    value={crudForm.phone}
                    onChange={e => setCrudForm({ ...crudForm, phone: e.target.value })}
                    placeholder="VD: 0901234567"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-mono text-[#1f2937] text-[14.5px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#e5e7eb]">
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Trạng thái thực tập</label>
                  <select
                    value={crudForm.status}
                    onChange={e => setCrudForm({ ...crudForm, status: e.target.value })}
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl font-bold text-[#1f2937] text-[14.5px]"
                  >
                    <option value="Chưa có doanh nghiệp">Đang tìm nơi TT</option>
                    <option value="has_company">Đã có nơi thực tập</option>
                    <option value="interviewing">Chờ phỏng vấn</option>
                    <option value="need_support">Cần Khoa hỗ trợ</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Doanh nghiệp tiếp nhận</label>
                  <input
                    type="text"
                    value={crudForm.companyName}
                    onChange={e => setCrudForm({ ...crudForm, companyName: e.target.value })}
                    placeholder="VD: FPT Software HCM"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl text-[#1f2937] text-[14.5px]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1f2937] uppercase tracking-wide text-[12.5px] mb-1.5">Vị trí thực tập</label>
                  <input
                    type="text"
                    value={crudForm.position}
                    onChange={e => setCrudForm({ ...crudForm, position: e.target.value })}
                    placeholder="VD: Backend Developer Intern"
                    className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl text-[#1f2937] text-[14.5px]"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 pt-4 sm:pt-5 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setCrudModalOpen(false)}
                  className="w-full sm:w-auto px-6 py-2.5 sm:py-3 min-h-[42px] sm:min-h-[46px] border border-[#cbd5e1] rounded-xl font-bold text-[14px] sm:text-[14.5px] text-[#1f2937] hover:bg-[#f8fafc] cursor-pointer transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={crudSaving}
                  className="w-full sm:w-auto px-6 sm:px-8 py-2.5 sm:py-3 min-h-[42px] sm:min-h-[46px] bg-[#003087] hover:bg-[#002266] text-white rounded-xl font-bold text-[14px] sm:text-[14.5px] shadow-xs hover:shadow-md cursor-pointer disabled:opacity-50 transition"
                >
                  {crudSaving ? 'Đang lưu...' : (editingStudentId ? 'Lưu cập nhật hồ sơ' : '+ Thêm sinh viên vào học kỳ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Modal Import Excel (Enlarged max-w-5xl with Review Preview & Multichoice) */}
      {isAdmin && importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="bg-white w-full sm:w-[95vw] max-w-6xl xl:max-w-7xl rounded-t-2xl sm:rounded-3xl shadow-2xl border border-[#cbd5e1] max-h-[94dvh] flex flex-col justify-between overflow-hidden safe-bottom">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-[#e5e7eb] flex items-center justify-between gap-2 shrink-0 bg-white">
              <div className="min-w-0">
                <h3 className="font-bold text-[15.5px] sm:text-[18px] text-[#1f2937] uppercase tracking-wide">
                  Nhập danh sách sinh viên từ Excel (.xlsx, .xls, .csv)
                </h3>
                <p className="text-[12px] text-[#1f2937] mt-0.5">
                  Hỗ trợ .xlsx, .xls, .csv và xem trước khi nạp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-2 text-[#1f2937] hover:text-[#dc2626] font-bold text-lg rounded-lg cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 text-[12.5px]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-[#1f2937] mb-1.5 uppercase text-[11.5px]">
                    Học kỳ nạp dữ liệu:
                  </label>
                  <select
                    value={importSemester}
                    onChange={e => setImportSemester(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#e5e7eb] rounded-lg font-bold text-[#1f2937] outline-none focus:border-[#003087]"
                  >
                    {semestersList.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name || s.id}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#1f2937] mb-1.5 uppercase text-[11.5px]">
                    Chế độ nạp dữ liệu:
                  </label>
                  <select
                    value={importMode}
                    onChange={e => setImportMode(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#e5e7eb] rounded-lg font-bold text-[#003087] outline-none focus:border-[#003087]"
                  >
                    <option value="replace">Thay thế toàn bộ danh sách hiện tại</option>
                    <option value="append">Gộp thêm / Cập nhật vào danh sách đang có</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-bold text-[#1f2937] uppercase text-[11.5px]">
                      Chọn tệp Excel:
                    </label>
                    <button
                      type="button"
                      onClick={handleDownloadSampleExcel}
                      className="text-[11.5px] font-bold text-[#003087] hover:underline cursor-pointer"
                    >
                      Tải file mẫu
                    </button>
                  </div>
                  <input
                    type="file"
                    accept=".xlsx, .xls, .csv"
                    onChange={handleFileUpload}
                    className="w-full p-2 border border-[#e5e7eb] rounded-lg bg-white text-[#1f2937] file:mr-2.5 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-[11.5px] file:font-bold file:bg-[#003087] file:text-white hover:file:bg-[#002266] cursor-pointer"
                  />
                </div>
              </div>

              {/* Thống kê tóm tắt tệp đã đọc */}
              {importSummary && (
                <div className="p-3.5 sm:p-4 bg-[#ebf3ff] border border-[#bfdbfe] rounded-xl text-[#003087] space-y-2">
                  <div className="font-bold flex flex-wrap items-center justify-between gap-2">
                    <span className="break-all">Tệp: {importFileName} (Sheet: {importSummary.sheets.join(', ')})</span>
                    <span className="text-[#dc2626] shrink-0">Tổng: {importSummary.totalUnique} sinh viên</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px] text-[#1f2937] pt-1">
                    <div>• Đăng ký môn KTCN: <strong>{importSummary.ktcnCount}</strong> SV</div>
                    <div>• Đăng ký môn TSNN: <strong>{importSummary.tsnnCount}</strong> SV</div>
                    <div>• Học song song 2 môn: <strong className="text-[#003087]">{importSummary.dualCount}</strong> SV</div>
                    <div>• Sẵn sàng nạp: <strong className="text-[#003087]">{parsedRows.length}</strong> SV</div>
                  </div>
                </div>
              )}

              {/* Bảng xem trước dữ liệu (Preview Table) */}
              {parsedRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between font-bold text-[#1f2937] text-[12px]">
                    <span>Bảng xem trước dữ liệu ({parsedRows.length} sinh viên):</span>
                    <span className="text-[#003087]">Kiểm tra thông tin trước khi xác nhận</span>
                  </div>
                  <div className="overflow-x-auto border border-[#e5e7eb] rounded-lg max-h-64">
                    <table className="w-full text-left text-[12px]">
                      <thead className="bg-[#f8fafc] text-[#1f2937] font-bold uppercase text-[10.5px] sticky top-0 border-b border-[#e5e7eb]">
                        <tr>
                          <th className="p-2.5 w-12 text-center">STT</th>
                          <th className="p-2.5">MSSV</th>
                          <th className="p-2.5">Họ và tên</th>
                          <th className="p-2.5">Lớp</th>
                          <th className="p-2.5">Ngành</th>
                          <th className="p-2.5 text-center">GPA (Hệ 10)</th>
                          <th className="p-2.5 text-center">Xếp loại</th>
                          <th className="p-2.5">Môn học</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e5e7eb]">
                        {parsedRows.slice(0, 30).map((s, idx) => (
                          <tr key={idx} className="hover:bg-[#f8fafc]">
                            <td className="p-2.5 text-center font-mono text-[#1f2937]">{idx + 1}</td>
                            <td className="p-2.5 font-mono font-bold text-[#003087]">{s.mssv}</td>
                            <td className="p-2.5 font-bold text-[#1f2937]">{s.fullName}</td>
                            <td className="p-2.5 font-mono text-[#1f2937]">{s.class}</td>
                            <td className="p-2.5 text-[#1f2937]">{s.major}</td>
                            <td className="p-2.5 font-mono text-center font-bold text-[#003087]">{s.gpa10 || '—'}</td>
                            <td className="p-2.5 text-center font-bold">{s.academicRank}</td>
                            <td className="p-2.5 font-bold text-[#003087]">{s.courseCode}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {parsedRows.length > 30 && (
                    <div className="text-[11px] text-[#1f2937] text-center italic">
                      Hiển thị 30 / {parsedRows.length} dòng xem trước. Tất cả {parsedRows.length} dòng sẽ được nạp đầy đủ.
                    </div>
                  )}
                </div>
              )}

              {importSuccess && (
                <div className="p-3 bg-[#ebf3ff] border border-[#bfdbfe] text-[#003087] rounded-lg font-bold">
                  {importSuccess}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-[#f8fafc] border-t border-[#e5e7eb] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="w-full sm:w-auto px-5 py-2.5 border border-[#e5e7eb] rounded-lg text-[12.5px] font-bold text-[#1f2937] hover:bg-white cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={parsedRows.length === 0 || importing}
                onClick={handleExecuteImport}
                className="w-full sm:w-auto px-6 py-2.5 bg-[#003087] hover:bg-[#002266] disabled:opacity-40 text-white rounded-lg text-[12.5px] font-bold transition cursor-pointer shadow-xs"
              >
                {importing ? 'Đang cập nhật...' : `Xác nhận nạp (${parsedRows.length} SV)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

window.StudentsPage = StudentsPage;
