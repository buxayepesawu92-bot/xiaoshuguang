const DAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const STORAGE_KEY = "summer-schedule-v3";
const CHILDREN_KEY = "summer-children-v3";
const FAMILY_KEY = "summer-family-v1";
const TUTORIAL_KEY = "summer-tutorial-seen-v1";
const COLORS = ["#ff9b70", "#71b39a", "#739bd2", "#b58bd2", "#e0aa42"];

let children = load(CHILDREN_KEY, []);
let courses = load(STORAGE_KEY, []);
let familySession = load(FAMILY_KEY, null);
let selectedChild = "all";
let selectedDay = new Date().getDay();
let editingId = null;
let selectedColor = COLORS[0];
let toastTimer;
let syncTimer;
let applyingRemote = false;
let tutorialStep = 0;
let recorder = null;
let recorderStream = null;
let audioChunks = [];

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const courseDialog = $("#courseDialog");
const childrenDialog = $("#childrenDialog");

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    if (Array.isArray(fallback)) return Array.isArray(value) ? value : fallback;
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(courses));
  localStorage.setItem(CHILDREN_KEY, JSON.stringify(children));
  if (familySession) localStorage.setItem(FAMILY_KEY, JSON.stringify(familySession));
  else localStorage.removeItem(FAMILY_KEY);
  if (!applyingRemote && familySession) scheduleFamilySync();
}

async function familyRequest(action, payload = {}) {
  const response = await fetch("/.netlify/functions/family", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "家庭同步服务暂时不可用");
  return result;
}

function scheduleFamilySync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    try {
      await familyRequest("save", {
        id: familySession.id,
        secret: familySession.secret,
        data: { children, courses }
      });
    } catch {
      showToast("本地已保存，家庭云同步稍后重试");
    }
  }, 700);
}

async function joinSharedFamily(id, secret, announce = true) {
  const result = await familyRequest("join", { id, secret });
  applyingRemote = true;
  children = Array.isArray(result.data?.children) ? result.data.children : [];
  courses = Array.isArray(result.data?.courses) ? result.data.courses : [];
  familySession = { id, secret };
  applyingRemote = false;
  render();
  if (announce) showToast("已加入家庭共享课表");
}

function familyInviteUrl() {
  if (!familySession) return "";
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set("family", familySession.id);
  url.searchParams.set("key", familySession.secret);
  return url.toString();
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

function minutes(time) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function dateValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function defaultDateRange() {
  const start = new Date();
  const end = new Date(start);
  if (start.getMonth() <= 7) end.setFullYear(start.getFullYear(), 7, 31);
  else end.setDate(end.getDate() + 60);
  return { rangeStart: dateValue(start), rangeEnd: dateValue(end) };
}

function shortDate(value) {
  if (!value) return "";
  const [, month, day] = value.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function visibleCourses() {
  return selectedChild === "all" ? courses : courses.filter(course => course.child === selectedChild);
}

function formatDate() {
  const now = new Date();
  $("#dateLabel").textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${DAYS[now.getDay()]}`;
}

function renderChildren() {
  $("#childrenStrip").innerHTML = `
    <button class="child-chip ${selectedChild === "all" ? "active" : ""}" data-child="all">
      <span class="child-avatar all-child">全</span>全部
    </button>
    ${children.map(child => `
      <button class="child-chip ${selectedChild === child.name ? "active" : ""}" data-child="${escapeHTML(child.name)}">
        <span class="child-avatar" style="background:${child.color}">${escapeHTML(child.name.slice(0, 1))}</span>
        ${escapeHTML(child.name)}
      </button>`).join("")}
    <button class="child-chip add-child" data-action="add-child"><span class="child-avatar">＋</span>登记</button>`;

  $("#childInput").innerHTML = children
    .map(child => `<option value="${escapeHTML(child.name)}">${escapeHTML(child.name)}</option>`)
    .join("");
}

function renderTabs() {
  const list = visibleCourses();
  $("#dayTabs").innerHTML = DAY_ORDER.map(day => `
    <button class="day-tab ${selectedDay === day ? "active" : ""}" data-day="${day}">
      ${DAYS[day]}<strong>${list.filter(course => Number(course.day) === day).length}</strong>
    </button>`).join("");
}

function courseCard(course) {
  return `
    <article class="course-card" data-id="${escapeHTML(course.id)}">
      <i class="course-bar"></i>
      <button class="course-main" data-action="edit-course" data-id="${escapeHTML(course.id)}">
        <h3>${escapeHTML(course.title)} · ${escapeHTML(course.child)}</h3>
        <p>${course.rangeStart ? `◫ ${shortDate(course.rangeStart)}—${shortDate(course.rangeEnd)}　·　` : ""}⌖ ${escapeHTML(course.location || "地点待定")}</p>
        <p>接送：${escapeHTML(course.pickup || "待确认")}</p>
      </button>
      <span class="course-actions">
        <button class="calendar-mini" data-action="calendar" data-id="${escapeHTML(course.id)}" aria-label="加入日历">◷</button>
        <span class="course-meta"><strong>${escapeHTML(course.start)}</strong>至 ${escapeHTML(course.end)}</span>
      </span>
    </article>`;
}

function renderSchedule() {
  const list = visibleCourses()
    .filter(course => Number(course.day) === selectedDay)
    .sort((a, b) => minutes(a.start) - minutes(b.start));
  $("#scheduleList").innerHTML = list.length
    ? list.map(courseCard).join("")
    : `<div class="empty-state">这天还没有安排<br><small>留一点发呆的时间也很好</small></div>`;
}

function renderToday() {
  const today = new Date().getDay();
  const list = visibleCourses()
    .filter(course => Number(course.day) === today)
    .sort((a, b) => minutes(a.start) - minutes(b.start));
  $("#todaySummary").textContent = list.length ? `${list.length} 节课，接送不慌` : "今天没有课，慢慢来";
  $("#nextPickup").textContent = list.length
    ? `下一项：${list[0].start} ${list[0].child} · ${list[0].pickup ? `${list[0].pickup}接送` : "接送待确认"}`
    : "今天可以一起安排一场小冒险";
  $("#todayList").innerHTML = list.length ? list.map(course => `
    <div class="pickup-card" data-id="${escapeHTML(course.id)}">
      <div class="time-badge">${escapeHTML(course.start)}</div>
      <div class="pickup-info">
        <h3>${escapeHTML(course.title)} · ${escapeHTML(course.child)}</h3>
        <p>${escapeHTML(course.location || "地点待定")} · 接送：${escapeHTML(course.pickup || "待确认")}</p>
      </div>
      <span class="status-pill">提前${course.remind}分</span>
    </div>`).join("") : `<div class="empty-state">今天暂无接送任务 ☁</div>`;
}

function renderRoster() {
  $("#childRoster").innerHTML = children.map(child => {
    const count = courses.filter(course => course.child === child.name).length;
    return `<div class="roster-row">
      <span class="child-avatar" style="background:${child.color}">${escapeHTML(child.name.slice(0, 1))}</span>
      <span class="roster-info"><strong>${escapeHTML(child.name)}</strong><small>${count} 项课程安排</small></span>
      <button class="remove-child" data-remove-child="${escapeHTML(child.id)}">删除</button>
    </div>`;
  }).join("");
}

function render() {
  formatDate();
  renderChildren();
  renderTabs();
  renderToday();
  renderSchedule();
  persist();
}

function showToast(message) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").classList.add("show");
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 2600);
}

function normalizeTime(hour, minute = 0, period = "") {
  let value = Number(hour);
  if (/下午|晚上|傍晚/.test(period) && value < 12) value += 12;
  if (/中午/.test(period) && value < 11) value += 12;
  return `${String(value).padStart(2, "0")}:${String(Number(minute)).padStart(2, "0")}`;
}

function extractTimes(text) {
  const times = [];
  const regex = /(上午|下午|晚上|傍晚|中午|早上|凌晨)?\s*(\d{1,2})\s*(?:点|:|：)\s*(半|\d{1,2}分?)?/g;
  let match;
  while ((match = regex.exec(text))) {
    times.push(normalizeTime(match[2], match[3] === "半" ? 30 : parseInt(match[3] || "0", 10), match[1] || ""));
  }
  return times;
}

function extractDateRange(text) {
  const defaults = defaultDateRange();
  const match = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*(?:日|号)?\s*(?:到|至|—|-)\s*(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*(?:日|号)?/);
  if (!match) return defaults;
  const year = new Date().getFullYear();
  const startMonth = Number(match[1]);
  const endMonth = Number(match[3] || match[1]);
  return {
    rangeStart: `${year}-${String(startMonth).padStart(2, "0")}-${String(Number(match[2])).padStart(2, "0")}`,
    rangeEnd: `${year}-${String(endMonth).padStart(2, "0")}-${String(Number(match[4])).padStart(2, "0")}`
  };
}

function parseNaturalLanguage(text) {
  const dayMatch = text.match(/(?:周|星期)([一二三四五六日天])/);
  const dayMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
  const times = extractTimes(text);
  const remindMatch = text.match(/提前\s*(\d+)\s*(分钟|分|小时)/);
  const pickupMatch = text.match(/(妈妈|爸爸|爷爷|奶奶|姥姥|姥爷|外婆|外公|阿姨|叔叔)\s*(?:接|送|接送)?/);
  const childNames = children.map(child => child.name).sort((a, b) => b.length - a.length);
  const knownChild = childNames.find(name => text.includes(name));
  const spokenChild = text.match(/(?:，|,|^)([\u4e00-\u9fa5]{1,4})(?:在|去)/)?.[1];
  const child = knownChild || spokenChild || (selectedChild === "all" ? children[0]?.name : selectedChild);
  const location = text.match(/(?:在|去)([^，,。]{2,16}?)(?:上|参加|学)/)?.[1] || "";
  const title = text.match(/(?:上|参加|学)([^，,。]{2,12}?(?:课|班|训练|活动|营))/)?.[1]
    || text.match(/([\u4e00-\u9fa5]{2,10}(?:课|班|训练|活动|营))/)?.[1] || "兴趣课";
  const start = times[0] || "09:00";
  const fallback = minutes(start) + 60;
  const dateRange = extractDateRange(text);

  if (child && !children.some(item => item.name === child)) {
    children.push({ id: `child-${Date.now()}`, name: child, color: COLORS[children.length % COLORS.length] });
  }
  return {
    id: globalThis.crypto?.randomUUID?.() || `course-${Date.now()}`,
    child, title, day: dayMatch ? dayMap[dayMatch[1]] : selectedDay,
    start, end: times[1] || `${String(Math.floor(fallback / 60) % 24).padStart(2, "0")}:${String(fallback % 60).padStart(2, "0")}`,
    ...dateRange,
    location, pickup: pickupMatch?.[1] || "",
    remind: remindMatch ? Number(remindMatch[1]) * (remindMatch[2] === "小时" ? 60 : 1) : 20
  };
}

function fillDialog(course, isEdit = false) {
  editingId = isEdit ? course.id : null;
  renderChildren();
  $("#dialogTitle").textContent = isEdit ? "编辑安排" : "识别结果";
  $("#courseId").value = course.id;
  $("#childInput").value = course.child;
  $("#titleInput").value = course.title;
  $("#dayInput").value = course.day;
  const dateRange = defaultDateRange();
  $("#rangeStartInput").value = course.rangeStart || dateRange.rangeStart;
  $("#rangeEndInput").value = course.rangeEnd || dateRange.rangeEnd;
  $("#locationInput").value = course.location;
  $("#startInput").value = course.start;
  $("#endInput").value = course.end;
  $("#pickupInput").value = course.pickup;
  $("#remindInput").value = [10, 20, 30, 60].includes(Number(course.remind)) ? course.remind : 20;
  $("#deleteBtn").style.display = isEdit ? "block" : "none";
  courseDialog.showModal();
}

function openCourse(id) {
  const course = courses.find(item => item.id === id);
  if (course) fillDialog(course, true);
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function nextDateForDay(day, rangeStart) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = rangeStart ? new Date(`${rangeStart}T00:00:00`) : new Date();
  if (date < today) date.setTime(today.getTime());
  const diff = (Number(day) - date.getDay() + 7) % 7;
  date.setDate(date.getDate() + diff);
  return date;
}

function icsDate(date, time) {
  const [hour, minute] = time.split(":").map(Number);
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(hour)}${pad(minute)}00`;
}

function makeCalendar(coursesToExport) {
  const events = coursesToExport.map(course => {
    const date = nextDateForDay(course.day, course.rangeStart);
    if (course.rangeEnd && dateValue(date) > course.rangeEnd) return "";
    const description = `孩子：${course.child}\\n接送：${course.pickup || "待确认"}\\n日期：${course.rangeStart || "本周"}至${course.rangeEnd || "连续12周"}`;
    const repeatRule = course.rangeEnd
      ? `RRULE:FREQ=WEEKLY;UNTIL=${course.rangeEnd.replace(/-/g, "")}T235959`
      : "RRULE:FREQ=WEEKLY;COUNT=12";
    return [
      "BEGIN:VEVENT",
      `UID:${course.id}@xiaoshuguang.local`,
      `DTSTAMP:${icsDate(new Date(), `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`)}`,
      `DTSTART:${icsDate(date, course.start)}`,
      `DTEND:${icsDate(date, course.end)}`,
      repeatRule,
      `SUMMARY:${course.child} · ${course.title}`,
      `LOCATION:${course.location || "地点待定"}`,
      `DESCRIPTION:${description}`,
      "BEGIN:VALARM",
      `TRIGGER:-PT${course.remind}M`,
      "ACTION:DISPLAY",
      `DESCRIPTION:准备接送${course.child}去${course.title}`,
      "END:VALARM",
      "END:VEVENT"
    ].join("\r\n");
  }).filter(Boolean).join("\r\n");
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//小暑光//家庭课表//CN\r\nCALSCALE:GREGORIAN\r\n${events}\r\nEND:VCALENDAR`;
}

async function exportCalendar(list, filename = "小暑光-暑期课表.ics") {
  if (!list.length) return showToast("当前没有可导出的课程");
  const blob = new Blob([makeCalendar(list)], { type: "text/calendar;charset=utf-8" });
  const file = typeof File === "function" ? new File([blob], filename, { type: blob.type }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title: "小暑光课表", text: "保存到手机日历即可按时提醒", files: [file] });
      return;
    }
  } catch (error) {
    if (error.name === "AbortError") return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  showToast("日历文件已生成，请用系统日历打开");
}

$("#parseBtn").addEventListener("click", () => {
  const text = $("#smartInput").value.trim();
  if (!text) return showToast("先输入或说一条课程安排");
  if (!children.length && !text.match(/(?:，|,|^)([\u4e00-\u9fa5]{1,4})(?:在|去)/)) {
    renderRoster();
    childrenDialog.showModal();
    return showToast("请先登记一个孩子的昵称");
  }
  fillDialog(parseNaturalLanguage(text));
});

$("#courseForm").addEventListener("submit", event => {
  event.preventDefault();
  const course = {
    id: $("#courseId").value || `course-${Date.now()}`,
    child: $("#childInput").value,
    title: $("#titleInput").value.trim(),
    day: Number($("#dayInput").value),
    rangeStart: $("#rangeStartInput").value,
    rangeEnd: $("#rangeEndInput").value,
    location: $("#locationInput").value.trim(),
    start: $("#startInput").value,
    end: $("#endInput").value,
    pickup: $("#pickupInput").value.trim(),
    remind: Number($("#remindInput").value)
  };
  if (!course.child || !course.title || !course.start || !course.end || !course.rangeStart || !course.rangeEnd) {
    return showToast("请补充课程名称、日期和时间");
  }
  if (course.rangeEnd < course.rangeStart) return showToast("结束日期不能早于开始日期");
  courses = editingId ? courses.map(item => item.id === editingId ? course : item) : [...courses, course];
  selectedDay = course.day;
  $("#smartInput").value = "";
  courseDialog.close();
  render();
  showToast(editingId ? "课程已更新" : `已加入${course.child}的课表`);
});

$("#deleteBtn").addEventListener("click", () => {
  if (!editingId) return;
  courses = courses.filter(item => item.id !== editingId);
  courseDialog.close();
  render();
  showToast("课程已删除");
});
$("#closeCourseBtn").addEventListener("click", () => courseDialog.close());

$("#childrenStrip").addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.action === "add-child") {
    renderRoster();
    childrenDialog.showModal();
    return;
  }
  selectedChild = button.dataset.child;
  render();
});

$("#dayTabs").addEventListener("click", event => {
  const tab = event.target.closest("[data-day]");
  if (!tab) return;
  selectedDay = Number(tab.dataset.day);
  renderTabs();
  renderSchedule();
});

$("#scheduleList").addEventListener("click", event => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const course = courses.find(item => item.id === target.dataset.id);
  if (target.dataset.action === "calendar" && course) exportCalendar([course], `${course.child}-${course.title}.ics`);
  if (target.dataset.action === "edit-course") openCourse(target.dataset.id);
});

$("#todayList").addEventListener("click", event => {
  const card = event.target.closest("[data-id]");
  if (card) openCourse(card.dataset.id);
});

$("#manageChildrenBtn").addEventListener("click", () => {
  renderRoster();
  childrenDialog.showModal();
});
$("#closeChildrenBtn").addEventListener("click", () => childrenDialog.close());
$("#childRoster").addEventListener("click", event => {
  const button = event.target.closest("[data-remove-child]");
  if (!button) return;
  const child = children.find(item => item.id === button.dataset.removeChild);
  if (children.length === 1) return showToast("家庭中至少保留一个孩子");
  if (courses.some(course => course.child === child.name)) return showToast("请先删除这个孩子的课程");
  children = children.filter(item => item.id !== child.id);
  if (selectedChild === child.name) selectedChild = "all";
  renderRoster();
  render();
});

$("#colorOptions").innerHTML = COLORS.map((color, index) =>
  `<button type="button" class="color-dot ${index === 0 ? "active" : ""}" style="background:${color}" data-color="${color}" aria-label="选择颜色"></button>`
).join("");
$("#colorOptions").addEventListener("click", event => {
  const dot = event.target.closest("[data-color]");
  if (!dot) return;
  selectedColor = dot.dataset.color;
  $$(".color-dot").forEach(item => item.classList.toggle("active", item === dot));
});
$("#childForm").addEventListener("submit", event => {
  event.preventDefault();
  const name = $("#newChildName").value.trim();
  if (children.some(child => child.name === name)) return showToast("这个称呼已经登记过了");
  children.push({ id: `child-${Date.now()}`, name, color: selectedColor });
  selectedChild = name;
  $("#newChildName").value = "";
  childrenDialog.close();
  render();
  showToast(`已登记${name}`);
});

$("#privacyBtn").addEventListener("click", () => $("#privacyDialog").showModal());
$("#closePrivacyBtn").addEventListener("click", () => $("#privacyDialog").close());
$("#exportWeekBtn").addEventListener("click", () => exportCalendar(visibleCourses()));
$("#addManualBtn").addEventListener("click", () => {
  if (!children.length) {
    renderRoster();
    childrenDialog.showModal();
    return showToast("先登记孩子，再添加课程");
  }
  fillDialog({
    id: `course-${Date.now()}`,
    child: selectedChild === "all" ? children[0].name : selectedChild,
    title: "", day: selectedDay, start: "09:00", end: "10:00", location: "", pickup: "", remind: 20,
    ...defaultDateRange()
  });
});
$("#viewWeekBtn").addEventListener("click", () => $("#weekSection").scrollIntoView({ behavior: "smooth" }));

$("#notifyBtn").addEventListener("click", () => exportCalendar(visibleCourses()));
$$(".bottom-nav button").forEach(button => button.addEventListener("click", () => {
  $$(".bottom-nav button").forEach(item => item.classList.remove("active"));
  button.classList.add("active");
  const target = button.dataset.target;
  if (target === "week") $("#weekSection").scrollIntoView({ behavior: "smooth" });
  else if (target === "add") {
    window.scrollTo({ top: 350, behavior: "smooth" });
    setTimeout(() => $("#smartInput").focus(), 350);
  } else if (target === "today") window.scrollTo({ top: 0, behavior: "smooth" });
  else if (target === "reminders") exportCalendar(visibleCourses());
  else {
    renderRoster();
    childrenDialog.showModal();
  }
}));

function renderTutorial() {
  $$(".tutorial-step").forEach((step, index) => step.classList.toggle("active", index === tutorialStep));
  $("#tutorialDots").innerHTML = [0, 1, 2]
    .map(index => `<i class="tutorial-dot ${index === tutorialStep ? "active" : ""}"></i>`)
    .join("");
  $("#tutorialNextBtn").textContent = tutorialStep === 2 ? "开始使用" : "下一步";
}

function openTutorial() {
  tutorialStep = 0;
  renderTutorial();
  $("#tutorialDialog").showModal();
}

function closeTutorial() {
  localStorage.setItem(TUTORIAL_KEY, "1");
  $("#tutorialDialog").close();
}

$("#helpBtn").addEventListener("click", openTutorial);
$("#closeTutorialBtn").addEventListener("click", closeTutorial);
$("#tutorialNextBtn").addEventListener("click", () => {
  if (tutorialStep < 2) {
    tutorialStep += 1;
    renderTutorial();
  } else {
    closeTutorial();
    if (!children.length) {
      renderRoster();
      childrenDialog.showModal();
    }
  }
});

function updateFamilyShareDialog() {
  const ready = Boolean(familySession);
  $("#familyShareSetup").hidden = ready;
  $("#familyShareReady").hidden = !ready;
  if (ready) $("#familyInviteLink").value = familyInviteUrl();
}

$("#shareFamilyBtn").addEventListener("click", () => {
  updateFamilyShareDialog();
  $("#familyShareDialog").showModal();
});
$("#closeFamilyShareBtn").addEventListener("click", () => $("#familyShareDialog").close());
$("#createFamilyBtn").addEventListener("click", async () => {
  const button = $("#createFamilyBtn");
  button.disabled = true;
  button.textContent = "正在创建…";
  try {
    const result = await familyRequest("create", { data: { children, courses } });
    familySession = { id: result.id, secret: result.secret };
    persist();
    updateFamilyShareDialog();
    showToast("家庭共享已创建");
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "创建家庭共享";
  }
});
$("#copyFamilyLinkBtn").addEventListener("click", async () => {
  const link = familyInviteUrl();
  try {
    if (navigator.share) {
      await navigator.share({ title: "加入小暑光家庭课表", text: "点击链接，与我一起管理孩子的暑期课表", url: link });
    } else {
      await navigator.clipboard.writeText(link);
      showToast("邀请链接已复制");
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      $("#familyInviteLink").select();
      document.execCommand("copy");
      showToast("邀请链接已复制");
    }
  }
});
$("#leaveFamilyBtn").addEventListener("click", () => {
  familySession = null;
  persist();
  updateFamilyShareDialog();
  showToast("已退出共享，当前设备数据仍保留");
});

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function transcribeAudio(blob) {
  const button = $("#voiceBtn");
  button.classList.remove("listening");
  button.classList.add("transcribing");
  $(".voice-label").textContent = "转写中…";
  $("#inputTip").textContent = "正在把语音转换成文字";
  try {
    const audio = await blobToBase64(blob);
    const response = await fetch("/.netlify/functions/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio, mimeType: blob.type || "audio/webm" })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "语音转写失败");
    $("#smartInput").value = result.text || "";
    $("#inputTip").textContent = "语音已转成文字，请确认后加入课表";
    showToast("已经听清啦");
  } catch (error) {
    $("#inputTip").textContent = "语音服务暂不可用，也可以直接输入文字";
    showToast(error.message);
  } finally {
    button.classList.remove("transcribing");
    $(".voice-label").textContent = "点击说话";
  }
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    return startBrowserRecognition();
  }
  try {
    recorderStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const preferredTypes = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"];
    const mimeType = preferredTypes.find(type => MediaRecorder.isTypeSupported?.(type)) || "";
    recorder = new MediaRecorder(recorderStream, mimeType ? { mimeType } : undefined);
    audioChunks = [];
    recorder.ondataavailable = event => {
      if (event.data.size) audioChunks.push(event.data);
    };
    recorder.onstop = async () => {
      const blob = new Blob(audioChunks, { type: recorder.mimeType || "audio/webm" });
      recorderStream?.getTracks().forEach(track => track.stop());
      recorderStream = null;
      if (blob.size > 1000) await transcribeAudio(blob);
      else showToast("录音时间太短，请再说一次");
    };
    recorder.start();
    $("#voiceBtn").classList.add("listening");
    $(".voice-label").textContent = "点击结束";
    $("#inputTip").textContent = "正在录音，完整说出孩子、时间、课程和地点";
    setTimeout(() => {
      if (recorder?.state === "recording") recorder.stop();
    }, 45000);
  } catch {
    showToast("请允许麦克风权限后再试");
  }
}

function startBrowserRecognition() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    showToast("当前设备无法录音，请更新微信或使用文字输入");
    return;
  }
  const recognition = new Recognition();
  recognition.lang = "zh-CN";
  recognition.interimResults = false;
  recognition.onstart = () => {
    $("#voiceBtn").classList.add("listening");
    $(".voice-label").textContent = "正在听…";
  };
  recognition.onresult = event => {
    $("#smartInput").value = event.results[0][0].transcript;
  };
  recognition.onend = () => {
    $("#voiceBtn").classList.remove("listening");
    $(".voice-label").textContent = "点击说话";
  };
  recognition.onerror = () => showToast("没有听清，请再试一次");
  recognition.start();
}

$("#voiceBtn").addEventListener("click", () => {
  if (recorder?.state === "recording") recorder.stop();
  else startRecording();
});

async function initialize() {
  render();
  const params = new URLSearchParams(location.search);
  const familyId = params.get("family");
  const familySecret = params.get("key");
  if (familyId && familySecret && (!familySession || familySession.id !== familyId)) {
    try {
      await joinSharedFamily(familyId, familySecret);
    } catch (error) {
      showToast(error.message);
    }
  } else if (familySession) {
    try {
      await joinSharedFamily(familySession.id, familySession.secret, false);
    } catch {
      showToast("已使用本地课表，家庭云同步暂不可用");
    }
  }
  if (!localStorage.getItem(TUTORIAL_KEY)) openTutorial();
}

document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "visible" && familySession) {
    try {
      await joinSharedFamily(familySession.id, familySession.secret, false);
    } catch {
      // 离线时继续使用本地数据。
    }
  }
});

initialize();
