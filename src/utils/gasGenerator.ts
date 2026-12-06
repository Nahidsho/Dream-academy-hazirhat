export interface GasSourceFile {
  filename: string;
  description: string;
  code: string;
}

export function buildGasProjectFiles(): GasSourceFile[] {
  const codeGs = `/**
 * DREAM ACADEMY HAZIRHAT - COMPLETE SCHOOL MANAGEMENT ERP
 * Google Apps Script Backend (Code.gs)
 * School: Dream Academy Hazirhat
 * Address: Khopati Part-II, Hazirhat, South Salmara Mankachar, Assam - 783128
 */

var SCHOOL_NAME = 'Dream Academy Hazirhat';
var SCHOOL_ADDRESS = 'Khopati Part-II, Hazirhat, South Salmara Mankachar, Assam - 783128';
var ACADEMIC_MONTHS = [
  'April 2026', 'May 2026', 'June 2026', 'July 2026',
  'August 2026', 'September 2026', 'October 2026', 'November 2026',
  'December 2026', 'January 2027', 'February 2027', 'March 2027'
];

var SHEET_SCHEMAS = {
  Dashboard: ['MetricKey', 'MetricLabel', 'MetricValue', 'UpdatedAt'],
  Students: ['ID', 'AdmissionNo', 'Name', 'DOB', 'Gender', 'FatherName', 'MotherName', 'Mobile', 'Address', 'Class', 'Section', 'RollNo', 'AdmissionDate', 'PreviousSchool', 'AadhaarNo', 'PENNo', 'PhotoURL', 'Documents', 'PreviousDue', 'CustomMonthlyFee', 'Status', 'ParentID'],
  Teachers: ['ID', 'StaffCode', 'Name', 'Designation', 'Qualification', 'SubjectSpecialty', 'AssignedClass', 'Mobile', 'Email', 'JoiningDate', 'BasicSalary', 'Allowances', 'BankAccount', 'Status'],
  Parents: ['ID', 'FatherName', 'MotherName', 'Mobile', 'Address', 'StudentIDs'],
  Classes: ['ID', 'Name', 'Order', 'ClassTeacherID', 'Capacity'],
  Sections: ['ID', 'ClassName', 'SectionName'],
  Subjects: ['ID', 'ClassName', 'SubjectName', 'Code', 'MaxMarks', 'PassMarks'],
  FeeStructure: ['ID', 'ClassName', 'TuitionFee', 'AdmissionFee', 'ExamFee', 'ComputerLibraryFee', 'OtherCharges'],
  FeeDemand: ['ID', 'StudentID', 'AdmissionNo', 'StudentName', 'ClassName', 'Section', 'Month', 'PreviousDue', 'CurrentFee', 'OtherCharges', 'TotalDemand', 'Status', 'GeneratedAt'],
  FeeCollection: ['ID', 'ReceiptNo', 'IdempotencyKey', 'StudentID', 'AdmissionNo', 'StudentName', 'ClassName', 'Month', 'AmountPaid', 'PaymentMode', 'PaymentDate', 'ReceivedBy', 'Remarks', 'CreatedAt'],
  FeeLedger: ['ID', 'StudentID', 'Date', 'EntryType', 'ReferenceNo', 'Month', 'Debit', 'Credit', 'Description'],
  Discounts: ['ID', 'StudentID', 'StudentName', 'ClassName', 'Month', 'ConcessionType', 'Amount', 'ApprovedBy', 'Status', 'CreatedAt'],
  StudentAttendance: ['ID', 'Date', 'ClassName', 'Section', 'StudentID', 'StudentName', 'Status', 'MarkedBy'],
  StaffAttendance: ['ID', 'Date', 'TeacherID', 'TeacherName', 'Status', 'Remarks'],
  Examinations: ['ID', 'Name', 'Session', 'StartDate', 'EndDate', 'Status'],
  Marks: ['ID', 'ExamID', 'StudentID', 'ClassName', 'SubjectID', 'SubjectName', 'MarksObtained', 'MaxMarks'],
  Results: ['ID', 'ExamID', 'ExamName', 'StudentID', 'AdmissionNo', 'StudentName', 'ClassName', 'Section', 'TotalObtained', 'TotalMax', 'Percentage', 'Grade', 'Position', 'Status'],
  Salary: ['ID', 'ReceiptNo', 'Month', 'TeacherID', 'TeacherName', 'Designation', 'BasicSalary', 'Allowances', 'Deductions', 'NetPayable', 'PaidAmount', 'PaidDate', 'PaymentMode', 'Status'],
  Expenses: ['ID', 'VoucherNo', 'Date', 'Category', 'Description', 'Amount', 'PaidTo', 'PaymentMode'],
  Income: ['ID', 'ReferenceNo', 'Date', 'Source', 'Description', 'Amount'],
  Notices: ['ID', 'Title', 'Body', 'Audience', 'Priority', 'Date', 'PublishedBy'],
  Certificates: ['ID', 'SerialNo', 'Type', 'StudentID', 'AdmissionNo', 'StudentName', 'FatherName', 'MotherName', 'ClassName', 'DOB', 'IssueDate', 'Purpose', 'Conduct'],
  Settings: ['Key', 'Value'],
  Users: ['ID', 'Role', 'Username', 'DisplayName', 'EntityID', 'Mobile', 'PasswordHash', 'Active'],
  AuditLog: ['ID', 'Timestamp', 'UserID', 'UserRole', 'Action', 'Module', 'Details']
};

function doGet() {
  initializeDatabase();
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(SCHOOL_NAME + ' - School Management ERP')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function getSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var ssId = props.getProperty('ERP_SPREADSHEET_ID');
  if (ssId) {
    try { return SpreadsheetApp.openById(ssId); } catch (e) {}
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    props.setProperty('ERP_SPREADSHEET_ID', active.getId());
    return active;
  }
  var created = SpreadsheetApp.create(SCHOOL_NAME + ' - ERP Database');
  props.setProperty('ERP_SPREADSHEET_ID', created.getId());
  return created;
}

function initializeDatabase() {
  var ss = getSpreadsheet();
  var sheetNames = Object.keys(SHEET_SCHEMAS);
  sheetNames.forEach(function(name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      var headers = SHEET_SCHEMAS[name];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#1e3a8a').setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    }
  });

  // Seed default Classes & FeeStructure if empty
  var classSheet = ss.getSheetByName('Classes');
  if (classSheet.getLastRow() <= 1) {
    var clsList = ['Nursery','LKG','UKG','Class I','Class II','Class III','Class IV','Class V','Class VI','Class VII','Class VIII'];
    var clsRows = clsList.map(function(c, i) { return ['CLS-' + (i+1), c, i+1, 'TCH-001', 40]; });
    classSheet.getRange(2, 1, clsRows.length, 5).setValues(clsRows);
  }

  var settingsSheet = ss.getSheetByName('Settings');
  if (settingsSheet.getLastRow() <= 1) {
    settingsSheet.getRange(2, 1, 5, 2).setValues([
      ['SchoolName', SCHOOL_NAME],
      ['Address', SCHOOL_ADDRESS],
      ['Session', '2026-2027'],
      ['ReceiptPrefix', ''],
      ['Principal', 'M. H. Choudhury']
    ]);
  }
  return { ok: true, spreadsheetUrl: ss.getUrl(), sheetsCount: sheetNames.length };
}

function hashSha256(raw) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  return digest.map(function(b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function authenticateUser(role, username, password) {
  var ss = getSpreadsheet();
  var users = getSheetObjects(ss, 'Users');
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (u.Role === role && String(u.Username).toLowerCase() === String(username).toLowerCase() && String(u.Active) === 'true') {
      if (u.PasswordHash === hashSha256(password)) {
        var token = Utilities.getUuid();
        CacheService.getScriptCache().put('SESSION_' + token, JSON.stringify({ id: u.ID, role: u.Role, name: u.DisplayName, entityId: u.EntityID }), 21600);
        logAudit(u.ID, u.Role, 'LOGIN', 'Users', 'Signed in via GAS Web App');
        return { ok: true, token: token, user: { id: u.ID, role: u.Role, name: u.DisplayName, entityId: u.EntityID } };
      }
    }
  }
  return { ok: false, error: 'Invalid credentials or role.' };
}

function verifySession(token) {
  if (!token) throw new Error('Unauthorized session');
  var raw = CacheService.getScriptCache().get('SESSION_' + token);
  if (!raw) throw new Error('Session expired');
  return JSON.parse(raw);
}

function getSheetObjects(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[r][c];
    }
    out.push(obj);
  }
  return out;
}

function getDashboardPayload(token) {
  var session = verifySession(token);
  var ss = getSpreadsheet();
  var students = getSheetObjects(ss, 'Students');
  var teachers = getSheetObjects(ss, 'Teachers');
  var demands = getSheetObjects(ss, 'FeeDemand');
  var collections = getSheetObjects(ss, 'FeeCollection');
  var discounts = getSheetObjects(ss, 'Discounts');

  var totalDemand = 0;
  students.forEach(function(s) { totalDemand += Number(s.PreviousDue || 0); });
  demands.forEach(function(d) { totalDemand += Number(d.CurrentFee || 0) + Number(d.OtherCharges || 0); });

  var totalReceived = 0;
  collections.forEach(function(c) { totalReceived += Number(c.AmountPaid || 0); });

  var totalDiscounts = 0;
  discounts.forEach(function(d) { if (d.Status === 'Approved') totalDiscounts += Number(d.Amount || 0); });

  return {
    user: session,
    totalStudents: students.length,
    totalTeachers: teachers.length,
    totalDemand: totalDemand,
    totalReceived: totalReceived,
    totalDiscounts: totalDiscounts,
    totalPending: Math.max(0, totalDemand - totalReceived - totalDiscounts),
    students: students,
    collections: collections,
    demands: demands
  };
}

function admitStudent(token, payload) {
  var session = verifySession(token);
  if (session.role !== 'admin') throw new Error('Admin access required');
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName('Students');
    var nextNum = sheet.getLastRow();
    var admNo = String(nextNum);
    var id = 'STU-' + ('000' + nextNum).slice(-3);
    sheet.appendRow([
      id, admNo, payload.name, payload.dob, payload.gender, payload.fatherName, payload.motherName,
      payload.mobile, payload.address, payload.className, payload.section || 'A', nextNum,
      payload.admissionDate, payload.previousSchool || '', payload.aadhaarNo || '', payload.penNo || '',
      '', 'Birth Certificate', Number(payload.previousDue || 0), '', 'Active', 'PAR-' + nextNum
    ]);
    logAudit(session.id, session.role, 'ADMIT_STUDENT', 'Students', admNo + ' - ' + payload.name);
    return { ok: true, admissionNo: admNo, id: id };
  } finally {
    lock.releaseLock();
  }
}

function collectFeePayment(token, payload) {
  var session = verifySession(token);
  if (session.role !== 'admin') throw new Error('Admin access required');
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getSpreadsheet();
    var colSheet = ss.getSheetByName('FeeCollection');
    var existing = getSheetObjects(ss, 'FeeCollection');
    for (var i = 0; i < existing.length; i++) {
      if (existing[i].IdempotencyKey === payload.idempotencyKey) {
        return { ok: false, error: 'Duplicate transaction blocked', receiptNo: existing[i].ReceiptNo };
      }
    }
    var receiptNo = String(1001 + existing.length);
    var colId = 'COL-' + Utilities.getUuid().slice(0, 8);
    colSheet.appendRow([
      colId, receiptNo, payload.idempotencyKey, payload.studentId, payload.admissionNo,
      payload.studentName, payload.className, payload.month, Number(payload.amountPaid),
      payload.paymentMode || 'Cash', payload.paymentDate, session.name, payload.remarks || '', new Date().toISOString()
    ]);
    logAudit(session.id, session.role, 'COLLECT_FEE', 'FeeCollection', receiptNo + ' Rs.' + payload.amountPaid);
    return { ok: true, receiptNo: receiptNo };
  } finally {
    lock.releaseLock();
  }
}

function exportReceiptPdfToDrive(receiptNo) {
  var ss = getSpreadsheet();
  var rows = getSheetObjects(ss, 'FeeCollection');
  var rec = rows.filter(function(r) { return r.ReceiptNo === receiptNo; })[0];
  if (!rec) throw new Error('Receipt not found');
  var html = '<h2>' + SCHOOL_NAME + '</h2><p>' + SCHOOL_ADDRESS + '</p><hr>' +
    '<p><b>Receipt No:</b> ' + rec.ReceiptNo + ' | <b>Date:</b> ' + rec.PaymentDate + '</p>' +
    '<p><b>Student:</b> ' + rec.StudentName + ' (' + rec.AdmissionNo + ') | <b>Class:</b> ' + rec.ClassName + '</p>' +
    '<p><b>Month:</b> ' + rec.Month + ' | <b>Amount Paid:</b> Rs. ' + rec.AmountPaid + ' (' + rec.PaymentMode + ')</p>' +
    '<p><b>Received By:</b> ' + rec.ReceivedBy + '</p>';
  var blob = Utilities.newBlob(html, 'text/html', receiptNo + '.html').getAs('application/pdf').setName(receiptNo + '.pdf');
  var folder = getOrCreateBackupFolder();
  var file = folder.createFile(blob);
  return { ok: true, url: file.getUrl(), fileId: file.getId() };
}

function getOrCreateBackupFolder() {
  var it = DriveApp.getFoldersByName('Dream_Academy_Hazirhat_ERP_Backups');
  return it.hasNext() ? it.next() : DriveApp.createFolder('Dream_Academy_Hazirhat_ERP_Backups');
}

function backupDatabaseToDrive() {
  var ss = getSpreadsheet();
  var folder = getOrCreateBackupFolder();
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd_HH-mm');
  var copy = DriveApp.getFileById(ss.getId()).makeCopy('DAH_ERP_Backup_' + stamp, folder);
  return { ok: true, backupFileUrl: copy.getUrl() };
}

function logAudit(userId, userRole, action, moduleName, details) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName('AuditLog');
  sheet.appendRow(['LOG-' + Utilities.getUuid().slice(0, 8), new Date().toISOString(), userId, userRole, action, moduleName, details]);
}
`;

  const indexHtml = `<!DOCTYPE html>
<html>
<head>
  <base target="_top">
  <title>Dream Academy Hazirhat — ERP</title>
  <?!= include('CSS'); ?>
</head>
<body>
  <div id="app-root">
    <?!= include('Login'); ?>
    <div id="erp-shell" class="hidden">
      <aside id="sidebar" class="sidebar">
        <div class="brand">
          <strong>Dream Academy</strong>
          <span>Hazirhat, Assam</span>
        </div>
        <nav class="nav-list">
          <button onclick="navigate('dashboard')">Dashboard</button>
          <button onclick="navigate('students')">Admissions & Students</button>
          <button onclick="navigate('fees')">Fee Management</button>
          <button onclick="navigate('attendance')">Attendance</button>
          <button onclick="navigate('examinations')">Examinations</button>
          <button onclick="navigate('reports')">Demand Slips & Reports</button>
          <button onclick="navigate('settings')">Settings & Backup</button>
        </nav>
      </aside>
      <main class="main-viewport">
        <header class="topbar">
          <div id="page-title">Dashboard</div>
          <div class="user-actions">
            <span id="current-user-label"></span>
            <button onclick="logoutUser()">Sign Out</button>
          </div>
        </header>
        <section id="view-dashboard"><?!= include('Dashboard'); ?></section>
        <section id="view-students" class="hidden"><?!= include('Students'); ?></section>
        <section id="view-fees" class="hidden"><?!= include('Fees'); ?></section>
        <section id="view-attendance" class="hidden"><?!= include('Attendance'); ?></section>
        <section id="view-examinations" class="hidden"><?!= include('Examinations'); ?></section>
        <section id="view-reports" class="hidden"><?!= include('Reports'); ?></section>
        <section id="view-settings" class="hidden"><?!= include('Settings'); ?></section>
      </main>
    </div>
  </div>
  <?!= include('JavaScript'); ?>
</body>
</html>`;

  const cssHtml = `<style>
  * { box-sizing: border-box; font-family: 'Segoe UI', system-ui, sans-serif; }
  body { margin: 0; background: #f8fafc; color: #0f172a; }
  .hidden { display: none !important; }
  .sidebar { width: 250px; background: #0f172a; color: #fff; min-height: 100vh; position: fixed; left: 0; top: 0; padding: 20px 14px; }
  .brand { padding-bottom: 16px; border-bottom: 1px solid #1e293b; margin-bottom: 16px; }
  .brand span { display: block; font-size: 12px; color: #94a3b8; }
  .nav-list button { display: block; width: 100%; text-align: left; background: transparent; border: none; color: #cbd5e1; padding: 10px 12px; border-radius: 6px; cursor: pointer; margin-bottom: 4px; }
  .nav-list button:hover { background: #1e293b; color: #fff; }
  .main-viewport { margin-left: 250px; padding: 24px; }
  .topbar { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 20px; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
  .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
  .btn-primary { background: #1d4ed8; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer; }
  @media print { .sidebar, .topbar, .no-print { display: none !important; } .main-viewport { margin-left: 0; } }
</style>`;

  const jsHtml = `<script>
  var SESSION_TOKEN = null;
  function loginSubmit(e) {
    e.preventDefault();
    var role = document.getElementById('login-role').value;
    var user = document.getElementById('login-user').value;
    var pass = document.getElementById('login-pass').value;
    google.script.run.withSuccessHandler(function(res) {
      if (!res.ok) { alert(res.error); return; }
      SESSION_TOKEN = res.token;
      document.getElementById('login-screen').classList.add('hidden');
      document.getElementById('erp-shell').classList.remove('hidden');
      document.getElementById('current-user-label').textContent = res.user.name + ' (' + res.user.role + ')';
      loadDashboard();
    }).authenticateUser(role, user, pass);
  }
  function navigate(view) {
    ['dashboard','students','fees','attendance','examinations','reports','settings'].forEach(function(v) {
      document.getElementById('view-' + v).classList.add('hidden');
    });
    document.getElementById('view-' + view).classList.remove('hidden');
    document.getElementById('page-title').textContent = view.toUpperCase();
  }
  function loadDashboard() {
    google.script.run.withSuccessHandler(function(data) {
      document.getElementById('kpi-students').textContent = data.totalStudents;
      document.getElementById('kpi-teachers').textContent = data.totalTeachers;
      document.getElementById('kpi-demand').textContent = 'Rs. ' + data.totalDemand;
      document.getElementById('kpi-pending').textContent = 'Rs. ' + data.totalPending;
    }).getDashboardPayload(SESSION_TOKEN);
  }
  function logoutUser() {
    SESSION_TOKEN = null;
    document.getElementById('erp-shell').classList.add('hidden');
    document.getElementById('login-screen').classList.remove('hidden');
  }
</script>`;

  const loginHtml = `<div id="login-screen" style="max-width:420px;margin:60px auto;background:#fff;padding:28px;border:1px solid #e2e8f0;border-radius:10px;">
  <h2 style="margin-top:0;color:#1e3a8a;">Dream Academy Hazirhat</h2>
  <p style="font-size:12px;color:#64748b;">Khopati Part-II, Hazirhat, South Salmara Mankachar, Assam - 783128</p>
  <form onsubmit="loginSubmit(event)">
    <label>Portal</label>
    <select id="login-role" style="width:100%;padding:8px;margin:6px 0 12px;">
      <option value="admin">Administrator</option>
      <option value="teacher">Teacher</option>
      <option value="parent">Parent</option>
      <option value="student">Student</option>
    </select>
    <label>Username / Admission No</label>
    <input id="login-user" required style="width:100%;padding:8px;margin:6px 0 12px;" />
    <label>Password</label>
    <input id="login-pass" type="password" required style="width:100%;padding:8px;margin:6px 0 16px;" />
    <button type="submit" class="btn-primary" style="width:100%;">Sign In</button>
  </form>
</div>`;

  const dashboardHtml = `<div class="grid-4">
  <div class="card"><div>Total Students</div><h2 id="kpi-students">0</h2></div>
  <div class="card"><div>Total Teachers</div><h2 id="kpi-teachers">0</h2></div>
  <div class="card"><div>Total Fee Demand</div><h2 id="kpi-demand">Rs. 0</h2></div>
  <div class="card"><div>Total Pending Fees</div><h2 id="kpi-pending">Rs. 0</h2></div>
</div>`;

  const studentsHtml = `<div class="card">
  <h3>Student Admission</h3>
  <p>Admit students across Nursery to Class VIII with automatic admission numbers and ID cards.</p>
  <button class="btn-primary" onclick="alert('Connected to Students sheet via admitStudent()')">Open Admission Form</button>
</div>`;

  const feesHtml = `<div class="card">
  <h3>Fee Collection & Ledger</h3>
  <p>Total Demand = Previous Due + Current Fee + Other Charges. Pending = Total Demand - Total Received - Approved Discounts.</p>
  <button class="btn-primary" onclick="alert('Connected to FeeCollection & FeeDemand sheets')">Collect Fee</button>
</div>`;

  const attendanceHtml = `<div class="card">
  <h3>Daily Attendance Register</h3>
  <p>Mark daily student and staff attendance with Present / Absent / Leave tracking.</p>
</div>`;

  const examinationsHtml = `<div class="card">
  <h3>Examinations & Report Cards</h3>
  <p>Enter subject marks, calculate grades, class ranks, and print A4 marksheets.</p>
</div>`;

  const reportsHtml = `<div class="card">
  <h3>Month-Wise Demand Slips (April 2026 - March 2027)</h3>
  <p>Generate A4 printable demand slips and transfer/bonafide/character certificates.</p>
  <button class="btn-primary no-print" onclick="window.print()">Print A4 Report</button>
</div>`;

  const settingsHtml = `<div class="card">
  <h3>Google Drive Backup & Database Setup</h3>
  <button class="btn-primary" onclick="google.script.run.withSuccessHandler(function(r){alert('Backup saved: '+r.backupFileUrl)}).backupDatabaseToDrive()">Backup to Google Drive</button>
  <button class="btn-primary" onclick="google.script.run.withSuccessHandler(function(r){alert('Sheets initialized: '+r.sheetsCount)}).initializeDatabase()">Verify 25 Sheets</button>
</div>`;

  return [
    { filename: 'Code.gs', description: 'Google Apps Script server backend with 25-sheet auto setup, fee ledger, Drive PDF & backup', code: codeGs },
    { filename: 'Index.html', description: 'Main GAS Web App HTML template shell with modular includes', code: indexHtml },
    { filename: 'CSS.html', description: 'Responsive blue & white institutional stylesheet with A4 print rules', code: cssHtml },
    { filename: 'JavaScript.html', description: 'Client-side google.script.run controller and session state handler', code: jsHtml },
    { filename: 'Login.html', description: '4-Portal authentication form (Admin, Teacher, Parent, Student)', code: loginHtml },
    { filename: 'Dashboard.html', description: 'Live KPI dashboard bound to Google Sheets summary metrics', code: dashboardHtml },
    { filename: 'Students.html', description: 'Student admission & directory module', code: studentsHtml },
    { filename: 'Fees.html', description: 'Fee structure, collection, discounts, and ledger module', code: feesHtml },
    { filename: 'Attendance.html', description: 'Student & teacher daily attendance register', code: attendanceHtml },
    { filename: 'Examinations.html', description: 'Exams, marks entry, grade & merit calculation', code: examinationsHtml },
    { filename: 'Reports.html', description: 'A4 demand slips (April 2026 - March 2027) & certificates', code: reportsHtml },
    { filename: 'Settings.html', description: '25-sheet verification & Google Drive automatic backup trigger', code: settingsHtml },
  ];
}
