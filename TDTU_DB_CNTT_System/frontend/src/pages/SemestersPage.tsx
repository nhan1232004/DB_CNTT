// SemestersPage.jsx - Quản lý Học kỳ & Hạn chót Học vụ Component
// Chức năng 9 theo Ma trận Phân quyền Nguyên tố (Thầy Phúc: 2310, Giảng viên: 22, SV ngoài kỳ: 22, SV trong kỳ: 1)

const SemestersPage = ({ currentUser, activeSemester, onSemesterChange, onNavigateTab }) => {
  const roleKey = window.PrimeRbac?.getUserRoleKey?.(currentUser) || 'thay_phuc';
  const mask = window.PrimeRbac?.getFeatureMask?.(currentUser, 'semesters') || 2310;

  const canRead = window.PrimeRbac?.hasPrimePermission(mask, 2);
  const canCreate = window.PrimeRbac?.hasPrimePermission(mask, 3);
  const canUpdate = window.PrimeRbac?.hasPrimePermission(mask, 5);
  const canDelete = window.PrimeRbac?.hasPrimePermission(mask, 7);
  const canScopeAll = window.PrimeRbac?.hasPrimePermission(mask, 11);

  // Chuẩn hóa định dạng ngày DD-MM-YYYY dễ nhìn theo yêu cầu
  const formatDateVN = (dateStr) => {
    if (!dateStr) return '—';
    const parts = String(dateStr).trim().split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return dateStr;
  };

  // Tính số ngày còn lại động theo hạn chót tùy chỉnh
  const getRemainingInfo = (dateStr) => {
    if (window.ApiClient?.calculateDaysRemaining) {
      return window.ApiClient.calculateDaysRemaining(dateStr);
    }
    if (!dateStr) return { days: 0, label: 'Chưa đặt hạn', badgeText: 'Hạn chót: Chưa đặt', isExpired: false, isToday: false };
    const parts = String(dateStr).trim().split('T')[0].split('-').map(Number);
    const target = parts.length === 3 && parts[0] > 1900
      ? new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0)
      : new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > 0) return { days: diffDays, label: `Còn ${diffDays} ngày`, badgeText: `Hạn chót: Còn ${diffDays} ngày`, isExpired: false, isToday: false };
    if (diffDays === 0) return { days: 0, label: 'Hôm nay', badgeText: 'Hạn chót: Hôm nay', isExpired: false, isToday: true };
    return { days: diffDays, label: `Quá hạn ${Math.abs(diffDays)} ngày`, badgeText: `Đã kết thúc kỳ (Quá hạn ${Math.abs(diffDays)} ngày)`, isExpired: true, isToday: false };
  };

  // Helper tính số lượng và chỉ số thực tế cho từng học kỳ (chính xác 100%, không số liệu ảo 82/91)
  const getSemesterMetrics = React.useCallback((semId) => {
    if (window.ApiClient?.getSemesterMetricsSync) {
      return window.ApiClient.getSemesterMetricsSync(semId);
    }
    try {
      if (localStorage.getItem(`tdtu_students_cleared_empty_${semId}`) === 'true') {
        return { totalStudents: 0, enrolledCourses: [], known: true };
      }
      const raw = localStorage.getItem(`tdtu_imported_students_${semId}`) || (semId === 'hk1_2026_2027' ? localStorage.getItem('tdtu_live_students_clean') : null);
      if (raw !== null) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return { totalStudents: arr.length, enrolledCourses: [], known: true };
      }
    } catch {}
    return { totalStudents: 0, enrolledCourses: [], known: false };
  }, []);

  const getSemesterStudentCount = React.useCallback((semId) => {
    return getSemesterMetrics(semId).totalStudents;
  }, [getSemesterMetrics]);

  // Danh sách các học kỳ trong hệ thống
  const [semestersList, setSemestersList] = React.useState(() => {
    let list = window.ApiClient?.getSemesters ? window.ApiClient.getSemesters() : [];
    if (!Array.isArray(list) || list.length === 0) {
      list = [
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
          declarationDeadline: '2026-09-30',
          certDeadline: '2026-10-15',
          reviewDeadline: '2026-10-20',
          reportDeadline: '2027-01-05',
          regulationNote: '',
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
    }

    const delIds = new Set(window.ApiClient?.getDeletedSemesterIds ? window.ApiClient.getDeletedSemesterIds() : []);
    const filteredList = list.filter(s => s && s.id && !delIds.has(String(s.id)));

    // Đồng bộ số lượng sinh viên & học phần từ danh sách thực tế (không ghi đè số ảo)
    const cleaned = filteredList.map(s => {
      const m = getSemesterMetrics(s.id);
      if (m.known) {
        return {
          ...s,
          totalStudents: m.totalStudents,
          enrolledCourses: m.enrolledCourses.length > 0 ? m.enrolledCourses : (s.enrolledCourses || [])
        };
      }
      return s;
    });

    try {
      if (window.ApiClient?.safeSetStorage) {
        window.ApiClient.safeSetStorage('tdtu_semesters_list', JSON.stringify(cleaned));
      } else {
        localStorage.setItem('tdtu_semesters_list', JSON.stringify(cleaned));
      }
    } catch {}
    return cleaned;
  });

  const [editingSemester, setEditingSemester] = React.useState(null);
  const [showCreateModal, setShowCreateModal] = React.useState(false);
  const [toastMessage, setToastMessage] = React.useState(null);

  React.useEffect(() => {
    const handleSemUpdate = () => {
      if (window.ApiClient?.getSemesters) {
        const list = window.ApiClient.getSemesters();
        if (Array.isArray(list) && list.length > 0) {
          setSemestersList(list.map(s => {
            const m = getSemesterMetrics(s.id);
            return m.known
              ? {
                  ...s,
                  totalStudents: m.totalStudents,
                  enrolledCourses: m.enrolledCourses.length > 0 ? m.enrolledCourses : (s.enrolledCourses || [])
                }
              : s;
          }));
        }
      }
    };
    window.addEventListener('tdtu_semesters_updated', handleSemUpdate);
    window.addEventListener('tdtu_deadlines_updated', handleSemUpdate);
    window.addEventListener('tdtu_data_updated', handleSemUpdate);
    window.addEventListener('tdtu_students_updated', handleSemUpdate);
    window.addEventListener('tdtu_semester_changed', handleSemUpdate);
    window.addEventListener('storage', handleSemUpdate);
    return () => {
      window.removeEventListener('tdtu_semesters_updated', handleSemUpdate);
      window.removeEventListener('tdtu_deadlines_updated', handleSemUpdate);
      window.removeEventListener('tdtu_data_updated', handleSemUpdate);
      window.removeEventListener('tdtu_students_updated', handleSemUpdate);
      window.removeEventListener('tdtu_semester_changed', handleSemUpdate);
      window.removeEventListener('storage', handleSemUpdate);
    };
  }, [getSemesterMetrics]);

  // Form tạo mới học kỳ
  const [newSemesterName, setNewSemesterName] = React.useState('');
  const [newAcademicYear, setNewAcademicYear] = React.useState('2026–2027');
  const [newDeclarationDeadline, setNewDeclarationDeadline] = React.useState('2026-11-30');
  const [newCertDeadline, setNewCertDeadline] = React.useState('2026-12-15');
  const [newReviewDeadline, setNewReviewDeadline] = React.useState('2026-12-25');
  const [newReportDeadline, setNewReportDeadline] = React.useState('2027-02-10');
  const [newSemesterEndDate, setNewSemesterEndDate] = React.useState('2027-02-28');
  const [newRegulationNote, setNewRegulationNote] = React.useState('');

  const saveSemesters = (list) => {
    const withRealCounts = list.map(s => {
      const m = getSemesterMetrics(s.id);
      return m.known
        ? {
            ...s,
            totalStudents: m.totalStudents,
            enrolledCourses: m.enrolledCourses.length > 0 ? m.enrolledCourses : (s.enrolledCourses || [])
          }
        : s;
    });
    setSemestersList(withRealCounts);
    if (window.ApiClient?.saveSemesters) {
      window.ApiClient.saveSemesters(withRealCounts);
    } else {
      try {
        localStorage.setItem('tdtu_semesters_list', JSON.stringify(withRealCounts));
        window.dispatchEvent(new CustomEvent('tdtu_semesters_updated', { detail: { list: withRealCounts, semesters: withRealCounts } }));
      } catch {}
    }
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Kích hoạt học kỳ hiện tại
  const handleActivate = (id) => {
    if (!canUpdate) return;
    const nowIso = new Date().toISOString();
    const updated = semestersList.map(s => ({
      ...s,
      isActive: s.id === id,
      ...(s.id === id ? { activatedAt: nowIso, updatedAt: nowIso } : {})
    }));
    saveSemesters(updated);
    if (window.ApiClient?.setActiveSemester) {
      window.ApiClient.setActiveSemester(id, { broadcast: true, userSelected: true });
    } else {
      try {
        localStorage.setItem('tdtu_active_semester', id);
      } catch {}
    }
    if (onSemesterChange) onSemesterChange(id);
    const target = updated.find(s => s.id === id);
    if (target && window.ApiClient?.saveSystemDeadlines) {
      window.ApiClient.saveSystemDeadlines(target);
    }
    window.dispatchEvent(new CustomEvent('tdtu_semester_changed', { detail: { semesterId: id, semester: target } }));
    window.dispatchEvent(new CustomEvent('tdtu_semesters_updated', { detail: updated }));
    if (target) {
      window.dispatchEvent(new CustomEvent('tdtu_deadlines_updated', { detail: target }));
    }
    showToast(`Đã kích hoạt học kỳ "${target?.name || id}" thành công!`);
  };

  // Xóa học kỳ
  const handleDelete = (id) => {
    if (!canDelete) {
      alert('Bạn không có quyền xóa học kỳ (Yêu cầu quyền Delete 7)');
      return;
    }
    if (semestersList.find(s => s.id === id)?.isActive) {
      alert('Không thể xóa học kỳ đang hoạt động chính thức!');
      return;
    }
    if (!confirm('Bạn có chắc chắn muốn xóa học kỳ này?')) return;
    if (window.ApiClient?.deleteSemester) {
      window.ApiClient.deleteSemester(id);
    } else {
      const updated = semestersList.filter(s => s.id !== id);
      saveSemesters(updated);
    }
    setSemestersList(prev => prev.filter(s => s.id !== id));

    try {
      const curActive = localStorage.getItem('tdtu_active_semester');
      if (curActive === id) {
        localStorage.setItem('tdtu_active_semester', 'hk1_2026_2027');
        if (onSemesterChange) onSemesterChange('hk1_2026_2027');
        window.dispatchEvent(new CustomEvent('tdtu_semester_changed', { detail: { semesterId: 'hk1_2026_2027' } }));
      }
    } catch {}

    showToast('✓ Đã xóa học kỳ thành công.');
  };

  // Lưu chỉnh sửa học kỳ
  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!canUpdate) return;
    const stampedSem = { ...editingSemester, updatedAt: new Date().toISOString() };
    const updated = semestersList.map(s => s.id === stampedSem.id ? stampedSem : s);
    saveSemesters(updated);
    // Luôn đồng bộ hạn chót của học kỳ vừa chỉnh sửa sang hệ thống Deadlines và thanh điều hướng
    if (window.ApiClient?.saveSystemDeadlines) {
      window.ApiClient.saveSystemDeadlines(stampedSem);
    }
    window.dispatchEvent(new CustomEvent('tdtu_semesters_updated', { detail: { list: updated, semesters: updated } }));
    window.dispatchEvent(new CustomEvent('tdtu_deadlines_updated', { detail: stampedSem }));
    window.dispatchEvent(new CustomEvent('tdtu_semester_deadline_updated', { detail: stampedSem }));
    if (stampedSem.isActive || stampedSem.id === activeSemester) {
      window.dispatchEvent(new CustomEvent('tdtu_semester_changed', { detail: { semesterId: stampedSem.id, semester: stampedSem } }));
    }
    const rem = getRemainingInfo(stampedSem.declarationDeadline);
    setEditingSemester(null);
    showToast(`✓ Đã cập nhật hạn chót "${stampedSem.name}" (${rem.label})!`);
  };

  // Tạo mới học kỳ
  const handleCreateSemester = (e) => {
    e.preventDefault();
    if (!canCreate) {
      alert('Bạn không có quyền tạo mới học kỳ (Yêu cầu quyền Create 3)');
      return;
    }
    if (!newSemesterName.trim()) {
      alert('Vui lòng nhập tên học kỳ!');
      return;
    }
    const newId = 'hk_' + Date.now();
    const newSem = {
      id: newId,
      name: newSemesterName.trim(),
      academicYear: newAcademicYear,
      isActive: false,
      declarationDeadline: newDeclarationDeadline,
      certDeadline: newCertDeadline,
      reviewDeadline: newReviewDeadline,
      reportDeadline: newReportDeadline,
      semesterEndDate: newSemesterEndDate,
      regulationNote: newRegulationNote.trim(),
      totalStudents: 0,
      enrolledCourses: ['Kiến tập công nghiệp (KTCN)', 'Tập sự nghề nghiệp (TSNN)']
    };
    const updated = [newSem, ...semestersList];
    saveSemesters(updated);
    if (window.ApiClient?.saveSystemDeadlines) {
      window.ApiClient.saveSystemDeadlines(newSem);
    }
    setShowCreateModal(false);
    setNewSemesterName('');
    showToast(` Đã tạo thành công học kỳ "${newSem.name}"!`);
  };

  if (!canRead) {
    return (
      <div className="max-w-4xl mx-auto p-8 text-center bg-white  rounded-xl border border-[#fecaca]  my-8">
        <div className="text-4xl mb-3"></div>
        <h2 className="text-xl font-bold text-[#dc2626] ">Không có quyền truy cập chức năng</h2>
        <p className="text-sm text-[#1f2937] mt-2">
          Chức năng "Quản lý học kỳ" có mã quyền 1 đối với vai trò của bạn.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 w-full pb-12 animate-fadeIn">
      
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-20 left-3 right-3 sm:left-auto sm:right-6 z-50 px-4 py-3 bg-[#003087] text-white text-[13.5px] sm:text-[14px] font-bold rounded-xl shadow-lg flex items-center gap-2">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-[#1f2937]">
            Quản lý học kỳ
          </h1>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="w-full sm:w-auto px-5 py-2.5 bg-[#003087] hover:bg-[#002266] text-white rounded-xl text-[14px] sm:text-[14.5px] font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <span>+ Tạo Học kỳ Mới</span>
          </button>
        )}
      </div>

      {/* Semesters Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {semestersList.map(sem => {
          return (
            <div
              key={sem.id}
              className={`p-5 rounded-xl border transition shadow-xs flex flex-col justify-between ${
                sem.isActive
                  ? 'bg-gradient-to-b from-blue-50/50 to-white   border-blue-400  shadow-md ring-2 ring-blue-500/20'
                  : 'bg-white  border-[#e5e7eb] '
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <div className="text-[13px] font-bold text-[#4b5563] uppercase tracking-wider">
                      Năm học {sem.academicYear}
                    </div>
                    <h3 className="text-[18px] font-bold text-[#1f2937] mt-1">
                      {sem.name}
                    </h3>
                  </div>
                  {sem.isActive ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[13px] font-bold bg-[#ebf3ff]  text-[#003087]  border border-[#bfdbfe]">
                      ● Đang Kích Hoạt
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#f8fafc]  text-[#1f2937]">
                      Lưu trữ
                    </span>
                  )}
                </div>

                {/* Deadlines Timeline Preview (Format DD-MM-YYYY chuẩn học vụ + Số ngày còn lại động) */}
                {(() => {
                  const declRem = getRemainingInfo(sem.declarationDeadline);
                  const certRem = getRemainingInfo(sem.certDeadline);
                  const revRem = getRemainingInfo(sem.reviewDeadline);
                  const repRem = getRemainingInfo(sem.reportDeadline);
                  return (
                    <div className="space-y-2 py-3 border-y border-[#e5e7eb] text-[14px]">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 mb-1 border-b border-dashed border-[#e5e7eb]">
                        <span className="text-[12.5px] font-bold text-[#4b5563]">Thời gian còn lại của kỳ:</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[12px] font-bold border ${
                          declRem.isExpired
                            ? 'bg-[#f8fafc] text-[#4b5563] border-[#e5e7eb]'
                            : 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]'
                        }`}>
                          {declRem.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-[#1f2937]">1. Hạn khai báo DN:</span>
                        <div className="flex items-center gap-1.5">
                          <strong className="font-mono text-[#1f2937]">{formatDateVN(sem.declarationDeadline)}</strong>
                          <span className="text-[11.5px] font-semibold text-[#003087]">({declRem.label})</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-[#1f2937]">2. Hạn nộp chứng chỉ:</span>
                        <div className="flex items-center gap-1.5">
                          <strong className="font-mono text-[#1f2937]">{formatDateVN(sem.certDeadline)}</strong>
                          <span className="text-[11.5px] text-[#4b5563]">({certRem.label})</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-[#1f2937]">3. Hạn GV thẩm định:</span>
                        <div className="flex items-center gap-1.5">
                          <strong className="font-mono text-[#1f2937]">{formatDateVN(sem.reviewDeadline)}</strong>
                          <span className="text-[11.5px] text-[#4b5563]">({revRem.label})</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-[#1f2937]">4. Hạn nộp Báo cáo:</span>
                        <div className="flex items-center gap-1.5">
                          <strong className="font-mono text-[#1f2937]">{formatDateVN(sem.reportDeadline)}</strong>
                          <span className="text-[11.5px] text-[#4b5563]">({repRem.label})</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {sem.regulationNote ? (
                  <div className="text-[11px] text-[#1f2937] mt-3 italic line-clamp-2">
                    "{sem.regulationNote}"
                  </div>
                ) : null}
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between pt-4 mt-4 border-t border-[#e5e7eb] ">
                <div className="text-[11px] font-bold text-[#1f2937]">
                  {sem.totalStudents > 0 ? `${sem.totalStudents} sinh viên` : '0 sinh viên (Chưa có danh sách)'}
                </div>

                <div className="flex items-center gap-2">
                  {canUpdate && !sem.isActive && (
                    <button
                      type="button"
                      onClick={() => handleActivate(sem.id)}
                      className="px-2.5 py-1 text-[14px] font-bold text-[#003087]  hover:underline cursor-pointer"
                    >
                      Kích hoạt
                    </button>
                  )}
                  {canUpdate && (
                    <button
                      type="button"
                      onClick={() => setEditingSemester({ ...sem })}
                      className="px-2.5 py-1 bg-[#f8fafc] hover:bg-[#e5e7eb]  text-[#1f2937]  rounded-lg text-[14px] font-bold transition cursor-pointer"
                    >
                      Sửa
                    </button>
                  )}
                  {canDelete && !sem.isActive && (
                    <button
                      type="button"
                      onClick={() => handleDelete(sem.id)}
                      className="px-2.5 py-1 text-[#dc2626] bg-[#fef2f2] hover:bg-[#fee2e2] rounded-lg text-[13px] font-bold cursor-pointer transition border border-[#fecaca]"
                      title="Xóa học kỳ"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Chỉnh sửa Học kỳ */}
      {editingSemester && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-fadeIn">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#e5e7eb] p-4 sm:p-7 space-y-4 sm:space-y-5 max-h-[94dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] pb-3">
              <h3 className="font-black text-sm text-[#1f2937] uppercase">
                Chỉnh sửa Học kỳ & Thời hạn
              </h3>
              <button
                type="button"
                onClick={() => setEditingSemester(null)}
                className="text-[#1f2937] hover:text-[#dc2626] text-base cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-[14px]">
              <div>
                <label className="block font-bold text-[#1f2937] mb-1">
                  Tên học kỳ:
                </label>
                <input
                  type="text"
                  value={editingSemester.name}
                  onChange={e => setEditingSemester({ ...editingSemester, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-bold outline-none text-[#1f2937]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#1f2937] mb-1">
                    <span>1. Hạn khai báo DN (Hạn chót kỳ):</span>
                    <span className="text-[12px] font-bold text-[#dc2626] bg-[#fef2f2] px-2 py-0.5 rounded-full border border-[#fecaca]">
                      {getRemainingInfo(editingSemester.declarationDeadline).label}
                    </span>
                  </label>
                  <input
                    type="date"
                    value={editingSemester.declarationDeadline}
                    onChange={e => setEditingSemester({ ...editingSemester, declarationDeadline: e.target.value })}
                    className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                    required
                  />
                </div>
                <div>
                  <label className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#1f2937] mb-1">
                    <span>2. Hạn nộp chứng chỉ:</span>
                    <span className="text-[11.5px] font-semibold text-[#003087]">
                      {getRemainingInfo(editingSemester.certDeadline).label}
                    </span>
                  </label>
                  <input
                    type="date"
                    value={editingSemester.certDeadline}
                    onChange={e => setEditingSemester({ ...editingSemester, certDeadline: e.target.value })}
                    className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#1f2937] mb-1">
                    <span>3. Hạn GV thẩm định:</span>
                    <span className="text-[11.5px] font-semibold text-[#003087]">
                      {getRemainingInfo(editingSemester.reviewDeadline).label}
                    </span>
                  </label>
                  <input
                    type="date"
                    value={editingSemester.reviewDeadline}
                    onChange={e => setEditingSemester({ ...editingSemester, reviewDeadline: e.target.value })}
                    className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                    required
                  />
                </div>
                <div>
                  <label className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#1f2937] mb-1">
                    <span>4. Hạn nộp Báo cáo:</span>
                    <span className="text-[11.5px] font-semibold text-[#003087]">
                      {getRemainingInfo(editingSemester.reportDeadline).label}
                    </span>
                  </label>
                  <input
                    type="date"
                    value={editingSemester.reportDeadline}
                    onChange={e => setEditingSemester({ ...editingSemester, reportDeadline: e.target.value })}
                    className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#1f2937] mb-1">
                  <span>5. Thời gian kết thúc học kỳ (Đếm ngược trên Header):</span>
                  <span className="text-[11.5px] font-semibold text-[#dc2626]">
                    {getRemainingInfo(editingSemester.semesterEndDate || editingSemester.reportDeadline).label}
                  </span>
                </label>
                <input
                  type="date"
                  value={editingSemester.semesterEndDate || editingSemester.reportDeadline || ''}
                  onChange={e => setEditingSemester({ ...editingSemester, semesterEndDate: e.target.value })}
                  className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-[#1f2937]  mb-1">
                  Ghi chú quy chế học vụ:
                </label>
                <textarea
                  value={editingSemester.regulationNote}
                  onChange={e => setEditingSemester({ ...editingSemester, regulationNote: e.target.value })}
                  rows="3"
                  className="w-full px-3 py-2 bg-[#f8fafc]  border border-[#e5e7eb]  rounded-xl outline-none text-[#1f2937] "
                ></textarea>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setEditingSemester(null)}
                  className="w-full sm:w-auto px-4 py-2 border border-[#e5e7eb] rounded-xl font-semibold hover:bg-[#f8fafc] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2 bg-[#003087] hover:bg-blue-800 text-white rounded-xl font-bold shadow-xs cursor-pointer"
                >
                  Lưu thay đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tạo Mới Học Kỳ */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-fadeIn">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-[#e5e7eb] p-4 sm:p-7 space-y-4 sm:space-y-5 max-h-[94dvh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] pb-3">
              <h3 className="font-black text-sm text-[#1f2937] uppercase">
                Tạo Học kỳ Mới
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-[#1f2937] hover:text-[#dc2626] text-base cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSemester} className="space-y-3.5 text-[14px]">
              <div>
                <label className="block font-bold text-[#1f2937] mb-1">
                  Tên học kỳ * (VD: Học kỳ 2 / 2026–2027):
                </label>
                <input
                  type="text"
                  value={newSemesterName}
                  onChange={e => setNewSemesterName(e.target.value)}
                  placeholder="Học kỳ 2 / 2026–2027"
                  className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-bold outline-none text-[#1f2937]"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-[#1f2937] mb-1">
                  Năm học:
                </label>
                <input
                  type="text"
                  value={newAcademicYear}
                  onChange={e => setNewAcademicYear(e.target.value)}
                  className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#1f2937] mb-1">
                    <span>Hạn khai báo DN (Hạn chót kỳ):</span>
                    <span className="text-[12px] font-bold text-[#dc2626] bg-[#fef2f2] px-2 py-0.5 rounded-full border border-[#fecaca]">
                      {getRemainingInfo(newDeclarationDeadline).label}
                    </span>
                  </label>
                  <input
                    type="date"
                    value={newDeclarationDeadline}
                    onChange={e => setNewDeclarationDeadline(e.target.value)}
                    className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                    required
                  />
                </div>
                <div>
                  <label className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#1f2937] mb-1">
                    <span>Hạn nộp chứng chỉ:</span>
                    <span className="text-[11.5px] font-semibold text-[#003087]">
                      {getRemainingInfo(newCertDeadline).label}
                    </span>
                  </label>
                  <input
                    type="date"
                    value={newCertDeadline}
                    onChange={e => setNewCertDeadline(e.target.value)}
                    className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#1f2937]  mb-1">
                    Hạn GV thẩm định:
                  </label>
                  <input
                    type="date"
                    value={newReviewDeadline}
                    onChange={e => setNewReviewDeadline(e.target.value)}
                    className="w-full px-3 py-2 bg-[#f8fafc]  border border-[#e5e7eb]  rounded-xl font-mono outline-none text-[#1f2937] "
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1f2937]  mb-1">
                    Hạn nộp Báo cáo:
                  </label>
                  <input
                    type="date"
                    value={newReportDeadline}
                    onChange={e => setNewReportDeadline(e.target.value)}
                    className="w-full px-3 py-2 bg-[#f8fafc]  border border-[#e5e7eb]  rounded-xl font-mono outline-none text-[#1f2937] "
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#1f2937] mb-1">
                  Thời gian kết thúc học kỳ (Đếm ngược trên Header):
                </label>
                <input
                  type="date"
                  value={newSemesterEndDate}
                  onChange={e => setNewSemesterEndDate(e.target.value)}
                  className="w-full px-3 py-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl font-mono outline-none text-[#1f2937]"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-[#1f2937]  mb-1">
                  Ghi chú quy chế học vụ:
                </label>
                <textarea
                  value={newRegulationNote}
                  onChange={e => setNewRegulationNote(e.target.value)}
                  rows="3"
                  placeholder="Ghi chú quy định, điều kiện hoặc lưu ý..."
                  className="w-full px-3 py-2 bg-[#f8fafc]  border border-[#e5e7eb]  rounded-xl outline-none text-[#1f2937] "
                ></textarea>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-[#e5e7eb]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="w-full sm:w-auto px-4 py-2 border border-[#e5e7eb] rounded-xl font-semibold hover:bg-[#f8fafc] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2 bg-[#003087] hover:bg-blue-800 text-white rounded-xl font-bold shadow-xs cursor-pointer"
                >
                  Tạo Học kỳ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};

window.SemestersPage = SemestersPage;
