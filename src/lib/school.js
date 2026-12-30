import { supabase } from "./supabaseClient";

/**
 * Teacher mode is scoped to a school. A user's school comes from their row in
 * school_members (role: teacher | coordinator | school_admin | super_admin).
 * The teacher who creates a school becomes its school_admin, so they can
 * immediately build the hierarchy and invite others.
 */

/** The school this user belongs to, or null if they haven't set one up yet. */
export async function fetchMySchool(userId) {
  const { data, error } = await supabase
    .from("school_members")
    .select("role, division_id, grade_id, schools(id, name, correction_types, test_types)")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.schools) return null;
  return {
    id: data.schools.id, name: data.schools.name, role: data.role, divisionId: data.division_id, gradeId: data.grade_id,
    correctionTypes: data.schools.correction_types || [], testTypes: data.schools.test_types || [],
  };
}

/** Updates the school's uniform preset lists (correction type / exam type) - any member can edit these. */
export async function updateSchoolTypeLists(schoolId, patch) {
  const dbPatch = {};
  if (patch.correctionTypes) dbPatch.correction_types = patch.correctionTypes;
  if (patch.testTypes) dbPatch.test_types = patch.testTypes;
  const { error } = await supabase.from("schools").update(dbPatch).eq("id", schoolId);
  if (error) throw error;
}

/**
 * First-time setup: creates the school, makes the founder its school_admin, and
 * attaches any classes they already had (from before school scoping existed).
 * New classes pick up the school automatically via a database trigger.
 */
export async function createSchoolAndJoin(userId, name) {
  const clean = (name || "").trim();
  if (!clean) throw new Error("Enter your school's name");

  const { data: school, error } = await supabase
    .from("schools").insert({ name: clean, created_by: userId }).select().single();
  if (error) throw error;

  const { error: memberErr } = await supabase
    .from("school_members").insert({ school_id: school.id, user_id: userId, role: "school_admin" });
  if (memberErr) throw memberErr;

  const { error: classErr } = await supabase
    .from("classes").update({ school_id: school.id }).eq("user_id", userId).is("school_id", null);
  if (classErr) throw classErr;

  return {
    id: school.id, name: school.name, role: "school_admin", divisionId: null,
    correctionTypes: school.correction_types || [], testTypes: school.test_types || [],
  };
}

/** Joins an existing school with an invite code from its admin. */
export async function redeemInvite(code) {
  const clean = (code || "").trim();
  if (!clean) throw new Error("Enter your invite code");
  const { data, error } = await supabase.rpc("redeem_school_invite", { invite_code: clean });
  if (error) throw new Error(error.message || "That code didn't work");
  const row = data?.[0];
  if (!row) throw new Error("That code didn't work");
  return { id: row.school_id, name: row.school_name, role: row.role, divisionId: null };
}

/* ---------- hierarchy (divisions) ---------- */

export async function fetchDivisions(schoolId) {
  const { data, error } = await supabase.from("divisions").select("*").eq("school_id", schoolId).order("position");
  if (error) throw error;
  return data || [];
}
export async function createDivision(schoolId, parentId, name, position) {
  const { data, error } = await supabase.from("divisions")
    .insert({ school_id: schoolId, parent_id: parentId || null, name, position }).select().single();
  if (error) throw error;
  return data;
}
export async function renameDivision(id, name) {
  const { error } = await supabase.from("divisions").update({ name }).eq("id", id);
  if (error) throw error;
}
export async function deleteDivision(id) {
  const { error } = await supabase.from("divisions").delete().eq("id", id);
  if (error) throw error;
}
export async function setClassDivision(classId, divisionId) {
  const { error } = await supabase.from("classes").update({ division_id: divisionId || null }).eq("id", classId);
  if (error) throw error;
}

/* ---------- school roster + invites (school_admin only) ---------- */

export async function fetchSchoolMembers(schoolId) {
  const { data, error } = await supabase.from("school_members")
    .select("*, profiles(email, full_name, subjects_taught)").eq("school_id", schoolId).order("created_at");
  if (error) throw error;
  return data || [];
}
export async function updateMemberRole(memberId, role, gradeId) {
  const { error } = await supabase.from("school_members").update({ role, grade_id: role === "coordinator" ? (gradeId || null) : null }).eq("id", memberId);
  if (error) throw error;
}
/** Sets a person's display name - an admin can do this for anyone in their school, or a person for themself. */
export async function updateProfileName(userId, fullName) {
  const { error } = await supabase.from("profiles").update({ full_name: fullName.trim() || null }).eq("id", userId);
  if (error) throw error;
}
export async function fetchMyProfile(userId) {
  const { data, error } = await supabase.from("profiles").select("full_name, subjects_taught, email").eq("id", userId).maybeSingle();
  if (error) throw error;
  return data;
}
/** Self-service profile update - name and the subjects a teacher declares they teach
 *  (shown to the admin in People, so they know what to assign before classes exist yet). */
export async function updateMyProfile(userId, patch) {
  const dbPatch = {};
  if ("fullName" in patch) dbPatch.full_name = patch.fullName.trim() || null;
  if ("subjectsTaught" in patch) dbPatch.subjects_taught = patch.subjectsTaught.trim() || null;
  const { error } = await supabase.from("profiles").update(dbPatch).eq("id", userId);
  if (error) throw error;
}
export async function removeMember(memberId) {
  const { error } = await supabase.from("school_members").delete().eq("id", memberId);
  if (error) throw error;
}

function generateInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I - easier to read aloud
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}
export async function createInvite(schoolId, createdBy, role, gradeId) {
  const { data, error } = await supabase.from("school_invites")
    .insert({ school_id: schoolId, code: generateInviteCode(), role, grade_id: role === "coordinator" ? (gradeId || null) : null, created_by: createdBy, max_uses: 1 })
    .select().single();
  if (error) throw error;
  return data;
}
export async function fetchInvites(schoolId) {
   const { data, error } = await supabase.from("school_invites").select("*, grades(name)")
    .eq("school_id", schoolId).order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}
export async function deleteInvite(id) {
  const { error } = await supabase.from("school_invites").delete().eq("id", id);
  if (error) throw error;
}

/* ---------- planner sign-off (coordinators + school_admin) ---------- */

/** Planner entries awaiting review, scoped to whatever this reviewer can see via RLS. */
export async function fetchPendingSignoffs(schoolId) {
  const { data, error } = await supabase.from("planner_entries")
    .select("*, classes(name, division_id)")
    .eq("signoff_status", "pending")
    .order("date", { ascending: false });
  if (error) throw error;
  return (data || []).filter((r) => r.classes); // RLS already scoped this to the reviewer's school/division
}
export async function submitForSignoff(id) {
  const { error } = await supabase.from("planner_entries").update({ signoff_status: "pending" }).eq("id", id);
  if (error) throw error;
}
export async function reviewSignoff(id, approve, note, reviewerId) {
  const { error } = await supabase.from("planner_entries").update({
    signoff_status: approve ? "approved" : "rejected", signoff_by: reviewerId,
    signoff_at: new Date().toISOString(), signoff_note: note || null,
  }).eq("id", id);
  if (error) throw error;
}


/* ---------- school structure: grades, sections, subjects ---------- */

export async function fetchStructure(schoolId) {
  const [g, s, sub, ss] = await Promise.all([
    supabase.from("grades").select("*").eq("school_id", schoolId),
    supabase.from("sections").select("*").eq("school_id", schoolId),
    supabase.from("subjects").select("*").eq("school_id", schoolId),
    supabase.from("section_subjects").select("*").eq("school_id", schoolId),
  ]);
  for (const r of [g, s, sub, ss]) if (r.error) throw r.error;
  return { grades: g.data || [], sections: s.data || [], subjects: sub.data || [], sectionSubjects: ss.data || [] };
}
export async function addGrade(schoolId, name) {
  const { error } = await supabase.from("grades").insert({ school_id: schoolId, name });
  if (error) throw error;
}
export async function deleteGrade(id) {
  const { error } = await supabase.from("grades").delete().eq("id", id);
  if (error) throw error;
}
export async function addSubject(schoolId, name) {
  const { error } = await supabase.from("subjects").insert({ school_id: schoolId, name });
  if (error) throw error;
}
export async function deleteSubject(id) {
  const { error } = await supabase.from("subjects").delete().eq("id", id);
  if (error) throw error;
}
/** Adds a section; if copyFromSectionId is given, the new section gets the same subjects. */
export async function addSection(schoolId, gradeId, name, copyFromSectionId) {
  const { data: sec, error } = await supabase.from("sections").insert({ school_id: schoolId, grade_id: gradeId, name }).select().single();
  if (error) throw error;
  if (copyFromSectionId) {
    const { data: rows, error: e2 } = await supabase.from("section_subjects").select("subject_id").eq("section_id", copyFromSectionId);
    if (e2) throw e2;
    if (rows?.length) {
      const { error: e3 } = await supabase.from("section_subjects").insert(rows.map((r) => ({ school_id: schoolId, section_id: sec.id, subject_id: r.subject_id })));
      if (e3) throw e3;
    }
  }
  return sec;
}
export async function deleteSection(id) {
  const { error } = await supabase.from("sections").delete().eq("id", id);
  if (error) throw error;
}
/** Turns one subject on or off for a list of sections at once. */
export async function setSubjectForSections(schoolId, sectionIds, subjectId, on) {
  if (!sectionIds.length) return;
  if (on) {
    const { error } = await supabase.from("section_subjects").upsert(
      sectionIds.map((id) => ({ school_id: schoolId, section_id: id, subject_id: subjectId })),
      { onConflict: "section_id,subject_id", ignoreDuplicates: true }
    );
    if (error) throw error;
  } else {
    const { error } = await supabase.from("section_subjects").delete().in("section_id", sectionIds).eq("subject_id", subjectId);
    if (error) throw error;
  }
}


/** Assign (or change) the teacher for one section + subject. Coordinator and above only. */
export async function assignTeacher(sectionId, subjectId, teacherId) {
  const { error } = await supabase.rpc("assign_class_teacher", { p_section_id: sectionId, p_subject_id: subjectId, p_teacher_id: teacherId });
  if (error) throw new Error(error.message);
}

/* ---------- planning incharge + grade plans ---------- */

export async function fetchIncharges(schoolId) {
  const { data, error } = await supabase.from("planning_incharges").select("*").eq("school_id", schoolId);
  if (error) throw error;
  return data || [];
}
export async function fetchMyIncharges(userId) {
  const { data, error } = await supabase.from("planning_incharges").select("*").eq("user_id", userId);
  if (error) throw error;
  return data || [];
}
export async function setIncharge(schoolId, gradeId, subjectId, userId) {
  const del = await supabase.from("planning_incharges").delete().eq("grade_id", gradeId).eq("subject_id", subjectId);
  if (del.error) throw del.error;
  const { error } = await supabase.from("planning_incharges").insert({ school_id: schoolId, grade_id: gradeId, subject_id: subjectId, user_id: userId });
  if (error) throw error;
}
export async function removeIncharge(gradeId, subjectId) {
  const { error } = await supabase.from("planning_incharges").delete().eq("grade_id", gradeId).eq("subject_id", subjectId);
  if (error) throw error;
}
export async function fetchGradePlan(gradeId, subjectId) {
  const { data, error } = await supabase.from("grade_plan_lectures").select("*").eq("grade_id", gradeId).eq("subject_id", subjectId).order("lecture_number");
  if (error) throw error;
  return data || [];
}
export async function addPlanLecture(schoolId, gradeId, subjectId, lectureNumber, userId) {
  const { data, error } = await supabase.from("grade_plan_lectures")
    .insert({ school_id: schoolId, grade_id: gradeId, subject_id: subjectId, lecture_number: lectureNumber, created_by: userId, status: "draft" })
    .select().single();
  if (error) throw error;
  return data;
}
export async function updatePlanLecture(id, patch) {
  const { error } = await supabase.from("grade_plan_lectures").update(patch).eq("id", id);
  if (error) throw error;
}
export async function deletePlanLecture(id) {
  const { error } = await supabase.from("grade_plan_lectures").delete().eq("id", id);
  if (error) throw error;
}
export async function submitPlan(gradeId, subjectId, ids) {
  const { data, error } = await supabase.rpc("submit_plan_lectures", { p_grade_id: gradeId, p_subject_id: subjectId, p_ids: ids || null });
  if (error) throw new Error(error.message);
  return data;
}
export async function reviewPlan(ids, approve, note) {
  const { data, error } = await supabase.rpc("review_plan_lectures", { p_ids: ids, p_approve: approve, p_note: note || null });
  if (error) throw new Error(error.message);
  return data;
}


/** Creates one draft lecture in a grade plan with all its content (used by photo import). */
export async function createPlanLecture(schoolId, gradeId, subjectId, userId, f) {
  const { error } = await supabase.from("grade_plan_lectures").insert({
    school_id: schoolId, grade_id: gradeId, subject_id: subjectId, lecture_number: f.lecture_number,
    chapter_number: f.chapter_number || null, chapter: f.chapter || null,
    objectives: f.objectives || null, resources: f.resources || null,
    classwork_items: f.classwork_items || [], homework_items: f.homework_items || [],
    created_by: userId, status: "draft",
  });
  if (error) throw error;
}


/* ---------- class teacher (one per section) ---------- */

export async function fetchClassTeachers(schoolId) {
  const { data, error } = await supabase.from("section_class_teachers").select("*").eq("school_id", schoolId);
  if (error) throw error;
  return data || [];
}
export async function fetchMyClassTeacherSections(userId) {
  const { data, error } = await supabase.from("section_class_teachers").select("*").eq("user_id", userId);
  if (error) throw error;
  return data || [];
}
export async function setClassTeacher(schoolId, sectionId, userId) {
  const del = await supabase.from("section_class_teachers").delete().eq("section_id", sectionId);
  if (del.error) throw del.error;
  const { error } = await supabase.from("section_class_teachers").insert({ school_id: schoolId, section_id: sectionId, user_id: userId });
  if (error) throw error;
}
export async function removeClassTeacher(sectionId) {
  const { error } = await supabase.from("section_class_teachers").delete().eq("section_id", sectionId);
  if (error) throw error;
}


/* ---------- section rosters + student identity ---------- */

export async function rosterAddStudent(sectionId, name, rollNo) {
  const { data, error } = await supabase.rpc("roster_add_student", { p_section_id: sectionId, p_name: name, p_roll_no: rollNo || null });
  if (error) throw new Error(error.message);
  return data;
}
export async function rosterUpdateStudent(personId, f) {
  const { error } = await supabase.rpc("roster_update_student", {
    p_person_id: personId, p_name: f.name, p_roll_no: f.roll_no || null, p_contact: f.contact || null, p_notes: f.notes || null,
  });
  if (error) throw new Error(error.message);
}
export async function rosterRemoveStudent(personId) {
  const { error } = await supabase.rpc("roster_remove_student", { p_person_id: personId });
  if (error) throw new Error(error.message);
}
/** Every subject-class row of the same child that this person is allowed to see. */
export async function fetchStudentSiblings(personId) {
  const { data, error } = await supabase.from("students").select("id, class_id, person_id, classes(id, name, subject, user_id)").eq("person_id", personId);
  if (error) throw error;
  return data || [];
}


/** Admin only: sets a temporary password for someone in the school (runs on the server). */
export async function adminSetPassword(userId, password) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch("/api/admin-set-password", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ userId, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Failed (${res.status})`);
}


/* ---------- grade groups (weekly off days) ---------- */

export async function fetchGradeGroups(schoolId) {
  const { data, error } = await supabase.from("grade_groups").select("*").eq("school_id", schoolId).order("name");
  if (error) throw error;
  return data || [];
}
export async function addGradeGroup(schoolId, name) {
  const { error } = await supabase.from("grade_groups").insert({ school_id: schoolId, name });
  if (error) throw error;
}
export async function updateGradeGroup(id, patch) {
  const { error } = await supabase.from("grade_groups").update(patch).eq("id", id);
  if (error) throw error;
}
export async function deleteGradeGroup(id) {
  const { error } = await supabase.from("grade_groups").delete().eq("id", id);
  if (error) throw error;
}
export async function setGradeGroup(gradeId, groupId) {
  const { error } = await supabase.from("grades").update({ group_id: groupId || null }).eq("id", gradeId);
  if (error) throw error;
}

/* ---------- main + co class teachers ---------- */

export async function setMainClassTeacher(schoolId, sectionId, userId) {
  const a = await supabase.from("section_class_teachers").delete().eq("section_id", sectionId).eq("is_main", true);
  if (a.error) throw a.error;
  const b = await supabase.from("section_class_teachers").delete().eq("section_id", sectionId).eq("user_id", userId);
  if (b.error) throw b.error;
  const { error } = await supabase.from("section_class_teachers").insert({ school_id: schoolId, section_id: sectionId, user_id: userId, is_main: true });
  if (error) throw error;
}
export async function removeMainClassTeacher(sectionId) {
  const { error } = await supabase.from("section_class_teachers").delete().eq("section_id", sectionId).eq("is_main", true);
  if (error) throw error;
}
export async function addCoClassTeacher(schoolId, sectionId, userId) {
  const { error } = await supabase.from("section_class_teachers").insert({ school_id: schoolId, section_id: sectionId, user_id: userId, is_main: false });
  if (error) throw error;
}
export async function removeClassTeacherUser(sectionId, userId) {
  const { error } = await supabase.from("section_class_teachers").delete().eq("section_id", sectionId).eq("user_id", userId);
  if (error) throw error;
}


/* ---------- section attendance ---------- */

export async function fetchSectionAttendance(sectionId, date) {
  const { data: cls, error } = await supabase.from("classes").select("id, academic_years(is_current), students(id, person_id, name, roll_no)").eq("section_id", sectionId);
  if (error) throw error;
  const withStudents = (cls || []).filter((c) => c.academic_years?.is_current !== false && (c.students || []).length);
  if (!withStudents.length) return { persons: [], absent: [], isDayOff: false, classCount: (cls || []).length };
  const main = [...withStudents].sort((a, b) => b.students.length - a.students.length)[0];
  const { data: rec, error: e2 } = await supabase.from("attendance_records").select("*").eq("class_id", main.id).eq("date", date).maybeSingle();
  if (e2) throw e2;
  const persons = [...main.students].sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ person_id: s.person_id, student_id: s.id, name: s.name, roll_no: s.roll_no }));
  const absent = persons.filter((p) => (rec?.present || {})[p.student_id] === false).map((p) => p.person_id);
  return { persons, absent, isDayOff: !!rec?.is_day_off, classCount: (cls || []).length };
}
export async function saveSectionAttendance(sectionId, date, absentPersonIds, dayOff) {
  const { data, error } = await supabase.rpc("set_section_attendance", { p_section_id: sectionId, p_date: date, p_absent: absentPersonIds, p_day_off: !!dayOff });
  if (error) throw new Error(error.message);
  return data;
}

/* ---------- student remarks ---------- */

export async function fetchRemarks(personId, sectionId) {
  const { data, error } = await supabase.from("student_remarks")
    .select("*, profiles(full_name, email), classes(subject, name)")
    .eq("person_id", personId).eq("section_id", sectionId)
    .order("remark_date", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}
export async function addRemark(f) {
  const { error } = await supabase.from("student_remarks").insert({
    school_id: f.schoolId, section_id: f.sectionId, person_id: f.personId,
    class_id: f.classId || null, kind: f.kind, body: f.body, author_id: f.authorId,
  });
  if (error) throw new Error(error.message);
}
export async function deleteRemark(id) {
  const { error } = await supabase.from("student_remarks").delete().eq("id", id);
  if (error) throw error;
}



/* ---------- exams and exam syllabus ---------- */

export async function fetchExams(schoolId, yearId) {
  let q = supabase.from("exams").select("*, exam_sections(section_id)").eq("school_id", schoolId)
    .order("exam_date", { ascending: false, nullsFirst: false });
  if (yearId) q = q.eq("academic_year_id", yearId);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}
export async function createExam(f) {
  const { data, error } = await supabase.rpc("create_exam", {
    p_grade_id: f.gradeId, p_subject_id: f.subjectId, p_title: f.title, p_exam_type: f.examType,
    p_exam_date: f.examDate, p_max_marks: f.maxMarks, p_passing_marks: f.passingMarks, p_section_ids: f.sectionIds,
  });
  if (error) throw new Error(error.message);
  return data;
}
export async function updateExam(id, patch) {
  const { error } = await supabase.from("exams").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
}
export async function deleteExam(id) {
  const { error } = await supabase.from("exams").delete().eq("id", id);
  if (error) throw error;
}
export async function saveExamSyllabus(id, chapters, concepts, text) {
  const { error } = await supabase.rpc("save_exam_syllabus", { p_exam_id: id, p_chapters: chapters, p_concepts: concepts, p_text: text || null });
  if (error) throw new Error(error.message);
}
export async function submitExamSyllabus(id) {
  const { error } = await supabase.rpc("submit_exam_syllabus", { p_exam_id: id });
  if (error) throw new Error(error.message);
}
export async function reviewExamSyllabus(id, approve, note) {
  const { error } = await supabase.rpc("review_exam_syllabus", { p_exam_id: id, p_approve: approve, p_note: note || null });
  if (error) throw new Error(error.message);
}
export async function setSectionBatch(sectionId, batch) {
  const { error } = await supabase.from("sections").update({ batch: batch || null }).eq("id", sectionId);
  if (error) throw error;
}


/* ---------- parent summary data (read only) ---------- */

export async function fetchParentSummaryData(studentId) {
  const { data: stu, error } = await supabase.from("students").select("id, name, roll_no, person_id, class_id").eq("id", studentId).single();
  if (error) throw error;
  let rows = [stu];
  if (stu.person_id) {
    const { data } = await supabase.from("students").select("id, class_id").eq("person_id", stu.person_id);
    if (data?.length) rows = data;
  }
  const classIds = rows.map((r) => r.class_id);
  const idByClass = Object.fromEntries(rows.map((r) => [r.class_id, r.id]));
  const [cls, att, perf, corr] = await Promise.all([
    supabase.from("classes").select("id, name, subject").in("id", classIds),
    supabase.from("attendance_records").select("class_id, date, present, is_day_off").in("class_id", classIds),
    supabase.from("performance_records").select("id, class_id, title, test_type, max_marks, exam_date, created_at, marks, absent, concepts, concept_marks").in("class_id", classIds),
    supabase.from("correction_records").select("id, class_id, type, date, marks").in("class_id", classIds),
  ]);
  for (const r of [cls, att, perf, corr]) if (r.error) throw r.error;
  return {
    student: stu, idByClass,
    classes: cls.data || [], attendance: att.data || [], performance: perf.data || [], correction: corr.data || [],
  };
}


/* ---------- question bank ---------- */

export async function fetchQuestions(gradeId, subjectId) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("questions").select("*")
      .eq("grade_id", gradeId).eq("subject_id", subjectId).order("seq").range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
export async function importQuestions(gradeId, subjectId, rows) {
  const { data, error } = await supabase.rpc("import_questions", { p_grade_id: gradeId, p_subject_id: subjectId, p_rows: rows });
  if (error) throw new Error(error.message);
  return data;
}
export async function setQuestionStatus(ids, status) {
  const { data, error } = await supabase.rpc("set_question_status", { p_ids: ids, p_status: status });
  if (error) throw new Error(error.message);
  return data;
}


export async function saveQuestion(id, gradeId, subjectId, data) {
  const { data: out, error } = await supabase.rpc("save_question", { p_id: id, p_grade_id: gradeId, p_subject_id: subjectId, p_data: data });
  if (error) throw new Error(error.message);
  return out;
}
export async function uploadQuestionImage(schoolId, questionId, kind, blob) {
  const path = `${schoolId}/${questionId}/${kind}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from("question-images").upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(error.message);
  return path;
}
export async function questionImageUrl(path) {
  const { data, error } = await supabase.storage.from("question-images").createSignedUrl(path, 3600);
  return error ? null : data.signedUrl;
}
export async function removeQuestionImages(paths) {
  const list = (paths || []).filter(Boolean);
  if (list.length) await supabase.storage.from("question-images").remove(list);
}

/* ---------- concept map ---------- */

export async function fetchConceptMap(gradeId, subjectId) {
  const page = async (table) => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select("*").eq("grade_id", gradeId).eq("subject_id", subjectId).order("created_at").range(from, from + 999);
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  };
  const [concepts, links, extras] = await Promise.all([page("concepts"), page("concept_links"), page("question_concepts")]);
  return { concepts, links, extras };
}
export async function seedConceptMap(gradeId, subjectId) {
  const { data, error } = await supabase.rpc("seed_concept_map", { p_grade_id: gradeId, p_subject_id: subjectId });
  if (error) throw new Error(error.message);
  return data;
}
export async function setQuestionConcept(gradeId, subjectId, ids, conceptId) {
  const { data, error } = await supabase.rpc("set_question_concept", { p_grade_id: gradeId, p_subject_id: subjectId, p_ids: ids, p_concept_id: conceptId || null });
  if (error) throw new Error(error.message);
  return data;
}
export async function deleteQuestion(id) {
  const { error } = await supabase.from("questions").delete().eq("id", id);
  if (error) throw error;
}


export async function renameConcept(id, name) {
  const { error } = await supabase.rpc("rename_concept", { p_id: id, p_name: name });
  if (error) throw new Error(error.message);
}
export async function mergeConcepts(keepId, dropId) {
  const { error } = await supabase.rpc("merge_concepts", { p_keep: keepId, p_drop: dropId });
  if (error) throw new Error(error.message);
}
export async function addConceptLink(parentId, childId, type) {
  const { error } = await supabase.rpc("add_concept_link", { p_parent: parentId, p_child: childId, p_type: type });
  if (error) throw new Error(error.message);
}
export async function removeConceptLink(id) {
  const { error } = await supabase.rpc("remove_concept_link", { p_id: id });
  if (error) throw new Error(error.message);
}
export async function createConcept(gradeId, subjectId, kind, name, parentId) {
  const { data, error } = await supabase.rpc("create_concept", { p_grade_id: gradeId, p_subject_id: subjectId, p_kind: kind, p_name: name, p_parent: parentId || null });
  if (error) throw new Error(error.message);
  return data;
}
export async function deleteConcept(id) {
  const { error } = await supabase.rpc("delete_concept", { p_id: id });
  if (error) throw new Error(error.message);
}
export async function submitChapter(topicId) {
  const { data, error } = await supabase.rpc("submit_chapter", { p_topic: topicId });
  if (error) throw new Error(error.message);
  return data;
}
export async function reviewChapter(topicId, approve) {
  const { data, error } = await supabase.rpc("review_chapter", { p_topic: topicId, p_approve: approve });
  if (error) throw new Error(error.message);
  return data;
}
export async function setQuestionExtra(questionId, conceptId, on) {
  const { error } = await supabase.rpc("set_question_extra", { p_question: questionId, p_concept: conceptId, p_on: on });
  if (error) throw new Error(error.message);
}


export async function fetchQuestionsByCodes(codes) {
  const list = [...new Set((codes || []).filter(Boolean))];
  const out = [];
  for (let i = 0; i < list.length; i += 100) {
    const { data, error } = await supabase.from("questions").select("*").in("code", list.slice(i, i + 100));
    if (error) throw error;
    out.push(...(data || []));
  }
  return out;
}

export async function syncSyllabusFromBank(schoolId) {
  const { data, error } = await supabase.rpc("sync_syllabus_from_bank", { p_school_id: schoolId });
  if (error) throw new Error(error.message);
  return data;
}

export async function setQuestionRef(id, f) {
  const { error } = await supabase.rpc("set_question_ref", {
    p_id: id, p_kind: f.kind || null, p_name: f.name || null,
    p_qno: f.qno === "" || f.qno == null ? null : Number(f.qno), p_sub: f.sub || null,
  });
  if (error) throw new Error(error.message);
}

export async function fetchAcademicYears(schoolId) {
  const { data, error } = await supabase.from("academic_years").select("*").eq("school_id", schoolId).order("start_date", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function startNewYear(schoolId, name, start, end) {
  const { data, error } = await supabase.rpc("start_new_year", { p_school_id: schoolId, p_name: name, p_start: start, p_end: end });
  if (error) throw new Error(error.message);
  return data;
}

export async function promoteYear(schoolId) {
  const { data, error } = await supabase.rpc("promote_year", { p_school_id: schoolId });
  if (error) throw new Error(error.message);
  return data;
}

/* ---------- papers and patterns ---------- */

export async function fetchPatterns(gradeId, subjectId) {
  const { data, error } = await supabase.from("paper_patterns").select("*").eq("grade_id", gradeId).eq("subject_id", subjectId).order("name");
  if (error) throw error;
  return data || [];
}
export async function savePattern(p) {
  const body = { school_id: p.school_id, grade_id: p.grade_id, subject_id: p.subject_id, name: p.name, paper_type: p.paper_type,
    duration_min: p.duration_min, instructions: p.instructions, rows: p.rows, updated_at: new Date().toISOString() };
  const { error } = p.id ? await supabase.from("paper_patterns").update(body).eq("id", p.id) : await supabase.from("paper_patterns").insert(body);
  if (error) throw new Error(/duplicate|unique/i.test(error.message) ? "A pattern with this name already exists" : error.message);
}
export async function deletePattern(id) {
  const { error } = await supabase.from("paper_patterns").delete().eq("id", id);
  if (error) throw error;
}
export async function fetchPapers(gradeId, subjectId) {
  const { data, error } = await supabase.from("papers").select("*, paper_items(count)").eq("grade_id", gradeId).eq("subject_id", subjectId).order("updated_at", { ascending: false });
  if (error) throw error;
  return data || [];
}
export async function createPaper(p) {
  const { data, error } = await supabase.from("papers").insert(p).select().single();
  if (error) throw new Error(error.message);
  return data;
}
export async function updatePaper(id, patch) {
  const { error } = await supabase.from("papers").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
}
export async function deletePaper(id) {
  const { error } = await supabase.from("papers").delete().eq("id", id);
  if (error) throw error;
}
export async function fetchPaperItems(paperId) {
  const { data, error } = await supabase.from("paper_items").select("question_id, section_label, position, locked").eq("paper_id", paperId).order("position");
  if (error) throw error;
  return data || [];
}
export async function setPaperItems(paperId, items) {
  const { data, error } = await supabase.rpc("set_paper_items", { p_paper: paperId, p_items: items });
  if (error) throw new Error(error.message);
  return data;
}
export async function fetchQuestionUsage(gradeId, subjectId) {
  const { data, error } = await supabase.rpc("question_usage", { p_grade: gradeId, p_subject: subjectId });
  return error ? [] : data || [];
}
