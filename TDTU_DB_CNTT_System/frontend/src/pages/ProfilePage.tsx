// Profile Page Component - Quản lý Hồ sơ Cá nhân Sinh viên (TDTU CNTT)
// Chuẩn hóa theo Figma Frame 03 (Student Hub):
// Chứa đầy đủ: Thông tin học vụ, Link CV Google Drive, Thông tin DN thực tập, Stepper tiến trình, Lịch sử thực tập & Tra cứu chứng chỉ.

const ProfilePage = ({ currentUser, onNavigateTab, onSemesterChange, activeSemester = 'hk1_2026_2027' }) => {
  const studentId = currentUser?.studentId || '522H0045';
  const studentName = currentUser?.name || 'Nguyễn Minh Anh';

  // State Quản lý Hồ sơ Cá nhân
  const [cvLink, setCvLink] = React.useState('');
  const [cvSavedToast, setCvSavedToast] = React.useState(null);
  const [declaration, setDeclaration] = React.useState(null);
  const [draft, setDraft] = React.useState(null);
  const [certs, setCerts] = React.useState([]);
  const [internshipHistory, setInternshipHistory] = React.useState([]);
  const [previewCertModal, setPreviewCertModal] = React.useState(null);
  const [liveStudentInfo, setLiveStudentInfo] = React.useState(null);
  const [loading, setLoading] = React.useState(true);

  // State Chỉnh sửa GPA (Hệ 10) có cam kết
  const [isGpaModalOpen, setIsGpaModalOpen] = React.useState(false);
  const [gpa10Input, setGpa10Input] = React.useState('');
  const [gpaCommitment, setGpaCommitment] = React.useState(false);
  const [gpaToast, setGpaToast] = React.useState(null);

  // State Thành tựu, Thành tích & Chứng chỉ bổ trợ có cam kết
  const [achievements, setAchievements] = React.useState([]);
  const [isAchievementModalOpen, setIsAchievementModalOpen] = React.useState(false);
  const [editingAchievementId, setEditingAchievementId] = React.useState(null);
  const [achievementCommitment, setAchievementCommitment] = React.useState(false);
  const [achievementToast, setAchievementToast] = React.useState(null);
  const [achievementForm, setAchievementForm] = React.useState({
    category: 'Giải thưởng / Cuộc thi',
    title: '',
    issuer: '',
    year: String(new Date().getFullYear()),
    proofLink: '',
    description: ''
  });

  // State CV Cá nhân (Popup Form nhập thông tin cơ bản)
  const [basicCv, setBasicCv] = React.useState(null);
  const [isCvModalOpen, setIsCvModalOpen] = React.useState(false);
  const [cvForm, setCvForm] = React.useState({
    fullName: '',
    email: '',
    phone: '',
    targetPosition: '',
    education: '',
    skills: '',
    projectsList: [{ id: 'proj_1', name: '', role: '', tech: '', description: '', repoUrl: '' }],
    cvDriveLink: ''
  });

  const [deadlines, setDeadlines] = React.useState({
    semesterName: 'HK1 2026–2027',
    declarationDeadline: '2026-11-15',
    regulationNote: 'Mốc đếm ngược hoàn tất thủ tục hồ sơ doanh nghiệp.'
  });

  const getDaysRemaining = (deadlineStr) => {
    if (window.ApiClient?.calculateDaysRemaining) {
      const info = window.ApiClient.calculateDaysRemaining(deadlineStr);
      return info.days > 0 ? info.days : 0;
    }
    if (!deadlineStr) return 0;
    try {
      const parts = String(deadlineStr).trim().split('T')[0].split('-').map(Number);
      const target = parts.length === 3 && parts[0] > 1900
        ? new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime()
        : new Date(deadlineStr).getTime();
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const days = Math.round((target - today.getTime()) / (1000 * 60 * 60 * 24));
      return days > 0 ? days : 0;
    } catch {
      return 0;
    }
  };

  const remainingDays = getDaysRemaining(deadlines.declarationDeadline);
  const remainingLabel = window.ApiClient?.calculateDaysRemaining
    ? window.ApiClient.calculateDaysRemaining(deadlines.declarationDeadline).label
    : `Còn ${remainingDays} ngày`;

  const isEnrolledStudent = React.useMemo(() => {
    if (currentUser?.isEnrolledThisSemester === false) return false;
    const cleanSid = String(currentUser?.studentId || currentUser?.mssv || studentId).toUpperCase();
    if (cleanSid === '52100999') return false;
    if (window.PrimeRbac?.getUserRoleKey && window.PrimeRbac.getUserRoleKey(currentUser) === 'sv_ngoai_ky') return false;
    if (liveStudentInfo) return true;
    return currentUser?.isEnrolledThisSemester !== false;
  }, [currentUser, studentId, liveStudentInfo]);

  const isMountedRef = React.useRef(true);
  const lastUpdateRef = React.useRef(0);

  // Tải dữ liệu hồ sơ cá nhân
  const loadProfileData = (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      if (window.ApiClient) {
        if (window.ApiClient.getSystemDeadlines) {
          setDeadlines(window.ApiClient.getSystemDeadlines(activeSemester));
        }
        if (window.ApiClient.getStudentCvLink) {
          setCvLink(window.ApiClient.getStudentCvLink(studentId));
        }
        if (window.ApiClient.getStudentDeclaration) {
          const local = window.ApiClient.getStudentDeclaration(studentId, activeSemester);
          if (local && (!local.semester || local.semester === activeSemester)) {
            setDeclaration(local);
          } else {
            setDeclaration(null);
          }
        }
        if (window.ApiClient.getDeclaration) {
          window.ApiClient.getDeclaration(studentId, activeSemester).then(remoteDecl => {
            const d = remoteDecl?.data || remoteDecl;
            if (d && (!d.semester || d.semester === activeSemester) && isMountedRef.current) {
              setDeclaration(d);
            } else if (isMountedRef.current) {
              setDeclaration(null);
            }
          }).catch(() => {});
        }
        if (window.ApiClient.getStudentCerts) {
          setCerts(window.ApiClient.getStudentCerts(studentId));
        }
        if (window.ApiClient.fetchStudentCerts) {
          window.ApiClient.fetchStudentCerts(studentId).then(fresh => {
            if (Array.isArray(fresh) && isMountedRef.current) setCerts(fresh);
          }).catch(() => {});
        }
        if (window.ApiClient.getStudentInternshipHistory) {
          setInternshipHistory(window.ApiClient.getStudentInternshipHistory(studentId));
        }
        if (window.ApiClient.getStudentAchievements) {
          setAchievements(window.ApiClient.getStudentAchievements(studentId));
        }
        if (window.ApiClient.fetchStudentAchievements) {
          window.ApiClient.fetchStudentAchievements(studentId).then(fresh => {
            if (Array.isArray(fresh) && isMountedRef.current) setAchievements(fresh);
          }).catch(() => {});
        }
        if (window.ApiClient.getStudentBasicCv) {
          const cachedBasic = window.ApiClient.getStudentBasicCv(studentId);
          if (cachedBasic) setBasicCv(cachedBasic);
        }
        if (window.ApiClient.fetchStudentBasicCv) {
          window.ApiClient.fetchStudentBasicCv(studentId).then(freshCv => {
            if (freshCv && isMountedRef.current) setBasicCv(freshCv);
          }).catch(() => {});
        }
        if (window.ApiClient.getLiveStudents) {
          window.ApiClient.getLiveStudents(activeSemester).then(list => {
            if (Array.isArray(list) && isMountedRef.current) {
              const found = list.find(s => String(s.studentId || s.mssv || '').trim().toUpperCase() === String(studentId).trim().toUpperCase());
              if (found) setLiveStudentInfo(found);
            }
          }).catch(() => {});
        }
      }
    } catch (err) {
      console.warn('Lỗi tải hồ sơ cá nhân:', err);
    } finally {
      if (isInitial) setLoading(false);
    }
  };

  React.useEffect(() => {
    isMountedRef.current = true;
    loadProfileData(true);

    const handleUpdate = () => {
      const now = Date.now();
      if (now - lastUpdateRef.current < 1000) return;
      lastUpdateRef.current = now;
      loadProfileData(false);
    };

    window.addEventListener('tdtu_certs_updated', handleUpdate);
    window.addEventListener('tdtu_decl_updated', handleUpdate);
    window.addEventListener('tdtu_declarations_updated', handleUpdate);
    window.addEventListener('tdtu_declaration_updated', handleUpdate);
    window.addEventListener('tdtu_data_updated', handleUpdate);
    window.addEventListener('tdtu_cv_updated', handleUpdate);
    window.addEventListener('tdtu_semester_changed', handleUpdate);
    window.addEventListener('tdtu_deadlines_updated', handleUpdate);
    window.addEventListener('tdtu_semesters_updated', handleUpdate);
    window.addEventListener('tdtu_semester_deadline_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    let bc = null;
    try {
      bc = new BroadcastChannel('tdtu_realtime_sync');
      bc.onmessage = () => {
        handleUpdate();
      };
    } catch {}

    return () => {
      isMountedRef.current = false;
      window.removeEventListener('tdtu_certs_updated', handleUpdate);
      window.removeEventListener('tdtu_decl_updated', handleUpdate);
      window.removeEventListener('tdtu_declarations_updated', handleUpdate);
      window.removeEventListener('tdtu_declaration_updated', handleUpdate);
      window.removeEventListener('tdtu_data_updated', handleUpdate);
      window.removeEventListener('tdtu_cv_updated', handleUpdate);
      window.removeEventListener('tdtu_semester_changed', handleUpdate);
      window.removeEventListener('tdtu_deadlines_updated', handleUpdate);
      window.removeEventListener('tdtu_semesters_updated', handleUpdate);
      window.removeEventListener('tdtu_semester_deadline_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      if (bc) {
        try { bc.close(); } catch {}
      }
    };
  }, [studentId, activeSemester]);

  // Cập nhật link CV Google Drive
  const handleSaveCv = (e) => {
    if (e) e.preventDefault();
    if (!cvLink || !cvLink.trim()) {
      alert('Vui lòng nhập đường liên kết Google Drive của CV.');
      return;
    }
    const clean = cvLink.trim();
    if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
      alert('Đường dẫn không hợp lệ. Vui lòng nhập link Google Drive bắt đầu bằng https://');
      return;
    }
    if (window.ApiClient?.saveStudentCvLink) {
      window.ApiClient.saveStudentCvLink(studentId, clean);
      setCvSavedToast(' Đã cập nhật link Google Drive CV thành công! Doanh nghiệp đối tác và Khoa có thể xem CV này khi bạn ứng tuyển.');
      setTimeout(() => setCvSavedToast(null), 4000);
    }
  };

  // Mở popup Form cập nhật CV Cá nhân
  const handleOpenCvModal = () => {
    const gpaDisplay = liveStudentInfo?.gpa10 ?? currentUser?.gpa10 ?? '';
    const defaultEdu = `Đại học Tôn Đức Thắng · Ngành ${liveStudentInfo?.major || currentUser?.major || 'Công nghệ thông tin'} · Lớp ${liveStudentInfo?.class || liveStudentInfo?.className || currentUser?.class || '—'}${gpaDisplay ? ` · GPA: ${gpaDisplay}/10` : ''}`;

    let initialProjects = Array.isArray(basicCv?.projectsList) && basicCv.projectsList.length > 0
      ? basicCv.projectsList.map((p, i) => ({
          id: p.id || `proj_${Date.now()}_${i}`,
          name: p.name || '',
          role: p.role || '',
          tech: p.tech || '',
          description: p.description || '',
          repoUrl: p.repoUrl || ''
        }))
      : null;

    if (!initialProjects) {
      if (basicCv?.projects || basicCv?.githubUrl) {
        initialProjects = [{
          id: `proj_${Date.now()}`,
          name: 'Dự án cá nhân',
          role: '',
          tech: '',
          description: basicCv?.projects || '',
          repoUrl: basicCv?.githubUrl || ''
        }];
      } else {
        initialProjects = [{ id: `proj_${Date.now()}`, name: '', role: '', tech: '', description: '', repoUrl: '' }];
      }
    }

    setCvForm({
      fullName: basicCv?.fullName || studentName || '',
      email: basicCv?.email || currentUser?.email || `${studentId}@student.tdtu.edu.vn`,
      phone: basicCv?.phone || liveStudentInfo?.phone || currentUser?.phone || '',
      targetPosition: basicCv?.targetPosition || '',
      education: basicCv?.education || defaultEdu,
      skills: basicCv?.skills || '',
      projectsList: initialProjects,
      cvDriveLink: basicCv?.cvDriveLink || cvLink || ''
    });
    setIsCvModalOpen(true);
  };

  const handleAddCvProject = () => {
    setCvForm(prev => ({
      ...prev,
      projectsList: [
        ...(Array.isArray(prev.projectsList) ? prev.projectsList : []),
        { id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: '', role: '', tech: '', description: '', repoUrl: '' }
      ]
    }));
  };

  const handleUpdateCvProject = (projId, field, value) => {
    setCvForm(prev => ({
      ...prev,
      projectsList: (prev.projectsList || []).map(p => p.id === projId ? { ...p, [field]: value } : p)
    }));
  };

  const handleRemoveCvProject = (projId) => {
    setCvForm(prev => {
      const next = (prev.projectsList || []).filter(p => p.id !== projId);
      return {
        ...prev,
        projectsList: next.length > 0 ? next : [{ id: `proj_${Date.now()}`, name: '', role: '', tech: '', description: '', repoUrl: '' }]
      };
    });
  };

  // Lưu Form CV Cá nhân
  const handleSaveBasicCv = (e) => {
    if (e) e.preventDefault();
    if (!cvForm.fullName.trim() || !cvForm.skills.trim()) {
      alert('Vui lòng nhập ít nhất Họ tên và Kỹ năng chuyên môn.');
      return;
    }

    const cleanedProjects = (cvForm.projectsList || [])
      .map(p => ({
        id: p.id,
        name: String(p.name || '').trim(),
        role: String(p.role || '').trim(),
        tech: String(p.tech || '').trim(),
        description: String(p.description || '').trim(),
        repoUrl: String(p.repoUrl || '').trim()
      }))
      .filter(p => p.name || p.description || p.repoUrl || p.tech);

    for (const proj of cleanedProjects) {
      if (proj.repoUrl && !proj.repoUrl.startsWith('http://') && !proj.repoUrl.startsWith('https://')) {
        alert(`Link repo của dự án "${proj.name || 'chưa đặt tên'}" phải bắt đầu bằng https:// hoặc http://`);
        return;
      }
    }

    const cleanDrive = cvForm.cvDriveLink.trim();
    if (cleanDrive && !cleanDrive.startsWith('http://') && !cleanDrive.startsWith('https://')) {
      alert('Link Google Drive CV phải bắt đầu bằng https:// hoặc http://');
      return;
    }

    const payload = {
      fullName: cvForm.fullName.trim(),
      email: cvForm.email.trim(),
      phone: cvForm.phone.trim(),
      targetPosition: cvForm.targetPosition.trim(),
      education: cvForm.education.trim(),
      skills: cvForm.skills.trim(),
      projectsList: cleanedProjects,
      projects: cleanedProjects.map(p => p.name).filter(Boolean).join(', '),
      githubUrl: cleanedProjects.find(p => p.repoUrl)?.repoUrl || '',
      cvDriveLink: cleanDrive
    };

    if (window.ApiClient?.saveStudentBasicCv) {
      const res = window.ApiClient.saveStudentBasicCv(studentId, payload);
      if (res?.success) {
        setBasicCv(res.basicCv);
      }
    }
    if (cleanDrive && window.ApiClient?.saveStudentCvLink) {
      window.ApiClient.saveStudentCvLink(studentId, cleanDrive);
      setCvLink(cleanDrive);
    }
    setIsCvModalOpen(false);
    setCvSavedToast('Đã cập nhật CV cá nhân thành công!');
    setTimeout(() => setCvSavedToast(null), 4000);
  };

  // Mở modal chỉnh sửa GPA (Thang 10)
  const handleOpenGpaModal = () => {
    const currentGpa10 = liveStudentInfo?.gpa10 ?? currentUser?.gpa10 ?? (liveStudentInfo?.gpa4 ? Number(liveStudentInfo.gpa4) * 2.5 : (currentUser?.gpa ? Number(currentUser.gpa) : ''));
    setGpa10Input(currentGpa10 !== '' && currentGpa10 !== undefined && currentGpa10 !== null ? String(currentGpa10) : '');
    setGpaCommitment(false);
    setIsGpaModalOpen(true);
  };

  // Lưu GPA (Thang 10) sau khi đã tích cam kết
  const handleSaveGpa10 = (e) => {
    e.preventDefault();
    if (!gpaCommitment) {
      alert('Vui lòng tích vào ô cam kết chịu trách nhiệm trước khi lưu điểm GPA.');
      return;
    }
    const val = parseFloat(String(gpa10Input).replace(',', '.'));
    if (isNaN(val) || val < 0 || val > 10) {
      alert('Điểm GPA (Hệ 10) phải là số hợp lệ từ 0.00 đến 10.00.');
      return;
    }
    try {
      const res = window.ApiClient?.saveStudentGpa10?.(studentId, val, activeSemester);
      if (res?.success) {
        setLiveStudentInfo(prev => ({
          ...(prev || {}),
          gpa10: res.gpa10,
          academicRank: res.academicRank,
          gpaSource: 'student_self_edited',
          gpaUpdatedAt: res.updatedAt
        }));
        setIsGpaModalOpen(false);
        setGpaToast(`Đã cập nhật GPA (Hệ 10): ${res.gpa10} (${res.academicRank}).`);
        setTimeout(() => setGpaToast(null), 4000);
      }
    } catch (err) {
      alert(err?.message || 'Không thể lưu điểm GPA.');
    }
  };

  // Mở modal Thêm / Sửa Thành tựu
  const handleOpenAchievementModal = (item = null) => {
    if (item) {
      setEditingAchievementId(item.id);
      setAchievementForm({
        category: item.category || 'Giải thưởng / Cuộc thi',
        title: item.title || '',
        issuer: item.issuer || '',
        year: item.year || String(new Date().getFullYear()),
        proofLink: item.proofLink || '',
        description: item.description || ''
      });
    } else {
      setEditingAchievementId(null);
      setAchievementForm({
        category: 'Giải thưởng / Cuộc thi',
        title: '',
        issuer: '',
        year: String(new Date().getFullYear()),
        proofLink: '',
        description: ''
      });
    }
    setAchievementCommitment(false);
    setIsAchievementModalOpen(true);
  };

  // Lưu Thành tựu mới hoặc cập nhật Thành tựu
  const handleSaveAchievement = (e) => {
    e.preventDefault();
    if (!achievementCommitment) {
      alert('Vui lòng tích vào ô cam kết chịu trách nhiệm trước khi lưu thành tựu.');
      return;
    }
    if (!achievementForm.title.trim()) {
      alert('Vui lòng nhập tên thành tựu / thành tích / chứng chỉ.');
      return;
    }
    const cleanProof = achievementForm.proofLink.trim();
    if (cleanProof && !cleanProof.startsWith('http://') && !cleanProof.startsWith('https://')) {
      alert('Link minh chứng phải bắt đầu bằng https:// hoặc http://');
      return;
    }

    const nowIso = new Date().toISOString();
    let nextList = [];
    if (editingAchievementId) {
      nextList = achievements.map(item =>
        item.id === editingAchievementId
          ? {
              ...item,
              ...achievementForm,
              title: achievementForm.title.trim(),
              issuer: achievementForm.issuer.trim(),
              proofLink: cleanProof,
              description: achievementForm.description.trim(),
              commitmentAccepted: true,
              updatedAt: nowIso
            }
          : item
      );
    } else {
      const newItem = {
        id: `ach_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ...achievementForm,
        title: achievementForm.title.trim(),
        issuer: achievementForm.issuer.trim(),
        proofLink: cleanProof,
        description: achievementForm.description.trim(),
        commitmentAccepted: true,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      nextList = [newItem, ...achievements];
    }

    window.ApiClient?.saveStudentAchievements?.(studentId, nextList, activeSemester);
    setAchievements(nextList);
    setIsAchievementModalOpen(false);
    setAchievementToast(editingAchievementId ? 'Đã cập nhật thành tựu thành công.' : 'Đã thêm thành tựu mới thành công.');
    setTimeout(() => setAchievementToast(null), 4000);
  };

  const handleDeleteAchievement = (achId) => {
    if (!window.confirm('Bạn có chắc muốn xóa thành tựu này khỏi hồ sơ?')) return;
    const nextList = achievements.filter(item => item.id !== achId);
    window.ApiClient?.saveStudentAchievements?.(studentId, nextList, activeSemester);
    setAchievements(nextList);
    setAchievementToast('Đã xóa thành tựu khỏi hồ sơ.');
    setTimeout(() => setAchievementToast(null), 3500);
  };

  // Xem Dashboard học kỳ lịch sử
  const handleSelectHistorySemester = (semId, semName) => {
    if (onSemesterChange) {
      onSemesterChange(semId);
    }
    if (onNavigateTab) {
      onNavigateTab('dashboard');
    }
  };

  return (
    <div className="space-y-6 w-full pb-12">
      
      {/* Breadcrumb & Header Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[13px] font-bold bg-[#003087]/10 text-[#003087] border border-[#bfdbfe] inline-flex items-center">
              <span>Không gian Sinh viên</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[13px] font-bold bg-[#ebf3ff] text-[#003087]  ">
              MSSV: {studentId}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#1f2937]  flex items-center gap-2.5">
            <span>Hồ sơ cá nhân: {studentName}</span>
          </h1>
        </div>
      </div>

      {/* Status Alert Banner - Hiển thị tương ứng theo đúng tình trạng khai báo của sinh viên trong kỳ */}
      {isEnrolledStudent && declaration && (() => {
        const declStatus = String(declaration?.internshipStatus || declaration?.status || '').trim().toLowerCase().normalize('NFC');
        const noCompOpt = String(declaration?.noCompanyOption || '').trim().toLowerCase().normalize('NFC');
        const compNameLower = String(declaration?.companyName || '').trim().toLowerCase().normalize('NFC');

        const isWait = declStatus === 'interviewing' ||
                       declStatus === 'seeking' ||
                       noCompOpt === 'self' ||
                       compNameLower.includes('phỏng vấn') ||
                       compNameLower.includes('chờ pv') ||
                       compNameLower.includes('chờ') ||
                       compNameLower.includes('tuyển dụng') ||
                       compNameLower.includes('đang tìm') ||
                       compNameLower.includes('ứng tuyển');

        const isSupp = !isWait && (
          declStatus === 'need_support' ||
          noCompOpt === 'faculty' ||
          compNameLower.includes('hỗ trợ') ||
          compNameLower.includes('khoa cntt')
        );

        const isPlaceholder = compNameLower.includes('hỗ trợ') ||
                             compNameLower.includes('khoa cntt') ||
                             compNameLower.includes('đang tìm') ||
                             compNameLower.includes('phỏng vấn') ||
                             compNameLower.includes('chờ pv') ||
                             compNameLower.includes('chờ') ||
                             compNameLower.includes('tuyển dụng') ||
                             compNameLower.includes('ứng tuyển') ||
                             compNameLower === 'chưa có' ||
                             compNameLower === '—' ||
                             compNameLower === '-';

        const isComp = !isWait && !isSupp && !isPlaceholder && (
          declStatus === 'has_company' ||
          Boolean(declaration?.companyName && !isPlaceholder && declStatus !== 'not_declared')
        );

        if (isWait) {
          return (
            <div className="border rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#FFFBEB] border-[#FDE68A] shadow-xs">
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-[#FEF3C7] text-[#D97706] font-bold text-sm">
                  ⏳
                </div>
                <div>
                  <div className="text-[16px] font-bold text-[#B45309]">
                    Tình trạng thực tập: Đang tìm kiếm / Chờ kết quả phỏng vấn
                  </div>
                  <div className="text-[14px] text-[#4b5563]">
                    {declaration.pendingCompany ? `Đang ứng tuyển: ${declaration.pendingCompany}` : (declaration.companyName && !isPlaceholder ? `Đang ứng tuyển: ${declaration.companyName}` : 'Tự liên hệ nơi thực tập')} · Vị trí: <strong>{declaration.desiredPosition || declaration.position || 'Thực tập sinh'}</strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => { if (onNavigateTab) onNavigateTab('declaration'); }}
                className="px-4 py-2 bg-white text-[#B45309] border border-[#FDE68A] rounded-xl text-[14px] font-bold hover:bg-[#FFFBEB] shadow-xs transition shrink-0 cursor-pointer"
              >
                Cập nhật kết quả
              </button>
            </div>
          );
        }

        if (isSupp) {
          return (
            <div className="border rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#FFF1F2] border-[#FECDD3] shadow-xs">
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-[#FFE4E6] text-[#E11D48] font-bold text-sm">
                  !
                </div>
                <div>
                  <div className="text-[16px] font-bold text-[#E11D48]">
                    Tình trạng thực tập: Cần Khoa CNTT hỗ trợ điều phối
                  </div>
                  <div className="text-[14px] text-[#4b5563]">
                    Vị trí định hướng: <strong>{declaration.desiredPosition || 'Chờ Khoa phân bổ'}</strong> · Khu vực: <strong>{declaration.desiredLocation || 'TP. Hồ Chí Minh'}</strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => { if (onNavigateTab) onNavigateTab('declaration'); }}
                className="px-4 py-2 bg-white text-[#E11D48] border border-[#FECDD3] rounded-xl text-[14px] font-bold hover:bg-[#FFF1F2] shadow-xs transition shrink-0 cursor-pointer"
              >
                Cập nhật nguyện vọng
              </button>
            </div>
          );
        }

        if (isComp && declaration.companyName) {
          return (
            <div className="border rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#ECFDF5] border-[#A7F3D0] shadow-xs">
              <div className="flex items-center gap-3.5">
                <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-[#ebf3ff] text-[#003087]">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <div className="text-[16px] font-bold text-[#1f2937]">
                    Đã có nơi thực tập: {declaration.companyName}
                  </div>
                  <div className="text-[14px] text-[#4b5563]">
                    {declaration.position || 'Thực tập sinh'}{declaration.department ? (' · ' + declaration.department) : ''}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => { if (onNavigateTab) onNavigateTab('declaration'); }}
                className="px-4 py-2 bg-white text-[#1f2937] border border-[#e5e7eb] rounded-xl text-[14px] font-bold hover:bg-[#f8fafc] shadow-xs transition shrink-0 cursor-pointer"
              >
                Cập nhật trạng thái
              </button>
            </div>
          );
        }

        return null;
      })()}

      {/* 4 Summary Cards Row matching Student Academic Profile */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        
        {/* Card 1: Học kỳ hiện tại */}
        <div className="bg-white p-5 rounded-xl border border-[#e5e7eb] shadow-xs">
          <div className="text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wider">Học kỳ hiện tại</div>
          <div className="text-2xl font-black text-[#1f2937] mt-1">{deadlines.semesterName}</div>
          <div className="mt-3 flex items-center justify-between text-[13.5px]">
            <span className="text-[#1f2937]">Hạn nộp: {new Date(deadlines.declarationDeadline).toLocaleDateString('vi-VN')}</span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#f8fafc] text-[#1f2937] font-bold text-[11px] border border-[#e5e7eb]">
              {remainingLabel}
            </span>
          </div>
        </div>

        {/* Card 2: Môn học đăng ký */}
        <div className="bg-white p-5 rounded-xl border border-[#e5e7eb] shadow-xs">
          <div className="text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wider">Môn học đăng ký</div>
          {isEnrolledStudent && (liveStudentInfo || currentUser?.courses?.length) ? (
            (() => {
              const cArr = Array.isArray(liveStudentInfo?.courses) ? liveStudentInfo.courses.map((c: any) => String(c).toUpperCase()) : (Array.isArray(currentUser?.courses) ? currentUser.courses.map((c: any) => String(c).toUpperCase()) : []);
              const cCode = String(liveStudentInfo?.courseCode || liveStudentInfo?.course_str || liveStudentInfo?.courseName || currentUser?.courseCode || currentUser?.courseName || '').toUpperCase();
              const isDual = Boolean(liveStudentInfo?.isDualCourse || currentUser?.isDualCourse || cArr.length > 1 || (cCode.includes('KTCN') && cCode.includes('TSNN')) || cCode.includes('SONG SONG'));
              const isTsnnOnly = !isDual && (cArr.some((c: string) => c.includes('TSNN') || c.includes('TẬP SỰ') || c.includes('DỰ ÁN')) || cCode.includes('TSNN') || cCode.includes('TẬP SỰ') || cCode.includes('DỰ ÁN') || liveStudentInfo?.tsnnEnrolled === 1);
              const displayCode = isDual ? 'KTCN & TSNN' : (isTsnnOnly ? 'TSNN' : 'KTCN');
              const displaySubjId = isDual ? '504074 & 504075' : (isTsnnOnly ? '504075' : '504074');
              const displayName = isDual ? 'Kiến tập CN & Tập sự NN (Song song)' : (isTsnnOnly ? 'Tập sự Nghề nghiệp' : 'Kiến tập Công nghiệp');
              return (
                <>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="px-2 py-0.5 rounded-md bg-[#ebf3ff] text-[#003087] font-bold text-xs">
                      {displayCode}
                    </span>
                    <span className="text-xs text-[#1f2937]">Mã môn: {displaySubjId}</span>
                  </div>
                  <div className="text-[16px] font-bold text-[#1f2937] mt-2">
                    {displayName}
                  </div>
                </>
              );
            })()
          ) : (
            <div className="mt-2">
              <div className="text-[15px] font-bold text-gray-500">Chưa đăng ký môn học trong kỳ</div>
              <div className="text-xs text-gray-400 mt-1">Không có học phần thực tập</div>
            </div>
          )}
        </div>

        {/* Card 3: Tình trạng hồ sơ (Đồng bộ chính xác 100% với trạng thái đã khai báo) */}
        <div className="bg-white p-5 rounded-xl border border-[#e5e7eb] shadow-xs">
          {(() => {
            const declStatus = String(declaration?.internshipStatus || declaration?.status || '').trim().toLowerCase().normalize('NFC');
            const noCompOpt = String(declaration?.noCompanyOption || '').trim().toLowerCase().normalize('NFC');
            const compNameLower = String(declaration?.companyName || '').trim().toLowerCase().normalize('NFC');

            const isWait = declStatus === 'interviewing' ||
                           declStatus === 'seeking' ||
                           noCompOpt === 'self' ||
                           compNameLower.includes('phỏng vấn') ||
                           compNameLower.includes('chờ pv') ||
                           compNameLower.includes('chờ') ||
                           compNameLower.includes('tuyển dụng') ||
                           compNameLower.includes('đang tìm') ||
                           compNameLower.includes('ứng tuyển');

            const isSupp = !isWait && (
              declStatus === 'need_support' ||
              noCompOpt === 'faculty' ||
              compNameLower.includes('hỗ trợ') ||
              compNameLower.includes('khoa cntt')
            );

            const isPlaceholder = compNameLower.includes('hỗ trợ') ||
                                 compNameLower.includes('khoa cntt') ||
                                 compNameLower.includes('đang tìm') ||
                                 compNameLower.includes('phỏng vấn') ||
                                 compNameLower.includes('chờ pv') ||
                                 compNameLower.includes('chờ') ||
                                 compNameLower.includes('tuyển dụng') ||
                                 compNameLower.includes('ứng tuyển') ||
                                 compNameLower === 'chưa có' ||
                                 compNameLower === '—' ||
                                 compNameLower === '-';

            const isComp = !isWait && !isSupp && !isPlaceholder && (
              declStatus === 'has_company' ||
              Boolean(declaration?.companyName && !isPlaceholder && declStatus !== 'not_declared')
            );

            let badgeClass = 'bg-gray-100 text-gray-600 border-gray-200';
            let badgeLabel = 'Chưa mở hồ sơ';
            let descText = 'Sinh viên chưa thuộc đợt thực tập kỳ này';

            if (isEnrolledStudent) {
              if (isWait) {
                badgeClass = 'bg-amber-50 text-amber-700 border-amber-200';
                badgeLabel = 'Đang tìm / Chờ phỏng vấn';
                descText = (declaration?.pendingCompany && !compNameLower.includes('đang chờ'))
                  ? `Đang ứng tuyển: ${declaration.pendingCompany}`
                  : (declaration?.companyName && !isPlaceholder ? `Đang ứng tuyển: ${declaration.companyName}` : 'Tự liên hệ & đang chờ kết quả phỏng vấn');
              } else if (isSupp) {
                badgeClass = 'bg-rose-50 text-rose-700 border-rose-200';
                badgeLabel = 'Cần Khoa hỗ trợ';
                descText = 'Khoa CNTT tiếp nhận hỗ trợ phân bổ doanh nghiệp';
              } else if (isComp) {
                badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                badgeLabel = 'Đã có nơi TT';
                descText = `Đã tiếp nhận tại ${declaration.companyName}`;
              } else {
                badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
                badgeLabel = 'Chưa khai báo';
                descText = 'Khoa đang tiếp nhận thông tin khai báo thực tập';
              }
            }

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wider">Tình trạng hồ sơ</span>
                  <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] border ${badgeClass}`}>
                    {badgeLabel}
                  </span>
                </div>
                <div className="text-xs text-[#1f2937] mt-2">
                  {descText}
                </div>
                {isEnrolledStudent && (
                  <button
                    type="button"
                    onClick={() => { if (onNavigateTab) onNavigateTab('declaration'); }}
                    className="text-xs font-bold text-[#003087] hover:underline mt-3 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Xem hồ sơ khai báo</span>
                    <span>→</span>
                  </button>
                )}
              </>
            );
          })()}
        </div>

        {/* Card 4: Hồ sơ học tập & Điểm tích lũy (GPA Hệ 10 & Xếp loại học lực) */}
        <div className="bg-white p-5 rounded-xl border border-[#e5e7eb] shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-bold text-[#4b5563] uppercase tracking-wider">Hồ sơ học tập (GPA)</span>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
                {liveStudentInfo?.academicRank || currentUser?.academicRank || '—'}
              </span>
              <button
                type="button"
                onClick={handleOpenGpaModal}
                className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-white hover:bg-[#ebf3ff] text-[#003087] border border-[#003087] transition cursor-pointer"
              >
                Chỉnh sửa
              </button>
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-[#003087] font-mono">
              {liveStudentInfo?.gpa10 ?? currentUser?.gpa10 ?? (liveStudentInfo?.gpa4 ? (Number(liveStudentInfo.gpa4) * 2.5).toFixed(2) : (currentUser?.gpa ? Number(currentUser.gpa).toFixed(2) : '—'))}
            </span>
            <span className="text-xs text-[#1f2937] font-semibold">/ 10.0 (Hệ 10)</span>
          </div>
          <div className="text-[13px] text-[#4b5563] mt-2">
            Lớp: <strong className="text-[#1f2937]">{liveStudentInfo?.class || liveStudentInfo?.className || currentUser?.class || currentUser?.className || '—'}</strong>
            {((liveStudentInfo?.major || currentUser?.major) && (liveStudentInfo?.major !== '—' && currentUser?.major !== '—')) ? ` · ${liveStudentInfo?.major || currentUser?.major}` : ''}
          </div>
          {(liveStudentInfo?.gpaSource === 'student_self_edited' || gpaToast) && (
            <div className="text-[11px] text-[#003087] font-semibold mt-1">
              {gpaToast || 'Sinh viên đã tự cập nhật & cam kết thông tin'}
            </div>
          )}
        </div>

      </div>

      {/* Stepper Card: Tiến trình hồ sơ (Chỉ hiển thị khi là sinh viên trong kỳ) */}
      {isEnrolledStudent && (
        <div className="bg-white p-4 sm:p-6 rounded-xl border border-[#e5e7eb] shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="font-bold text-[#1f2937] text-[17px]">Tiến trình hồ sơ</h3>
            <span className="text-[14px] font-bold text-[#003087]">
              {declaration ? (certs.length > 0 ? 'Hoàn thành 4/4 bước' : 'Hoàn thành 3/4 bước') : 'Đang xử lý 2/4 bước'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-[#003087] text-white flex items-center justify-center font-bold text-sm shrink-0 border border-[#003087] shadow-xs">
                <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div>
                <div className="font-bold text-[#1f2937] text-sm">Xác thực Email</div>
                <div className="text-xs text-[#4b5563]">Google SSO TDTU</div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-[#003087] text-white flex items-center justify-center font-bold text-sm shrink-0 border border-[#003087] shadow-xs">
                <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div>
                <div className="font-bold text-[#1f2937] text-sm">Khai báo Nơi TT</div>
                <div className="text-xs text-[#4b5563]">Tra cứu MST tự động</div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 rounded-full ${declaration ? 'bg-[#003087] text-white border-[#003087]' : 'bg-gray-100 text-gray-500 border-gray-300'} flex items-center justify-center font-bold text-sm shrink-0 border shadow-xs`}>
                {declaration ? (
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <span>3</span>
                )}
              </div>
              <div>
                <div className="font-bold text-[#1f2937] text-sm">Cập nhật Trạng thái</div>
                <div className="text-xs text-[#4b5563]">
                  {(() => {
                    const ds = String(declaration?.internshipStatus || '').toLowerCase();
                    const cn = String(declaration?.companyName || '').toLowerCase();
                    const opt = String(declaration?.noCompanyOption || '').toLowerCase();
                    if (ds === 'interviewing' || opt === 'self' || cn.includes('chờ phỏng vấn') || cn.includes('phỏng vấn') || cn.includes('đang tìm') || cn.includes('chờ pv')) return 'Đang chờ PV';
                    if (ds === 'need_support' || opt === 'faculty' || cn.includes('hỗ trợ') || cn.includes('khoa cntt')) return 'Cần Khoa hỗ trợ';
                    if (ds === 'has_company' || (declaration?.companyName && declaration.companyName !== 'Chưa có' && declaration.companyName !== '—')) return 'Có doanh nghiệp';
                    return 'Đang cập nhật';
                  })()}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 rounded-full ${certs.length > 0 ? 'bg-[#003087] text-white border-[#003087]' : 'bg-gray-100 text-gray-500 border-gray-300'} flex items-center justify-center font-bold text-sm shrink-0 border shadow-xs`}>
                {certs.length > 0 ? (
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <span>4</span>
                )}
              </div>
              <div>
                <div className="font-bold text-[#1f2937] text-sm">Chứng chỉ ngoại ngữ</div>
                <div className="text-xs text-[#4b5563]">{certs.length > 0 ? 'Đã cập nhật' : 'Chưa nộp'}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PHẦN 2: CHỨNG CHỈ NGOẠI NGỮ (TRÁI) & THÀNH TỰU BỔ TRỢ (PHẢI)      */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Cột trái: Chứng chỉ Ngoại ngữ */}
        <div className="bg-white p-5 sm:p-6 rounded-xl border border-[#e5e7eb] shadow-xs space-y-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-[#1f2937]">
                Chứng chỉ Ngoại ngữ
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[11.5px] font-bold bg-[#ebf3ff] text-[#003087]">
                {certs.length} chứng chỉ
              </span>
            </div>

            <button
              type="button"
              onClick={() => { if (onNavigateTab) onNavigateTab('certs'); }}
              className="px-3 py-1.5 bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] rounded-xl text-xs font-bold hover:bg-[#dbeafe] transition flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>+ Nộp chứng chỉ</span>
              <span>→</span>
            </button>
          </div>

          {certs.length === 0 ? (
            <div className="flex-1 p-6 text-center text-[#4b5563] bg-[#f8fafc] rounded-xl border border-dashed border-[#cbd5e1] flex flex-col items-center justify-center">
              <p className="text-xs font-semibold text-[#1f2937]">Chưa có chứng chỉ ngoại ngữ nào.</p>
              <button
                type="button"
                onClick={() => { if (onNavigateTab) onNavigateTab('certs'); }}
                className="mt-2 text-xs text-[#003087] font-bold hover:underline cursor-pointer"
              >
                + Khai báo ngay →
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {certs.map(cert => (
                <div
                  key={cert.id}
                  className="p-4 rounded-xl border border-[#e5e7eb] bg-[#f8fafc] flex flex-col justify-between space-y-3 hover:border-blue-400 transition"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="px-2 py-0.5 bg-[#ebf3ff] text-blue-800 rounded text-[11px] font-bold">
                        {cert.type || 'Ngoại ngữ'}
                      </span>
                      <span className="text-[10.5px] text-[#4b5563]">
                        {cert.examDate || cert.issueDate || '—'}
                      </span>
                    </div>

                    <div className="font-bold text-[#1f2937] text-sm">
                      {cert.name}
                    </div>

                    <div className="flex items-baseline gap-2 text-xs">
                      <span className="font-black text-lg text-[#003087]">
                        {cert.score}
                      </span>
                      {cert.level && (
                        <span className="px-2 py-0.5 bg-[#ebf3ff] text-[#003087] rounded text-[11px] font-bold">
                          {cert.level}
                        </span>
                      )}
                    </div>

                    <div className="text-[12px] text-[#003087] font-semibold">
                      {cert.status || 'Đã nộp'}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#e5e7eb]/60 flex items-center justify-between">
                    <div className="text-[10.5px] text-[#4b5563] truncate max-w-[110px]" title={cert.driveLink || cert.fileName}>
                      {cert.driveLink ? 'Google Drive' : (cert.fileName || 'Minh chứng')}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const rawLink = cert.driveLink || (cert.proofData && String(cert.proofData).startsWith('http') ? cert.proofData : null);
                        const safeLink = rawLink && window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(rawLink, '') : rawLink;
                        if (safeLink) {
                          window.open(safeLink, '_blank', 'noopener,noreferrer');
                        } else {
                          setPreviewCertModal(cert);
                        }
                      }}
                      className="text-xs font-bold text-[#003087] hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <span>Xem minh chứng</span>
                      <span>↗</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Cột phải: Thành tựu, Thành tích & Chứng chỉ bổ trợ */}
        <div className="bg-white p-5 sm:p-6 rounded-xl border border-[#e5e7eb] shadow-xs space-y-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-[#1f2937]">
                Thành tựu & Chứng chỉ bổ trợ
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[11.5px] font-bold bg-[#ebf3ff] text-[#003087]">
                {achievements.length} mục
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleOpenAchievementModal(null)}
              className="px-3.5 py-1.5 bg-[#003087] hover:bg-[#002266] text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>+ Thêm thành tựu</span>
            </button>
          </div>

          {achievementToast && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
              {achievementToast}
            </div>
          )}

          {achievements.length === 0 ? (
            <div className="flex-1 p-6 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center flex flex-col items-center justify-center space-y-1">
              <div className="text-xs font-bold text-[#1f2937]">Chưa có thành tựu / chứng chỉ bổ trợ</div>
              <p className="text-[11.5px] text-[#4b5563]">
                Thêm giải thưởng, học bổng hoặc chứng chỉ chuyên môn để làm điểm cộng hồ sơ.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {achievements.map(item => (
                <div key={item.id} className="p-4 rounded-xl border border-[#e5e7eb] bg-[#f8fafc] flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe]">
                        {item.category || 'Thành tựu'}
                      </span>
                      <span className="text-[11px] font-bold text-[#4b5563]">
                        {item.year || '—'}
                      </span>
                    </div>
                    <h4 className="text-[13.5px] font-bold text-[#1f2937] leading-snug">{item.title}</h4>
                    {item.issuer && (
                      <div className="text-[11.5px] text-[#003087] font-semibold">
                        {item.issuer}
                      </div>
                    )}
                    {item.description && (
                      <p className="text-[11.5px] text-[#4b5563] line-clamp-2">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#e5e7eb] flex items-center justify-between gap-2 flex-wrap">
                    {item.proofLink ? (
                      <a
                        href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(item.proofLink) : item.proofLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11.5px] font-bold text-[#003087] hover:underline"
                      >
                        Minh chứng ↗
                      </a>
                    ) : (
                      <span className="text-[11px] text-[#4b5563] italic">Không có link</span>
                    )}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenAchievementModal(item)}
                        className="px-2 py-1 rounded-lg border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[11px] font-bold cursor-pointer"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAchievement(item.id)}
                        className="px-2 py-1 rounded-lg border border-[#fecaca] text-[#dc2626] hover:bg-[#fef2f2] text-[11px] font-bold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* PHẦN CUỐI: HỒ SƠ CV CÁ NHÂN (KHÔNG PREVIEW - CẬP NHẬT QUA POPUP)  */}
      {/* ================================================================= */}
      <div className="w-full bg-white p-5 sm:p-6 rounded-xl border border-[#e5e7eb] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#ebf3ff] text-[#003087] flex items-center justify-center shrink-0 border border-[#bfdbfe]">
              <svg className="w-5 h-5 text-[#003087]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div>
              <h3 className="text-base font-bold text-[#1f2937]">
                CV Cá nhân
              </h3>
              <p className="text-xs text-[#4b5563]">
                Cập nhật thông tin cá nhân, học vấn, kỹ năng chuyên môn, dự án cá nhân và link repo GitHub.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenCvModal}
            className="px-4 py-2 bg-[#003087] hover:bg-[#002266] text-white rounded-xl text-xs sm:text-sm font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <span>{basicCv ? 'Cập nhật CV cá nhân' : '+ Tạo CV cá nhân'}</span>
          </button>
        </div>

        {cvSavedToast && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            {cvSavedToast}
          </div>
        )}

        {basicCv ? (
          <div className="rounded-2xl border border-[#cbd5e1] bg-[#f8fafc] overflow-hidden">
            {/* Header CV đơn giản */}
            <div className="p-4 sm:p-5 bg-white border-b border-[#e5e7eb] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-[17px] font-extrabold text-[#003087] leading-tight">
                  {basicCv.fullName}
                </h4>
                {basicCv.targetPosition && (
                  <div className="text-[13px] font-bold text-[#1f2937] mt-0.5">
                    {basicCv.targetPosition}
                  </div>
                )}
                <div className="text-xs text-[#4b5563] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {basicCv.email && <span>Email: <strong className="text-[#1f2937]">{basicCv.email}</strong></span>}
                  {basicCv.phone && <span>SĐT: <strong className="text-[#1f2937]">{basicCv.phone}</strong></span>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {basicCv.githubUrl && (
                  <a
                    href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(basicCv.githubUrl) : basicCv.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-xs font-bold"
                  >
                    Repo GitHub ↗
                  </a>
                )}
                {(basicCv.cvDriveLink || cvLink) && (
                  <a
                    href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(basicCv.cvDriveLink || cvLink) : (basicCv.cvDriveLink || cvLink)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-[#003087] hover:bg-[#002266] text-white text-xs font-bold"
                  >
                    Link CV Drive ↗
                  </a>
                )}
              </div>
            </div>

            {/* Nội dung Form CV đơn giản */}
            <div className="p-4 sm:p-5 space-y-3.5 text-xs">
              {basicCv.education && (
                <div className="bg-white p-3.5 rounded-xl border border-[#e5e7eb]">
                  <div className="font-bold text-[#003087] uppercase text-[11px] mb-1">Học vấn</div>
                  <div className="text-[#1f2937] font-medium whitespace-pre-line leading-relaxed">{basicCv.education}</div>
                </div>
              )}
              {basicCv.skills && (
                <div className="bg-white p-3.5 rounded-xl border border-[#e5e7eb]">
                  <div className="font-bold text-[#003087] uppercase text-[11px] mb-1">Kỹ năng chuyên môn</div>
                  <div className="text-[#1f2937] whitespace-pre-line leading-relaxed">{basicCv.skills}</div>
                </div>
              )}
              {(Array.isArray(basicCv.projectsList) && basicCv.projectsList.length > 0) ? (
                <div className="bg-white p-3.5 rounded-xl border border-[#e5e7eb] space-y-2.5">
                  <div className="font-bold text-[#003087] uppercase text-[11px]">
                    Dự án cá nhân ({basicCv.projectsList.length})
                  </div>
                  <div className="space-y-2.5">
                    {basicCv.projectsList.map((proj, pIdx) => (
                      <div key={proj.id || pIdx} className="p-3 rounded-lg bg-[#f8fafc] border border-[#e5e7eb] space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-[#1f2937] text-[12.5px]">
                            {proj.name || `Dự án ${pIdx + 1}`}
                            {proj.role ? <span className="font-semibold text-[#4b5563]"> · {proj.role}</span> : ''}
                          </div>
                          {proj.repoUrl && (
                            <a
                              href={window.ApiClient?.sanitizeExternalUrl ? window.ApiClient.sanitizeExternalUrl(proj.repoUrl) : proj.repoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-0.5 rounded bg-white border border-[#003087] text-[#003087] hover:bg-[#ebf3ff] text-[11px] font-bold"
                            >
                              Link Repo ↗
                            </a>
                          )}
                        </div>
                        {proj.tech && (
                          <div className="text-[11.5px] text-[#003087] font-semibold">Công nghệ: {proj.tech}</div>
                        )}
                        {proj.description && (
                          <div className="text-[#4b5563] whitespace-pre-line leading-relaxed">{proj.description}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : basicCv.projects ? (
                <div className="bg-white p-3.5 rounded-xl border border-[#e5e7eb]">
                  <div className="font-bold text-[#003087] uppercase text-[11px] mb-1">Dự án cá nhân</div>
                  <div className="text-[#1f2937] whitespace-pre-line leading-relaxed">{basicCv.projects}</div>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="p-5 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-xs text-[#4b5563]">
            Bạn chưa cập nhật thông tin CV cá nhân. Nhấn nút <strong>"+ Tạo CV cá nhân"</strong> để điền thông tin.
          </div>
        )}
      </div>

      {/* MODAL POPUP: CẬP NHẬT CV CÁ NHÂN */}
      {isCvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl max-w-2xl w-full p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] pb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#003087]">Cập nhật CV Cá nhân</h3>
                <p className="text-xs text-[#4b5563]">Điền các thông tin cơ bản phục vụ ứng tuyển thực tập</p>
              </div>
              <button
                type="button"
                onClick={() => setIsCvModalOpen(false)}
                className="text-[#1f2937] hover:text-[#dc2626] font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveBasicCv} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                    Họ và tên <span className="text-[#dc2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={cvForm.fullName}
                    onChange={(e) => setCvForm({ ...cvForm, fullName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                    Vị trí ứng tuyển
                  </label>
                  <input
                    type="text"
                    value={cvForm.targetPosition}
                    onChange={(e) => setCvForm({ ...cvForm, targetPosition: e.target.value })}
                    placeholder="VD: Backend Intern / Frontend Intern"
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Email liên hệ</label>
                  <input
                    type="email"
                    value={cvForm.email}
                    onChange={(e) => setCvForm({ ...cvForm, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Số điện thoại</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={cvForm.phone}
                    onChange={(e) => setCvForm({ ...cvForm, phone: e.target.value })}
                    placeholder="09xxxxxxxx"
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Học vấn</label>
                <input
                  type="text"
                  value={cvForm.education}
                  onChange={(e) => setCvForm({ ...cvForm, education: e.target.value })}
                  placeholder="Trường, Ngành đào tạo, Lớp, GPA..."
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                  Kỹ năng chuyên môn <span className="text-[#dc2626]">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={cvForm.skills}
                  onChange={(e) => setCvForm({ ...cvForm, skills: e.target.value })}
                  placeholder="VD: JavaScript, TypeScript, React, Node.js, SQL, Git, Docker..."
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[12.5px] font-bold text-[#1f2937]">
                    Dự án cá nhân & Link Repo từng dự án
                  </label>
                  <button
                    type="button"
                    onClick={handleAddCvProject}
                    className="px-3 py-1 rounded-lg bg-[#ebf3ff] text-[#003087] border border-[#bfdbfe] hover:bg-[#dbeafe] text-xs font-bold cursor-pointer"
                  >
                    + Thêm dự án
                  </button>
                </div>

                <div className="space-y-3">
                  {(cvForm.projectsList || []).map((proj, idx) => (
                    <div key={proj.id || idx} className="p-3.5 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#003087]">Dự án #{idx + 1}</span>
                        {(cvForm.projectsList || []).length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveCvProject(proj.id)}
                            className="text-xs font-bold text-[#dc2626] hover:underline cursor-pointer"
                          >
                            Xóa dự án
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={proj.name}
                          onChange={(e) => handleUpdateCvProject(proj.id, 'name', e.target.value)}
                          placeholder="Tên dự án (VD: Website Quản lý Thực tập)"
                          className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1] bg-white text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                        />
                        <input
                          type="text"
                          value={proj.role}
                          onChange={(e) => handleUpdateCvProject(proj.id, 'role', e.target.value)}
                          placeholder="Vai trò (VD: Fullstack / Backend Dev)"
                          className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1] bg-white text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={proj.tech}
                          onChange={(e) => handleUpdateCvProject(proj.id, 'tech', e.target.value)}
                          placeholder="Công nghệ (VD: React, Node.js, Firebase)"
                          className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1] bg-white text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                        />
                        <input
                          type="url"
                          value={proj.repoUrl}
                          onChange={(e) => handleUpdateCvProject(proj.id, 'repoUrl', e.target.value)}
                          placeholder="Link Repo GitHub (https://github.com/...)"
                          className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1] bg-white text-xs font-mono text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={proj.description}
                        onChange={(e) => handleUpdateCvProject(proj.id, 'description', e.target.value)}
                        placeholder="Mô tả ngắn tính năng chính & kết quả đạt được..."
                        className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1] bg-white text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Link Google Drive CV (Tùy chọn)</label>
                <input
                  type="url"
                  value={cvForm.cvDriveLink}
                  onChange={(e) => setCvForm({ ...cvForm, cvDriveLink: e.target.value })}
                  placeholder="https://drive.google.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs font-mono text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setIsCvModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-[#1f2937] text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#003087] hover:bg-[#002266] text-white text-xs font-bold cursor-pointer"
                >
                  Lưu CV cá nhân
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Preview Minh Chứng Chứng Chỉ */}
      {previewCertModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl sm:max-w-4xl w-full p-4 sm:p-7 space-y-4 sm:space-y-5 max-h-[94dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b border-[#e5e7eb]  pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xl"></span>
                <div>
                  <h3 className="text-base font-bold text-[#1f2937] ">
                    Minh chứng: {previewCertModal.name}
                  </h3>
                  <p className="text-xs text-[#1f2937]">Mã sinh viên: {studentId}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCertModal(null)}
                className="text-[#1f2937] hover:text-[#1f2937]  p-1 text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-[#f8fafc]  border border-[#e5e7eb]  space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#1f2937]">Loại chứng chỉ:</span>
                  <span className="font-bold text-[#1f2937] ">{previewCertModal.type || 'Ngoại ngữ'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1f2937]">Điểm số đạt được:</span>
                  <span className="font-black text-[#003087] ">
                    {previewCertModal.score} {previewCertModal.level ? `(${previewCertModal.level})` : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1f2937]">Ngày thi:</span>
                  <span className="font-medium text-[#1f2937] ">{previewCertModal.examDate || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1f2937]">Ngày cấp:</span>
                  <span className="font-medium text-[#1f2937] ">{previewCertModal.issueDate || previewCertModal.examDate || '—'}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setPreviewCertModal(null)}
                className="px-4 py-2 bg-[#f8fafc] hover:bg-[#e5e7eb]  text-[#1f2937]  rounded-xl font-bold text-xs"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CHỈNH SỬA GPA (HỆ 10) CÓ CAM KẾT */}
      {isGpaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] pb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#003087]">Cập nhật điểm GPA (Hệ 10)</h3>
                <p className="text-xs text-[#4b5563]">Điểm trung bình tích lũy theo thang điểm 10 của Trường</p>
              </div>
              <button
                type="button"
                onClick={() => setIsGpaModalOpen(false)}
                className="text-[#1f2937] hover:text-[#dc2626] font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveGpa10} className="space-y-4">
              <div>
                <label className="block text-[13px] font-bold text-[#1f2937] mb-1.5">
                  Điểm ĐTBTL (Thang điểm 0.00 - 10.00) <span className="text-[#dc2626]">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  required
                  value={gpa10Input}
                  onChange={(e) => setGpa10Input(e.target.value)}
                  placeholder="Ví dụ: 8.25"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-sm font-mono font-bold text-[#003087] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] space-y-2.5">
                <p className="text-xs text-[#dc2626] font-bold leading-relaxed">
                  Cảnh báo: Sinh viên tự chịu hoàn toàn trách nhiệm trước Khoa và Nhà trường nếu thông tin điểm GPA khai báo không đúng sự thật.
                </p>
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={gpaCommitment}
                    onChange={(e) => setGpaCommitment(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#003087] cursor-pointer shrink-0"
                  />
                  <span className="text-xs font-semibold text-[#1f2937] leading-snug">
                    Tôi cam kết điểm GPA (Hệ 10) vừa nhập là chính xác và hoàn toàn chịu trách nhiệm nếu sai sự thật.
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setIsGpaModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-[#1f2937] text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={!gpaCommitment}
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white transition ${
                    gpaCommitment
                      ? 'bg-[#003087] hover:bg-[#002266] cursor-pointer'
                      : 'bg-slate-300 cursor-not-allowed'
                  }`}
                >
                  Lưu điểm GPA
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: THÊM / SỬA THÀNH TỰU & CHỨNG CHỈ BỔ TRỢ CÓ CAM KẾT */}
      {isAchievementModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#e5e7eb] shadow-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] pb-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#003087]">
                  {editingAchievementId ? 'Chỉnh sửa Thành tựu / Chứng chỉ' : 'Thêm Thành tựu / Chứng chỉ mới'}
                </h3>
                <p className="text-xs text-[#4b5563]">Thông tin giúp nổi bật hồ sơ khi xét duyệt thực tập</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAchievementModalOpen(false)}
                className="text-[#1f2937] hover:text-[#dc2626] font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAchievement} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Phân loại</label>
                  <select
                    value={achievementForm.category}
                    onChange={(e) => setAchievementForm({ ...achievementForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs font-semibold text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                  >
                    <option value="Giải thưởng / Cuộc thi">Giải thưởng / Cuộc thi</option>
                    <option value="Chứng chỉ chuyên môn">Chứng chỉ chuyên môn</option>
                    <option value="Học bổng">Học bổng</option>
                    <option value="Nghiên cứu khoa học">Nghiên cứu khoa học</option>
                    <option value="Hoạt động nổi bật">Hoạt động nổi bật</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Năm đạt được</label>
                  <input
                    type="text"
                    value={achievementForm.year}
                    onChange={(e) => setAchievementForm({ ...achievementForm, year: e.target.value })}
                    placeholder="2026"
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">
                  Tên thành tựu / Chứng chỉ <span className="text-[#dc2626]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={achievementForm.title}
                  onChange={(e) => setAchievementForm({ ...achievementForm, title: e.target.value })}
                  placeholder="VD: Giải Nhì Hackathon TDTU / AWS Cloud Practitioner"
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Đơn vị cấp / Tổ chức</label>
                <input
                  type="text"
                  value={achievementForm.issuer}
                  onChange={(e) => setAchievementForm({ ...achievementForm, issuer: e.target.value })}
                  placeholder="VD: ĐH Tôn Đức Thắng / Amazon Web Services / Coursera"
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Link minh chứng (Google Drive / URL)</label>
                <input
                  type="url"
                  value={achievementForm.proofLink}
                  onChange={(e) => setAchievementForm({ ...achievementForm, proofLink: e.target.value })}
                  placeholder="https://drive.google.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs font-mono text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-bold text-[#1f2937] mb-1">Mô tả ngắn</label>
                <textarea
                  rows={2}
                  value={achievementForm.description}
                  onChange={(e) => setAchievementForm({ ...achievementForm, description: e.target.value })}
                  placeholder="Mô tả vai trò hoặc kết quả nổi bật đạt được..."
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] text-xs text-[#1f2937] outline-none focus:ring-2 focus:ring-[#003087]"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] space-y-2">
                <p className="text-xs text-[#dc2626] font-bold leading-relaxed">
                  Cảnh báo: Sinh viên tự chịu trách nhiệm hoàn toàn nếu thông tin thành tựu hoặc minh chứng cung cấp không đúng sự thật.
                </p>
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={achievementCommitment}
                    onChange={(e) => setAchievementCommitment(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#003087] cursor-pointer shrink-0"
                  />
                  <span className="text-xs font-semibold text-[#1f2937] leading-snug">
                    Tôi cam kết thông tin thành tựu / chứng chỉ trên là đúng sự thật và tự chịu trách nhiệm trước Khoa/Nhà trường.
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setIsAchievementModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-[#1f2937] text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={!achievementCommitment}
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white transition ${
                    achievementCommitment
                      ? 'bg-[#003087] hover:bg-[#002266] cursor-pointer'
                      : 'bg-slate-300 cursor-not-allowed'
                  }`}
                >
                  {editingAchievementId ? 'Cập nhật thành tựu' : 'Lưu thành tựu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Footer Branding */}
      <div className="text-[10px] text-[#1f2937]  text-center pt-4">
        © Khoa Công nghệ Thông tin · Trường Đại học Tôn Đức Thắng
      </div>

    </div>
  );
};

window.ProfilePage = ProfilePage;
