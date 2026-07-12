const state = {
  vocab: [],
  today: [],
  index: 0,
  revealed: false,
  mode: "meaning",
  sessionKey: "",
  progress: {}
};

const $ = (selector) => document.querySelector(selector);
const todayKey = () => new Date().toISOString().slice(0, 10);

function hashSeed(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededShuffle(items, seedText) {
  const copy = [...items];
  let seed = hashSeed(seedText) || 1;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function splitMarkdownRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function parseMarkdownTable(markdown) {
  return markdown
    .split("\n")
    .filter((line) => line.startsWith("|") && !line.includes("---"))
    .slice(1)
    .map(splitMarkdownRow)
    .filter((cells) => cells.length >= 6)
    .map(([exam, word, reading, meaning, sentence, note], id) => ({
      id: `${exam}-${word}-${id}`,
      exam,
      word,
      reading,
      meaning,
      sentence,
      note
    }));
}

function loadProgress() {
  const raw = localStorage.getItem("jlpt-vocab-progress");
  state.progress = raw ? JSON.parse(raw) : {};
}

function saveProgress() {
  localStorage.setItem("jlpt-vocab-progress", JSON.stringify(state.progress));
}

function updateStreak() {
  const days = Object.keys(state.progress).sort();
  if (!days.length) return 0;

  let count = 0;
  const cursor = new Date(`${todayKey()}T00:00:00`);
  while (true) {
    const key = cursor.toISOString().slice(0, 10);
    if (!state.progress[key]?.completed?.length) break;
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

function getFilteredVocab() {
  const exam = $("#examFilter").value;
  return exam === "all" ? state.vocab : state.vocab.filter((item) => item.exam === exam);
}

function buildDailySet(forceNew = false) {
  const size = Number($("#dailySize").value) || 12;
  const exam = $("#examFilter").value;
  const saltKey = `jlpt-vocab-salt-${todayKey()}-${exam}-${size}`;
  const salt = forceNew ? String(Date.now()) : localStorage.getItem(saltKey) || "daily";
  localStorage.setItem(saltKey, salt);

  state.sessionKey = `${todayKey()}-${exam}-${size}-${salt}`;
  state.today = seededShuffle(getFilteredVocab(), state.sessionKey).slice(0, size);
  state.index = 0;
  state.revealed = false;

  const day = state.progress[todayKey()] || { completed: [], missed: [] };
  state.progress[todayKey()] = day;
  saveProgress();
  render();
}

function answerHtml(item) {
  return `
    <strong>${item.word}</strong>
    <span>${item.reading || "讀音未填"} · ${item.meaning}</span>
    <small>${item.sentence || ""}${item.note ? ` / ${item.note}` : ""}</small>
  `;
}

function getPrompt(item) {
  if (state.mode === "word") return item.meaning;
  if (state.mode === "reading") return item.word;
  return item.word;
}

function getAnswer(item) {
  if (state.mode === "word") {
    return `
      <strong>${item.word}</strong>
      <span>${item.reading || "讀音未填"}</span>
      <small>${item.sentence || ""}${item.note ? ` / ${item.note}` : ""}</small>
    `;
  }
  if (state.mode === "reading") {
    return `
      <strong>${item.reading || "讀音未填"}</strong>
      <span>${item.meaning}</span>
      <small>${item.sentence || ""}${item.note ? ` / ${item.note}` : ""}</small>
    `;
  }
  return answerHtml(item);
}

function markCurrent(result) {
  const item = state.today[state.index];
  if (!item) return;

  const day = state.progress[todayKey()];
  day.completed = [...new Set([...(day.completed || []), item.id])];
  if (result === "missed") {
    day.missed = [...new Set([...(day.missed || []), item.id])];
  }
  saveProgress();

  state.index = Math.min(state.index + 1, state.today.length);
  state.revealed = false;
  render();
}

function renderList() {
  const day = state.progress[todayKey()] || { completed: [] };
  $("#todayList").innerHTML = state.today
    .map((item, i) => {
      const done = day.completed?.includes(item.id);
      return `
        <li class="${done ? "done" : ""}">
          <span class="badge">${done ? "✓" : i + 1}</span>
          <span>
            <span class="item-word">${item.word}${item.reading ? `（${item.reading}）` : ""}</span>
            <span class="item-detail">${item.meaning}</span>
          </span>
        </li>
      `;
    })
    .join("");
}

function render() {
  const day = state.progress[todayKey()] || { completed: [] };
  const done = state.today.filter((item) => day.completed?.includes(item.id)).length;
  const item = state.today[state.index];
  const percent = state.today.length ? Math.round((done / state.today.length) * 100) : 0;

  $("#todayCount").textContent = state.today.length;
  $("#doneCount").textContent = done;
  $("#streakCount").textContent = updateStreak();
  $("#progressBar").style.width = `${percent}%`;

  if (!item) {
    $("#cardMeta").textContent = state.today.length ? "今天完成了" : "沒有可練習的單字";
    $("#promptText").textContent = state.today.length ? "今日練習完成" : "請確認單字表";
    $("#answerText").classList.add("hidden");
    $("#revealBtn").disabled = true;
    $("#againBtn").disabled = true;
    $("#knownBtn").disabled = true;
    renderList();
    return;
  }

  $("#cardMeta").textContent = `${state.index + 1} / ${state.today.length} · ${item.exam}`;
  $("#promptText").textContent = getPrompt(item);
  $("#promptText").classList.toggle("hidden", state.revealed);
  $("#answerText").innerHTML = getAnswer(item);
  $("#answerText").classList.toggle("hidden", !state.revealed);
  $("#revealBtn").disabled = false;
  $("#againBtn").disabled = false;
  $("#knownBtn").disabled = false;
  renderList();
}

function setupExamFilter() {
  const exams = [...new Set(state.vocab.map((item) => item.exam))].sort();
  $("#examFilter").insertAdjacentHTML(
    "beforeend",
    exams.map((exam) => `<option value="${exam}">${exam}</option>`).join("")
  );
}

async function init() {
  loadProgress();
  const response = await fetch("./JLPT_vocab_review_table.md");
  const markdown = await response.text();
  state.vocab = parseMarkdownTable(markdown);
  setupExamFilter();
  buildDailySet(false);
}

$("#card").addEventListener("click", () => {
  state.revealed = !state.revealed;
  render();
});

$("#revealBtn").addEventListener("click", () => {
  state.revealed = true;
  render();
});

$("#knownBtn").addEventListener("click", () => markCurrent("known"));
$("#againBtn").addEventListener("click", () => markCurrent("missed"));
$("#newSet").addEventListener("click", () => buildDailySet(true));
$("#resetToday").addEventListener("click", () => {
  state.progress[todayKey()] = { completed: [], missed: [] };
  saveProgress();
  state.index = 0;
  state.revealed = false;
  render();
});

$("#dailySize").addEventListener("change", () => buildDailySet(false));
$("#examFilter").addEventListener("change", () => buildDailySet(false));

document.querySelectorAll("[data-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-mode]").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    state.mode = button.dataset.mode;
    state.revealed = false;
    render();
  });
});

init().catch((error) => {
  $("#promptText").textContent = "讀取失敗";
  $("#cardMeta").textContent = error.message;
});
